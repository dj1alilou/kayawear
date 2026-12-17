require('dotenv').config();
const mongoose = require('mongoose');
const { v2: cloudinary } = require('cloudinary');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const WILAYAS_TEXT = require('../public/js/wilayas');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/kaya-store';

// Static fallback data served when MongoDB is unavailable (e.g. Vercel serverless
// with no MONGODB_URI set, or a paused Atlas free-tier cluster).
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
const FALLBACK_CATEGORIES = (seed.categories || []).map((c) => ({ id: c.id, ar: c.ar, en: c.en, cover: c.cover || '', order: c.order || 0 }));
const FALLBACK_PRODUCTS = (seed.products || []).map((p) => ({ id: p.id, categoryId: p.categoryId, en: p.en, price: p.price, image: p.image, images: p.images || [p.image].filter(Boolean), visible: p.visible !== false, featured: p.featured === true, hero: p.hero === true }));
const FALLBACK_FEEDBACK = (seed.feedback || []).map((f) => ({ id: f.id, image: f.image, ar: f.ar, en: f.en }));
const FALLBACK_WILAYAS = WILAYAS_TEXT.map((n, i) => ({ id: String(i + 1).padStart(2, '0'), name: n, deliveryPrices: { home: 0, office: 0 } }));

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const id = () => crypto.randomBytes(6).toString('hex');

const categorySchema = new mongoose.Schema({
  id: { type: String, unique: true, default: id },
  ar: String, en: String, cover: String, order: Number,
}, { timestamps: true });

const wilayaSchema = new mongoose.Schema({
  id: { type: String, unique: true, default: id },
  name: String,
  deliveryPrices: { home: { type: Number, default: 0 }, office: { type: Number, default: 0 } },
}, { timestamps: true });

const productSchema = new mongoose.Schema({
  id: { type: String, unique: true, default: id },
  categoryId: String, en: String,
  price: Number, image: String, images: [String],
  sizes: [{ name: String, stock: { type: Number, default: 0 } }],
  visible: { type: Boolean, default: true },
  featured: { type: Boolean, default: false },
  hero: { type: Boolean, default: false },
}, { timestamps: true });

const feedbackSchema = new mongoose.Schema({
  id: { type: String, unique: true, default: id },
  image: String, ar: String, en: String,
}, { timestamps: true });

const orderSchema = new mongoose.Schema({
  id: { type: String, unique: true, default: id },
  number: Number, createdAt: String, status: String,
  name: String, phone: String, wilaya: String, commune: String,
  productId: String, productName: String, image: String,
  price: Number, size: String, quantity: { type: Number, default: 1 },
  deliveryMethod: String, deliveryPrice: { type: Number, default: 0 }, total: Number,
}, { timestamps: true });

const settingsSchema = new mongoose.Schema({ heroImage: String });

const Category = mongoose.model('Category', categorySchema);
const Wilaya = mongoose.model('Wilaya', wilayaSchema);
const Product = mongoose.model('Product', productSchema);
const Feedback = mongoose.model('Feedback', feedbackSchema);
const Order = mongoose.model('Order', orderSchema);
const Settings = mongoose.model('Settings', settingsSchema);

async function connect() {
  try {
    await mongoose.connect(MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      family: 4,
    });
    console.log('MongoDB connected successfully');
  } catch (e) {
    console.error('MongoDB connection failed:', e.message);
    throw e;
  }
  const count = await Product.countDocuments();
  if (count === 0) {
    try {
      const seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
      if (seed.categories && seed.categories.length) await Category.insertMany(seed.categories);
      if (seed.products && seed.products.length) await Product.insertMany(seed.products);
      if (seed.feedback && seed.feedback.length) await Feedback.insertMany(seed.feedback);
      await Order.create({ number: (seed.nextOrder || 1001) - 1, status: 'placeholder' });
    } catch (e) { console.error('Seed error:', e.message); }
  }
  const s = await Settings.countDocuments();
  if (s === 0) await Settings.create({});
  const w = await Wilaya.countDocuments();
  if (w === 0) {
    await Wilaya.insertMany(WILAYAS_TEXT.map((n, i) => ({ id: String(i + 1).padStart(2, '0'), name: n, deliveryPrices: { home: 0, office: 0 } })));
  } else {
    // migrate old flat deliveryPrice -> deliveryPrices { home, office }
    await Wilaya.updateMany(
      { deliveryPrices: { $exists: false }, deliveryPrice: { $exists: true } },
      [{ $set: { deliveryPrices: { home: '$deliveryPrice', office: '$deliveryPrice' } } }],
      { updatePipeline: true }
    );
  }
}

function saveImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  const type = m && ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[m[1]]);
  const buf = type && Buffer.from(m[2], 'base64');
  if (!buf || buf.length > 4 * 1024 * 1024) {
    throw Object.assign(new Error('Use a JPG, PNG or WebP photo under 4 MB'), { status: 400 });
  }
  const ok = (m[1] === 'image/jpeg' && buf[0] === 0xff && buf[1] === 0xd8) ||
    (m[1] === 'image/png' && buf.subarray(1, 4).toString() === 'PNG') ||
    (m[1] === 'image/webp' && buf.subarray(8, 12).toString() === 'WEBP');
  if (!ok) throw Object.assign(new Error('Use a JPG, PNG or WebP photo under 4 MB'), { status: 400 });
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({ resource_type: 'image' }, (err, result) => {
      if (err) reject(err); else resolve(result.secure_url);
    });
    stream.end(buf);
  });
}

async function dropImage(url) {
  if (!url || !url.includes('cloudinary.com')) return;
  try {
    const parts = url.split('/');
    const file = parts.pop();
    const publicId = file.replace(/\.[^.]+$/, '');
    const folder = parts.slice(parts.indexOf('upload') + 1).join('/').replace(/^v\d+\//, '');
    await cloudinary.uploader.destroy(folder ? folder + '/' + publicId : publicId);
  } catch (e) { console.error('dropImage error:', e.message); }
}

async function getHeroImage() {
  const s = await Settings.findOne();
  return s ? s.heroImage : null;
}

async function setHeroImage(url) {
  let s = await Settings.findOne();
  if (!s) s = await Settings.create({});
  s.heroImage = url;
  await s.save();
  return s.heroImage;
}

module.exports = { connect, Category, Wilaya, Product, Feedback, Order, Settings, id, saveImage, dropImage, getHeroImage, setHeroImage, FALLBACK_CATEGORIES, FALLBACK_PRODUCTS, FALLBACK_FEEDBACK, FALLBACK_WILAYAS };