// NOCTRA: storefront + owner panel sharing one database. No npm install needed (Node 18+).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { seed } = require('./seed');

const SINGLE = !!process.env.PORT;                       // hosting platforms give one port
const STORE_PORT = Number(process.env.PORT || process.env.STORE_PORT || 3000);
const OWNER_PORT = Number(process.env.OWNER_PORT || 4000);
const HOST = process.env.HOST || (SINGLE ? '0.0.0.0' : '127.0.0.1');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

/* ---------- database ---------- */
const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  ({ salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') });
const checkPassword = (pw, rec) =>
  crypto.timingSafeEqual(Buffer.from(hashPassword(pw, rec.salt).hash, 'hex'), Buffer.from(rec.hash, 'hex'));

fs.mkdirSync(DATA_DIR, { recursive: true });
let db;
if (fs.existsSync(DB_FILE)) db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
else {
  db = seed();
  db.owner = hashPassword(process.env.OWNER_PASSWORD || 'target142');
}
function save() {
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db, null, 1));
  fs.renameSync(DB_FILE + '.tmp', DB_FILE);
}
// fill in anything an older database is missing
const fresh = seed();
for (const k of ['upiId', 'qrImage', 'supportPhone', 'deliveryDays']) db.settings[k] ??= fresh.settings[k];
for (const o of db.orders) if (o.status === 'new') o.status = 'pending';

/* ---------- pictures are kept as files next to the database ---------- */
const UPLOADS = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOADS, { recursive: true });
function keepImage(value) {
  const v = String(value || '');
  if (/^img\/[a-f0-9]{24}\.(png|jpg|webp)$/.test(v) || /^https:\/\/[^\s"'<>]{4,600}$/.test(v)) return v;
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m) throw new HttpError(400, 'A picture must be a PNG, JPG, WebP or an https:// link');
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 1.5e6) throw new HttpError(400, 'Each picture must be under 1.5 MB');
  const name = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24) + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  fs.writeFileSync(path.join(UPLOADS, name), bytes);
  return 'img/' + name;
}
for (const p of db.products) if (!p.images) { p.images = p.image ? [keepImage(p.image)] : []; delete p.image; }
for (const p of db.products) if (!p.options) { p.options = fromColors(p.colors); delete p.colors; }
// older products had a fixed list of colours; they become a "Colour" option
function fromColors(colors) {
  const list = (Array.isArray(colors) ? colors : []).filter(c => c?.name && c.name !== 'Standard');
  return list.length ? [{ name: 'Colour', values: list.map(c => ({ name: c.name, hex: c.hex, images: [] })) }] : [];
}
const variantLabel = (p, pick) => p.options.map((o, i) => `${o.name}: ${pick[i]}`).join(', ');
db.banners ??= [];
db.reviews ??= [];
for (const o of db.orders) o.history ??= [{ status: 'pending', at: o.createdAt }, ...(o.status === 'pending' ? [] : [{ status: o.status, at: null }])];
save();

/* ---------- live updates ---------- */
const listeners = { store: new Set(), owner: new Set() };
function broadcast(type) {
  for (const set of Object.values(listeners))
    for (const res of set) res.write(`data: ${type}\n\n`);
}
setInterval(() => { for (const s of Object.values(listeners)) for (const r of s) r.write(': ping\n\n'); }, 25000).unref();

/* ---------- helpers ---------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
function readBody(req, limit = 3e6) {
  return new Promise((resolve, reject) => {
    if (!String(req.headers['content-type']).startsWith('application/json'))
      return reject(new HttpError(415, 'JSON required'));
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try { const v = JSON.parse(Buffer.concat(chunks).toString() || '{}'); if (!v || typeof v !== 'object') throw 0; resolve(v); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
  });
}
const text = (v, max, name, required = true) => {
  const s = String(v ?? '').trim().slice(0, max);
  if (required && !s) throw new HttpError(400, `${name} is required`);
  return s;
};
const num = (v, name, max = 1e8) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) throw new HttpError(400, `${name} must be a positive number`);
  return Math.round(n);
};

/* ---------- auth ---------- */
const sessions = new Map();                 // token -> expiry
const attempts = new Map();                 // ip -> {n, until}
const cookie = req => (/(?:^|;\s*)noctra_owner=([a-f0-9]{64})/.exec(req.headers.cookie || '') || [])[1];
const authed = req => (sessions.get(cookie(req)) || 0) > Date.now();
const setCookie = (req, value, age) =>
  `noctra_owner=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}` +
  (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');

/* ---------- cart ---------- */
function priceCart(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.length > 30) throw new HttpError(400, 'Your cart is empty');
  const wanted = new Map();
  const items = lines.map(i => {
    const p = db.products.find(p => p.id === i?.id && p.active);
    if (!p) throw new HttpError(409, 'A product in your cart is no longer available');
    const qty = num(i.qty, 'Quantity', 20);
    if (!qty) throw new HttpError(400, 'Quantity must be at least 1');
    wanted.set(p.id, (wanted.get(p.id) || 0) + qty);
    if (wanted.get(p.id) > p.stock) throw new HttpError(409, p.stock ? `Only ${p.stock} of ${p.name} left` : `${p.name} is sold out`);
    const pick = p.options.map((o, n) => {
      const value = o.values.find(v => v.name === i.pick?.[n]);
      if (!value) throw new HttpError(409, `Choose ${o.name} for ${p.name} again: remove it from your cart and add it once more`);
      return value.name;
    });
    // "color" holds the whole chosen variant, e.g. "Colour: Black, Size: M"
    return { id: p.id, name: p.name, color: variantLabel(p, pick), price: p.price, qty };
  });
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const shipping = subtotal >= db.settings.freeShippingOver ? 0 : db.settings.shippingFee;
  return { items, subtotal, shipping };
}
const recent = new Map();                   // ip -> order timestamps
function limitOrders(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0];
  const list = (recent.get(ip) || []).filter(t => t > Date.now() - 3600e3);
  if (list.length >= 20) throw new HttpError(429, 'Too many orders from this connection. Try again later');
  recent.set(ip, [...list, Date.now()]);
}

