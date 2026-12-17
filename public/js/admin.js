/* Owner dashboard. Talks to /api/admin/* (protected by the login cookie). v20241216-8 */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { new: 'New', confirmed: 'Confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const BADGE = { new: 'bg-amber-100 text-amber-900', confirmed: 'bg-sky-100 text-sky-900', shipped: 'bg-violet-100 text-violet-900', delivered: 'bg-emerald-100 text-emerald-900', cancelled: 'bg-stone-200 text-stone-700' };
const TABS = [['overview', 'Overview'], ['orders', 'Orders'], ['products', 'Products'], ['categories', 'Categories'], ['wilayas', 'Delivery prices'], ['feedback', 'Customer photos']];
let D = null, tab = 'overview', orderFilter = 'all';

async function api(method, url, body) {
  const r = await fetch('/api/admin' + url, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && url !== '/login') { showLogin(); throw new Error('Please log in'); }
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.id); toast.id = setTimeout(() => (t.hidden = true), 2600); }
const run = async (fn, ok) => { try { await fn(); if (ok) toast(ok); } catch (e) { toast(e.message); } };

function showLogin() { $('#app').hidden = true; $('#login').hidden = false; $('#pw').focus(); }

async function boot() {
  try { D = await api('GET', '/data'); } catch (e) { return; }
  $('#login').hidden = true; $('#app').hidden = false; render();
}

// This script sits after the login form in admin.html, so the elements exist
// already; the readyState check only guards a future async/defer move.
// login (also what Enter in the password field triggers)
function attachFormHandler() {
  const form = document.getElementById('lf');
  if (!form) return;
  form.addEventListener('submit', (e) => {
    e.preventDefault(); // stay on the page; native fallback is a real POST to /api/admin/login
    const lerr = document.getElementById('lerr');
    run(async () => {
      lerr.textContent = '';
      try {
        await api('POST', '/login', { password: document.getElementById('pw').value });
      } catch (err) {
        lerr.textContent = err.message;
        throw err;
      }
      document.getElementById('pw').value = '';
      await boot();
    });
  });
  // native (no-JS) form POST gone wrong lands back here with ?error=1
  if (new URLSearchParams(location.search).get('error') === '1') {
    document.getElementById('lerr').textContent = 'Wrong password';
    history.replaceState(null, '', location.pathname);
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attachFormHandler);
else attachFormHandler();

const cat = (id) => D.categories.find((c) => c.id === id);
const money = (n) => (n == null ? '-' : n.toLocaleString('en-US') + ' DA');
const when = (iso) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const photo = (src, cls = '') => (src ? `<img src="${esc(src)}" alt="" class="${cls} object-cover">` : `<div class="${cls} grid place-items-center bg-beige text-xs text-caramel">No photo</div>`);

function render() {
  const fresh = D.orders.filter((o) => o.status === 'new').length;
  $('#tabs').innerHTML = TABS.map(([k, n]) => `<button data-tab="${k}" class="flex shrink-0 cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm ${k === tab ? 'bg-white/15 text-white' : 'hover:bg-white/10'}">${n}${k === 'orders' && fresh ? `<span class="rounded-full bg-amber-400 px-2 text-xs text-ink">${fresh}</span>` : ''}</button>`).join('');
  document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(); }));
  $('#title').textContent = TABS.find((t) => t[0] === tab)[1];
  $('#actions').innerHTML = '';
  ({ overview, orders, products, categories, wilayas, feedback })[tab]();
  const hbtn = $('#hchange'); if (hbtn) hbtn.onclick = () => heroForm();
}

