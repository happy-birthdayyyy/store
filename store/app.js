import { art } from './art.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹' + Number(n).toLocaleString('en-IN');
const view = $('#view');

async function api(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let data = { settings: {}, products: [] };
let cart = read('shop-cart', []);
let myOrders = read('shop-orders', []);         // [{id, phone}] placed from this device
let address = {};
const filters = { max: 0, stock: false, deals: false, sort: 'popular' };

const find = id => data.products.find(p => p.id === id);
const picture = (p, color) => p.images[0] || art(p.model, p.colors.find(c => c.name === color)?.hex || p.colors[0].hex);
const off = p => p.compareAt > p.price ? Math.round((1 - p.price / p.compareAt) * 100) : 0;
const priceHTML = p => `<span class="price"><b>${money(p.price)}</b>${off(p) ? `<s>${money(p.compareAt)}</s><em>${off(p)}% off</em>` : ''}</span>`;
const card = p => `<a class="item" href="#/p/${encodeURIComponent(p.id)}">
  <img src="${esc(picture(p))}" alt="" loading="lazy"><span class="name">${esc(p.name)}</span><small>${esc(p.tagline)}</small>${priceHTML(p)}
  ${p.stock < 1 ? '<span class="warn">Sold out</span>' : p.stock <= 5 ? `<span class="warn">Only ${p.stock} left</span>` : ''}</a>`;

function saveCart() {
  write('shop-cart', cart);
  $('#count').textContent = cart.reduce((s, l) => s + l.qty, 0);
}
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}
function addToCart(p, color) {
  const have = cart.filter(l => l.id === p.id).reduce((s, l) => s + l.qty, 0);
  if (have >= Math.min(p.stock, 20)) { toast(`Only ${p.stock} of ${p.name} available`); return false; }
  const line = cart.find(l => l.id === p.id && l.color === color);
  line ? line.qty++ : cart.push({ id: p.id, color, qty: 1 });
  saveCart(); return true;
}
function totals() {
  const sub = cart.reduce((s, l) => s + find(l.id).price * l.qty, 0);
  const saved = cart.reduce((s, l) => { const p = find(l.id); return s + (off(p) ? (p.compareAt - p.price) * l.qty : 0); }, 0);
  const ship = sub >= data.settings.freeShippingOver ? 0 : data.settings.shippingFee;
  return { sub, saved, ship, total: sub + ship };
}
function priceBox(button = '') {
  const t = totals();
  return `<aside class="panel"><h2>Price details</h2>
    <div class="sum"><span>Items</span><span>${money(t.sub)}</span></div>
    <div class="sum"><span>Delivery</span><span>${t.ship ? money(t.ship) : 'Free'}</span></div>
    <div class="sum total"><span>Total amount</span><span>${money(t.total)}</span></div>
    ${t.saved ? `<p style="color:var(--green);font-weight:700;margin-bottom:10px">You save ${money(t.saved)}</p>` : ''}${button}</aside>`;
}