/* ---------- reviews ---------- */
const publicReview = r => ({ name: r.name, rating: r.rating, title: r.title, text: r.text, createdAt: r.createdAt });
const reviewsOf = id => db.reviews.filter(r => r.productId === id && !r.hidden);
function rating(id) {
  const list = reviewsOf(id);
  return { count: list.length, avg: list.length ? Math.round(list.reduce((s, r) => s + r.rating, 0) / list.length * 10) / 10 : 0 };
}
const stars = v => { const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 5) throw new HttpError(400, 'Choose a rating from 1 to 5 stars'); return n; };
// only someone holding the order number and its phone can see or review an order
function ownOrder(id, phone) {
  const digits = s => String(s || '').replace(/\D/g, '');
  const o = db.orders.find(o => o.id === String(id || '').trim().toUpperCase() && digits(o.customer.phone) === digits(phone));
  if (!o) throw new HttpError(404, 'No order matches that number and phone');
  return o;
}

/* ---------- public API ---------- */
const publicProduct = p => ({ id: p.id, name: p.name, category: p.category, price: p.price, compareAt: p.compareAt,
  tagline: p.tagline, description: p.description, model: p.model, options: p.options, images: p.images,
  stock: p.stock, featured: p.featured, rating: rating(p.id) });

async function storeApi(req, res, url) {
  if (req.method === 'GET' && url === '/api/catalog')
    return json(res, 200, { settings: db.settings, banners: db.banners.filter(b => b.active), products: db.products.filter(p => p.active).map(publicProduct) });

  // checks stock and gives the exact amount BEFORE the customer is asked to pay
  if (req.method === 'POST' && url === '/api/quote') {
    const { items, subtotal, shipping } = priceCart((await readBody(req, 20000)).items);
    return json(res, 200, { items, subtotal, shipping, total: subtotal + shipping });
  }

  if (req.method === 'POST' && url === '/api/orders') {
    limitOrders(req);
    const b = await readBody(req, 1e6);
    const c = b.customer || {};
    const customer = {
      name: text(c.name, 80, 'Name'), phone: text(c.phone, 20, 'Phone'),
      email: text(c.email, 120, 'Email', false), address: text(c.address, 300, 'Address'),
      city: text(c.city, 60, 'City'), pin: text(c.pin, 12, 'PIN code')
    };
    if (!/^\+?[\d\s-]{8,18}$/.test(customer.phone)) throw new HttpError(400, 'Enter a valid phone number');
    const utr = String(b.utr || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z0-9]{8,30}$/.test(utr)) throw new HttpError(400, 'Enter the UTR / transaction ID shown in your payment app');
    if (db.orders.some(o => o.utr === utr && o.status !== 'cancelled')) throw new HttpError(409, 'This transaction ID is already used on another order');
    const screenshot = String(b.screenshot || '');
    if (screenshot && (screenshot.length > 7e5 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(screenshot)))
      throw new HttpError(400, 'That screenshot could not be read. Try another image');
    const { items, subtotal, shipping } = priceCart(b.items);
    if (Number(b.total) !== subtotal + shipping) throw new HttpError(409, 'Prices changed. Go back to your cart and check the new total');
    for (const i of items) db.products.find(p => p.id === i.id).stock -= i.qty;
    const order = { id: 'OD' + crypto.randomBytes(5).toString('hex').toUpperCase(), createdAt: Date.now(),
      status: 'pending', history: [{ status: 'pending', at: Date.now() }], customer, items, subtotal, shipping, total: subtotal + shipping, payment: 'UPI QR', utr, screenshot };
    db.orders.unshift(order); save(); broadcast('orders'); broadcast('catalog');
    return json(res, 201, { id: order.id, total: order.total });
  }

  // tracking needs both the order number and the phone used, so IDs alone reveal nothing
  if (req.method === 'POST' && url === '/api/track') {
    const b = await readBody(req, 2000);
    const o = ownOrder(b.id, b.phone);
    const { name, phone, address, city, pin } = o.customer;
    return json(res, 200, { id: o.id, status: o.status, reason: o.reason || '', total: o.total, subtotal: o.subtotal, shipping: o.shipping,
      createdAt: o.createdAt, items: o.items, history: o.history, eta: o.eta || '', courier: o.courier || '', trackingId: o.trackingId || '',
      location: o.location || '', customer: { name, phone, address, city, pin },
      reviews: Object.fromEntries(db.reviews.filter(r => r.orderId === o.id).map(r => [r.productId, publicReview(r)])) });
  }
  const rv = /^\/api\/reviews\/([\w-]+)$/.exec(url);
  if (rv && req.method === 'GET') return json(res, 200, reviewsOf(rv[1]).sort((a, b) => b.createdAt - a.createdAt).map(publicReview));
  if (req.method === 'POST' && url === '/api/reviews') {
    const b = await readBody(req, 4000);
    const o = ownOrder(b.orderId, b.phone);
    if (o.status !== 'delivered') throw new HttpError(403, 'You can review a product after it is delivered');
    if (!o.items.some(i => i.id === b.productId)) throw new HttpError(403, 'This product is not part of that order');
    const old = db.reviews.find(r => r.orderId === o.id && r.productId === b.productId);
    const review = { id: old?.id || 'r-' + crypto.randomBytes(5).toString('hex'), productId: b.productId, orderId: o.id,
      name: text(b.name, 40, 'Your name'), rating: stars(b.rating), title: text(b.title, 80, 'Title', false),
      text: text(b.text, 600, 'Review', false), createdAt: Date.now(), hidden: !!old?.hidden };
    upsert(db.reviews, review); save(); broadcast('catalog');
    return json(res, 201, { ok: true });
  }
  throw new HttpError(404, 'Not found');
}

