// Shared UI pieces for every page: icons, nav menu, currency toggle,
// toasts, scroll reveal and small HTML helpers.

import { getRates, getMe, login, register, verifyCode, forgotPassword, resetPassword, logout, googleAvailable, emailAvailable } from './api.js';
import { DISHES as DISH_PHOTOS, CITIES as CITY_PHOTOS, PRINTS } from './credits.js';

export const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- HTML helpers ----------

// escapes text before putting it in innerHTML (dish names come from the database)
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ICON_PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  heart: '<path d="M12 20s-7.2-4.4-9.3-9.1A5 5 0 0 1 12 6.2a5 5 0 0 1 9.3 4.7C19.2 15.6 12 20 12 20z"/>',
  send: '<path d="M21 3 10.5 13.5"/><path d="M21 3 14.5 21l-4-7.5L3 9.5z"/>',
  leaf: '<path d="M5 20c0-9.5 5.5-15 15-15 0 9.5-5.5 15-15 15z"/><path d="M5 20 13.5 11.5"/>',
  chat: '<path d="M20.5 12a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1-4.4A8.5 8.5 0 1 1 20.5 12z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  cloud: '<path d="M7.5 18.5h9.5a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.3 3.4 3.4 0 0 0 1.5 6.7z"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>',
  pin: '<path d="M12 21s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0C18.5 14.8 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chart: '<path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/>',
};

export function icon(name, className = 'icon') {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}

// ---------- pictures ----------
// dishes and cities are real photographs in img/photos/, credited in credits.js.
// a dish added later without a photo shows a plain "no photo yet" box.

// browsers keep photos 7 days (see app.js). When you replace a photo with one of the same name,
// change this date: the address changes (?v=...), so every browser downloads the new photo at once.
const PHOTO_VERSION = '2026-12-24';

export function dishImg(dish, className = 'dish-img') {
  const photo = dish.slug && DISH_PHOTOS[dish.slug];
  if (!photo) return `<span class="no-photo ${className}">No photo yet</span>`;
  return `<img class="${className}" src="img/photos/dishes/${photo.file}?v=${PHOTO_VERSION}" alt="Photo of ${esc(dish.name_en)}" loading="lazy" width="1200" height="900">`;
}

// the photo of a city, or nothing if we have none
export function cityImg(slug, alt, className = 'city-img') {
  const photo = slug && CITY_PHOTOS[slug];
  if (!photo) return '';
  return `<img class="${className}" src="img/photos/cities/${photo.file}?v=${PHOTO_VERSION}" alt="${esc(alt)}" loading="lazy" width="1200" height="900">`;
}

// "Photo: author, license" under a picture (most free licenses ask for it).
// the license links to the photo's page; our own photos have no page (source: null), so no link
const creditLicense = (c) => (c.source
  ? `<a href="${esc(c.source)}" target="_blank" rel="noopener">${esc(c.license)}</a>`
  : esc(c.license));

export function photoCredit(kind, slug) {
  const photo = (kind === 'city' ? CITY_PHOTOS : DISH_PHOTOS)[slug];
  if (!photo) return '';
  return `<p class="credit">Photo: ${esc(photo.author)}, ${creditLicense(photo)}</p>`;
}

// the full list in the footer of every page
function renderCredits() {
  const list = document.getElementById('creditList');
  if (!list) return;
  const line = (what, c) => `<li>${what}: ${esc(c.author)}, ${creditLicense(c)}</li>`;
  const name = (slug) => capitalize(slug.replace(/-/g, ' '));
  list.innerHTML = [
    ...Object.values(PRINTS).map((p) => line(esc(p.title), p)),
    ...Object.entries(CITY_PHOTOS).map(([slug, c]) => line(`${esc(name(slug))} (photo)`, c)),
    ...Object.entries(DISH_PHOTOS).map(([slug, c]) => line(`${esc(name(slug))} (photo)`, c)),
  ].join('');
}

// the Arabic name, written in calligraphy
export const arabic = (text, className = 'ar') => (text ? `<span class="${className}" lang="ar" dir="rtl">${esc(text)}</span>` : '');

// ---------- diet labels ----------
// built from the dish columns: is_vegan, is_vegetarian, is_gluten_free, allergens, meat, served_raw

