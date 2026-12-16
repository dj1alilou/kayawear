const express = require('express');
const { Category, Product, Feedback, Order, Settings, id } = require('../store');
const { limit } = require('../auth');
const { fail, text } = require('../validate');
const WILAYA_LIST = require('../../public/js/wilayas');

const router = express.Router();
// Express 4 ignores rejected promises from async handlers (process dies, no
// response). ah() forwards them to the error middleware instead.
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get('/catalog', ah(async (req, res) => {
  const [categories, products, feedback, settings] = await Promise.all([
    Category.find().sort({ order: 1 }).lean(),
    Product.find({ visible: true }).lean(),
    Feedback.find().lean(),
    Settings.findOne().lean(),
  ]);
  res.json({ categories, products, feedback, heroImage: settings ? settings.heroImage : null });
}));

router.post('/orders', limit(15, 60), express.json({ limit: '20kb' }), ah(async (req, res) => {
  const body = req.body || {};
  const product = await Product.findOne({ id: body.productId, visible: true });
  if (!product) fail('Choose a piece');
  const phone = text(body.phone, 'Phone number', 20).replace(/[\s.-]/g, '');
  if (!/^0[5-7]\d{8}$/.test(phone)) fail('Enter a mobile number like 0550 12 34 56');
  if (!WILAYA_LIST.includes(body.wilaya)) fail('Choose your wilaya');

  const order = new Order({
    id: id(),
    number: 0, // set below
    createdAt: new Date().toISOString(),
    status: 'new',
    name: text(body.name, 'Name'),
    phone,
    wilaya: body.wilaya,
    productId: product.id,
    productName: product.en,
    image: product.image,
    price: product.price,
    color: text(body.color, 'Color', 40, false),
    size: text(body.size, 'Size', 60, false),
    deliveryMethod: ['home', 'office'].includes(body.deliveryMethod) ? body.deliveryMethod : null,
  });
  // increment nextOrder counter stored in Settings? Use a simple counter: count orders + 1001
  const count = await Order.countDocuments();
  order.number = 1000 + count + 1;
  await order.save();
  res.status(201).json({ number: order.number });
}));

module.exports = router;