/* Public shop. Data comes from /api/catalog, so the owner edits everything in /admin. */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;

// A refresh used to drop the visitor back mid-page (browser scroll/focus
// restoration, often to #categories after using the nav). Always start at
// the top on reload; first visits via a #categories link still land there.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
  history.replaceState(null, '', location.pathname + location.search);
  scrollTo(0, 0);
  addEventListener('load', () => scrollTo(0, 0), { once: true }); // beat any late anchor jump
}
// quick refresh on first open to pick up latest data
if (!sessionStorage.getItem('kaya:refreshed')) {
  sessionStorage.setItem('kaya:refreshed', '1');
  location.reload();
}

// intro splash: name animates in (CSS), then remove the overlay after it
// fades out. Tapping skips; reduced-motion users never see it.
const introEl = $('#intro');
if (introEl) {
  const hideIntro = () => { document.body.style.overflow = ''; introEl.remove(); };
  if (still) hideIntro();
  else { document.body.style.overflow = 'hidden'; setTimeout(hideIntro, 2300); introEl.onclick = hideIntro; }
}
const T = {
  ar: { nCat: 'الأقسام', nCol: 'القطع', nFb: 'آراء الزبائن', nOrd: 'اطلبي الآن', intro: 'قطع مختارة بذوق، تصلك أينما كنت في 58 ولاية.', see: 'اكتشفي الأقسام', catH: 'تسوقي حسب القسم', catP: 'اختاري القسم لتشاهدي قطعه.', back: 'كل الأقسام', colH: 'قطعنا', colP: 'اضغطي على أي قطعة لإضافتها إلى طلبك.', all: 'الكل', one: 'قطعة', many: 'قطع', soon: 'قريباً', soonP: 'قطع جديدة في التحضير', fbH: 'رأيكم يهمنا', fbP: 'زبائننا بقطع KAYA. اسحبي، ثم اضغطي على الصورة.', want: 'أريد هذه القطعة', howH: 'كيف تطلبين', s1: 'اختاري قطعتك', s1p: 'من هنا أو من منشوراتنا على إنستغرام.', s2: 'املئي الاستمارة', s2p: 'نستلم طلبك مباشرة ونتصل بك لتأكيده.', s3: 'استلمي طردك', s3p: 'التوصيل متوفر إلى 58 ولاية.', ordH: 'طلبك', ordP: 'نؤكد السعر والمقاسات معك بالهاتف.', fN: 'الاسم الكامل', fT: 'رقم الهاتف', fW: 'الولاية', fM: 'بلدية الولاية', fMC: 'اختر البلدية', fP: 'القطعة', fC: 'اللون', fD: 'طريقة التوصيل', fS: 'المقاس (أو الطول والوزن)', fQ: 'الكمية', fB: 'أرسلي الطلب', choose: 'اختاري ولايتك', sending: 'جارٍ الإرسال...', done: 'وصلنا طلبك رقم', done2: 'سنتصل بك قريباً.', err: 'تعذر إرسال الطلب. حاولي مجدداً.', ship: 'التوصيل إلى 58 ولاية', da: 'دج' },
  en: { nCat: 'Categories', nCol: 'Pieces', nFb: 'Feedback', nOrd: 'Order now', intro: 'Carefully chosen pieces, delivered to all 58 wilayas.', see: 'Discover the categories', catH: 'Shop by category', catP: 'Choose a category to see its pieces.', back: 'All categories', colH: 'Our pieces', colP: 'Tap a piece to add it to your order.', all: 'All', one: 'piece', many: 'pieces', soon: 'Coming soon', soonP: 'New pieces are on the way', fbH: 'Your feedback', fbP: 'Our customers in KAYA. Swipe, then tap a photo.', want: 'I want this one', howH: 'How to order', s1: 'Pick your piece', s1p: 'From here or from our Instagram posts.', s2: 'Fill in the form', s2p: 'We receive your order right away and call you to confirm.', s3: 'Receive your parcel', s3p: 'We deliver to all 58 wilayas.', ordH: 'Your order', ordP: 'We confirm the price and sizes with you by phone.', fN: 'Full name', fT: 'Phone number', fW: 'Wilaya', fM: 'Commune', fMC: 'Choose a commune', fP: 'Item', fC: 'Color', fD: 'Delivery method', fS: 'Size (or height and weight)', fQ: 'Quantity', fB: 'Send my order', choose: 'Choose your wilaya', sending: 'Sending...', done: 'We received your order number', done2: 'We will call you soon.', err: 'The order could not be sent. Please try again.', ship: 'Delivery to 58 wilayas', da: 'DA' },
};
let L = 'en', data = { categories: [], products: [], feedback: [], wilayas: [] }; let selCat = null;
const li = () => (L === 'ar' ? 0 : 1);
const name = (o) => o.en;
const price = (p) => (p.price ? `${p.price.toLocaleString(L === 'ar' ? 'ar-DZ' : 'en-US')} ${T[L].da}` : '');
const brand = $('img[alt="KAYA wear"]').src;

