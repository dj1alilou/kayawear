const express = require('express');
const { Category, Wilaya, Product, Feedback, Order, Settings, id, saveImage, dropImage, getHeroImage, setHeroImage, FALLBACK_CATEGORIES, FALLBACK_WILAYAS, FALLBACK_PRODUCTS, FALLBACK_FEEDBACK } = require('../store');
const { limit } = require('../auth');
const { fail, text } = require('../validate');

const router = express.Router();
// Express 4 ignores rejected promises from async handlers -- the unhandled
// rejection kills the process and the client gets no response at all.
// ah() forwards them to the error middleware (which sends err.status/message).
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(express.json({ limit: '8mb' }));
// the login <form> submits urlencoded when JS does not intercept it
router.use(express.urlencoded({ extended: false, limit: '8mb' }));

router.post('/login', (req, res) => {
  const isForm = req.is('application/x-www-form-urlencoded');
  if (!require('../auth').login(res, req.body && req.body.password)) {
    if (isForm) return res.redirect('/admin?error=1');
    return res.status(401).json({ error: 'Wrong password' });
  }
  if (isForm) return res.redirect('/admin');
  res.json({ ok: true });
});

// a browser landing here directly (typed URL, stale form, prefetch) gets the
// dashboard instead of a 405; fetch() POSTs above are unaffected
router.get('/login', (req, res) => {
  res.redirect('/admin');
});

router.post('/logout', (req, res) => { require('../auth').logout(res); res.json({ ok: true }); });

router.use(require('../auth').requireAdmin);

router.get('/data', ah(async (req, res) => {
  let categories, wilayas, products, feedback, orders, heroImage;
  try {
    [categories, wilayas, products, feedback, orders, heroImage] = await Promise.all([
      Category.find().sort({ order: 1 }).lean(),
      Wilaya.find().sort({ name: 1 }).lean(),
      Product.find().lean(),
      Feedback.find().lean(),
      Order.find().lean(),
      getHeroImage(),
    ]);
  } catch (e) {
    // MongoDB unreachable: serve static seed data so the dashboard stays
    // readable (mutations still fail until the database is back).
    categories = FALLBACK_CATEGORIES;
    wilayas = FALLBACK_WILAYAS;
    products = FALLBACK_PRODUCTS;
    feedback = FALLBACK_FEEDBACK;
    orders = [];
    heroImage = null;
  }
  res.json({ categories, wilayas, products, feedback, orders, heroImage });
}));

router.put('/hero', ah(async (req, res) => {
  if (!req.body || !req.body.photo) fail('Add a photo');
  const image = await saveImage(req.body.photo);
  const heroImage = await setHeroImage(image);
  res.json({ image: heroImage });
}));

/* ---------- products ---------- */
function productFields(body) {
  if (!body.categoryId) fail('Choose a category');
  const price = body.price === '' || body.price == null ? null : Number(body.price);
  if (price !== null && !(Number.isInteger(price) && price >= 0 && price <= 10000000)) fail('Price must be a whole number in DA');
  const en = text(body.en, 'English name');
  const sizes = Array.isArray(body.sizes) ? body.sizes : [];
  const cleanSizes = sizes.map((s) => {
    const name = text(s.name, 'Size', 40);
    const stock = Number(s.stock);
    if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) fail('Stock must be a whole number');
    return { name, stock };
  });
  return {
    categoryId: body.categoryId,
    en,
    price,
    sizes: cleanSizes,
    visible: body.visible !== false,
    featured: body.featured === true,
    hero: body.hero === true,
    images: Array.isArray(body.images) ? body.images : (body.photo ? [body.photo] : []),
  };
}

function clearHeroes(keep) {
  return Product.updateMany({ _id: { $ne: keep._id } }, { $set: { hero: false } }).exec();
}