const MEAT_LABEL = { lamb: 'Lamb', beef: 'Beef', chicken: 'Chicken', fish: 'Fish' };

// [{ label, kind }] kind = good (green), info (beige), warn (red)
export function dietTags(dish) {
  const tags = [];
  const has = (a) => (dish.allergens || []).includes(a);
  if (dish.is_vegan) tags.push({ label: 'Vegan', kind: 'good' });
  else if (dish.is_vegetarian) tags.push({ label: 'Vegetarian', kind: 'good' });
  if (dish.is_gluten_free) tags.push({ label: 'Gluten-free', kind: 'good' });
  if (!has('dairy') && !dish.is_vegan) tags.push({ label: 'Dairy-free', kind: 'good' });
  if (MEAT_LABEL[dish.meat]) tags.push({ label: MEAT_LABEL[dish.meat], kind: 'info' });
  if (dish.served_raw) tags.push({ label: 'Served raw', kind: 'warn' });
  for (const a of ['nuts', 'sesame', 'dairy', 'eggs']) if (has(a)) tags.push({ label: `Contains ${a}`, kind: 'warn' });
  return tags;
}

export function dietBadges(dish, limit = Infinity) {
  const tags = dietTags(dish);
  const shown = tags.slice(0, limit).map((t) => `<span class="tag tag-${t.kind}">${esc(t.label)}</span>`).join('');
  const more = tags.length > limit ? `<span class="tag tag-info">+${tags.length - limit}</span>` : '';
  return `<span class="tags">${shown}${more}</span>`;
}

export const priceLevel = (n) => '$'.repeat(n || 1);
export const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

export function styleBadge(style) {
  return `<span class="pill style-badge style-${esc(style)}">${esc(capitalize(style))}</span>`;
}

export function stars(rating) {
  const full = Math.round(rating);
  let svgs = '';
  for (let i = 1; i <= 5; i++) {
    svgs += `<svg class="star${i <= full ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.9l-5.3 2.7 1-5.8-4.2-4.1 5.9-.9z"/></svg>`;
  }
  if (!rating) return '<span class="stars"><span class="stars-num">No reviews yet</span></span>';
  return `<span class="stars" role="img" aria-label="Rated ${rating} out of 5">${svgs}<span class="stars-num" aria-hidden="true">${rating.toFixed(1)}</span></span>`;
}

// tradition score 1 (very modern) .. 5 (very traditional) as a 0-100% position
export const traditionPos = (score) => ((score - 1) / 4) * 100;

// ---------- maps and directions ----------
// Google's and Apple's public map links: they need no API key and no account.

// where the restaurant is: its lat,lng from the database,
// or its name and address when we don't have the exact spot (lat is null)
function mapPlace(r) {
  return r.lat != null ? `${r.lat},${r.lng}` : `${r.name}, ${r.address || r.region}, Lebanon`;
}

// iPhone, iPod or iPad. Recent iPads say "Macintosh" like a Mac, but a Mac has no touch screen
export const isAppleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// the route to the restaurant. without "from", the route starts from where the visitor is right now.
//   iPhone and iPad -> Apple Maps (built into every iPhone). A Google Maps link there tries to open
//                      the Google Maps app, and Safari shows an error when that app is not installed.
//   everything else -> Google Maps (on Android: the Google Maps app)
export function directionsUrl(r, from = null) {
  if (isAppleMobile) {
    const params = new URLSearchParams({ daddr: mapPlace(r), dirflg: 'd' }); // dirflg=d: by car
    if (from) params.set('saddr', `${from.lat},${from.lng}`);
    return `https://maps.apple.com/?${params}`;
  }
  const params = new URLSearchParams({ api: '1', destination: mapPlace(r) });
  if (from) params.set('origin', `${from.lat},${from.lng}`);
  return `https://www.google.com/maps/dir/?${params}`;
}

// the Google map shown inside our pages, in an <iframe>, with a pin on the restaurant
export function mapEmbedUrl(r) {
  const params = new URLSearchParams({ q: mapPlace(r), z: r.lat != null ? '16' : '14', output: 'embed' });
  return `https://maps.google.com/maps?${params}`;
}

// ---------- the menu (which restaurant serves which dish) ----------

// the cheapest price of a dish among the places that have it today, or null
export function lowestPrice(menu, dishId) {
  const prices = menu.filter((m) => m.dish_id === dishId && m.available).map((m) => m.price_usd);
  return prices.length ? Math.min(...prices) : null;
}