function overview() {
  const heroP = D.products.find((p) => p.hero && p.visible);
  const live = D.orders.filter((o) => o.status !== 'cancelled');
  const sum = live.reduce((s, o) => s + (o.price || 0), 0);
  const week = D.orders.filter((o) => Date.now() - new Date(o.createdAt) < 7 * 864e5).length;
  const card = (label, value, note = '') => `<div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-sand/50"><div class="text-sm text-caramel">${label}</div><div class="mt-1 font-display text-4xl font-semibold">${value}</div><div class="text-xs text-caramel">${note}</div></div>`;
  const by = {}; live.forEach((o) => (by[o.wilaya] = (by[o.wilaya] || 0) + 1));
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = top[0] ? top[0][1] : 1;
  $('#view').innerHTML = `<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
    ${card('New orders', D.orders.filter((o) => o.status === 'new').length, 'waiting for your call')}
    ${card('Orders this week', week, 'last 7 days')}
    ${card('Sales value', money(sum), 'excluding cancelled, priced pieces only')}
    ${card('Pieces on the shop', D.products.filter((p) => p.visible).length, `${D.products.length} in total`)}</div>
  <div class="mt-6 grid gap-6 lg:grid-cols-3">
    <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-sand/50"><h2 class="mb-4 font-display text-2xl font-semibold">Latest orders</h2>
      ${D.orders.slice(0, 5).map((o) => `<div class="flex items-center gap-3 border-t border-beige py-3 first:border-0">${photo(o.image, 'size-11 rounded-lg')}<div class="min-w-0 flex-1"><div class="truncate text-sm font-medium">#${o.number} ${esc(o.name)}</div><div class="truncate text-xs text-caramel">${esc(o.productName)} · ${esc(o.wilaya)}</div></div><span class="rounded-full px-2.5 py-0.5 text-xs ${BADGE[o.status]}">${STATUS[o.status]}</span></div>`).join('') || '<p class="text-sm text-caramel">No orders yet. They appear here as soon as a customer orders.</p>'}</div>
    <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-sand/50"><h2 class="mb-4 font-display text-2xl font-semibold">Hero picture</h2>
      ${(D.heroImage || heroP?.image) ? photo(D.heroImage || heroP.image, 'aspect-[3/3.6] w-full') + `<p class="mt-3 text-sm">${esc(D.heroImage ? 'Uploaded photo' : heroP.en)}</p>` : '<p class="text-sm text-caramel">No hero yet. Use "Change photo" or tick "Use as the hero picture" on a piece.</p>'}
      <div class="mt-3"><button id="hchange" class="dbtn dbtn-line w-full">Change photo</button></div></div>
    <div class="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-sand/50"><h2 class="mb-4 font-display text-2xl font-semibold">Top wilayas</h2>
      ${top.map(([w, n]) => `<div class="mb-3"><div class="mb-1 flex justify-between text-sm"><span>${esc(w)}</span><span>${n}</span></div><div class="h-2 rounded-full bg-beige"><div class="h-2 rounded-full bg-brown" style="width:${(n / max) * 100}%"></div></div></div>`).join('') || '<p class="text-sm text-caramel">Not enough orders yet.</p>'}</div></div>`;
}

function orders() {
  const list = D.orders.filter((o) => orderFilter === 'all' || o.status === orderFilter);
  $('#view').innerHTML = `<div class="mb-4 flex flex-wrap gap-2">${[['all', 'All'], ...Object.entries(STATUS)].map(([k, n]) => `<button data-of="${k}" class="cursor-pointer rounded-full px-4 py-1.5 text-sm ${k === orderFilter ? 'bg-brown text-cream' : 'bg-white ring-1 ring-sand hover:bg-beige'}">${n}</button>`).join('')}</div>
  <div class="space-y-3">${list.map((o) => `<article data-oid="${o.id}" class="cursor-pointer flex flex-col gap-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-sand/50 sm:flex-row sm:items-center">
    ${photo(o.image, 'size-20 shrink-0 rounded-xl')}
    <div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-2"><b>#${o.number}</b><span class="font-medium">${esc(o.name)}</span><span class="text-xs text-caramel">${when(o.createdAt)}</span></div>
      <div class="text-sm">${esc(o.productName)}${o.size ? ' · ' + esc(o.size) : ''}${o.quantity ? ' · ' + o.quantity + '×' : ''}${o.price ? ' · ' + money(o.price) : ''}${o.deliveryPrice ? ' · del. ' + money(o.deliveryPrice) : ''}${o.total ? ' · total ' + money(o.total) : ''}</div>
      <div class="text-sm text-caramel">${esc(o.wilaya)}${o.commune ? ', ' + esc(o.commune) : ''} · <a class="font-medium text-brown underline" href="tel:${esc(o.phone)}">${esc(o.phone)}</a></div></div>
    <div class="flex items-center gap-2"><select data-os="${o.id}" class="dfield w-auto">${Object.entries(STATUS).map(([k, n]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${n}</option>`).join('')}</select>
      <button data-od="${o.id}" class="dbtn dbtn-red" aria-label="Delete order ${o.number}">Delete</button></div></article>`).join('') || '<p class="rounded-2xl bg-white p-8 text-center text-caramel">No orders here.</p>'}</div>`;
  document.querySelectorAll('[data-of]').forEach((b) => (b.onclick = () => { orderFilter = b.dataset.of; render(); }));
  document.querySelectorAll('[data-os]').forEach((s) => (s.onchange = () => run(async () => { const o = await api('PATCH', '/orders/' + s.dataset.os, { status: s.value }); Object.assign(D.orders.find((x) => x.id === o.id), o); render(); }, 'Status saved')));
  document.querySelectorAll('[data-od]').forEach((b) => (b.onclick = () => { if (b.dataset.sure) run(async () => { await api('DELETE', '/orders/' + b.dataset.od); D.orders = D.orders.filter((o) => o.id !== b.dataset.od); render(); }, 'Order deleted'); else { b.dataset.sure = 1; b.textContent = 'Sure?'; setTimeout(render, 3000); } }));
  $$('[data-oid]').forEach((el) => (el.onclick = (e) => { if (e.target.closest('[data-od]') || e.target.closest('[data-os]')) return; openOrder(el.dataset.oid); }));
}