function renderCats() {
  if (selCat) {
    const list = (data.products || []).filter((p) => p.categoryId === selCat);
    const cat = (data.categories || []).find((c) => c.id === selCat);
    $('#cats').innerHTML = `<div class="col-span-full flex flex-wrap items-center gap-3">
      <button id="catBack" class="cursor-pointer rounded-full border border-sand px-4 py-1.5 text-sm transition hover:bg-beige">${L === 'ar' ? '→' : '←'} ${T[L].back}</button>
      ${cat ? `<b class="font-display text-2xl font-medium">${esc(name(cat))}</b>` : ''}</div>`
      + list.map((p) => `<button class="cursor-pointer rounded-md bg-cream p-2 pb-4 text-center transition hover:-translate-y-1.5 hover:shadow-xl" data-id="${esc(p.id)}">
      <span class="block aspect-[3/3.9] overflow-hidden rounded-sm"><img src="${esc(p.image)}" alt="" loading="lazy" class="size-full object-cover"></span>
      <b class="mt-3 block font-display text-xl font-medium leading-tight">${esc(name(p))}</b>
      ${p.price ? `<div class="mt-1 text-sm text-brown">${esc(price(p))}</div>` : ''}</button>`).join('')
      || '<p class="text-brown">No pieces in this category.</p>';
    const back = $('#catBack');
    if (back) back.onclick = () => { selCat = null; renderCats(); };
    $$('#cats [data-id]').forEach((b) => (b.onclick = () => showProductModal(b.dataset.id)));
    return;
  }
  $('#cats').innerHTML = (data.categories || []).map((c) => {
    const n = (data.products || []).filter((p) => p.categoryId === c.id).length;
    const pic = c.cover ? `<img src="${esc(c.cover)}" alt="" class="rounded-2xl size-full object-cover transition duration-700 group-hover:scale-105">`
      : `<span class="rounded-2xl grid size-full place-items-center bg-beige"><img src="${brand}" alt="" class="w-[70%]"></span>`;
    return `<button class="group cursor-pointer text-center transition hover:-translate-y-2" data-f="${esc(c.id)}">
      <span class="rounded-2xl block aspect-[3/4.4] overflow-hidden">${pic}</span>
      <b class="mt-3 block font-display text-2xl font-medium">${esc(name(c))}</b>
      <small class="text-caramel">${n ? `${n} ${n > 1 ? T[L].many : T[L].one}` : T[L].soon}</small></button>`;
  }).join('');
  $$('#cats [data-f]').forEach((b) => (b.onclick = () => { selCat = b.dataset.f; renderCats(); }));
}

function choose(id) {
  const p = data.products.find((x) => x.id === id);
  if (!p) return;
  $('#prod').value = id;
  $('#msg').hidden = true;
  $('#order').scrollIntoView();
}

let modalProd = null;
function showProductModal(id) {
  const p = data.products.find((x) => x.id === id);
  if (!p) return;
  modalProd = p;
  $('#picModalTitle').textContent = name(p);
  const imgs = p.images && p.images.length ? p.images : [p.image];
  const main = $('#picMain'), thumbs = $('#picThumbs');
  const show = (i) => {
    main.src = imgs[i];
    [...thumbs.children].forEach((b, j) => b.classList.toggle('ring-2', j === i));
  };
  thumbs.innerHTML = imgs.length > 1
    ? imgs.map((src, i) => `<button type="button" data-i="${i}" aria-label="Photo ${i + 1}" class="size-16 cursor-pointer overflow-hidden rounded-lg transition hover:opacity-80"><img src="${esc(src)}" alt="" class="size-full object-cover" loading="lazy"></button>`).join('')
    : '';
  thumbs.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => show(+b.dataset.i)));
  show(0);
  $('#picModal').hidden = false;
}
$('#picOrder').onclick = () => { $('#picModal').hidden = true; if (modalProd) choose(modalProd.id); else $('#order').scrollIntoView(); };
const closePic = () => ($('#picModal').hidden = true);
$('#picClose').onclick = closePic;
$('#picModal').onclick = (e) => { if (e.target.id === 'picModal') closePic(); };