export const placesServing = (menu, dishId) => menu.filter((m) => m.dish_id === dishId && m.available).length;

// a dish card, used on the dishes page and the favorites page
export function dishCard(d, menu = []) {
  const from = lowestPrice(menu, d.id);
  return `
    <a class="card reveal" href="dish.html?id=${d.id}">
      <div class="frame arch">${dishImg(d)}</div>
      <div class="card-body">
        <div class="card-top">
          <h3>${esc(d.name_en)}</h3>
          ${from !== null ? `<span class="price-from">from ${price(from)}</span>` : ''}
        </div>
        ${arabic(d.name_ar)}
        <p class="desc">${esc(d.description)}</p>
        ${dietBadges(d, 3)}
      </div>
    </a>`;
}

// empty / error box with one button (data-action says what the button does)
export function emptyState(title, text, label, action) {
  return `
    <div class="empty">
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      <button class="btn btn-ghost" type="button" data-action="${action}">${esc(label)}</button>
    </div>`;
}

// ---------- currency ----------
// every price is written as <span data-usd="4.5">; the toggle rewrites all of them

const CUR_KEY = 'foodies.currency';
let rates = { USD: 1, LBP: 89500, EUR: 0.92 };
let currency = 'USD';
try {
  currency = localStorage.getItem(CUR_KEY) || 'USD';
} catch {
  // storage blocked: keep USD
}