function openOrder(id) {
  const o = D.orders.find((x) => x.id === id);
  if (!o) return;
  $('#omNumber').textContent = `Order #${o.number}`;
  $('#omBody').innerHTML = `
    <div><span class="font-medium">Customer:</span> ${esc(o.name)}</div>
    <div><span class="font-medium">Phone:</span> <a href="tel:${esc(o.phone)}" class="text-brown underline">${esc(o.phone)}</a></div>
    <div><span class="font-medium">Product:</span> ${esc(o.productName)}${o.size ? ` · ${esc(o.size)}` : ''}${o.quantity ? ` · ${o.quantity}×` : ''}</div>
    <div><span class="font-medium">Price:</span> ${money(o.price)} · <span class="font-medium">Delivery:</span> ${money(o.deliveryPrice)} · <span class="font-medium">Total:</span> ${money(o.total)}</div>
    <div><span class="font-medium">Wilaya:</span> ${esc(o.wilaya)}${o.commune ? ` · ${esc(o.commune)}` : ''}</div>
    <div><span class="font-medium">Delivery method:</span> ${esc(o.deliveryMethod || '-')}</div>
    <div><span class="font-medium">Status:</span> <span class="font-medium text-caramel">${STATUS[o.status]}</span></div>
    <div><span class="font-medium">Ordered:</span> ${when(o.createdAt)}</div>
    ${o.image ? `<div class="mt-3"><img src="${esc(o.image)}" alt="" class="rounded-lg w-full aspect-[3/4] object-cover"></div>` : ''}
  `;
  $('#omDelete').onclick = async () => {
    if (!confirm('Delete this order?')) return;
    await api('DELETE', '/orders/' + o.id);
    D.orders = D.orders.filter((x) => x.id !== o.id);
    $('#orderModal').hidden = true;
    render();
    toast('Order deleted');
  };
  $('#orderModal').hidden = false;
}

function products() {
  $('#actions').innerHTML = '<button id="add" class="dbtn">Add a piece</button>';
  $('#add').onclick = () => productForm();
  $('#view').innerHTML = `<div class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">${D.products.map((p) => `<article class="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand/50 ${p.visible ? '' : 'opacity-60'}">
    ${photo(p.image, 'aspect-[3/3.6] w-full')}
    <div class="p-3">    <div class="truncate font-medium">${esc(p.en)}</div><div class="truncate text-xs text-caramel">${esc(cat(p.categoryId)?.en || '')}</div>
    <div class="mt-1 text-sm">${p.price ? money(p.price) : '<span class="text-caramel">No price</span>'}${p.sizes?.length ? ` · sizes: ${p.sizes.map((s) => `${s.name} ${s.stock}`).join(', ')}` : ''}${p.visible ? '' : ' · hidden'}${p.hero ? ' · Hero' : ''}</div>
    <div class="mt-3 flex gap-2"><button data-pe="${p.id}" class="dbtn dbtn-line flex-1">Edit</button><button data-pd="${p.id}" class="dbtn dbtn-red">Delete</button></div></div></article>`).join('') || '<p class="col-span-full rounded-2xl bg-white p-8 text-center text-caramel">No pieces yet. Press "Add a piece".</p>'}</div>`;
  document.querySelectorAll('[data-pe]').forEach((b) => (b.onclick = () => productForm(D.products.find((p) => p.id === b.dataset.pe))));
  document.querySelectorAll('[data-pd]').forEach((b) => (b.onclick = () => { if (b.dataset.sure) run(async () => { await api('DELETE', '/products/' + b.dataset.pd); D.products = D.products.filter((p) => p.id !== b.dataset.pd); render(); }, 'Piece deleted'); else { b.dataset.sure = 1; b.textContent = 'Sure?'; setTimeout(render, 3000); } }));
}

