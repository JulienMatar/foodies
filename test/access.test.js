// who may call what: every /api route needs a login except the sign-in ones, logins can be ended,
// a Google sign-in locks out someone who registered with another person's email, and no shared cache keeps answers
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startTestApp, client, ACCOUNTS } = require('./helpers');

// Google sign-in must look set up; the fake Google below answers instead of the real one
process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
process.env.GOOGLE_REDIRECT_URI = 'http://localhost/api/auth/google/callback';

let app;
let googleProfile;
const realFetch = global.fetch;

before(async () => {
  app = await startTestApp('access');
  global.fetch = async (url, options) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/')) return Response.json({ access_token: 'x' });
    if (String(url).startsWith('https://openidconnect.googleapis.com/')) return Response.json(googleProfile);
    return realFetch(url, options);
  };
});
after(async () => {
  global.fetch = realFetch;
  await app.close();
});

// "Continue with Google" as this person; returns the login cookie
async function googleSignIn(profile) {
  googleProfile = { email_verified: true, name: 'Google User', ...profile };
  const res = await realFetch(`${app.url}/api/auth/google/callback?code=c&state=s`, { redirect: 'manual', headers: { Cookie: 'oauth_state=s' } });
  assert.equal(res.status, 302);
  return res.headers.getSetCookie().find((c) => c.startsWith('token=')).split(';')[0];
}
const cookieOf = (res) => res.setCookie.split(';')[0];
const meWith = (cookie) => client(app.url).get('/api/auth/me', { Cookie: cookie });

// ---------- the gate ----------

// every route written in routes/*.js, with 1 in place of :id and :dishId
const PREFIX = { utilities: '' };
const ROUTES = fs.readdirSync(path.join(__dirname, '..', 'routes')).flatMap((file) => {
  const name = file.replace('.routes.js', '');
  const text = fs.readFileSync(path.join(__dirname, '..', 'routes', file), 'utf8');
  return [...text.matchAll(/router\.(get|post|put|delete)\('([^']+)'/g)].map(([, method, route]) => ({
    method, path: `/api${PREFIX[name] ?? `/${name}`}${route === '/' ? '' : route}`.replace(/:\w+/g, '1'),
  }));
});
const OPEN = ['get /api/dishes', 'get /api/dishes/1', 'get /api/restaurants', 'get /api/restaurants/1', 'get /api/menu', 'get /api/regions',
  'get /api/categories', 'get /api/dish-of-the-day', 'get /api/rates', 'post /api/auth/register', 'post /api/auth/verify', 'get /api/auth/email/status', 'post /api/auth/forgot', 'post /api/auth/reset', 'post /api/auth/login', 'get /api/auth/google', 'get /api/auth/google/status', 'get /api/auth/google/callback'];

test('without a login, every route answers 401 except browsing, the sign-in ones and /api/health', async () => {
  assert.ok(ROUTES.length >= 35, `found ${ROUTES.length} routes`);
  const visitor = client(app.url.replace('127.0.0.1', '[::1]')); // the open routes count as sign-in tries
  for (const { method, path: p } of ROUTES) {
    const res = await visitor[method](p, method === 'post' || method === 'put' ? {} : undefined);
    if (OPEN.includes(`${method} ${p}`)) assert.notEqual(res.status, 401, `${method} ${p}`);
    else assert.equal(res.status, 401, `${method} ${p}`);
  }
  assert.equal((await visitor.get('/api/health')).status, 200);
  assert.equal((await visitor.get('/api/nothing-here')).status, 401);
  // other spellings of a private or an open address do not open anything
  for (const p of ['/api/FAVORITES', '/api/favorites/', '/api//favorites', '/api/dishes/../favorites', '/API/favorites', '/api/restaurants/1/reviews/', '/api/dishes/1/x']) {
    assert.equal((await visitor.get(p)).status, 401, p);
  }
});

test('no answer of the API may be kept by a shared cache', async () => {
  const maya = client(app.url);
  const visitor = client(app.url);
  await maya.login(...ACCOUNTS.maya);
  for (const p of ['/api/dishes', '/api/dishes/1', '/api/restaurants', '/api/regions', '/api/categories', '/api/menu', '/api/rates', '/api/dish-of-the-day']) {
    for (const who of [maya, visitor]) assert.match((await who.get(p)).headers.get('cache-control'), /^(no-store|private, no-cache)$/, p);
  }
  for (const p of ['/api/favorites', '/api/auth/me', '/api/chat/status', '/api/restaurants/1/reviews']) {
    assert.match((await maya.get(p)).headers.get('cache-control'), /^(no-store|private, no-cache)$/, p);
    assert.equal((await visitor.get(p)).headers.get('cache-control'), 'no-store', `401 of ${p}`);
  }
});

test('a visitor can browse, but not read reviews, ask Teta or change anything', async () => {
  const visitor = client(app.url);
  const dishes = (await visitor.get('/api/dishes')).body;
  assert.equal(dishes.length, 14);
  assert.ok((await visitor.get('/api/dishes/1')).body.restaurants.length > 0);
  const place = await visitor.get('/api/restaurants/1');
  assert.ok(place.body.menu.length > 0);
  assert.ok(!/comment|author|email/.test(place.text), 'no names or comments of reviewers');
  assert.equal((await visitor.get('/api/restaurants?dish=1&near=33.9,35.5')).status, 200);
  assert.equal((await visitor.get('/api/dishes/abc')).status, 400);
  assert.equal((await visitor.get('/api/dishes/999')).status, 404);

  assert.equal((await visitor.get('/api/restaurants/1/reviews')).status, 401);
  assert.equal((await visitor.post('/api/chat', { question: 'hi' })).status, 401);
  assert.equal((await visitor.delete('/api/dishes/1')).status, 401);
  assert.equal((await visitor.put('/api/restaurants/1', {})).status, 401);
});