/* ---------- owner API ---------- */
const MODELS = ['headphones', 'watch', 'speaker', 'earbuds', 'lamp', 'glasses', 'phone', 'laptop', 'shoe', 'bag', 'tshirt', 'bottle'];
// an unpaid order can only be approved or rejected, never shipped
const NEXT = { pending: ['confirmed', 'cancelled'], confirmed: ['packed', 'shipped', 'out', 'delivered', 'cancelled'],
  packed: ['shipped', 'out', 'delivered', 'cancelled'], shipped: ['out', 'delivered', 'cancelled'], out: ['delivered', 'cancelled'],
  delivered: [], cancelled: [] };

const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
const dateInIndia = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
// one call handles approving, moving to the next stage, and posting "now at ..." updates
function track(o, b) {
  const status = b.status || o.status;
  const moved = status !== o.status;
  if (moved && !NEXT[o.status].includes(status)) throw new HttpError(409, `An order that is ${o.status} cannot be changed to ${status}`);
  if (!moved && ['pending', 'delivered', 'cancelled'].includes(o.status)) throw new HttpError(409, `A ${o.status} order has no tracking to update`);
  const location = text(b.location, 80, 'Location', false), note = text(b.note, 160, 'Note', false);
  const at = b.at ? Number(b.at) : Date.now();
  const last = Math.max(o.createdAt, ...o.history.map(h => h.at || 0));
  if (moved || location || note) {
    if (!Number.isFinite(at) || at > Date.now() + 5 * 60000) throw new HttpError(400, 'The date and time cannot be in the future');
    if (at < last - 60000) throw new HttpError(400, 'The date and time cannot be earlier than the previous update');
  }
  if (b.eta !== undefined) {
    if (b.eta && !isDate(b.eta)) throw new HttpError(400, 'Pick a valid expected delivery date');
    o.eta = b.eta;
  }
  if (b.courier !== undefined) o.courier = text(b.courier, 40, 'Courier', false);
  if (b.trackingId !== undefined) o.trackingId = text(b.trackingId, 40, 'Tracking number', false);
  if (moved) {
    if (status === 'cancelled') {
      o.reason = o.status === 'pending' ? 'Payment could not be verified' : 'Cancelled by the store';
      for (const it of o.items) { const p = db.products.find(p => p.id === it.id); if (p) p.stock += it.qty; }   // put stock back
    }
    if (status === 'confirmed' && !o.eta) o.eta = dateInIndia(Date.now() + db.settings.deliveryDays * 86400e3);
    o.status = status;
  }
  if (moved || location || note) o.history.push({ status, at: Math.max(at, last), location, note, ...(moved ? {} : { update: true }) });
  if (location) o.location = location;
  o.updatedAt = Date.now();
}