function categories() {
  $('#actions').innerHTML = '<button id="add" class="dbtn">Add a category</button>';
  $('#add').onclick = () => categoryForm();
  $('#view').innerHTML = `<div class="grid grid-cols-2 gap-4 md:grid-cols-4">${D.categories.map((c) => `<article class="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand/50">${photo(c.cover, 'aspect-[3/3.6] w-full')}
    <div class="p-3"><div class="font-medium">${esc(c.en)}</div><div class="text-xs text-caramel">${D.products.filter((p) => p.categoryId === c.id).length} pieces</div>
    <div class="mt-3 flex gap-2"><button data-ce="${c.id}" class="dbtn dbtn-line flex-1">Edit</button><button data-cd="${c.id}" class="dbtn dbtn-red">Delete</button></div></div></article>`).join('')}</div>`;
  document.querySelectorAll('[data-ce]').forEach((b) => (b.onclick = () => categoryForm(cat(b.dataset.ce))));
  document.querySelectorAll('[data-cd]').forEach((b) => (b.onclick = () => run(async () => { await api('DELETE', '/categories/' + b.dataset.cd); D.categories = D.categories.filter((c) => c.id !== b.dataset.cd); render(); }, 'Category deleted')));
}

function wilayas() {
  $('#actions').innerHTML = '<button id="add" class="dbtn">Add a wilaya</button>';
  $('#add').onclick = () => wilayaForm();
  $('#view').innerHTML = `<div class="grid grid-cols-2 gap-4 md:grid-cols-4">${D.wilayas.map((w) => `<article class="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand/50"><div class="p-3"><div class="font-medium">${esc(w.name)}</div><div class="text-xs text-caramel">Home ${money(w.deliveryPrices?.home)} · Office ${money(w.deliveryPrices?.office)}</div>
    <div class="mt-3 flex gap-2"><button data-we="${w.id}" class="dbtn dbtn-line flex-1">Edit</button><button data-wd="${w.id}" class="dbtn dbtn-red">Delete</button></div></div></article>`).join('')}</div>`;
  document.querySelectorAll('[data-we]').forEach((b) => (b.onclick = () => wilayaForm(D.wilayas.find((w) => w.id === b.dataset.we))));
  document.querySelectorAll('[data-wd]').forEach((b) => (b.onclick = () => run(async () => { await api('DELETE', '/wilayas/' + b.dataset.wd); D.wilayas = D.wilayas.filter((w) => w.id !== b.dataset.wd); render(); }, 'Wilaya deleted')));
}

function wilayaForm(w) {
  const dp = w?.deliveryPrices || { home: 0, office: 0 };
  openForm(`<h2 class="font-display text-2xl font-semibold">${w ? 'Edit wilaya' : 'New wilaya'}</h2>${input('wn', 'Wilaya name (English)', w?.name, 'required maxlength=60')}${input('wdh', 'Delivery price (Home) in DA', dp.home, 'type=number min=0 step=1 inputmode=numeric')}${input('wdo', 'Delivery price (Office) in DA', dp.office, 'type=number min=0 step=1 inputmode=numeric')}`,
  async () => {
    const body = { name: $('#wn').value, deliveryPrices: { home: $('#wdh').value, office: $('#wdo').value } };
    if (w) Object.assign(w, await api('PUT', '/wilayas/' + w.id, body)); else D.wilayas.push(await api('POST', '/wilayas', body));
    D.wilayas.sort((a, b) => a.name.localeCompare(b.name));
  });
}

function feedback() {
  $('#actions').innerHTML = '<button id="add" class="dbtn">Add a photo</button>';
  $('#add').onclick = () => feedbackForm();
  $('#view').innerHTML = `<div class="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-5">${D.feedback.map((f) => `<article class="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-sand/50">${photo(f.image, 'aspect-[9/14] w-full')}<div class="p-3"><div class="truncate text-sm">${esc(f.en)}</div><button data-fd="${f.id}" class="dbtn dbtn-red mt-2 w-full">Delete</button></div></article>`).join('') || '<p class="col-span-full rounded-2xl bg-white p-8 text-center text-caramel">No customer photos yet.</p>'}</div>`;
  document.querySelectorAll('[data-fd]').forEach((b) => (b.onclick = () => run(async () => { await api('DELETE', '/feedback/' + b.dataset.fd); D.feedback = D.feedback.filter((f) => f.id !== b.dataset.fd); render(); }, 'Photo deleted')));
}

