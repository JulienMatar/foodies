// the pages themselves: the "page not found" page, the link previews, the pictures, the notes about sample prices
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startTestApp, client } = require('./helpers');

const VIEW = path.join(__dirname, '..', 'view');
const read = (file) => fs.readFileSync(path.join(VIEW, file), 'utf8');
const pages = fs.readdirSync(VIEW).filter((f) => f.endsWith('.html'));

let app;
before(async () => { app = await startTestApp('pages'); });
after(() => app.close());

test('a wrong address shows a page (404), the API still answers JSON', async () => {
  const api = client(app.url);
  for (const p of ['/nope', '/a/b/c.html']) {
    const res = await api.get(p);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(res.text, /off the menu/);
    assert.match(res.text, /<base href="\/">/, 'its links work from any address');
  }
  assert.match((await api.get('/api/nope')).headers.get('content-type'), /json/);
  assert.match((await api.post('/nope', {})).headers.get('content-type'), /json/);
});

test('every picture and page the site points to exists, and no picture is over 600 kB', () => {
  for (const page of pages) {
    for (const [, file] of read(page).matchAll(/(?:src|href)="((?!https?:|\/|#|mailto:)[^"?#]+)/g)) {
      assert.ok(fs.existsSync(path.join(VIEW, file)), `${page}: ${file}`);
    }
    assert.match(read(page), /href="privacy\.html"/, `${page} links to the privacy page`);
  }
  const credits = read('js/credits.js');
  const files = [...credits.matchAll(/file: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(files.length > 20);
  for (const file of files) {
    const found = ['prints', 'photos/cities', 'photos/dishes'].map((d) => path.join(VIEW, 'img', d, file)).find((f) => fs.existsSync(f));
    assert.ok(found, file);
    assert.ok(fs.statSync(found).size < 600 * 1024, file);
  }
});

test('a shared link has a title, a sentence and a picture', () => {
  for (const page of pages.filter((p) => !['admin.html', '404.html', 'favorites.html'].includes(p))) {
    const html = read(page);
    for (const tag of ['og:title', 'og:description']) assert.match(html, new RegExp(`property="${tag}" content="[^"]{5,}"`), `${page} ${tag}`);
    assert.match(html, /property="og:image" content="https:\/\/[^"]+\/img\/share\.jpg"/, page);
  }
  assert.ok(fs.statSync(path.join(VIEW, 'img', 'share.jpg')).size < 300 * 1024, 'WhatsApp skips heavy pictures');
});

test('every page with prices says they are samples', () => {
  for (const file of ['dishes.html', 'dish.html', 'restaurant.html', 'chat.html', 'js/home.js']) assert.match(read(file), /sample/i, file);
});
