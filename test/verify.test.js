// the 6-digit code sent by email when someone creates an account (with a fake Brevo: no key, no email sent)
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, client, ACCOUNTS } = require('./helpers');

const realFetch = global.fetch;
let app;
let emails = [];
let brevoStatus = 201;

before(async () => {
  app = await startTestApp('verify');
  process.env.BREVO_API_KEY = 'fake-key-for-the-tests';
  process.env.MAIL_FROM = 'hello@foodies.test';
  global.fetch = async (url, options) => {
    if (!String(url).startsWith('https://api.brevo.com/')) return realFetch(url, options);
    emails.push({ headers: options.headers, ...JSON.parse(options.body) });
    return new Response('{"code":"x"}', { status: brevoStatus });
  };
});
after(async () => {
  global.fetch = realFetch;
  await app.close();
});
beforeEach(() => { emails = []; brevoStatus = 201; });

// the limit is 10 sign-in calls per address: these tests go through the pool or a new address when they need more
const v6 = () => app.url.replace('127.0.0.1', '[::1]');
const codeOf = (mail) => mail.textContent.match(/\b\d{6}\b/)[0];
const wrong = (code) => (code === '000000' ? '111111' : '000000');
const usersWith = async (email) => (await app.pool.query('SELECT * FROM users WHERE email = $1', [email])).rows;

test('register sends a code and creates no account; the right code creates it and logs in', async () => {
  const sara = client(app.url);
  const res = await sara.post('/api/auth/register', { name: 'Sara <b>win</b>', email: 'Sara@Example.com', password: 'Secret123!' });
  assert.equal(res.status, 202);
  assert.deepEqual(Object.keys(res.body), ['signup']);
  assert.equal(sara.hasCookie(), false);
  assert.equal((await usersWith('sara@example.com')).length, 0);

  const [mail] = emails;
  assert.equal(emails.length, 1);
  assert.deepEqual(mail.to, [{ email: 'Sara@Example.com' }]);
  assert.equal(mail.headers['api-key'], 'fake-key-for-the-tests');
  assert.ok(!JSON.stringify(mail).includes('win'), 'the typed name is not in the email');
  const { rows } = await app.pool.query('SELECT * FROM pending_signups');
  assert.ok(!JSON.stringify(rows).includes(codeOf(mail)), 'the code is not saved');

  assert.equal((await sara.post('/api/auth/verify', { signup: res.body.signup, code: wrong(codeOf(mail)) })).status, 400);
  const ok = await sara.post('/api/auth/verify', { signup: res.body.signup, code: codeOf(mail) });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.email, 'sara@example.com');
  assert.equal(ok.body.password_hash, undefined);
  assert.equal((await sara.get('/api/auth/me')).status, 200);
  assert.equal((await app.pool.query('SELECT 1 FROM pending_signups')).rowCount, 0);
  assert.equal((await sara.post('/api/auth/verify', { signup: res.body.signup, code: codeOf(mail) })).status, 400, 'a code works once');
});

test('a stranger who registers with your email gets nothing from your code', async () => {
  const body = { name: 'X', email: 'owner@example.com' };
  const stranger = (await client(app.url).post('/api/auth/register', { ...body, password: 'stranger-pass' })).body.signup;
  const owner = (await client(app.url).post('/api/auth/register', { ...body, password: 'owner-pass-1' })).body.signup;
  const ownerCode = codeOf(emails[1]);
  if (ownerCode !== codeOf(emails[0])) {
    assert.equal((await client(app.url).post('/api/auth/verify', { signup: stranger, code: ownerCode })).status, 400);
  }
  assert.equal((await client(app.url).post('/api/auth/verify', { signup: owner, code: ownerCode })).status, 201);
  const bcrypt = require('bcryptjs');
  const [user] = await usersWith('owner@example.com');
  assert.ok(await bcrypt.compare('owner-pass-1', user.password_hash));
  assert.equal((await app.pool.query('SELECT 1 FROM pending_signups')).rowCount, 0, "the stranger's sign-up is gone");
});

test('5 wrong codes, or 15 minutes, and the code is dead', async () => {
  const signups = require('../modules/signups.module');
  const { hashCode } = require('../utils/helper6');
  const id = '11111111-1111-4111-8111-111111111111';
  const add = () => signups.create({ id, name: 'T', email: 't@example.com', password_hash: 'h', code_hash: hashCode(id, '123456') });
  await add();
  // 20 guesses at the same moment: only 5 are looked at
  const tries = await Promise.all(Array.from({ length: 20 }, () => signups.useTry(id)));
  assert.equal(tries.filter(Boolean).length, 5);
  assert.equal((await client(v6()).post('/api/auth/verify', { signup: id, code: '123456' })).status, 400);

  await signups.remove(id);
  await add();
  await app.pool.query("UPDATE pending_signups SET created_at = NOW() - INTERVAL '16 minutes'");
  assert.equal((await client(v6()).post('/api/auth/verify', { signup: id, code: '123456' })).status, 400);
  assert.equal((await usersWith('t@example.com')).length, 0);
  await signups.remove(id);
});

test('one email gets 5 codes per hour at most, a used email is a 409, a bad body is a 400', async () => {
  await app.pool.query(`INSERT INTO pending_signups (id, name, email, password_hash, code_hash)
    SELECT gen_random_uuid(), 'n', 'busy@example.com', 'h', 'c' FROM generate_series(1, 5)`);
  const api = client(v6());
  assert.equal((await api.post('/api/auth/register', { name: 'B', email: 'Busy@example.com', password: 'Secret123!' })).status, 429);
  assert.equal((await api.post('/api/auth/register', { name: 'M', email: ACCOUNTS.maya[0], password: 'Secret123!' })).status, 409);
  for (const body of [{}, { signup: 'x', code: '123456' }, { signup: '11111111-1111-4111-8111-111111111111', code: 123456 }]) {
    assert.equal((await api.post('/api/auth/verify', body)).status, 400);
  }
  assert.equal(emails.length, 0);
});

test('when the email cannot be sent, the visitor is told and nothing is kept', async () => {
  brevoStatus = 401;
  const res = await client(v6()).post('/api/auth/register', { name: 'N', email: 'nomail@example.com', password: 'Secret123!' });
  assert.equal(res.status, 503);
  assert.equal((await app.pool.query("SELECT 1 FROM pending_signups WHERE email = 'nomail@example.com'")).rowCount, 0);
});

test('people who already have an account sign in as before, without a code', async () => {
  await client(v6()).login(...ACCOUNTS.maya);
  assert.equal(emails.length, 0);
});
