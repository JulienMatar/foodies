// Admin: manage the catalog from the website (restaurants, dishes and menus).
// Every button calls the admin API that already exists (POST / PUT / DELETE /api/dishes, /api/restaurants...).
// The server checks the admin role again on every request: this page only shows the way.

import * as api from './api.js';
import { toast, esc } from './ui.js';

const STYLES = ['heritage', 'authentic', 'fusion', 'modern'];
const WEATHERS = ['any', 'hot', 'cold'];
const MEATS = ['none', 'lamb', 'beef', 'chicken', 'fish'];
const ALLERGENS = ['gluten', 'dairy', 'nuts', 'sesame', 'fish', 'eggs'];

let box;               // the <section id="catalog">
let regions = [];
let categories = [];
let dishes = [];
let restaurants = [];

// ---------- small helpers ----------

const options = (list, selected, label = (x) => x) => list
  .map((x) => `<option value="${esc(x.value ?? x)}"${String(x.value ?? x) === String(selected) ? ' selected' : ''}>${esc(label(x))}</option>`)
  .join('');

const field = (label, input) => `<label class="input-field">${esc(label)}${input}</label>`;
const check = (name, label, on) => `<label class="tick"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${esc(label)}</label>`;

// the form panel opens above the tables; showError() writes the API's message inside it
function openPanel(html) {
  const panel = box.querySelector('#catalogPanel');
  panel.innerHTML = html;
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closePanel() {
  const panel = box.querySelector('#catalogPanel');
  panel.hidden = true;
  panel.innerHTML = '';
  history.replaceState(null, '', 'admin.html');
}
function showError(form, message) {
  const p = form.querySelector('.form-error');
  p.textContent = message;
  p.hidden = false;
}

// ---------- tables ----------

async function loadData() {
  [regions, categories, dishes, restaurants] = await Promise.all([
    api.getFresh('/regions'), api.getFresh('/categories'), api.getFresh('/dishes'), api.getFresh('/restaurants'),
  ]);
  dishes.sort((a, b) => a.name_en.localeCompare(b.name_en));
}

function renderTables() {
  box.querySelector('#restTable').innerHTML = `
    <thead><tr><th>Restaurant</th><th>Region</th><th>Style</th><th>Price</th><th></th></tr></thead>
    <tbody>${restaurants.map((r) => `
      <tr>
        <td><a href="restaurant.html?id=${r.id}">${esc(r.name)}</a></td>
        <td>${esc(r.region)}</td>
        <td>${esc(r.style)}</td>
        <td>${'$'.repeat(r.price_level)}</td>
        <td><div class="row-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-edit-restaurant="${r.id}">Edit</button>
          <button class="btn btn-ghost btn-sm" type="button" data-menu="${r.id}">Menu</button>
          <button class="btn btn-ghost btn-sm btn-danger" type="button" data-delete-restaurant="${r.id}">Delete</button>
          </div></td>
      </tr>`).join('')}
    </tbody>`;

  box.querySelector('#dishTable').innerHTML = `
    <thead><tr><th>Dish</th><th>Category</th><th>Vegetarian</th><th></th></tr></thead>
    <tbody>${dishes.map((d) => `
      <tr>
        <td><a href="dish.html?id=${d.id}">${esc(d.name_en)}</a></td>
        <td>${esc(d.category)}</td>
        <td>${d.is_vegan ? 'Vegan' : d.is_vegetarian ? 'Yes' : 'No'}</td>
        <td><div class="row-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-edit-dish="${d.id}">Edit</button>
          <button class="btn btn-ghost btn-sm btn-danger" type="button" data-delete-dish="${d.id}">Delete</button>
          </div></td>
      </tr>`).join('')}
    </tbody>`;
}

async function refresh(message) {
  if (message) toast(message, 'info');
  await loadData();
  renderTables();
}

// ---------- restaurant form ----------

function restaurantForm(r = {}) {
  const editing = Boolean(r.id);
  openPanel(`
    <form class="review-form catalog-form" data-form="restaurant" data-id="${r.id ?? ''}" novalidate>
      <h3>${editing ? `Edit ${esc(r.name)}` : 'Add a restaurant'}</h3>
      <div class="form-grid">
        ${field('Name', `<input name="name" required maxlength="100" value="${esc(r.name ?? '')}">`)}
        ${field('Region', `<select name="region_id">${options(regions.map((g) => ({ value: g.id, name: g.name })), r.region_id, (g) => g.name)}</select>`)}
        ${field('Address', `<input name="address" maxlength="200" value="${esc(r.address ?? '')}">`)}
        ${field('Phone', `<input name="phone" maxlength="30" value="${esc(r.phone ?? '')}">`)}
        ${field('Latitude (empty if unknown)', `<input name="lat" type="number" step="any" value="${r.lat ?? ''}">`)}
        ${field('Longitude (empty if unknown)', `<input name="lng" type="number" step="any" value="${r.lng ?? ''}">`)}
        ${field('Price level', `<select name="price_level">${options([1, 2, 3, 4].map((n) => ({ value: n, name: '$'.repeat(n) })), r.price_level ?? 2, (p) => p.name)}</select>`)}
        ${field('Style', `<select name="style">${options(STYLES, r.style ?? 'authentic')}</select>`)}
      </div>
      <p class="form-error" role="alert" hidden></p>
      <div class="actions">
        <button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Add restaurant'}</button>
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
      </div>
    </form>`);
}

// the form values, converted to what the API accepts (numbers as numbers, empty lat/lng as null)
function readRestaurant(form) {
  const v = (name) => form.elements[name].value.trim();
  const num = (name) => (v(name) === '' ? null : Number(v(name)));
  return {
    name: v('name'),
    region_id: Number(v('region_id')),
    address: v('address'),
    phone: v('phone'),
    lat: num('lat'),
    lng: num('lng'),
    price_level: Number(v('price_level')),
    style: v('style'),
  };
}

// ---------- dish form ----------

function dishForm(d = {}) {
  const editing = Boolean(d.id);
  const allergens = d.allergens || [];
  openPanel(`
    <form class="review-form catalog-form" data-form="dish" data-id="${d.id ?? ''}" novalidate>
      <h3>${editing ? `Edit ${esc(d.name_en)}` : 'Add a dish'}</h3>
      <div class="form-grid">
        ${field('Name (English)', `<input name="name_en" required maxlength="100" value="${esc(d.name_en ?? '')}">`)}
        ${field('Name (Arabic)', `<input name="name_ar" maxlength="100" dir="rtl" value="${esc(d.name_ar ?? '')}">`)}
        ${field('Category', `<select name="category_id">${options(categories.map((c) => ({ value: c.id, name: c.name })), d.category_id, (c) => c.name)}</select>`)}
        ${field('Best weather', `<select name="weather">${options(WEATHERS, d.weather ?? 'any')}</select>`)}
        ${field('Meat or fish', `<select name="meat">${options(MEATS, d.meat ?? 'none')}</select>`)}
        ${field('Photo name (slug, optional)', `<input name="slug" maxlength="40" placeholder="e.g. kibbeh-nayeh" value="${esc(d.slug ?? '')}">`)}
      </div>
      ${field('Description', `<textarea name="description" rows="2">${esc(d.description ?? '')}</textarea>`)}
      ${field('Ingredients (separated by commas)', `<input name="ingredients" value="${esc((d.ingredients || []).join(', '))}">`)}
      <fieldset class="ticks">
        <legend>Diet</legend>
        ${check('is_vegetarian', 'Vegetarian', d.is_vegetarian)}
        ${check('is_vegan', 'Vegan', d.is_vegan)}
        ${check('is_gluten_free', 'Gluten-free', d.is_gluten_free)}
        ${check('served_raw', 'Served raw', d.served_raw)}
        ${check('first_timer', 'Great first try', d.first_timer)}
      </fieldset>
      <fieldset class="ticks">
        <legend>Allergens</legend>
        ${ALLERGENS.map((a) => check(`allergen-${a}`, a, allergens.includes(a))).join('')}
      </fieldset>
      ${field('Good to know (optional)', `<textarea name="good_to_know" rows="2">${esc(d.good_to_know ?? '')}</textarea>`)}
      <p class="form-error" role="alert" hidden></p>
      <div class="actions">
        <button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Add dish'}</button>
        <button class="btn btn-ghost" type="button" data-cancel>Cancel</button>
      </div>
    </form>`);
}

// PUT replaces the whole dish: every field is sent, converted to numbers, booleans and lists
function readDish(form) {
  const v = (name) => form.elements[name].value.trim();
  const on = (name) => form.elements[name].checked;
  return {
    name_en: v('name_en'),
    name_ar: v('name_ar'),
    description: v('description'),
    category_id: Number(v('category_id')),
    weather: v('weather'),
    meat: v('meat'),
    slug: v('slug') || null,
    ingredients: v('ingredients').split(',').map((x) => x.trim()).filter(Boolean),
    is_vegetarian: on('is_vegetarian'),
    is_vegan: on('is_vegan'),
    is_gluten_free: on('is_gluten_free'),
    served_raw: on('served_raw'),
    first_timer: on('first_timer'),
    allergens: ALLERGENS.filter((a) => on(`allergen-${a}`)),
    good_to_know: v('good_to_know') || null,
  };
}

// ---------- menu manager ----------

async function menuManager(restaurantId) {
  const r = await api.getFresh(`/restaurants/${restaurantId}`);
  const onMenu = new Set(r.menu.map((m) => m.dish_id));
  const others = dishes.filter((d) => !onMenu.has(d.id));
  openPanel(`
    <div class="review-form catalog-form" data-menu-of="${r.id}">
      <h3>Menu of ${esc(r.name)}</h3>
      ${r.menu.length ? `
      <div class="table-scroll"><table class="log-table catalog-table">
        <thead><tr><th>Dish</th><th>Price (USD)</th><th>Available</th><th></th></tr></thead>
        <tbody>${r.menu.map((m) => `
          <tr data-dish="${m.dish_id}">
            <td>${esc(m.name_en)}</td>
            <td><input class="price-input" type="number" min="0" step="0.01" value="${m.price_usd}" aria-label="Price of ${esc(m.name_en)}"></td>
            <td><input type="checkbox" ${m.available ? 'checked' : ''} aria-label="${esc(m.name_en)} available"></td>
            <td><div class="row-actions">
              <button class="btn btn-ghost btn-sm" type="button" data-save-item>Save</button>
              <button class="btn btn-ghost btn-sm btn-danger" type="button" data-remove-item>Remove</button>
          </div></td>
          </tr>`).join('')}
        </tbody>
      </table></div>` : '<p class="chat-note">Nothing on the menu yet.</p>'}
      ${others.length ? `
      <form class="menu-add" data-add-item>
        <select name="dish_id" aria-label="Dish to add">${options(others.map((d) => ({ value: d.id, name: d.name_en })), '', (d) => d.name)}</select>
        <input class="price-input" name="price_usd" type="number" min="0" step="0.01" placeholder="Price $" required aria-label="Price in USD">
        <label class="tick"><input type="checkbox" name="available" checked> Available</label>
        <button class="btn btn-primary btn-sm" type="submit">Add to menu</button>
      </form>` : ''}
      <p class="form-error" role="alert" hidden></p>
      <div class="actions"><button class="btn btn-ghost" type="button" data-cancel>Close</button></div>
    </div>`);
}

// ---------- clicks and submits (one listener each, data-* attributes like the rest of the site) ----------

function onClick(e) {
  const t = (sel) => e.target.closest(sel);
  const find = (list, id) => list.find((x) => x.id === Number(id));
  let el;

  if (t('[data-add="restaurant"]')) return restaurantForm();
  if (t('[data-add="dish"]')) return dishForm();
  if (t('[data-cancel]')) return closePanel();
  if ((el = t('[data-edit-restaurant]'))) return api.getFresh(`/restaurants/${el.dataset.editRestaurant}`).then(restaurantForm).catch((err) => toast(err.message));
  if ((el = t('[data-edit-dish]'))) return api.getFresh(`/dishes/${el.dataset.editDish}`).then(dishForm).catch((err) => toast(err.message));
  if ((el = t('[data-menu]'))) return menuManager(el.dataset.menu).catch((err) => toast(err.message));

  if ((el = t('[data-delete-restaurant]'))) {
    const r = find(restaurants, el.dataset.deleteRestaurant);
    if (!confirm(`Delete ${r.name}? This also deletes its reviews and menu. It cannot be undone.`)) return;
    return api.deleteRestaurant(r.id).then(() => { closePanel(); return refresh(`${r.name} was deleted`); }).catch((err) => toast(err.message));
  }
  if ((el = t('[data-delete-dish]'))) {
    const d = find(dishes, el.dataset.deleteDish);
    if (!confirm(`Delete ${d.name_en}? This also removes it from every menu and from people's favorites. It cannot be undone.`)) return;
    return api.deleteDish(d.id).then(() => { closePanel(); return refresh(`${d.name_en} was deleted`); }).catch((err) => toast(err.message));
  }

  // menu rows: save the price / availability, or take the dish off the menu
  const row = t('tr[data-dish]');
  const manager = t('[data-menu-of]');
  if (row && manager && (t('[data-save-item]') || t('[data-remove-item]'))) {
    const restaurantId = manager.dataset.menuOf;
    const dishId = row.dataset.dish;
    const name = row.cells[0].textContent;
    const job = t('[data-save-item]')
      ? api.updateMenuItem(restaurantId, dishId, {
        price_usd: Number(row.querySelector('input[type=number]').value),
        available: row.querySelector('input[type=checkbox]').checked,
      }).then(() => toast(`${name}: saved`, 'info'))
      : api.removeMenuItem(restaurantId, dishId).then(() => menuManager(restaurantId)).then(() => toast(`${name} was taken off the menu`, 'info'));
    job.catch((err) => showError(manager, err.message));
  }
}

async function onSubmit(e) {
  const form = e.target;
  e.preventDefault();
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  try {
    if (form.dataset.form === 'restaurant') {
      const data = readRestaurant(form);
      if ((data.lat === null) !== (data.lng === null)) throw new Error('Fill in latitude and longitude together, or leave both empty');
      const id = form.dataset.id;
      const saved = id ? await api.updateRestaurant(id, data) : await api.createRestaurant(data);
      closePanel();
      await refresh(id ? `${saved.name} was saved` : `${saved.name} was added. Open "Menu" to add its dishes`);
    } else if (form.dataset.form === 'dish') {
      const data = readDish(form);
      const id = form.dataset.id;
      const saved = id ? await api.updateDish(id, data) : await api.createDish(data);
      closePanel();
      await refresh(id ? `${saved.name_en} was saved` : `${saved.name_en} was added`);
    } else if (form.hasAttribute('data-add-item')) {
      const manager = form.closest('[data-menu-of]');
      await api.addMenuItem(manager.dataset.menuOf, {
        dish_id: Number(form.elements.dish_id.value),
        price_usd: Number(form.elements.price_usd.value),
        available: form.elements.available.checked,
      });
      await menuManager(manager.dataset.menuOf);
      toast('Added to the menu', 'info');
    }
  } catch (err) {
    showError(form.closest('[data-menu-of]') || form, err.message); // the API's own message, e.g. "price_usd must be a number"
  } finally {
    button.disabled = false;
  }
}

// admin.html#restaurant-3 or #dish-5 (from the Edit buttons on the public pages) opens that form at once
function openFromHash() {
  const [, kind, id] = location.hash.match(/^#(restaurant|dish)-(\d+)$/) || [];
  if (kind === 'restaurant') api.getFresh(`/restaurants/${id}`).then(restaurantForm).catch((err) => toast(err.message));
  if (kind === 'dish') api.getFresh(`/dishes/${id}`).then(dishForm).catch((err) => toast(err.message));
}

// draws the section and its listeners once; later calls only refresh the data
export async function initCatalog() {
  box = document.getElementById('catalog');
  if (!box.dataset.ready) {
    box.innerHTML = `
      <div class="section-head">
        <div>
          <p class="eyebrow">Manage the catalog</p>
          <h2 id="catalogTitle">Restaurants, dishes and menus</h2>
          <p class="sub">Add, edit or delete. Changes are live on the site at once.</p>
        </div>
      </div>
      <div id="catalogPanel" hidden></div>
      <div class="catalog-head"><h3>Restaurants</h3><button class="btn btn-primary btn-sm" type="button" data-add="restaurant">Add restaurant</button></div>
      <div class="table-scroll"><table class="log-table catalog-table" id="restTable"></table></div>
      <div class="catalog-head"><h3>Dishes</h3><button class="btn btn-primary btn-sm" type="button" data-add="dish">Add dish</button></div>
      <div class="table-scroll"><table class="log-table catalog-table" id="dishTable"></table></div>`;
    box.addEventListener('click', onClick);
    box.addEventListener('submit', onSubmit);
    box.dataset.ready = 'yes';
  }
  box.hidden = false;
  await refresh();
  openFromHash();
}

export function hideCatalog() {
  const el = document.getElementById('catalog');
  if (el) el.hidden = true;
}