export function formatPrice(usd) {
  const n = Number(usd);
  if (currency === 'LBP') return `${(Math.round((n * rates.LBP) / 1000) * 1000).toLocaleString('en-US')} LBP`;
  if (currency === 'EUR') return `€${(n * rates.EUR).toFixed(2)}`;
  return `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
}

export const price = (usd) => `<span data-usd="${usd}">${formatPrice(usd)}</span>`;

export function applyPrices(root = document) {
  root.querySelectorAll('[data-usd]').forEach((el) => {
    el.textContent = formatPrice(el.dataset.usd);
  });
}

export async function initCurrency() {
  try {
    if (await getUser()) rates = await getRates(); // the API needs a login
  } catch {
    // keep the default rates
  }

  const buttons = document.querySelectorAll('.seg [data-cur]');
  const sync = () => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cur === currency)));
  buttons.forEach((b) => b.addEventListener('click', () => {
    currency = b.dataset.cur;
    try { localStorage.setItem(CUR_KEY, currency); } catch { /* not remembered */ }
    sync();
    applyPrices();
  }));
  sync();
  applyPrices();
}

// ---------- nav ----------

export function initNav() {
  const nav = document.getElementById('nav');
  const btn = nav?.querySelector('.menu-btn');

  if (btn) {
    const setOpen = (open) => {
      nav.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      btn.innerHTML = icon(open ? 'close' : 'menu');
    };
    btn.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
    nav.querySelectorAll('.nav-links a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && nav.classList.contains('open')) {
        setOpen(false);
        btn.focus();
      }
    });
  }

  initAccount();
  renderCredits();
}

// ---------- account: who is logged in, the nav buttons, the sign-in dialog ----------

let userPromise; // asked to the server once per page

// the logged-in user { id, name, email, role }, or null
export function getUser() {
  userPromise ??= getMe();
  return userPromise;
}

// the dishes, restaurants and Teta need a login (the API answers 401 without one).
// a page calls this before loading its data, with the parts that need it, e.g. requireSignIn('#makers').
// nobody logged in: those parts are replaced by a sign-in prompt, and it returns false
export async function requireSignIn(...selectors) {
  const user = await getUser();
  // signing in or out changes the whole page: load it again
  document.addEventListener('foodies:user', () => location.reload());
  if (user) return true;

  const parts = selectors.map((s) => document.querySelector(s));
  const prompt = document.createElement('section');
  prompt.className = parts[0].classList.contains('wrap') ? 'wrap signin-prompt' : 'signin-prompt';
  prompt.innerHTML = `
    <div class="empty">
      <h2>Sign in to see this.</h2>
      <p>The dishes, the restaurants and Teta are for people with a Foodies account. It is free.</p>
      <button class="btn btn-primary" type="button">Sign in or create an account</button>
    </div>`;
  prompt.querySelector('button').addEventListener('click', () => openSignIn());
  parts[0].before(prompt);
  parts.forEach((part) => { part.hidden = true; });
  return false;
}

// a request answered 401 while the page was open (the login expired, or ended on another device)
document.addEventListener('foodies:signin-needed', async () => {
  if (dialog?.open) return;
  if (await openSignIn('Your login has ended. Sign in again to continue.')) location.reload();
});

// saves the new user, redraws the nav and tells the page (it listens to 'foodies:user')
function setUser(user) {
  userPromise = Promise.resolve(user);
  renderAccount(user);
  document.dispatchEvent(new CustomEvent('foodies:user', { detail: user }));
}

function renderAccount(user) {
  const box = document.getElementById('account');
  if (!box) return;
  // admins also get a link to the dashboard (the API checks the role again, this link only shows the way)
  const admin = user?.role === 'admin'
    ? `<a class="icon-btn" href="admin.html" title="Admin: dashboard and catalog" aria-label="Admin: dashboard and catalog">${icon('chart', 'icon icon-sm')}</a>`
    : '';
  box.innerHTML = user
    ? `${admin}<a class="btn btn-ghost btn-sm" href="favorites.html" title="My favorites">${icon('heart', 'icon icon-sm')}${esc(user.name.split(' ')[0])}</a>
       <button class="btn btn-cream btn-sm" type="button" data-signout>Sign out</button>`
    : '<button class="btn btn-cream btn-sm" type="button" data-signin>Sign in</button>';
}

async function initAccount() {
  const box = document.getElementById('account');
  if (!box) return;

  box.addEventListener('click', async (e) => {
    if (e.target.closest('[data-signin]')) openSignIn();
    if (e.target.closest('[data-signout]')) {
      try {
        await logout();
      } catch {
        // the cookie was already gone: we are logged out anyway
      }
      setUser(null);
      toast('You are signed out. See you soon!', 'info');
    }
  });

  renderAccount(await getUser());
}

// Google's multicolour "G", as Google's branding rules ask for on "Continue with Google" buttons.
// drawn inline (no image file to download), aria-hidden because the button text already says Google
const GOOGLE_LOGO = `<svg class="google-g" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;

let dialog;
let resolveDialog; // resolves the promise returned by openSignIn() when the dialog closes
let dialogUser = null;

// opens the sign-in dialog; the promise gives the user once logged in, or null if it was closed.
// note: an optional sentence saying why we ask (e.g. "Sign in to save favorites")
export function openSignIn(note = '') {
  dialog ??= buildDialog();
  dialogUser = null;
  setMode('login');
  dialog.querySelector('[data-note]').textContent = note;
  dialog.querySelector('[data-note]').hidden = !note;
  dialog.showModal();
  dialog.querySelector('input[name="email"]').focus();
  return new Promise((resolve) => { resolveDialog = resolve; });
}

function buildDialog() {
  const el = document.createElement('dialog');
  el.className = 'modal';
  el.setAttribute('aria-labelledby', 'authTitle');
  el.innerHTML = `
    <form class="modal-card" novalidate>
      <button class="icon-btn modal-x" type="button" data-close aria-label="Close">${icon('close')}</button>
      <p class="eyebrow">Your Foodies account</p>
      <h2 id="authTitle">Welcome back.</h2>
      <p class="modal-note" data-note hidden></p>
      <div class="seg auth-tabs" role="group" aria-label="Sign in or create an account">
        <button type="button" data-mode="login">Sign in</button>
        <button type="button" data-mode="register">Create account</button>
      </div>
      <label class="input-field">
        <span>Name</span>
        <input name="name" autocomplete="name" maxlength="100">
      </label>
      <label class="input-field">
        <span>Email</span>
        <input name="email" type="email" autocomplete="email" maxlength="255">
      </label>
      <label class="input-field">
        <span>The 6-digit code</span>
        <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6">
      </label>
      <label class="input-field">
        <span data-password-label>Password</span>
        <input name="password" type="password" maxlength="72">
      </label>
      <p class="form-error" role="alert" hidden></p>
      <button class="btn btn-primary" type="submit" data-submit>Sign in</button>
      <button class="btn btn-ghost" type="button" data-resend hidden>Send a new code</button>
      <button class="link-btn" type="button" data-forgot hidden>Forgot your password?</button>
      <a class="btn btn-ghost btn-google" href="/api/auth/google" data-google hidden>${GOOGLE_LOGO}Continue with Google</a>
    </form>`;
  document.body.append(el);

  el.querySelector('[data-close]').addEventListener('click', () => el.close());
  // a click on the dark backdrop (outside the card) closes it too
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  el.addEventListener('close', () => resolveDialog?.(dialogUser));
  el.querySelector('.auth-tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('[data-mode]');
    if (!tab) return;
    if (MODES[mode].code || mode === 'forgot') el.querySelector('[data-note]').hidden = true; // e.g. going back to correct the email
    setMode(tab.dataset.mode);
  });
  el.querySelector('form').addEventListener('submit', submitAuth);

  el.querySelector('[data-resend]').addEventListener('click', sendNewCode);
  el.querySelector('[data-forgot]').addEventListener('click', () => {
    setMode('forgot');
    showNote('Type the email of your account: we will send you a code to choose a new password.');
    el.querySelector('[name="email"]').focus();
  });

  // only show the Google button when the server has it set up
  googleAvailable().then((ok) => { hasGoogle = ok; el.querySelector('[data-google]').hidden = !MODES[mode].google || !ok; });
  emailAvailable().then((ok) => { hasEmail = ok; el.querySelector('[data-forgot]').hidden = mode !== 'login' || !ok; });
  return el;
}