/* ----- forms in the pop-up window ----- */
let picked = '';
let pickedImgs = [];
const input = (id, label, val = '', extra = '') => `<label class="block text-sm">${label}<input id="${id}" class="dfield mt-1" value="${esc(val)}" ${extra}></label>`;
function photoField(current) {
  picked = '';
  return `<div class="text-sm">Photo<div class="mt-1 flex items-center gap-3">${photo(current, 'size-20 rounded-xl')}<input id="ph" type="file" accept="image/jpeg,image/png,image/webp" class="text-xs"></div></div>`;
}
const thumbHtml = (src, i) => `<span class="relative inline-block"><img src="${esc(src)}" alt="" class="size-14 rounded-lg object-cover"><button type="button" data-rm="${i}" aria-label="Remove photo ${i + 1}" class="absolute -right-1.5 -top-1.5 grid size-5 cursor-pointer place-items-center rounded-full bg-ink text-xs leading-none text-cream">×</button></span>`;
function renderThumbs() { const el = $('#phmPrev'); if (el) el.innerHTML = pickedImgs.map(thumbHtml).join('') || '<span class="text-xs text-caramel">No photos yet</span>'; }
function multiPhotoField(currents) {
  pickedImgs = [...(currents || [])];
  return `<div class="text-sm">Photos <span class="text-xs text-caramel">(select several at once; the first one is the cover shown in the shop grid; tap × to remove)</span><div class="mt-1 flex flex-wrap items-center gap-2"><span id="phmPrev" class="flex flex-wrap gap-2">${pickedImgs.map(thumbHtml).join('') || '<span class="text-xs text-caramel">No photos yet</span>'}</span><input id="phm" type="file" accept="image/jpeg,image/png,image/webp" multiple class="text-xs"></div></div>`;
}
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => reject(new Error('This photo could not be read'));
    img.src = url;
  });
}
function openForm(html, onSave) {
  // errors go inside the dialog: a page toast is hidden under the modal backdrop
  $('#df').innerHTML = html + `<p id="ferr" class="text-sm text-red-700" role="alert"></p><div class="flex justify-end gap-2"><button type="button" id="dc" class="dbtn dbtn-line">Cancel</button><button type="submit" class="dbtn">Save</button></div>`;
  $('#dc').onclick = () => $('#dlg').close();
  const ph = $('#ph');
  if (ph) ph.onchange = async () => { try { picked = ph.files[0] ? await readPhoto(ph.files[0]) : ''; } catch (err) { $('#ferr').textContent = err.message; } };
  const phm = $('#phm');
  if (phm) {
    phm.onchange = async () => {
      try {
        for (const f of Array.from(phm.files)) pickedImgs.push(await readPhoto(f)); // append: keep existing photos
        phm.value = ''; // allow picking the same files again
        renderThumbs();
      } catch (err) { $('#ferr').textContent = err.message; }
    };
    $('#phmPrev').onclick = (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; pickedImgs.splice(+b.dataset.rm, 1); renderThumbs(); };
  }
  $('#df').onsubmit = async (e) => { e.preventDefault(); try { await onSave(); $('#dlg').close(); render(); toast('Saved'); } catch (err) { $('#ferr').textContent = err.message; } };
  $('#dlg').showModal();
}