// accept either data URLs (new uploads) or already-stored URLs (Cloudinary/local)
function resolveImages(urls) {
  return urls.map((u) => {
    const str = String(u);
    if (/^data:image\//.test(str)) return saveImage(str);
    return str;
  });
}

router.post('/products', ah(async (req, res) => {
  const fields = productFields(req.body);
  if (!fields.images || fields.images.length === 0) fail('Add a photo');
  const cat = await Category.findOne({ id: fields.categoryId });
  if (!cat) fail('Choose a category');
  const product = new Product({ ...fields });
  product.images = await Promise.all(resolveImages(fields.images));
  product.image = product.images[0] || null;
  await product.save();
  if (product.hero) await clearHeroes(product);
  res.status(201).json(product.toObject());
}));

router.put('/products/:id', ah(async (req, res) => {
  const product = await Product.findOne({ id: req.params.id });
  if (!product) fail('That item no longer exists');
  const fields = productFields(req.body);
  const oldImages = product.images || [];
  const newImages = await Promise.all(resolveImages(fields.images || []));
  const keep = new Set(newImages);
  oldImages.forEach((p) => { if (!keep.has(p)) dropImage(p); });
  product.images = newImages;
  product.image = newImages[0] || null;
  Object.assign(product, fields);
  if (product.hero) await clearHeroes(product);
  await product.save();
  res.json(product.toObject());
}));

router.delete('/products/:id', ah(async (req, res) => {
  const product = await Product.findOne({ id: req.params.id });
  if (!product) fail('That item no longer exists');
  if (product.images) for (const img of product.images) await dropImage(img);
  await Product.deleteOne({ _id: product._id });
  res.json({ ok: true });
}));

/* ---------- categories ---------- */
function categoryFields(body) {
  const en = text(body.en, 'English name', 40);
  return { en, ar: text(body.ar, 'Arabic name', 40, false) || en, order: Number(body.order) || 0 };
}

router.get('/categories', ah(async (req, res) => {
  const categories = await Category.find().sort({ order: 1 }).lean();
  res.json(categories);
}));

router.post('/categories', ah(async (req, res) => {
  const c = new Category({ ...categoryFields(req.body), cover: '' });
  if (req.body.photo) c.cover = await saveImage(req.body.photo);
  await c.save();
  res.status(201).json(c.toObject());
}));

router.put('/categories/:id', ah(async (req, res) => {
  const c = await Category.findOne({ id: req.params.id });
  if (!c) fail('That item no longer exists');
  const old = c.cover;
  Object.assign(c, categoryFields(req.body));
  if (req.body.photo) c.cover = await saveImage(req.body.photo);
  await c.save();
  if (old && old !== c.cover) await dropImage(old);
  res.json(c.toObject());
}));

router.delete('/categories/:id', ah(async (req, res) => {
  const c = await Category.findOne({ id: req.params.id });
  if (!c) fail('That item no longer exists');
  await Category.deleteOne({ _id: c._id });
  await dropImage(c.cover);
  res.json({ ok: true });
}));

/* ---------- wilayas + delivery prices ---------- */
function wilayaFields(body) {
  const name = text(body.name, 'Wilaya name', 60);
  const home = body.deliveryPriceHome === '' || body.deliveryPriceHome == null ? 0 : Number(body.deliveryPriceHome);
  const office = body.deliveryPriceOffice === '' || body.deliveryPriceOffice == null ? 0 : Number(body.deliveryPriceOffice);
  if (!Number.isInteger(home) || home < 0 || home > 1000000) fail('Home delivery price must be a whole number in DA');
  if (!Number.isInteger(office) || office < 0 || office > 1000000) fail('Office delivery price must be a whole number in DA');
  return { name, deliveryPrices: { home, office } };
}

router.get('/wilayas', ah(async (req, res) => {
  const wilayas = await Wilaya.find().sort({ name: 1 }).lean();
  res.json(wilayas);
}));

router.post('/wilayas', ah(async (req, res) => {
  const w = new Wilaya({ ...wilayaFields(req.body) });
  await w.save();
  res.status(201).json(w.toObject());
}));

router.put('/wilayas/:id', ah(async (req, res) => {
  const w = await Wilaya.findOne({ id: req.params.id });
  if (!w) fail('That wilaya no longer exists');
  Object.assign(w, wilayaFields(req.body));
  await w.save();
  res.json(w.toObject());
}));

router.delete('/wilayas/:id', ah(async (req, res) => {
  const w = await Wilaya.findOne({ id: req.params.id });
  if (!w) fail('That wilaya no longer exists');
  await Wilaya.deleteOne({ _id: w._id });
  res.json({ ok: true });
}));

/* ---------- feedback ---------- */
router.post('/feedback', ah(async (req, res) => {
  const f = new Feedback({ en: text(req.body.en, 'Caption (English)', 80), ar: text(req.body.ar, 'Caption (Arabic)', 80, false) || text(req.body.en, 'Caption (English)', 80), image: '' });
  if (!req.body.photo) fail('Add a photo');
  f.image = await saveImage(req.body.photo);
  await f.save();
  res.status(201).json(f.toObject());
}));

router.delete('/feedback/:id', ah(async (req, res) => {
  const f = await Feedback.findOne({ id: req.params.id });
  if (!f) fail('That item no longer exists');
  await dropImage(f.image);
  await Feedback.deleteOne({ _id: f._id });
  res.json({ ok: true });
}));

/* ---------- orders ---------- */
router.get('/orders', ah(async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).lean();
  res.json(orders);
}));

router.patch('/orders/:id', ah(async (req, res) => {
  const order = await Order.findOne({ id: req.params.id });
  if (!order) fail('That item no longer exists');
  if (!['new', 'confirmed', 'shipped', 'delivered', 'cancelled'].includes(req.body.status)) fail('Unknown status');
  order.status = req.body.status;
  await order.save();
  res.json(order.toObject());
}));

router.delete('/orders/:id', ah(async (req, res) => {
  const order = await Order.findOne({ id: req.params.id });
  if (!order) fail('That item no longer exists');
  await Order.deleteOne({ _id: order._id });
  res.json({ ok: true });
}));

module.exports = router;