// what the window shows for each step. fields = the inputs you can see; code = waiting for the code sent by email
const MODES = {
  login: { fields: ['email', 'password'], title: 'Welcome back.', button: 'Sign in', google: true },
  register: { fields: ['name', 'email', 'password'], title: 'Pull up a chair.', button: 'Create my account', google: true },
  verify: { fields: ['code'], title: 'Check your email.', button: 'Confirm my email', code: true },
  forgot: { fields: ['email'], title: 'It happens.', button: 'Send me a code' },
  reset: { fields: ['code', 'password'], title: 'Check your email.', button: 'Save my new password', code: true },
};
let mode = 'login';
let hasGoogle = false;
let hasEmail = false;
let pendingId = null; // the id of the sign-up or the password change waiting for its code

function setMode(next) {
  mode = next;
  const step = MODES[mode];
  dialog.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  ['name', 'email', 'code', 'password'].forEach((name) => {
    dialog.querySelector(`[name="${name}"]`).closest('label').hidden = !step.fields.includes(name);
  });
  dialog.querySelector('[data-resend]').hidden = !step.code;
  dialog.querySelector('[data-google]').hidden = !step.google || !hasGoogle;
  dialog.querySelector('[data-forgot]').hidden = mode !== 'login' || !hasEmail;
  dialog.querySelector('#authTitle').textContent = step.title;
  dialog.querySelector('[data-submit]').textContent = step.button;
  dialog.querySelector('[data-password-label]').textContent = mode === 'reset' ? 'Your new password' : 'Password';
  dialog.querySelector('input[name="password"]').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  showError('');
}

function showError(message) {
  const box = dialog.querySelector('.form-error');
  box.textContent = message;
  box.hidden = !message;
}

function showNote(text) {
  const note = dialog.querySelector('[data-note]');
  note.textContent = text;
  note.hidden = false;
}

// the server sent a code: show the field for it.
// answer = { signup } (the account exists only after the code) or { reset } (a forgotten password)
function askCode(answer, email) {
  pendingId = answer.signup || answer.reset;
  setMode(answer.signup ? 'verify' : 'reset');
  if (answer.reset) dialog.querySelector('[name="password"]').value = '';
  showNote(answer.signup
    ? `We sent a code to ${email}. It works for 15 minutes. Nothing? Look in the spam folder.`
    : `If ${email} has an account, a code is on its way. It works for 15 minutes. Nothing? Look in the spam folder.`);
  const input = dialog.querySelector('[name="code"]');
  input.value = '';
  input.focus();
}

// asks again with what is still typed in the form
async function sendNewCode(e) {
  const fields = dialog.querySelector('form').elements;
  e.target.disabled = true;
  try {
    const email = fields.email.value.trim();
    askCode(mode === 'reset'
      ? await forgotPassword(email)
      : await register(fields.name.value.trim(), email, fields.password.value), email);
    toast('A new code is on its way.', 'info');
  } catch (err) {
    showError(err.message);
  } finally {
    e.target.disabled = false;
  }
}