function productForm(p) {
  const opts = D.categories.map((c) => `<option value="${c.id}" ${p && p.categoryId === c.id ? 'selected' : ''}>${esc(c.en)}</option>`).join('');
  let sizeCount = (p?.sizes || []).length;
  const szRows = (p?.sizes || []).map((s, i) => `<div class="size-row flex gap-2">${input('sz' + i, 'Size', s.name, 'required maxlength=40')}${input('st' + i, 'Stock', s.stock, 'type=number min=0')}<button type="button" data-rm="${i}" class="dbtn dbtn-red" aria-label="Remove size">×</button></div>`).join('');
  openForm(`<h2 class="font-display text-2xl font-semibold">${p ? 'Edit piece' : 'New piece'}</h2>
    ${multiPhotoField(p?.images || [])}
    <label class="block text-sm">Category<select id="pc" class="dfield mt-1">${opts}</select></label>
    ${input('pe', 'Name (English)', p?.en, 'required maxlength=80')}
    ${input('pp', 'Price in DA (optional)', p?.price ?? '', 'type=number min=0 step=1 inputmode=numeric')}
    <label class="block text-sm">Available sizes & stock<div class="mt-1 flex flex-col gap-2" id="szlist">${szRows || '<span class="text-xs text-caramel">No sizes yet</span>'}</div><button type="button" id="asz" class="dbtn dbtn-line w-auto mt-1">Add a size</button></label>
    <label class="flex items-center gap-2 text-sm"><input id="pv" type="checkbox" ${!p || p.visible ? 'checked' : ''}> Show on the shop</label>
    <label class="flex items-center gap-2 text-sm"><input id="pf" type="checkbox" ${p?.featured ? 'checked' : ''}> Show in the turning collection at the top</label>
    <label class="flex items-center gap-2 text-sm"><input id="hh" type="checkbox" ${p?.hero ? 'checked' : ''}> Use as the hero picture</label>`,
  async () => {
    const body = { categoryId: $('#pc').value, en: $('#pe').value, price: $('#pp').value, visible: $('#pv').checked, featured: $('#pf').checked, hero: $('#hh').checked, images: pickedImgs, sizes: [] };
    $('#df').querySelectorAll('.size-row').forEach((row) => {
      const name = row.querySelector('[id^="sz"]').value;
      const stock = Number(row.querySelector('[id^="st"]').value);
      if (!name) throw new Error('Size is required');
      if (!Number.isInteger(stock) || stock < 0) throw new Error('Stock must be a whole number');
      body.sizes.push({ name, stock });
    });
    if (p) Object.assign(p, await api('PUT', '/products/' + p.id, body)); else D.products.unshift(await api('POST', '/products', body));
  });
  const asz = $('#asz');
  const szlist = $('#szlist');
  if (asz) asz.onclick = () => {
    const i = sizeCount++;
    szlist.insertAdjacentHTML('beforeend', `<div class="size-row flex gap-2">${input('sz' + i, 'Size', '', 'required maxlength=40')}${input('st' + i, 'Stock', '', 'type=number min=0')}<button type="button" class="dbtn dbtn-red" aria-label="Remove size">×</button></div>`);
    szlist.lastElementChild.querySelector('button').onclick = (e) => e.currentTarget.closest('.size-row').remove();
  };
  if (szlist) szlist.onclick = (e) => { const b = e.target.closest('[data-rm]'); if (b) b.closest('.size-row').remove(); };
}
function categoryForm(c) {
  openForm(`<h2 class="font-display text-2xl font-semibold">${c ? 'Edit category' : 'New category'}</h2>${photoField(c?.cover)}
    <div class="grid grid-cols-2 gap-3">${input('ce', 'Name (English)', c?.en, 'required maxlength=40')}${input('ca', 'Name (Arabic)', c?.ar, 'dir=rtl maxlength=40')}</div>
    ${input('co', 'Position (0 is first)', c?.order ?? D.categories.length, 'type=number min=0')}`,
  async () => {
    const body = { en: $('#ce').value, ar: $('#ca').value, order: $('#co').value, photo: picked };
    if (c) Object.assign(c, await api('PUT', '/categories/' + c.id, body)); else D.categories.push(await api('POST', '/categories', body));
    D.categories.sort((a, b) => a.order - b.order);
  });
}
function feedbackForm() {
  openForm(`<h2 class="font-display text-2xl font-semibold">New customer photo</h2>${photoField()}
    ${input('fe', 'Caption (English)', '', 'required maxlength=80')}${input('fa', 'Caption (Arabic)', '', 'dir=rtl maxlength=80')}
    <p class="text-xs text-caramel">Blur or crop faces before uploading if the customer asked for privacy.</p>`,
  async () => D.feedback.unshift(await api('POST', '/feedback', { en: $('#fe').value, ar: $('#fa').value, photo: picked })));
}
function heroForm() {
  openForm(`<h2 class="font-display text-2xl font-semibold">Hero picture</h2>${photoField()}
    <p class="text-xs text-caramel">JPG, PNG or WebP under 4 MB. This photo will be used on the shop hero.</p>`,
  async () => {
    if (!picked) throw new Error('Add a photo');
    const j = await api('PUT', '/hero', { photo: picked });
    D.heroImage = j.image;
  });
}

boot().then(() => { if (!D) showLogin(); });

$('#omClose').onclick = () => ($('#orderModal').hidden = true);
$('#omCloseBtn').onclick = () => ($('#orderModal').hidden = true);
$('#orderModal').onclick = (e) => { if (e.target.id === 'orderModal') $('#orderModal').hidden = true; };