function renderForm() {
  const w = $('#w').value, p = $('#prod').value;
  $('#w').innerHTML = `<option value="">${T[L].choose}</option>` + WILAYA_LIST.map((n, i) => `<option value="${esc(n)}">${String(i + 1).padStart(2, '0')} - ${esc(n)}</option>`).join('');
  $('#prod').innerHTML = (data.products || []).map((x) => `<option value="${esc(x.id)}">${esc(name(x))}</option>`).join('');
  $('#w').value = w;
  if (p) $('#prod').value = p;
  renderCommunes();
  orderSum();
}

const fmt = (n) => n.toLocaleString(L === 'ar' ? 'ar-DZ' : 'en-US');
function renderCommunes() {
  const m = $('#m');
  const w = $('#w').value;
  const cur = m.value;
  const list = COMMUNES_BY_WILAYA[w] || [];
  m.innerHTML = `<option value="">${T[L].fMC}</option>` + list.map((n) => `<option value="${esc(n)}" ${n === cur ? 'selected' : ''}>${esc(n)}</option>`).join('');
  m.disabled = !list.length;
  if (!list.includes(cur)) m.value = '';
}
function orderSum() {
  if (!data.products || !data.wilayas) return;
  const p = data.products.find((x) => x.id === $('#prod').value);
  const w = data.wilayas.find((x) => x.name === $('#w').value);
  const q = Math.max(1, Number($('#q').value) || 1);
  const price = (p && p.price != null) ? p.price : 0;
  const dm = $('#dm').value;
  const del = (w && w.deliveryPrices && w.deliveryPrices[dm] != null) ? w.deliveryPrices[dm] : 0;
  const el = $('#osm');
  if (!$('#w').value || !$('#prod').value || !dm) { el.textContent = ''; return; }
  el.textContent = `${T[L].fP}: ${fmt(price)} ${T[L].da} × ${q} · ${T[L].fD} (${dm}): ${fmt(del)} ${T[L].da} · Total: ${fmt(price * q + del)} ${T[L].da}`;
}
$('#prod').onchange = orderSum;
$('#w').onchange = () => { renderCommunes(); orderSum(); };
$('#q').onchange = orderSum;
$('#dm').onchange = orderSum;

function applyLang() {
  document.documentElement.lang = L;
  document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr';
  $$('[data-t]').forEach((e) => (e.textContent = T[L][e.dataset.t]));
  $('#lang').textContent = L === 'ar' ? 'EN' : 'عربي';
  $('#vwant').textContent = T[L].want;
  renderCats(); renderForm(); showFlow();
}
$('#lang').onclick = () => { L = L === 'ar' ? 'en' : 'ar'; applyLang(); };

$('#f').onsubmit = async (e) => {
  e.preventDefault();
  const btn = $('#send'), msg = $('#msg');
  btn.disabled = true; msg.hidden = false; msg.textContent = T[L].sending;
  try {
    const r = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('#n').value, phone: $('#tel').value, wilaya: $('#w').value, commune: $('#m').value, productId: $('#prod').value, size: $('#size').value, quantity: $('#q').value, deliveryMethod: $('#dm').value }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    $('#f').reset(); renderForm();
    $('#orderMsg').textContent = `${T[L].done} #${j.number}. ${T[L].done2}`;
    $('#orderModal').hidden = false;
  } catch (err) { msg.textContent = err.message || T[L].err; }
  btn.disabled = false;
};
$('#orderOk').onclick = () => ($('#orderModal').hidden = true);