function cleanOptions(list) {
  if (!Array.isArray(list)) return [];
  if (list.length > 4) throw new HttpError(400, 'A product can have up to 4 options');
  const seen = new Set(), unique = (set, name, what) => {
    if (set.has(name.toLowerCase())) throw new HttpError(400, `${what} "${name}" is listed twice`);
    set.add(name.toLowerCase());
  };
  return list.map(o => {
    const name = text(o?.name, 30, 'Option name'), values = new Set();
    unique(seen, name, 'Option');
    if (!Array.isArray(o.values) || !o.values.length || o.values.length > 20) throw new HttpError(400, `${name} needs 1 to 20 choices`);
    return { name, values: o.values.map(v => {
      const value = text(v?.name, 30, `${name} choice`);
      unique(values, value, name);
      if (v.images?.length > 6) throw new HttpError(400, `${value} can have up to 6 pictures`);
      return { name: value, hex: /^#[0-9a-f]{6}$/i.test(v.hex) ? v.hex : '', images: (Array.isArray(v.images) ? v.images : []).map(keepImage) };
    }) };
  });
}
function cleanProduct(b) {
  if (Array.isArray(b.images) && b.images.length > 6) throw new HttpError(400, 'A product can have up to 6 main pictures');
  return { name: text(b.name, 60, 'Name'), category: text(b.category, 30, 'Category'),
    price: num(b.price, 'Price'), compareAt: num(b.compareAt || 0, 'Old price'), stock: num(b.stock, 'Stock', 1e5),
    tagline: text(b.tagline, 100, 'Tagline', false), description: text(b.description, 700, 'Description', false),
    model: MODELS.includes(b.model) ? b.model : 'speaker',
    options: cleanOptions(b.options ?? fromColors(b.colors)),
    featured: !!b.featured, active: !!b.active,
    images: (Array.isArray(b.images) ? b.images : []).map(keepImage) };
}

function cleanBanner(b) {
  const link = String(b.link || '');
  return { title: text(b.title, 70, 'Title', false), text: text(b.text, 160, 'Text', false),
    button: text(b.button, 24, 'Button label', false), link: link.startsWith('#/') ? link.slice(0, 200) : '',
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : '#1f5fd6', place: b.place === 'middle' ? 'middle' : 'top',
    image: b.image ? keepImage(b.image) : '', active: !!b.active };
}

/* ---------- CSV import: rows with a known name update that product, others are added ---------- */
const yes = v => !/^(no|false|0|hidden)$/i.test(String(v).trim());
function importRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new HttpError(400, 'The file has no product rows');
  if (rows.length > 500) throw new HttpError(400, 'Import up to 500 products at a time');
  let added = 0, updated = 0; const errors = [];
  rows.forEach((r, i) => {
    try {
      const has = k => String(r?.[k] ?? '').trim() !== '';
      const old = db.products.find(p => p.name.toLowerCase() === String(r?.name ?? '').trim().toLowerCase());
      const base = old || { category: '', price: '', compareAt: 0, stock: 0, tagline: '', description: '', model: 'bag',
        options: [], images: [], featured: false, active: true };
      const next = { ...base };
      for (const [col, key] of [['name', 'name'], ['category', 'category'], ['price', 'price'], ['old_price', 'compareAt'],
        ['stock', 'stock'], ['tagline', 'tagline'], ['description', 'description'], ['picture', 'model']])
        if (has(col)) next[key] = String(r[col]).trim();
      for (const k of ['price', 'compareAt', 'stock']) if (typeof next[k] === 'string') next[k] = next[k].replace(/[₹,\s]/g, '');
      if (next.price === '') throw new HttpError(400, 'Price is required');
      const split = v => String(v).split('|').map(x => x.trim()).filter(Boolean);
      // pictures already added to a choice are kept when its name stays the same
      const choice = (option, name, hex) => {
        const was = base.options.find(o => o.name.toLowerCase() === option.toLowerCase())?.values.find(v => v.name.toLowerCase() === name.toLowerCase());
        return { name, hex: hex || was?.hex || '', images: was?.images || [] };
      };
      let colour = next.options.filter(o => /^colou?r$/i.test(o.name)), others = next.options.filter(o => !/^colou?r$/i.test(o.name));
      if (has('colors')) colour = [{ name: 'Colour', values: split(r.colors).map(x => { const [n, hex] = x.split(':'); return choice('Colour', n.trim(), (hex || '').trim()); }) }];
      if (has('options')) others = String(r.options).split(';').filter(x => x.trim()).map(x => {
        const [name, ...rest] = x.split(':');
        return { name: name.trim(), values: split(rest.join(':')).map(v => choice(name.trim(), v)) };
      });
      next.options = [...colour, ...others];
      if (has('image_urls')) next.images = String(r.image_urls).split('|').map(x => x.trim()).filter(Boolean);
      if (has('featured')) next.featured = yes(r.featured);
      if (has('visible')) next.active = yes(r.visible);
      const clean = cleanProduct(next);
      if (old) { Object.assign(old, clean); updated++; }
      else { db.products.push({ id: 'p-' + crypto.randomBytes(5).toString('hex'), ...clean }); added++; }
    } catch (e) { if (!e.status) throw e; errors.push(`Row ${i + 2}: ${e.message}`); }
  });
  return { added, updated, errors };
}