async function submitAuth(e) {
  e.preventDefault();
  const form = e.target;
  // form.elements (not form.name: that is the form's own name attribute)
  const fields = form.elements;
  const name = fields.name.value.trim();
  const email = fields.email.value.trim();
  const password = fields.password.value;

  // quick checks here; the server checks everything again
  const code = fields.code.value.replace(/\s/g, '');
  if (MODES[mode].code && !/^\d{6}$/.test(code)) return showError('Type the 6 digits from the email.');
  if (mode === 'register' && !name) return showError('Tell us your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showError('That email does not look right.');
  if (['register', 'reset'].includes(mode) && password.length < 8) return showError('Use at least 8 characters for the password.');
  if (mode !== 'forgot' && !password) return showError('Type your password.');

  const button = form.querySelector('[data-submit]');
  button.disabled = true;
  try {
    const isNew = mode === 'register' || mode === 'verify';
    const user = await {
      login: () => login(email, password),
      register: () => register(name, email, password),
      verify: () => verifyCode(pendingId, code),
      forgot: () => forgotPassword(email),
      reset: () => resetPassword(pendingId, code, password),
    }[mode]();
    if (user.signup || user.reset) return askCode(user, email); // not logged in yet: a code comes first
    dialogUser = user;
    form.reset();
    dialog.close();
    setUser(user);
    toast(isNew ? `Welcome to Foodies, ${user.name}!` : `Welcome back, ${user.name}!`, 'info');
  } catch (err) {
    showError(err.message);
  } finally {
    button.disabled = false;
  }
}

// ---------- toasts ----------

let toastHost;

// Edit / Delete buttons under the title of a dish or restaurant page, for admins only.
// options: { kind: 'dish' | 'restaurant', id, name, warning, remove: (id) => Promise, back: 'dishes.html' }
// called again after signing in or out, so it removes the old bar first
export async function showAdminBar(heading, { kind, id, name, warning, remove, back }) {
  document.querySelector('.admin-bar')?.remove();
  const user = await getUser();
  if (user?.role !== 'admin' || !heading) return; // the server refuses non-admins anyway

  heading.insertAdjacentHTML('afterend', `
    <div class="admin-bar">
      <span class="pill pill-gold">Admin</span>
      <a class="btn btn-ghost btn-sm" href="admin.html#${kind}-${id}">Edit</a>
      <button class="btn btn-ghost btn-sm btn-danger" type="button" data-admin-delete>Delete</button>
    </div>`);
  document.querySelector('[data-admin-delete]').addEventListener('click', async () => {
    if (!confirm(`Delete ${name}? ${warning} It cannot be undone.`)) return;
    try {
      await remove(id);
      location.href = back;
    } catch (err) {
      toast(err.message);
    }
  });
}

export function toast(message, type = 'error') {
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.className = 'toast-host';
    document.body.append(toastHost);
  }

  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(type === 'error' ? 'alert' : 'info')}<span></span><button class="toast-x" type="button" aria-label="Dismiss">${icon('close', 'icon icon-sm')}</button>`;
  el.querySelector('span').textContent = message;

  const remove = () => el.remove();
  el.querySelector('.toast-x').addEventListener('click', remove);
  setTimeout(remove, 6000);
  toastHost.append(el);
}

// ---------- scroll reveal ----------
// .reveal elements fade and slide up when they enter the screen, 60ms apart

let observer;

export function reveal(root = document) {
  const items = root.querySelectorAll('.reveal:not(.in)');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }

  observer ??= new IntersectionObserver((entries) => {
    entries.filter((e) => e.isIntersecting).forEach((entry, i) => {
      entry.target.style.setProperty('--d', `${i * 60}ms`);
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -40px 0px', threshold: 0.08 });

  items.forEach((el) => observer.observe(el));
}

// adds .in to an element once, when it enters the screen (used for the tradition dots)
export function onEnter(el, callback, threshold = 0.2) {
  if (reduceMotion || !('IntersectionObserver' in window)) {
    callback();
    return;
  }
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      callback();
      io.disconnect();
    }
  }, { threshold });
  io.observe(el);
}