// ---------- logins that end ----------

test('logout ends the login itself: a copied cookie stops working', async () => {
  const tom = client(app.url);
  const copied = cookieOf(await tom.login(...ACCOUNTS.tom));
  assert.equal((await meWith(copied)).status, 200);
  assert.equal((await tom.post('/api/auth/logout')).status, 204);
  assert.equal((await meWith(copied)).status, 401);
});

test('an admin who loses the role can no longer delete reviews; a deleted account is logged out', async () => {
  const admin = client(app.url);
  const maya = client(app.url);
  await admin.login(...ACCOUNTS.admin);
  await maya.login(...ACCOUNTS.maya);
  const review = (await maya.post('/api/restaurants/1/reviews', { rating: 5, tradition_rating: 5 })).body;

  await app.pool.query("UPDATE users SET role = 'user' WHERE email = 'admin@foodies.test'");
  assert.equal((await admin.delete(`/api/reviews/${review.id}`)).status, 403);
  await app.pool.query("DELETE FROM users WHERE email = 'admin@foodies.test'");
  assert.equal((await admin.get('/api/auth/me')).status, 401);
});

// ---------- Google and an email someone else registered ----------

test('Google sign-in locks out whoever registered with that email before', async () => {
  const attacker = client(app.url);
  const body = { name: 'Attacker', email: 'victim@example.com', password: 'attacker-password' };
  const attackerCookie = cookieOf(await attacker.post('/api/auth/register', body));

  const victimCookie = await googleSignIn({ sub: 'g-1', email: 'Victim@example.com' });
  assert.equal((await meWith(victimCookie)).body.email, 'victim@example.com');
  assert.equal((await meWith(attackerCookie)).status, 401, 'the open login ended');
  assert.equal((await client(app.url).post('/api/auth/login', body)).status, 401, 'the old password stopped working');
  assert.equal((await client(app.url).post('/api/auth/register', body)).status, 409);

  // signing in with Google again keeps the first Google login
  const again = await googleSignIn({ sub: 'g-1', email: 'victim@example.com' });
  assert.equal((await meWith(again)).status, 200);
  assert.equal((await meWith(victimCookie)).status, 200);
});

test('an email Google did not verify opens nothing', async () => {
  googleProfile = { sub: 'g-2', email: 'maya@foodies.test', email_verified: false };
  const res = await realFetch(`${app.url}/api/auth/google/callback?code=c&state=s`, { redirect: 'manual', headers: { Cookie: 'oauth_state=s' } });
  assert.equal(res.status, 400);
  await client(app.url.replace('127.0.0.1', '[::1]')).login(...ACCOUNTS.maya); // her password still works
});

// 10 sign-ins per 15 minutes are allowed per address: the tests below come from another one ([::1])
const fresh = () => app.url.replace('127.0.0.1', '[::1]');

// ---------- malformed requests ----------

test("a malformed request is the visitor's mistake (4xx), not a server error", async () => {
  const maya = client(fresh());
  await maya.login(...ACCOUNTS.maya);
  assert.equal((await maya.get('/api/dishes/%E0%A4%A')).status, 400);
  assert.equal((await maya.get('/api/dishes?search=%00')).status, 400);
  assert.equal((await maya.post('/api/chat', '{}', { 'Content-Type': 'application/json; charset=foo' })).status, 415);
});

test('a password longer than bcrypt reads (72 bytes) is refused', async () => {
  const register = (password) => client(fresh()).post('/api/auth/register', { name: 'Long', email: 'long@example.com', password });
  assert.equal((await register('é'.repeat(37))).status, 400);
  assert.equal((await register('é'.repeat(36))).status, 201);
});

// ---------- the existing database, the visitor's address, the log ----------

test('db:update adds the new column to an older database and keeps the accounts', async () => {
  const { updateDatabase } = require('../db/update');
  await app.pool.query('ALTER TABLE users DROP COLUMN token_version');
  const count = async () => (await app.pool.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n;
  const before = await count();
  await updateDatabase(app.pool);
  await updateDatabase(app.pool); // twice: nothing breaks
  assert.equal(await count(), before);
  await client(fresh()).login(...ACCOUNTS.maya);
});

test("online, req.ip is the visitor's address, not a proxy's or an invented one", async () => {
  const express = require('express');
  const online = express();
  online.set('trust proxy', require('../middlewares/proxies'));
  online.get('/', (req, res) => res.send(req.ip));
  const server = online.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const ip = async (forwarded) => (await realFetch(`http://127.0.0.1:${server.address().port}/`, { headers: { 'X-Forwarded-For': forwarded } })).text();
  // visitor, Cloudflare, the host's own machine
  assert.equal(await ip('203.0.113.7, 172.68.1.1, 10.0.0.5'), '203.0.113.7');
  assert.equal(await ip('1.2.3.4, 203.0.113.7, 162.158.9.9'), '203.0.113.7', '1.2.3.4 was invented by the visitor');
  await new Promise((resolve) => server.close(resolve));
});

test('the log has the path only: no sign-in code, no position', (t) => {
  const log = t.mock.method(console, 'log', () => {});
  process.env.NODE_ENV = 'development';
  require('../middlewares/logger')({ method: 'GET', path: '/api/restaurants', url: '/api/restaurants?near=33.8,35.5' }, {}, () => {});
  process.env.NODE_ENV = 'test';
  assert.equal(log.mock.calls[0].arguments[0], 'GET /api/restaurants');
});