/* ---------- backup and restore ---------- */
// pictures travel inside the file, so it works on a brand-new server
function inline(src) {
  if (!src.startsWith('img/')) return src;
  const file = path.join(UPLOADS, src.slice(4));
  if (!fs.existsSync(file)) return '';
  const ext = path.extname(file).slice(1);
  return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,` + fs.readFileSync(file).toString('base64');
}
function backup(kind) {
  const file = { app: 'store-backup', kind, createdAt: Date.now() };
  if (kind === 'orders') return { ...file, orders: db.orders };
  file.reviews = db.reviews;
  const shop = { ...file, settings: db.settings,
    products: db.products.map(p => ({ ...p, images: p.images.map(inline).filter(Boolean),
      options: p.options.map(o => ({ ...o, values: o.values.map(v => ({ ...v, images: v.images.map(inline).filter(Boolean) })) })) })),
    banners: db.banners.map(b => ({ ...b, image: b.image ? inline(b.image) : '' })) };
  return kind === 'full' ? { ...shop, orders: db.orders } : shop;
}
const STATUS = Object.keys(NEXT);
function cleanOrder(o) {
  if (!/^(OD|NC-)[A-F0-9]{4,20}$/.test(o?.id) || !STATUS.includes(o.status)) throw new HttpError(400, 'Not a valid order');
  const c = o.customer || {}, s = (v, n = 300) => String(v ?? '').slice(0, n);
  if (!Array.isArray(o.items) || !o.items.length) throw new HttpError(400, 'Order has no items');
  return { id: o.id, createdAt: num(o.createdAt, 'Date', 1e14), status: o.status, reason: s(o.reason),
    customer: Object.fromEntries(['name', 'phone', 'email', 'address', 'city', 'pin'].map(k => [k, s(c[k])])),
    items: o.items.slice(0, 30).map(i => ({ id: s(i.id, 40), name: s(i.name, 60), color: s(i.color, 200), price: num(i.price, 'Price'), qty: num(i.qty, 'Quantity', 20) })),
    subtotal: num(o.subtotal, 'Subtotal'), shipping: num(o.shipping, 'Delivery'), total: num(o.total, 'Total'),
    payment: s(o.payment, 30), utr: s(o.utr, 30),
    eta: isDate(o.eta) ? o.eta : '', courier: s(o.courier, 40), trackingId: s(o.trackingId, 40), location: s(o.location, 80),
    updatedAt: Number(o.updatedAt) || undefined,
    history: (Array.isArray(o.history) ? o.history : [{ status: 'pending', at: o.createdAt }]).slice(0, 200).filter(h => STATUS.includes(h?.status))
      .map(h => ({ status: h.status, at: Number(h.at) || null, location: s(h.location, 80), note: s(h.note, 160), ...(h.update ? { update: true } : {}) })),
    screenshot: /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(o.screenshot) && o.screenshot.length <= 7e5 ? o.screenshot : '' };
}
function upsert(list, item) {
  const i = list.findIndex(x => x.id === item.id);
  i < 0 ? list.push(item) : list[i] = item;
}
const keepId = (id, prefix) => new RegExp(`^${prefix}-[\\w-]{1,30}$`).test(id) ? id : `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
// the panel sends one record per request, so large backups never hit the size limit
function restore({ type, item, products, banners }) {
  if (type === 'product') upsert(db.products, { id: keepId(item?.id, 'p'), ...cleanProduct(item || {}) });
  else if (type === 'banner') upsert(db.banners, { id: keepId(item?.id, 'b'), ...cleanBanner(item || {}) });
  else if (type === 'review') {
    const r = item || {}, s = (v, n) => String(v ?? '').slice(0, n);
    upsert(db.reviews, { id: keepId(r.id, 'r'), productId: s(r.productId, 40), orderId: s(r.orderId, 24), name: s(r.name, 40),
      rating: stars(r.rating), title: s(r.title, 80), text: s(r.text, 600), createdAt: num(r.createdAt, 'Date', 1e14), hidden: !!r.hidden });
  }
  else if (type === 'order') {
    const order = cleanOrder(item);
    if (db.orders.some(o => o.id === order.id)) return false;   // the live copy is newer, keep it
    db.orders.push(order);
    db.orders.sort((a, b) => b.createdAt - a.createdAt);
  } else if (type === 'settings') {
    const s = item || {};
    const next = { storeName: text(s.storeName, 30, 'Store name'), announcement: text(s.announcement, 140, 'Announcement', false),
      upiId: text(s.upiId, 80, 'UPI ID'), supportPhone: text(s.supportPhone, 20, 'Support phone', false),
      shippingFee: num(s.shippingFee, 'Delivery fee'), freeShippingOver: num(s.freeShippingOver, 'Free delivery limit'),
      deliveryDays: num(s.deliveryDays ?? db.settings.deliveryDays, 'Delivery days', 60) };
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s.qrImage) && s.qrImage.length <= 7e5) next.qrImage = s.qrImage;
    db.settings = { ...db.settings, ...next };
  } else if (type === 'prune') {   // drop anything that was not in the backup file
    if (Array.isArray(products) && products.length) db.products = db.products.filter(p => products.includes(p.id));
    if (Array.isArray(banners)) db.banners = db.banners.filter(b => banners.includes(b.id));
    // and put them back in the order the file had them
    if (Array.isArray(products)) db.products.sort((a, b) => products.indexOf(a.id) - products.indexOf(b.id));
    if (Array.isArray(banners)) db.banners.sort((a, b) => banners.indexOf(a.id) - banners.indexOf(b.id));
  } else throw new HttpError(400, 'Unknown record');
  return true;
}