/* ---------- pages ---------- */
const banner = b => {
  const inner = `${b.image ? `<img src="${esc(b.image)}" alt="${esc(b.title ? '' : 'Offer')}">` : ''}
    <div>${b.title ? `<h2>${esc(b.title)}</h2>` : ''}${b.text ? `<p>${esc(b.text)}</p>` : ''}${b.button && b.link ? `<span>${esc(b.button)}</span>` : ''}</div>`;
  const cls = `banner ${b.image ? 'photo-banner' : ''} ${b.title || b.text ? 'worded' : ''}`;
  return b.link ? `<a class="${cls}" style="background:${esc(b.color)}" href="${esc(b.link)}">${inner}</a>` : `<div class="${cls}" style="background:${esc(b.color)}">${inner}</div>`;
};
let slide = 0, slider;
function startSlider() {
  clearInterval(slider);
  const track = $('.slides'); if (!track) return;
  const n = track.children.length;
  const go = i => {
    slide = (i + n) % n;
    track.scrollTo({ left: slide * track.clientWidth });
    $$('.dots button').forEach((d, k) => d.setAttribute('aria-current', k === slide));
  };
  $$('[data-move]').forEach(b => b.onclick = () => go(slide + Number(b.dataset.move)));
  $$('.dots button').forEach((b, i) => b.onclick = () => go(i));
  track.onscroll = () => { slide = Math.round(track.scrollLeft / track.clientWidth); $$('.dots button').forEach((d, k) => d.setAttribute('aria-current', k === slide)); };
  go(Math.min(slide, n - 1));
  if (n > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    slider = setInterval(() => { if (!track.isConnected) clearInterval(slider); else if (!track.parentElement.matches(':hover, :focus-within')) go(slide + 1); }, 5000);
}
function home() {
  const deals = data.products.filter(off).sort((a, b) => off(b) - off(a)).slice(0, 6);
  const featured = data.products.filter(p => p.featured).slice(0, 6);
  const top = data.banners.filter(b => b.place === 'top'), middle = data.banners.filter(b => b.place === 'middle');
  view.innerHTML = `${top.length ? `<section class="slider" aria-label="Offers"><div class="slides">${top.map(banner).join('')}</div>
      ${top.length > 1 ? `<button class="arrow prev" data-move="-1" aria-label="Previous offer">‹</button><button class="arrow next" data-move="1" aria-label="Next offer">›</button>
      <div class="dots">${top.map((_, i) => `<button aria-label="Offer ${i + 1}"></button>`).join('')}</div>` : ''}</section>` : ''}
    ${deals.length ? `<section class="panel section"><h2>Top deals</h2><div class="grid">${deals.map(card).join('')}</div></section>` : ''}
    ${middle.map(banner).join('')}
    ${featured.length ? `<section class="panel section"><h2>Featured</h2><div class="grid">${featured.map(card).join('')}</div></section>` : ''}
    <section class="panel"><h2>All products</h2><div class="grid">${data.products.map(card).join('') || '<p>No products yet.</p>'}</div></section>`;
  startSlider();
}

function listing(category, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = data.products.filter(p => (!category || p.category === category) &&
    words.every(w => `${p.name} ${p.category} ${p.tagline} ${p.description} ${p.colors.map(c => c.name).join(' ')}`.toLowerCase().includes(w)));
  const title = query ? `Results for "${query}"` : category;
  view.innerHTML = `<div class="listing"><aside class="panel filters"><h2>Filters</h2>
      <fieldset><legend>Price</legend>${[0, 1000, 5000, 20000].map(v => `<label><input type="radio" name="max" value="${v}" ${filters.max === v ? 'checked' : ''}> ${v ? 'Under ' + money(v) : 'Any price'}</label>`).join('')}</fieldset>
      <fieldset><legend>Availability</legend><label><input type="checkbox" name="stock" ${filters.stock ? 'checked' : ''}> In stock only</label>
      <label><input type="checkbox" name="deals" ${filters.deals ? 'checked' : ''}> On offer</label></fieldset></aside>
    <section class="panel"><div class="toolbar"><div><h1>${esc(title)}</h1><span class="muted" id="found"></span></div>
      <label>Sort by <select id="sort">${[['popular', 'Featured'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['off', 'Discount']].map(([v, l]) => `<option value="${v}" ${filters.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="grid" id="results"></div></section></div>`;
  const show = () => {
    const sorters = { popular: (a, b) => b.featured - a.featured, low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price, off: (a, b) => off(b) - off(a) };
    const list = matches.filter(p => (!filters.max || p.price < filters.max) && (!filters.stock || p.stock > 0) && (!filters.deals || off(p))).sort(sorters[filters.sort]);
    $('#found').textContent = `${list.length} product${list.length === 1 ? '' : 's'}`;
    $('#results').innerHTML = list.map(card).join('') || '<p>No products found. Try another word or clear the filters.</p>';
  };
  view.querySelector('.listing').onchange = e => {
    if (e.target.name === 'max') filters.max = Number(e.target.value);
    if (e.target.name === 'stock' || e.target.name === 'deals') filters[e.target.name] = e.target.checked;
    if (e.target.id === 'sort') filters.sort = e.target.value;
    show();
  };
  show();
}

let chosen = '';
function product(id) {
  const p = find(id);
  if (!p) return view.innerHTML = '<div class="panel center"><h1>This product is no longer available</h1><a class="btn" href="#/">Go to home</a></div>';
  if (!p.colors.some(c => c.name === chosen)) chosen = p.colors[0].name;
  const similar = data.products.filter(x => x.category === p.category && x.id !== p.id).slice(0, 5);
  view.innerHTML = `<div class="panel section product"><div class="gallery"><img class="photo" id="photo" src="${esc(picture(p, chosen))}" alt="${esc(p.name)}">
    ${p.images.length > 1 ? `<div class="thumbs">${p.images.map((src, i) => `<button data-pic="${i}" aria-pressed="${!i}" aria-label="Photo ${i + 1}"><img src="${esc(src)}" alt=""></button>`).join('')}</div>` : ''}</div>
    <div class="info"><a class="muted" href="#/c/${encodeURIComponent(p.category)}">${esc(p.category)}</a><h1>${esc(p.name)}</h1><p class="muted">${esc(p.tagline)}</p>${priceHTML(p)}
      <p>${totals().ship === 0 && cart.length ? 'Free delivery' : p.price >= data.settings.freeShippingOver ? 'Free delivery' : `Delivery ${money(data.settings.shippingFee)}, free above ${money(data.settings.freeShippingOver)}`}</p>
      <div><b>Colour</b><div class="chips">${p.colors.map(c => `<button data-color="${esc(c.name)}" aria-pressed="${c.name === chosen}"><i style="background:${esc(c.hex)}"></i>${esc(c.name)}</button>`).join('')}</div></div>
      ${p.stock < 1 ? '<p class="warn">Sold out</p>' : p.stock <= 5 ? `<p class="warn">Hurry, only ${p.stock} left</p>` : ''}
      <div class="actions"><button class="btn add" id="add" ${p.stock < 1 ? 'disabled' : ''}>Add to cart</button><button class="btn buy" id="buy" ${p.stock < 1 ? 'disabled' : ''}>Buy now</button></div>
      <div><b>Description</b><p>${esc(p.description || p.tagline)}</p></div></div></div>
    ${similar.length ? `<section class="panel"><h2>Similar products</h2><div class="grid">${similar.map(card).join('')}</div></section>` : ''}`;
  $$('[data-color]').forEach(b => b.onclick = () => { chosen = b.dataset.color; product(id); });
  $$('[data-pic]').forEach(b => b.onclick = () => {
    $('#photo').src = p.images[b.dataset.pic];
    $$('[data-pic]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  $('#add').onclick = () => addToCart(p, chosen) && toast('Added to cart');
  $('#buy').onclick = () => { if (cart.some(l => l.id === p.id && l.color === chosen) || addToCart(p, chosen)) location.hash = '#/checkout'; };
}

const emptyCart = () => view.innerHTML = '<div class="panel center"><h1>Your cart is empty</h1><a class="btn" href="#/">Shop now</a></div>';
function cartPage() {
  if (!cart.length) return emptyCart();
  view.innerHTML = `<div class="split"><section class="panel"><h2>My cart</h2>${cart.map((l, i) => {
    const p = find(l.id);
    return `<div class="row"><img src="${esc(picture(p, l.color))}" alt=""><div><a href="#/p/${encodeURIComponent(p.id)}"><b>${esc(p.name)}</b></a><p class="muted">${esc(l.color)}</p>${priceHTML(p)}
      <div class="qty"><button data-q="-1" data-i="${i}" aria-label="Remove one">−</button><b>${l.qty}</b><button data-q="1" data-i="${i}" aria-label="Add one">+</button><button class="remove" data-q="0" data-i="${i}">Remove</button></div></div></div>`;
  }).join('')}</section>${priceBox('<a class="btn buy" style="display:block" href="#/checkout">Place order</a>')}</div>`;
  $$('[data-q]').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.i), l = cart[i], change = Number(b.dataset.q);
    if (change === 1 && !addToCart(find(l.id), l.color)) return;
    if (change === -1) l.qty--;
    if (change === 0 || l.qty < 1) cart.splice(i, 1);
    saveCart(); cartPage();
  });
}

const steps = at => `<div class="steps">${['1. Address', '2. Payment', '3. Verification'].map((s, i) => `<div class="${i <= at ? 'on' : ''}">${s}</div>`).join('')}</div>`;
const field = (name, label, extra = '') => `<label class="field">${label}<input name="${name}" value="${esc(address[name])}" ${extra}></label>`;
function checkout() {
  if (!cart.length) return emptyCart();
  view.innerHTML = `<div class="split"><section class="panel">${steps(0)}<h2>Delivery address</h2><form class="fields" id="addr">
    <div class="two">${field('name', 'Full name', 'required autocomplete="name"')}${field('phone', 'Phone number', 'required type="tel" autocomplete="tel" pattern="\\+?[\\d\\s\\-]{8,18}"')}</div>
    ${field('address', 'House, street, area', 'required autocomplete="street-address"')}
    <div class="two">${field('city', 'City', 'required autocomplete="address-level2"')}${field('pin', 'PIN code', 'required autocomplete="postal-code"')}</div>
    ${field('email', 'Email (optional)', 'type="email" autocomplete="email"')}
    <p class="err" role="alert"></p><button class="btn buy">Continue to payment</button></form></section>${priceBox()}</div>`;
  $('#addr').onsubmit = async e => {
    e.preventDefault();
    address = Object.fromEntries(new FormData(e.target));
    try { payment(await api('api/quote', { items: cart })); }
    catch (err) { $('.err').textContent = err.message; load(); }
  };
}

// shrink the screenshot in the browser so uploads stay small
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1000 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

let paying = false;
function payment(quote) {
  paying = true;                                // live updates must not wipe this page
  const s = data.settings;
  view.innerHTML = `<section class="panel">${steps(1)}<div class="pay">
    <div class="qrbox"><p>Pay exactly</p><p class="amount">${money(quote.total)}</p><img src="${esc(s.qrImage)}" alt="UPI payment QR code">
      <p>UPI ID: <b>${esc(s.upiId)}</b></p><button type="button" class="btn line" id="copy">Copy UPI ID</button></div>
    <div><h2>Scan, pay, then tell us</h2><ol>
        <li>Scan the QR with any UPI app. On this same phone, copy the UPI ID and pay to it.</li>
        <li>Enter the amount <b>${money(quote.total)}</b> and pay.</li>
        <li>Copy the UTR or transaction ID from your payment app and enter it below.</li></ol>
      <form class="fields" id="paid">
        <label class="field">UTR / transaction ID<input name="utr" required minlength="8" maxlength="30" autocomplete="off" placeholder="Usually 12 digits"></label>
        <label class="field">Payment screenshot (optional, helps us check faster)<input type="file" name="shot" accept="image/*"></label>
        <p class="err" role="alert"></p>
        <div class="actions"><button class="btn buy">I have paid, submit order</button><button type="button" class="btn line" id="back">Back</button></div>
        <p class="muted">Your order is confirmed after we check the payment.${s.supportPhone ? ` Problem paying? Call ${esc(s.supportPhone)}.` : ''}</p></form></div></div></section>`;
  scrollTo(0, 0);
  $('#copy').onclick = () => navigator.clipboard.writeText(s.upiId).then(() => toast('UPI ID copied'), () => toast(s.upiId));
  $('#back').onclick = () => { paying = false; checkout(); };
  $('#paid').onsubmit = async e => {
    e.preventDefault();
    const form = e.target, btn = $('.btn.buy', form); btn.disabled = true; $('.err', form).textContent = '';
    try {
      const file = form.elements.shot.files[0];
      let screenshot = '';
      if (file) screenshot = await shrink(file).catch(() => { throw new Error('That screenshot could not be read. Try another image'); });
      const o = await api('api/orders', { customer: address, items: cart, total: quote.total, utr: form.elements.utr.value, screenshot });
      myOrders = [{ id: o.id, phone: address.phone }, ...myOrders].slice(0, 20); write('shop-orders', myOrders);
      cart = []; saveCart(); paying = false;
      view.innerHTML = `<div class="panel center">${steps(2)}<h1>Payment submitted</h1><p class="code">${esc(o.id)}</p>
        <span class="status">Waiting for verification</span><p>We will check your payment of ${money(o.total)} and then confirm the order.<br>Save this order number.</p>
        <a class="btn" href="#/orders">View my orders</a></div>`;
    } catch (err) { $('.err', form).textContent = err.message; btn.disabled = false; }
  };
}

const LABEL = { pending: 'Checking your payment', confirmed: 'Order confirmed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled' };
const orderHTML = o => `<div class="row"><div><p class="code" style="font-size:1.05rem">${esc(o.id)}</p><span class="status ${esc(o.status)}">${LABEL[o.status] || esc(o.status)}</span>
  ${o.reason ? `<p class="warn">${esc(o.reason)}</p>` : ''}<p>${o.items.map(i => `${i.qty} × ${esc(i.name)} (${esc(i.color)})`).join('<br>')}</p>
  <p><b>${money(o.total)}</b> <span class="muted">on ${new Date(o.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span></p></div></div>`;
let ordersRun = 0;
async function ordersPage() {
  const run = ++ordersRun;
  view.innerHTML = `<div class="split"><section class="panel"><h2>My orders</h2><div id="list"><p class="muted">Loading…</p></div></section>
    <aside class="panel"><h2>Track another order</h2><form class="fields" id="track">
      <label class="field">Order number<input name="id" required></label><label class="field">Phone used at checkout<input name="phone" type="tel" required></label>
      <p class="err" role="alert"></p><button class="btn">Track</button></form></aside></div>`;
  $('#track').onsubmit = async e => {
    e.preventDefault();
    try { $('#list').innerHTML = orderHTML(await api('api/track', Object.fromEntries(new FormData(e.target)))); $('.err').textContent = ''; }
    catch (err) { $('.err').textContent = err.message; }
  };
  const found = await Promise.all(myOrders.map(o => api('api/track', o).catch(() => null)));
  if (run !== ordersRun || !$('#list')) return;
  $('#list').innerHTML = found.filter(Boolean).map(orderHTML).join('') || '<p class="muted">No orders from this device yet.</p>';
}

/* ---------- routing ---------- */
function route() {
  const [, page = '', ...rest] = location.hash.split('/');
  let arg = '';
  try { arg = decodeURIComponent(rest.join('/')); } catch {}
  paying = false;
  $$('#cats a').forEach(a => a.getAttribute('href') === location.hash ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (page === 'c') listing(arg, '');
  else if (page === 's') listing('', arg);
  else if (page === 'p') product(arg);
  else if (page === 'cart') cartPage();
  else if (page === 'checkout') checkout();
  else if (page === 'orders') ordersPage();
  else home();
  if (page !== 's') $('#q').value = '';
  else $('#q').value = arg;
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
$('#search').onsubmit = e => {
  e.preventDefault();
  const q = $('#q').value.trim();
  $('#q').blur();
  location.hash = q ? '#/s/' + encodeURIComponent(q) : '#/';
};

async function load() {
  data = await api('api/catalog');
  const s = data.settings;
  document.title = s.storeName;
  $$('[data-store]').forEach(e => e.textContent = s.storeName);
  $('#strip').textContent = s.announcement;
  $('#support').textContent = s.supportPhone ? `Support: ${s.supportPhone}` : '';
  const cats = [...new Set(data.products.map(p => p.category))];
  $('#cats').innerHTML = cats.map(c => `<a href="#/c/${encodeURIComponent(c)}"><img src="${esc(picture(data.products.find(p => p.category === c)))}" alt="">${esc(c)}</a>`).join('');
  $('#suggest').innerHTML = [...cats, ...data.products.map(p => p.name)].map(v => `<option value="${esc(v)}">`).join('');
  cart = cart.filter(l => find(l.id)?.stock > 0);
  cart.forEach(l => l.qty = Math.min(l.qty, find(l.id).stock));
  saveCart();
}
// redraw after owner changes, but never while someone is typing an address or paying
async function refresh() {
  await load();
  if (!paying && !/#\/(checkout|orders)/.test(location.hash)) route();
  if (location.hash === '#/orders') ordersPage();
}
try {
  await load(); route();
  new EventSource('api/events').onmessage = refresh;
} catch { view.innerHTML = '<p class="panel">The store could not load. Refresh the page to try again.</p>'; }