/* ----- feedback coverflow + viewer ----- */
let fi = 0, sx = null, swiped = false;
const flow = $('#flow');
const mod = (n) => (n + data.feedback.length) % data.feedback.length;
function buildFlow() {
  flow.innerHTML = data.feedback.map((f) => `<button type="button" class="absolute left-1/2 top-2 h-[390px] w-[220px] -ml-[110px] cursor-pointer overflow-hidden rounded-xl transition duration-700 sm:h-[470px] sm:w-[270px] sm:-ml-[135px]"><img src="${esc(f.image)}" alt="" class="size-full object-cover" style="pointer-events:none"></button>`).join('');
  [...flow.children].forEach((c, i) => (c.onclick = () => { if (swiped) return; if (i === fi) openViewer(); else { fi = i; showFlow(); } }));
  fi = 0; showFlow();
}
function showFlow() {
  const n = data.feedback.length; if (!n) return;
  [...flow.children].forEach((c, i) => {
    let d = mod(i - fi); if (d > n / 2) d -= n;
    const a = Math.abs(d);
    c.style.transform = `translateX(${d * (innerWidth < 600 ? 105 : 190)}px) translateZ(${-a * 170}px) rotateY(${-d * 30}deg)`;
    c.style.zIndex = 10 - a; c.style.filter = a ? `brightness(${1 - a * 0.2})` : 'none';
    c.setAttribute('aria-label', name(data.feedback[i]));
  });
  $('#cap').textContent = name(data.feedback[fi]);
}
const turn = (d) => { if (data.feedback.length) { fi = mod(fi + d); showFlow(); } };
$('#fprev').onclick = () => turn(-1); $('#fnext').onclick = () => turn(1);
flow.onpointerdown = (e) => { sx = e.clientX; swiped = false; };
flow.onpointerup = (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 40) { swiped = true; turn(e.clientX < sx ? 1 : -1); } sx = null; };
function openViewer() { const f = data.feedback[fi]; $('#vimg').src = f.image; $('#vcap').textContent = name(f); $('#viewer').hidden = false; $('#vx').focus(); }
const closeViewer = () => ($('#viewer').hidden = true);
$('#vx').onclick = closeViewer;
$('#viewer').onclick = (e) => { if (e.target.id === 'viewer') closeViewer(); };
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeViewer(); const pm = $('#picModal'); if (pm) pm.hidden = true; } });
$('#vwant').onclick = () => {
  closeViewer();
  const f = data.feedback[fi]; const hit = data.products.find((p) => p.en === f.en || p.ar === f.ar);
  if (hit) choose(hit.id); else $('#order').scrollIntoView();
};

/* ----- turning ring ----- */
const ring = $('#ring'), stage = $('#stage');
let ang = 0, vel = 0, drag = false, lx = 0, rad = 300;
function buildRing() {
  const pics = data.products.filter((p) => p.featured).map((p) => p.image);
  const list = pics.length >= 3 ? pics : data.products.map((p) => p.image).slice(0, 8);
  const w = Math.min(230, innerWidth * 0.45);
  ring.style.setProperty('--w', w + 'px');
  rad = w / 2 / Math.tan(Math.PI / Math.max(list.length, 3)) + 30;
  ring.innerHTML = list.map((src, i) => `<figure class="rounded-2xl absolute overflow-hidden bg-beige shadow-2xl" style="width:${w}px;height:${w * 1.46}px;left:${-w / 2}px;top:${-w * 0.73}px;transform:rotateY(${(360 / list.length) * i}deg) translateZ(${rad}px)"><img src="${esc(src)}" alt="" class="rounded-2xl size-full object-cover" style="pointer-events:none"></figure>`).join('');
}
stage.onpointerdown = (e) => { drag = true; lx = e.clientX; stage.setPointerCapture(e.pointerId); };
stage.onpointermove = (e) => { if (drag) { vel = (e.clientX - lx) * 0.22; ang += vel; lx = e.clientX; } };
stage.onpointerup = stage.onpointercancel = () => (drag = false);
(function loop() {
  if (!drag) { ang += vel + (still ? 0 : 0.14); vel *= 0.94; }
  ring.style.transform = `translateZ(${-rad}px) rotateX(-3deg) rotateY(${ang}deg)`;
  requestAnimationFrame(loop);
})();
addEventListener('resize', () => { buildRing(); showFlow(); });
addEventListener('scroll', () => $('#nav').classList.toggle('bg-cream/90', scrollY > 30) || $('#nav').classList.toggle('backdrop-blur', scrollY > 30), { passive: true });

const getJSON = (url, fallback) => fetch(url).then((r) => r.ok ? r.json() : fallback).then((d) => d || fallback);

getJSON('/api/catalog', { categories: [], products: [], feedback: [] }).then((d) => { data = { ...d, wilayas: data.wilayas || [] }; applyLang(); buildRing(); buildFlow(); const hp = $('#heroimg'); const heroP = (data.products || []).find((p) => p.hero && p.visible) || (data.products || []).find((p) => p.visible); const src = data.heroImage || (heroP && heroP.image); if (hp && src) hp.src = src; });
getJSON('/api/wilayas', []).then((ws) => { data.wilayas = ws; renderForm(); });