async function ownerApi(req, res, url) {
  if (req.method !== 'GET' && req.headers['x-owner'] !== '1') throw new HttpError(403, 'Forbidden');

  if (url === '/api/login' && req.method === 'POST') {
    const ip = req.socket.remoteAddress;
    const a = attempts.get(ip) || { n: 0, until: 0 };
    if (a.until > Date.now()) throw new HttpError(429, 'Too many attempts. Try again in a few minutes');
    const b = await readBody(req, 2000);
    if (!checkPassword(String(b.password || ''), db.owner)) {
      a.n++; if (a.n >= 5) { a.until = Date.now() + 5 * 60000; a.n = 0; }
      attempts.set(ip, a);
      throw new HttpError(401, 'Wrong password');
    }
    attempts.delete(ip);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Date.now() + 12 * 3600e3);
    return json(res, 200, { ok: true }, { 'Set-Cookie': setCookie(req, token, 12 * 3600) });
  }

  if (!authed(req)) throw new HttpError(401, 'Please sign in');

  if (url === '/api/logout' && req.method === 'POST') {
    sessions.delete(cookie(req));
    return json(res, 200, { ok: true }, { 'Set-Cookie': setCookie(req, '', 0) });
  }
  if (url === '/api/data' && req.method === 'GET')
    return json(res, 200, { products: db.products, banners: db.banners, reviews: db.reviews, settings: db.settings,
      orders: db.orders.map(({ screenshot, ...o }) => ({ ...o, hasScreenshot: !!screenshot })) });
  if (url === '/api/events' && req.method === 'GET') return sse(req, res, 'owner');

  const ex = /^\/api\/export\/(products|orders|full)$/.exec(url);
  if (ex && req.method === 'GET') return json(res, 200, backup(ex[1]));
  if (url === '/api/restore' && req.method === 'POST') {
    const added = restore(await readBody(req, 15e6));
    save(); broadcast('catalog');
    return json(res, 200, { added });
  }
  if (url === '/api/import' && req.method === 'POST') {
    const result = importRows((await readBody(req)).rows);
    save(); broadcast('catalog');
    return json(res, 200, result);
  }
  if (url === '/api/banners' && req.method === 'POST') {
    if (db.banners.length >= 20) throw new HttpError(400, 'Keep it to 20 banners or fewer');
    db.banners.push({ id: 'b-' + crypto.randomBytes(5).toString('hex'), ...cleanBanner(await readBody(req)) });
    save(); broadcast('catalog'); return json(res, 201, { ok: true });
  }
  const bm = /^\/api\/banners\/([\w-]+)(\/up)?$/.exec(url);
  if (bm) {
    const i = db.banners.findIndex(b => b.id === bm[1]);
    if (i < 0) throw new HttpError(404, 'Banner not found');
    if (bm[2] && req.method === 'POST') { if (i > 0) [db.banners[i - 1], db.banners[i]] = [db.banners[i], db.banners[i - 1]]; }
    else if (req.method === 'PUT') db.banners[i] = { id: bm[1], ...cleanBanner(await readBody(req)) };
    else if (req.method === 'DELETE') db.banners.splice(i, 1);
    else throw new HttpError(405, 'Not allowed');
    save(); broadcast('catalog'); return json(res, 200, { ok: true });
  }
  if (url === '/api/announcement' && req.method === 'PUT') {
    db.settings.announcement = text((await readBody(req, 2000)).announcement, 140, 'Announcement', false);
    save(); broadcast('catalog'); return json(res, 200, { ok: true });
  }

  if (url === '/api/products' && req.method === 'POST') {
    const p = { id: 'p-' + crypto.randomBytes(5).toString('hex'), ...cleanProduct(await readBody(req, 30e6)) };
    db.products.push(p); save(); broadcast('catalog');
    return json(res, 201, p);
  }
  let m = /^\/api\/products\/([\w-]+)$/.exec(url);
  if (m) {
    const i = db.products.findIndex(p => p.id === m[1]);
    if (i < 0) throw new HttpError(404, 'Product not found');
    if (req.method === 'PUT') db.products[i] = { id: m[1], ...cleanProduct(await readBody(req, 30e6)) };
    else if (req.method === 'DELETE') db.products.splice(i, 1);
    else throw new HttpError(405, 'Not allowed');
    save(); broadcast('catalog'); return json(res, 200, { ok: true });
  }
  m = /^\/api\/orders\/((?:NC-|OD)[A-F0-9]+)\/screenshot$/.exec(url);
  if (m && req.method === 'GET') return json(res, 200, { image: db.orders.find(o => o.id === m[1])?.screenshot || '' });
  m = /^\/api\/orders\/((?:NC-|OD)[A-F0-9]+)(?:\/history\/(\d+))?$/.exec(url);
  if (m && (req.method === 'PUT' || req.method === 'DELETE')) {
    const o = db.orders.find(o => o.id === m[1]);
    if (!o) throw new HttpError(404, 'Order not found');
    if (req.method === 'PUT' && !m[2]) track(o, await readBody(req, 4000));
    else if (req.method === 'DELETE' && o.history[m[2]]?.update) {   // only location updates can be removed
      o.history.splice(Number(m[2]), 1);
      o.location = [...o.history].reverse().find(h => h.location)?.location || '';
      o.updatedAt = Date.now();
    } else throw new HttpError(405, 'Not allowed');
    save(); broadcast('orders'); broadcast('catalog');
    return json(res, 200, { ok: true });
  }
  m = /^\/api\/reviews\/([\w-]+)$/.exec(url);
  if (m) {
    const i = db.reviews.findIndex(r => r.id === m[1]);
    if (i < 0) throw new HttpError(404, 'Review not found');
    if (req.method === 'PUT') db.reviews[i].hidden = !!(await readBody(req, 1000)).hidden;
    else if (req.method === 'DELETE') db.reviews.splice(i, 1);
    else throw new HttpError(405, 'Not allowed');
    save(); broadcast('catalog'); return json(res, 200, { ok: true });
  }
  if (url === '/api/settings' && req.method === 'PUT') {
    const b = await readBody(req, 1e6);
    const qrImage = String(b.qrImage || db.settings.qrImage);
    if (qrImage.length > 7e5 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(qrImage)) throw new HttpError(400, 'QR must be an image under 500 KB');
    db.settings = { ...db.settings, qrImage, upiId: text(b.upiId, 80, 'UPI ID'), supportPhone: text(b.supportPhone, 20, 'Support phone', false), storeName: text(b.storeName, 30, 'Store name'), shippingFee: num(b.shippingFee, 'Shipping fee'), freeShippingOver: num(b.freeShippingOver, 'Free shipping limit'), deliveryDays: num(b.deliveryDays, 'Delivery days', 60) };
    save(); broadcast('catalog'); return json(res, 200, { ok: true });
  }
  if (url === '/api/clear' && req.method === 'POST') {
    const b = await readBody(req, 2000);
    if (!checkPassword(String(b.password || ''), db.owner)) throw new HttpError(400, 'Wrong password. Nothing was deleted');
    Object.assign(db, { products: [], banners: [], orders: [], reviews: [] });
    save();
    for (const f of fs.readdirSync(UPLOADS)) fs.unlinkSync(path.join(UPLOADS, f));
    broadcast('orders'); broadcast('catalog'); return json(res, 200, { ok: true });
  }
  if (url === '/api/password' && req.method === 'PUT') {
    const b = await readBody(req, 2000);
    if (!checkPassword(String(b.current || ''), db.owner)) throw new HttpError(400, 'Current password is wrong');
    if (String(b.next || '').length < 8) throw new HttpError(400, 'New password needs at least 8 characters');
    db.owner = hashPassword(String(b.next)); save();
    const mine = cookie(req); for (const t of sessions.keys()) if (t !== mine) sessions.delete(t);
    return json(res, 200, { ok: true });
  }
  throw new HttpError(404, 'Not found');
}

