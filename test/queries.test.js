// no "N+1" queries: a list costs the same number of SQL queries however many rows it has.
// and two identical requests at the same moment (a double click) save only one thing
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, client, ACCOUNTS } = require('./helpers');

let app;
let admin;
let maya;
before(async () => {
  app = await startTestApp('queries');
  admin = client(app.url);
  maya = client(app.url);
  await admin.login(...ACCOUNTS.admin);
  await maya.login(...ACCOUNTS.maya);
});
after(() => app.close());

// how many SQL queries one request makes
async function countQueries(user, path) {
  const real = app.pool.query;
  let n = 0;
  app.pool.query = function (...args) { n += 1; return real.apply(this, args); };
  try {
    assert.equal((await user.get(path)).status, 200, path);
  } finally {
    app.pool.query = real;
  }
  return n;
}

test('GET /api/menu gives every menu line at once, the same as the restaurants one by one', async () => {
  const all = (await maya.get('/api/menu')).body;
  assert.equal(all.length, 37);
  for (const id of [1, 8]) {
    const own = (await maya.get(`/api/restaurants/${id}`)).body.menu.map((m) => [m.dish_id, m.price_usd, m.available]);
    const same = all.filter((m) => m.restaurant_id === id).map((m) => [m.dish_id, m.price_usd, m.available]);
    assert.deepEqual(same.sort(), own.sort());
  }
});

test('the number of queries does not grow with the number of rows', async () => {
  const paths = ['/api/dishes', '/api/dishes/1', '/api/restaurants', '/api/restaurants?dish=1&near=33.9,35.5', '/api/restaurants/1',
    '/api/restaurants/1/reviews', '/api/menu', '/api/favorites', '/api/regions', '/api/admin/stats', '/api/admin/chat-logs'];
  const before = {};
  for (const p of paths) before[p] = await countQueries(admin, p);

  await app.pool.query(`
    INSERT INTO restaurants (name, region_id, price_level, style) SELECT 'Place ' || n, 1, 2, 'modern' FROM generate_series(1, 60) n;
    INSERT INTO restaurant_dishes (restaurant_id, dish_id, price_usd) SELECT id, 1, 5 FROM restaurants WHERE name LIKE 'Place %';
    INSERT INTO users (name, email, password_hash) SELECT 'U' || n, 'u' || n || '@x.test', 'h' FROM generate_series(1, 60) n;
    INSERT INTO reviews (user_id, restaurant_id, rating, tradition_rating) SELECT id, 1, 4, 4 FROM users WHERE name LIKE 'U%';
    INSERT INTO favorites (user_id, dish_id) SELECT 1, id FROM dishes ON CONFLICT DO NOTHING;
    INSERT INTO chat_logs (user_id, question, answer) SELECT 1, 'q', 'a' FROM generate_series(1, 60)`);

  for (const p of paths) {
    assert.equal(await countQueries(admin, p), before[p], p);
    if (!p.includes('/admin/')) assert.ok(before[p] <= 3, `${p}: ${before[p]} queries`);
  }
});

test('two identical requests at the same moment: one is saved, the other gets a clear 409', async () => {
  const twice = async (user, path, body) => (await Promise.all([user.post(path, body), user.post(path, body)])).map((r) => r.status).sort();
  assert.deepEqual(await twice(maya, '/api/restaurants/2/reviews', { rating: 4, tradition_rating: 4 }), [201, 409]);
  assert.deepEqual(await twice(maya, '/api/favorites/9'), [201, 409]);
  assert.deepEqual(await twice(admin, '/api/restaurants/7/dishes', { dish_id: 9, price_usd: 3 }), [201, 409]);
  assert.deepEqual(await twice(client(app.url), '/api/auth/register', { name: 'Twin', email: 'twin@x.test', password: 'Password123!' }), [201, 409]);
});
