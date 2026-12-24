// a forgotten password (with a fake Brevo: no key, no email sent) and "Delete my account"
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, client, ACCOUNTS } = require('./helpers');

const realFetch = global.fetch;
let app;
let emails = [];

before(async () => {
  app = await startTestApp('account');
  global.fetch = async (url, options) => {
    if (!String(url).startsWith('https://api.brevo.com/')) return realFetch(url, options);
    emails.push(JSON.parse(options.body));
    return new Response('{}', { status: 201 });
  };
});
after(async () => {
  global.fetch = realFetch;
  await app.close();
});
beforeEach(() => {
  emails = [];
  process.env.BREVO_API_KEY = 'fake-key-for-the-tests';
  process.env.MAIL_FROM = 'hello@foodies.test';
});

// the limit is 10 sign-in calls per address: the "delete" tests come from another one
const v6 = () => app.url.replace('127.0.0.1', '[::1]');
const codeOf = (mail) => mail.textContent.match(/\b\d{6}\b/)[0];
const wrong = (code) => (code === '000000' ? '111111' : '000000');
const count = async (sql, values) => (await app.pool.query(`SELECT COUNT(*)::int AS n FROM ${sql}`, values)).rows[0].n;

// ---------- a forgotten password ----------

test('the emailed code saves a new password, logs in, and ends the old logins', async () => {
  const oldLogin = client(app.url);
  await oldLogin.login(...ACCOUNTS.maya);
  const api = client(app.url);
  const { status, body } = await api.post('/api/auth/forgot', { email: 'Maya@foodies.test' });
  assert.equal(status, 202);
  assert.deepEqual(Object.keys(body), ['reset']);
  assert.deepEqual(emails[0].to, [{ email: 'maya@foodies.test' }]);
  const code = codeOf(emails[0]);
  const { rows } = await app.pool.query('SELECT * FROM password_resets');
  assert.ok(!JSON.stringify(rows).includes(code), 'the code is not saved');

  assert.equal((await api.post('/api/auth/reset', { reset: body.reset, code: wrong(code), password: 'New-pass-1' })).status, 400);
  const ok = await api.post('/api/auth/reset', { reset: body.reset, code, password: 'New-pass-1' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.email, 'maya@foodies.test');
  assert.equal(ok.body.password_hash, undefined);
  assert.equal((await api.get('/api/auth/me')).status, 200);
  assert.equal((await oldLogin.get('/api/auth/me')).status, 401, 'the old login ended');
  assert.equal(await count('password_resets'), 0, 'a code works once');

  await assert.rejects(client(app.url).login(...ACCOUNTS.maya), /401/);
  await client(app.url).login('maya@foodies.test', 'New-pass-1');
});

test('an unknown email gets the same answer and no email; 5 codes a day at most', async () => {
  const api = client(app.url);
  const unknown = await api.post('/api/auth/forgot', { email: 'ghost@example.com' });
  assert.equal(unknown.status, 202);
  assert.deepEqual(Object.keys(unknown.body), ['reset']);

  await app.pool.query(`INSERT INTO password_resets (id, user_id, code_hash)
    SELECT gen_random_uuid(), id, 'c' FROM users, generate_series(1, 5) WHERE email = 'tom@foodies.test'`);
  assert.equal((await api.post('/api/auth/forgot', { email: 'tom@foodies.test' })).status, 202);
  assert.equal(emails.length, 0);
});

test('a code for a new password dies after 5 tries or 15 minutes', async () => {
  const resets = require('../modules/resets.module');
  const id = '22222222-2222-4222-8222-222222222222';
  await resets.create({ id, userId: 1, code_hash: 'c' });
  const tries = await Promise.all(Array.from({ length: 20 }, () => resets.useTry(id)));
  assert.equal(tries.filter(Boolean).length, 5);
  await app.pool.query("UPDATE password_resets SET tries = 0, created_at = NOW() - INTERVAL '16 minutes'");
  assert.equal(await resets.useTry(id), undefined);
});

test('without email on the server, the page hides the link and the API answers 503', async () => {
  const api = client(v6());
  assert.deepEqual((await api.get('/api/auth/email/status')).body, { available: true });
  delete process.env.BREVO_API_KEY;
  assert.deepEqual((await api.get('/api/auth/email/status')).body, { available: false });
  assert.equal((await api.post('/api/auth/forgot', { email: 'tom@foodies.test' })).status, 503);
});

// ---------- delete my account ----------

test('deleting an account needs the password, and removes everything it wrote', async () => {
  const tom = client(v6());
  const { body: me } = await tom.login(...ACCOUNTS.tom);
  assert.equal(me.has_password, true);
  await tom.post('/api/restaurants/1/reviews', { rating: 5, tradition_rating: 5 });
  await tom.post('/api/favorites/1');
  await tom.post('/api/chat', { question: 'Where can I eat hummus?' });
  assert.equal(await count('chat_logs WHERE user_id = $1', [me.id]), 1);
  const [users, logs] = [await count('users'), await count('chat_logs')];

  assert.equal((await tom.post('/api/auth/delete', { confirm: 'nope' })).status, 403);
  assert.equal((await tom.post('/api/auth/delete', {})).status, 400);
  assert.equal(await count('users'), users);

  const res = await tom.post('/api/auth/delete', { confirm: ACCOUNTS.tom[1] });
  assert.equal(res.status, 204);
  assert.match(res.setCookie, /^token=;/);
  assert.equal(await count('users'), users - 1, 'nobody else is deleted');
  assert.equal(await count('chat_logs'), logs - 1);
  assert.equal(await count('reviews WHERE user_id = $1', [me.id]), 0);
  assert.equal(await count('favorites WHERE user_id = $1', [me.id]), 0);
});

test('an account that only uses Google confirms with its email', async () => {
  const { setLoginCookie } = require('../utils/helper1');
  const { rows: [user] } = await app.pool.query("INSERT INTO users (name, email, google_id) VALUES ('G', 'g@example.com', 'g-1') RETURNING *");
  let token;
  setLoginCookie({ cookie: (name, value) => { token = value; } }, user);
  const cookie = { Cookie: `token=${token}` };
  const api = client(v6());
  assert.equal((await api.get('/api/auth/me', cookie)).body.has_password, false);
  assert.equal((await api.post('/api/auth/delete', { confirm: 'other@example.com' }, cookie)).status, 403);
  assert.equal((await api.post('/api/auth/delete', { confirm: ' G@Example.com' }, cookie)).status, 204);
  assert.equal((await api.get('/api/auth/me', cookie)).status, 401);
});

test('the admin account cannot delete itself', async () => {
  const admin = client(v6());
  await admin.login(...ACCOUNTS.admin);
  assert.equal((await admin.post('/api/auth/delete', { confirm: ACCOUNTS.admin[1] })).status, 403);
  assert.equal((await admin.get('/api/admin/stats')).status, 200);
});