/* ---------- static + events ---------- */
function sse(req, res, group) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  res.write(': ok\n\n');
  listeners[group].add(res);
  req.on('close', () => listeners[group].delete(res));
}
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };
function serve(res, root, url) {
  const file = path.join(root, url.endsWith('/') ? url + 'index.html' : url);
  if (!file.startsWith(root + path.sep) || !TYPES[path.extname(file)]) throw new HttpError(404, 'Not found');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}
const DIR = n => path.join(__dirname, n);

function appManifest(res) {
  const name = db.settings.storeName;
  res.writeHead(200, { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' });
  res.end(JSON.stringify({ id: '/', name, short_name: name.slice(0, 12), description: `Shop online at ${name}`,
    start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#ffffff', theme_color: '#1f5fd4',
    categories: ['shopping'],
    icons: [192, 512].flatMap(n => ['any', 'maskable'].map(purpose => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))) }));
}
function assetLinks(res) {
  fs.readFile(path.join(__dirname, 'assetlinks.json'), (err, data) => {
    res.writeHead(err ? 404 : 200, { 'Content-Type': err ? 'text/plain' : 'application/json' });
    res.end(err ? 'Not found' : data);
  });
}

/* a shared product link: chat apps read the name, price and photo, people are sent on to the product */
function sharePage(req, res, id) {
  const p = db.products.find(p => p.id === id && p.active);
  if (!p) { res.writeHead(302, { Location: '../' }); return res.end(); }
  const h = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const origin = `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${req.headers.host}`;
  const first = p.images[0] || p.options.flatMap(o => o.values).find(v => v.images.length)?.images[0];
  const image = first && (first.startsWith('img/') ? `${origin}/${first}` : first);
  const title = `${p.name} - ₹${p.price.toLocaleString('en-IN')}`;
  const about = `${p.tagline || p.category} | ${db.settings.storeName}`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${h(title)}</title>
<meta property="og:type" content="product"><meta property="og:title" content="${h(title)}"><meta property="og:description" content="${h(about)}">
<meta property="og:url" content="${h(`${origin}/p/${p.id}`)}">${image ? `<meta property="og:image" content="${h(image)}"><meta name="twitter:card" content="summary_large_image">` : ''}
</head><body><a href="../#/p/${p.id}">${h(title)}</a><script>location.replace('../#/p/${p.id}')</script></body></html>`);
}

function app(kind) {
  return async (req, res) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Referrer-Policy', 'same-origin');
      let url = decodeURIComponent(req.url.split('?')[0]);
      let site = kind;
      if (SINGLE) {
        if (url === '/owner') { res.writeHead(301, { Location: '/owner/' }); return res.end(); }
        if (url.startsWith('/owner/')) { site = 'owner'; url = url.slice(6); }
      }
      const pic = /^\/img\/([a-f0-9]{24}\.(png|jpg|webp))$/.exec(url);
      if (pic) {
        const file = path.join(UPLOADS, pic[1]);
        if (!fs.existsSync(file)) throw new HttpError(404, 'Not found');
        res.writeHead(200, { 'Content-Type': IMAGES['.' + pic[2]], 'Cache-Control': 'public, max-age=31536000, immutable' });
        return fs.createReadStream(file).pipe(res);
      }
      if (url.startsWith('/api/')) {
        if (site === 'owner') return await ownerApi(req, res, url);
        if (url === '/api/events') return sse(req, res, 'store');
        return await storeApi(req, res, url);
      }
      const shared = site === 'store' && /^\/p\/([\w-]+)$/.exec(url);
      if (shared) return sharePage(req, res, shared[1]);
      if (site === 'store' && url === '/manifest.webmanifest') return appManifest(res);
      // proves to Android that the app and this website belong together; the file comes with the APK download
      if (site === 'store' && url === '/.well-known/assetlinks.json') return assetLinks(res);
      serve(res, DIR(site), url);
    } catch (e) {
      if (!e.status) console.error(e);
      if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong' });
    }
  };
}

http.createServer(app('store')).listen(STORE_PORT, HOST, () => {
  console.log(`Store:        http://localhost:${STORE_PORT}`);
  if (SINGLE) console.log(`Owner panel:  http://localhost:${STORE_PORT}/owner/`);
});
if (!SINGLE) http.createServer(app('owner')).listen(OWNER_PORT, HOST, () => console.log(`Owner panel:  http://localhost:${OWNER_PORT}`));
