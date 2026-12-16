const express = require('express');
const { Category, Wilaya, Product, Feedback, Order, Settings, id, FALLBACK_CATEGORIES, FALLBACK_PRODUCTS, FALLBACK_FEEDBACK, FALLBACK_WILAYAS } = require('../store');
const { limit } = require('../auth');
const { fail, text } = require('../validate');
const WILAYA_LIST = require('../../public/js/wilayas');

const router = express.Router();
// Express 4 ignores rejected promises from async handlers (process dies, no
// response). ah() forwards them to the error middleware instead.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/catalog', ah(async (req, res) => {
  let categories, products, feedback, settings;
  try {
    [categories, products, feedback, settings] = await Promise.all([
      Category.find().sort({ order: 1 }).lean(),
      Product.find({ visible: true }).lean(),
      Feedback.find().lean(),
      Settings.findOne().lean(),
    ]);
  } catch (e) {
    // MongoDB unavailable: serve static seed data so the shop still loads
    return res.json({ categories: FALLBACK_CATEGORIES, products: FALLBACK_PRODUCTS, feedback: FALLBACK_FEEDBACK, heroImage: null });
  }
  res.json({ categories, products, feedback, heroImage: settings ? settings.heroImage : null });
}));

router.get('/wilayas', ah(async (req, res) => {
  let wilayas;
  try {
    wilayas = await Wilaya.find().sort({ name: 1 }).lean();
  } catch (e) {
    return res.json(FALLBACK_WILAYAS);
  }
  res.json(wilayas.map((w) => ({ id: w.id, name: w.name, deliveryPrices: w.deliveryPrices || { home: 0, office: 0 } })));
}));

router.post('/orders', limit(15, 60), express.json({ limit: '20kb' }), ah(async (req, res) => {
  const body = req.body || {};
  const product = await Product.findOne({ id: body.productId, visible: true });
  if (!product) fail('Choose a piece');
  const phone = text(body.phone, 'Phone number', 20).replace(/[\s.-]/g, '');
  if (!/^0[5-7]\d{8}$/.test(phone)) fail('Enter a mobile number like 0550 12 34 56');
  if (!WILAYA_LIST.includes(body.wilaya)) fail('Choose your wilaya');
  const commune = text(body.commune, 'Commune', 80);
  const size = text(body.size, 'Size', 60);
  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) fail('Quantity must be between 1 and 100');
  if (!['home', 'office'].includes(body.deliveryMethod)) fail('Choose a delivery method');

  const wilaya = await Wilaya.findOne({ name: body.wilaya }).lean();
  const prices = (wilaya && wilaya.deliveryPrices) || { home: 0, office: 0 };
  const deliveryPrice = Number(prices[body.deliveryMethod] || 0);
  const total = (product.price || 0) * quantity + deliveryPrice;

  const order = new Order({
    id: id(),
    number: 0, // set below
    createdAt: new Date().toISOString(),
    status: 'new',
    name: text(body.name, 'Name'),
    phone,
    wilaya: body.wilaya,
    commune,
    productId: product.id,
    productName: product.en,
    image: product.image,
    price: product.price,
    size,
    quantity,
    deliveryMethod: body.deliveryMethod,
    deliveryPrice,
    total,
  });
  // increment nextOrder counter stored in Settings? Use a simple counter: count orders + 1001
  const count = await Order.countDocuments();
  order.number = 1000 + count + 1;
  await order.save();
  res.status(201).json({ number: order.number, total, deliveryPrice });
}));

module.exports = router;