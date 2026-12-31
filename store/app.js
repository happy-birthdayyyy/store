import { art } from './art.js';
import { openViewer } from './viewer.js';
import qrcode from './qrcode.js';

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
/* ---------- variants: each option (colour, size, anything) may bring its own pictures ---------- */
const picked = (p, pick = []) => p.options.map((o, i) => o.values.find(v => v.name === pick[i]));
const label = (p, pick) => p.options.map((o, i) => `${o.name}: ${pick[i]}`).join(', ');
function photos(p, pick) {
  const chosen = picked(p, pick), all = p.options.flatMap(o => o.values);
  const own = chosen.find(v => v?.images.length)?.images || (p.images.length ? p.images : all.find(v => v.images.length)?.images);
  return own || [art(p.model, chosen.find(v => v?.hex)?.hex || all.find(v => v.hex)?.hex || '#8a93a6')];
}
const picture = (p, pick) => photos(p, pick)[0];
// colours and picture choices start selected; a size or other plain choice must be tapped by the buyer
const startPick = (p, old = []) => p.options.map((o, i) => o.values.some(v => v.name === old[i]) ? old[i]
  : o.values.length === 1 || o.values.some(v => v.hex || v.images.length) ? o.values[0].name : undefined);
const off = p => p.compareAt > p.price ? Math.round((1 - p.price / p.compareAt) * 100) : 0;
const priceHTML = p => `<span class="price"><b>${money(p.price)}</b>${off(p) ? `<s>${money(p.compareAt)}</s><em>${off(p)}% off</em>` : ''}</span>`;
const ratingBadge = r => r?.count ? `<span class="rating"><b>${r.avg} ★</b> (${r.count})</span>` : '';
const when = ms => ms ? new Date(ms).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const day = d => new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const card = p => `<a class="item" href="#/p/${encodeURIComponent(p.id)}">
  <img src="${esc(picture(p))}" alt="" loading="lazy"><span class="name">${esc(p.name)}</span><small>${esc(p.tagline)}</small>${ratingBadge(p.rating)}${priceHTML(p)}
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
function addToCart(p, pick) {
  const missing = p.options.find((o, i) => !pick[i]);
  if (missing) { toast(`Please choose ${missing.name}`); return false; }
  const have = cart.filter(l => l.id === p.id).reduce((s, l) => s + l.qty, 0);
  if (have >= Math.min(p.stock, 20)) { toast(`Only ${p.stock} of ${p.name} available`); return false; }
  const color = label(p, pick);
  const line = cart.find(l => l.id === p.id && l.color === color);
  line ? line.qty++ : cart.push({ id: p.id, pick: [...pick], color, qty: 1 });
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

/* ---------- share a product ---------- */
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copied'); }
  catch { prompt('Copy this link', text); }
}
async function share(p) {
  const url = new URL('p/' + encodeURIComponent(p.id), location.origin + location.pathname).href;
  const text = `${p.name} for ${money(p.price)} on ${data.settings.storeName}`;
  if (navigator.share) {
    try { return await navigator.share({ title: p.name, text, url }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const e = encodeURIComponent;
  const apps = [['WhatsApp', `https://wa.me/?text=${e(text + ' ' + url)}`], ['Telegram', `https://t.me/share/url?url=${e(url)}&text=${e(text)}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`], ['X', `https://twitter.com/intent/tweet?url=${e(url)}&text=${e(text)}`],
    ['Email', `mailto:?subject=${e(p.name)}&body=${e(text + '\n' + url)}`]];
  const box = document.createElement('dialog');
  box.className = 'share';
  box.innerHTML = `<h2>Share this product</h2><p class="muted">${esc(p.name)}</p>
    <div class="apps">${apps.map(([name, link]) => `<a href="${esc(link)}" target="_blank" rel="noopener">${name}</a>`).join('')}<button type="button" data-copy>Copy link</button></div>
    <form method="dialog"><button class="btn line">Close</button></form>`;
  document.body.appendChild(box);
  box.onclose = () => box.remove();
  box.onclick = ev => {
    if (ev.target.closest('[data-copy]')) { copyText(url); box.close(); }
    else if (ev.target === box || ev.target.closest('a')) box.close();
  };
  box.showModal();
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
  // the slider is as tall as the banner on screen, so no banner gets empty bands or is cut
  const fit = () => { const h = track.children[slide]?.offsetHeight; if (h) track.style.height = h + 'px'; };
  const sizes = new ResizeObserver(fit);
  [...track.children].forEach(c => sizes.observe(c));
  const go = i => {
    slide = (i + n) % n;
    fit();
    track.scrollTo({ left: slide * track.clientWidth });
    $$('.dots button').forEach((d, k) => d.setAttribute('aria-current', k === slide));
  };
  $$('[data-move]').forEach(b => b.onclick = () => go(slide + Number(b.dataset.move)));
  $$('.dots button').forEach((b, i) => b.onclick = () => go(i));
  track.onscroll = () => { slide = Math.round(track.scrollLeft / track.clientWidth); fit(); $$('.dots button').forEach((d, k) => d.setAttribute('aria-current', k === slide)); };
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
    words.every(w => `${p.name} ${p.category} ${p.tagline} ${p.description} ${p.options.flatMap(o => o.values.map(v => v.name)).join(' ')}`.toLowerCase().includes(w)));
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

async function showReviews(p) {
  const list = await api('api/reviews/' + encodeURIComponent(p.id)).catch(() => null);
  const box = $('#reviews');
  if (!box || location.hash !== '#/p/' + encodeURIComponent(p.id)) return;
  if (!list?.length) return box.innerHTML = '<h2>Ratings and reviews</h2><p class="muted">No reviews yet. Buyers can review this after it is delivered.</p>';
  const avg = (list.reduce((s, r) => s + r.rating, 0) / list.length).toFixed(1);
  box.innerHTML = `<h2>Ratings and reviews</h2><div class="score"><div><b>${avg} ★</b><span class="muted">${list.length} review${list.length > 1 ? 's' : ''}</span></div>
    <div>${[5, 4, 3, 2, 1].map(n => { const c = list.filter(r => r.rating === n).length; return `<p>${n} ★ <i><u style="width:${c / list.length * 100}%"></u></i> ${c}</p>`; }).join('')}</div></div>
    ${list.map(r => `<article class="review"><p><span class="rating"><b>${r.rating} ★</b></span> <b>${esc(r.title)}</b></p>${r.text ? `<p>${esc(r.text)}</p>` : ''}
      <p class="muted">${esc(r.name)} · Verified buyer · ${new Date(r.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p></article>`).join('')}`;
}

let chosen = { id: '', pick: [] };
function product(id) {
  const p = find(id);
  if (!p) return view.innerHTML = '<div class="panel center"><h1>This product is no longer available</h1><a class="btn" href="#/">Go to home</a></div>';
  chosen = { id, pick: startPick(p, chosen.id === id ? chosen.pick : []) };
  const similar = data.products.filter(x => x.category === p.category && x.id !== p.id).slice(0, 5);
  // options with pictures (usually colour) are shown as a row of picture tiles, the rest as buttons
  const choice = (o, i) => {
    const tiles = o.values.some(v => v.images.length);
    const button = v => `<button type="button" data-option="${i}" data-value="${esc(v.name)}" aria-pressed="${chosen.pick[i] === v.name}" ${tiles ? `aria-label="${esc(v.name)}" title="${esc(v.name)}"` : ''}>
      ${tiles && v.images.length ? `<img src="${esc(v.images[0])}" alt="">` : `${v.hex ? `<i style="background:${esc(v.hex)}"></i>` : ''}<span>${esc(v.name)}</span>`}</button>`;
    return tiles
      ? `<div><p class="picked"><b>Selected ${esc(o.name)}:</b> <span data-picked="${i}">${esc(chosen.pick[i] || '')}</span></p>
          <div class="swatches"><div class="tilerow">${o.values.map(button).join('')}</div><button type="button" class="more" aria-label="More choices" hidden>›</button></div></div>`
      : `<div><p class="picked"><b>Select ${esc(o.name)}</b></p><div class="chips">${o.values.map(button).join('')}</div></div>`;
  };
  view.innerHTML = `<div class="panel section product"><div class="gallery">
      <div class="stage"><div class="strip" id="strip-photos"></div><button type="button" class="sharebtn" id="share"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg> Share</button></div>
      <div class="dots2" id="dots"></div><p class="muted hint">Tap the picture to see it full size and zoom</p></div>
    <div class="info"><a class="muted" href="#/c/${encodeURIComponent(p.category)}">${esc(p.category)}</a><h1>${esc(p.name)}</h1><p class="muted">${esc(p.tagline)}</p>${ratingBadge(p.rating)}${priceHTML(p)}
      ${p.stock > 0 ? `<p>Delivery by <b>${day(Date.now() + data.settings.deliveryDays * 86400e3)}</b> if ordered today</p>` : ''}
      <p>${totals().ship === 0 && cart.length ? 'Free delivery' : p.price >= data.settings.freeShippingOver ? 'Free delivery' : `Delivery ${money(data.settings.shippingFee)}, free above ${money(data.settings.freeShippingOver)}`}</p>
      ${p.options.map(choice).join('')}
      ${p.stock < 1 ? '<p class="warn">Sold out</p>' : p.stock <= 5 ? `<p class="warn">Hurry, only ${p.stock} left</p>` : ''}
      <div><b>Description</b><p>${esc(p.description || p.tagline)}</p></div>
      <div class="buybar"><button class="btn cartbtn" id="add" aria-label="Add to cart" title="Add to cart" ${p.stock < 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 3h3l2.6 11.5h10.6L20.5 9"/><circle cx="9.5" cy="19.5" r="1.6"/><circle cx="17" cy="19.5" r="1.6"/><path d="M13.5 3v7M10 6.5h7"/></svg></button><button class="btn buynow" id="buy" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Sold out' : `Buy at ${money(p.price)}`}</button></div></div></div>
    <section class="panel section" id="reviews"><h2>Ratings and reviews</h2></section>
    ${similar.length ? `<section class="panel"><h2>Similar products</h2><div class="grid">${similar.map(card).join('')}</div></section>` : ''}`;
  showReviews(p);

  const strip = $('#strip-photos');
  let list = [], at = 0;
  const mark = i => { at = i; $$('#dots i').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.pic) === i)); };
  const show = (i, smooth) => { strip.scrollTo({ left: i * strip.clientWidth, behavior: smooth ? 'smooth' : 'instant' }); mark(i); };
  const gallery = () => {
    const next = photos(p, chosen.pick);
    if (next.join() === list.join()) return;
    list = next;
    strip.innerHTML = list.map((src, i) => `<button type="button" data-open="${i}" aria-label="Open photo ${i + 1} full size"><img class="photo" src="${esc(src)}" alt="${esc(p.name)}"></button>`).join('');
    $('#dots').innerHTML = list.length > 1 ? list.map((_, i) => `<i data-pic="${i}"></i>`).join('') : '';
    show(0);
  };
  gallery();
  strip.onscroll = () => { const i = Math.round(strip.scrollLeft / strip.clientWidth); if (i !== at) mark(i); };
  strip.onclick = e => { const b = e.target.closest('[data-open]'); if (b) openViewer(list, Number(b.dataset.open), p.name, i => show(i)); };
  $$('[data-option]').forEach(b => b.onclick = () => {
    chosen.pick[b.dataset.option] = b.dataset.value;
    $$(`[data-option="${b.dataset.option}"]`).forEach(x => x.setAttribute('aria-pressed', x === b));
    const name = $(`[data-picked="${b.dataset.option}"]`);
    if (name) name.textContent = b.dataset.value;
    gallery();
  });
  $('#share').onclick = () => share(p);
  // the arrow appears only while there are more tiles off the right edge
  $$('.swatches').forEach(box => {
    const row = $('.tilerow', box), more = $('.more', box);
    const check = () => more.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 4;
    row.onscroll = check;
    new ResizeObserver(check).observe(row);
    more.onclick = () => row.scrollBy({ left: row.clientWidth * 0.8, behavior: 'smooth' });
  });
  $('#add').onclick = () => addToCart(p, chosen.pick) && toast('Added to cart');
  $('#buy').onclick = () => {
    const have = chosen.pick.every(Boolean) && cart.some(l => l.id === p.id && l.color === label(p, chosen.pick));
    if (have || addToCart(p, chosen.pick)) location.hash = '#/checkout';
  };
}

const emptyCart = () => view.innerHTML = '<div class="panel center"><h1>Your cart is empty</h1><a class="btn" href="#/">Shop now</a></div>';
function cartPage() {
  if (!cart.length) return emptyCart();
  view.innerHTML = `<div class="split"><section class="panel"><h2>My cart</h2>${cart.map((l, i) => {
    const p = find(l.id);
    return `<div class="row"><img src="${esc(picture(p, l.pick))}" alt=""><div><a href="#/p/${encodeURIComponent(p.id)}"><b>${esc(p.name)}</b></a><p class="muted">${esc(l.color)}</p>${priceHTML(p)}
      <div class="qty"><button data-q="-1" data-i="${i}" aria-label="Remove one">−</button><b>${l.qty}</b><button data-q="1" data-i="${i}" aria-label="Add one">+</button><button class="remove" data-q="0" data-i="${i}">Remove</button></div></div></div>`;
  }).join('')}</section>${priceBox('<a class="btn buy" style="display:block" href="#/checkout">Place order</a>')}</div>`;
  $$('[data-q]').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.i), l = cart[i], change = Number(b.dataset.q);
    if (change === 1 && !addToCart(find(l.id), l.pick)) return;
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
// a UPI payment link that already carries the amount, so the customer's app fills it in
function upiLink(amount) {
  const s = data.settings, id = String(s.upiId).trim();
  if (!/^[\w.\-]+@[\w.\-]+$/.test(id)) return '';
  return `upi://pay?pa=${id}&pn=${encodeURIComponent(s.storeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`${s.storeName} order`)}`;
}
function qrFor(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text); qr.make();
  return qr.createDataURL(8, 32);
}
function payment(quote) {
  paying = true;                                // live updates must not wipe this page
  const s = data.settings, link = upiLink(quote.total);
  view.innerHTML = `<section class="panel">${steps(1)}<div class="pay">
    <div class="qrbox"><p>Pay exactly</p><p class="amount">${money(quote.total)}</p><img src="${link ? qrFor(link) : esc(s.qrImage)}" alt="UPI payment QR code for ${money(quote.total)}">
      ${link ? `<p class="muted">The amount is filled in when you scan</p><a class="btn buy upiapp" href="${esc(link)}">Pay ${money(quote.total)} in UPI app</a>` : ''}
      <p>UPI ID: <b>${esc(s.upiId)}</b></p><button type="button" class="btn line" id="copy">Copy UPI ID</button></div>
    <div><h2>Scan, pay, then tell us</h2><ol>
        <li>Scan the QR with any UPI app. Paying on this same phone? Tap <b>Pay in UPI app</b>.</li>
        <li>Check that the amount is <b>${money(quote.total)}</b> and pay. If your app refuses, copy the UPI ID and pay to it.</li>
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
      remember(o.id, address.phone);
      cart = []; saveCart(); paying = false;
      view.innerHTML = `<div class="panel center">${steps(2)}<h1>Payment submitted</h1><p class="code">${esc(o.id)}</p>
        <span class="status">Waiting for verification</span><p>We will check your payment of ${money(o.total)} and then confirm the order.<br>Save this order number.</p>
        <a class="btn" href="#/order/${esc(o.id)}">Track this order</a></div>`;
    } catch (err) { $('.err', form).textContent = err.message; btn.disabled = false; }
  };
}

/* ---------- orders and tracking ---------- */
const STAGES = ['pending', 'confirmed', 'packed', 'shipped', 'out', 'delivered'];
const STAGE = { pending: 'Order placed', confirmed: 'Order confirmed', packed: 'Packed', shipped: 'Shipped', out: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
function remember(id, phone) {
  myOrders = [{ id, phone }, ...myOrders.filter(o => o.id !== id)].slice(0, 30);
  write('shop-orders', myOrders);
}
const stageTime = (o, s) => o.history.find(h => h.status === s && !h.update)?.at;
function headline(o) {
  if (o.status === 'cancelled') return 'Order cancelled';
  if (o.status === 'delivered') return stageTime(o, 'delivered') ? 'Delivered on ' + day(stageTime(o, 'delivered')) : 'Delivered';
  if (o.status === 'pending') return 'Checking your payment';
  return o.eta ? 'Delivery expected by ' + day(o.eta + 'T00:00') : STAGE[o.status];
}
const itemImage = i => {
  const p = find(i.id);
  if (!p) return art('bag', '#8a93a6');
  const parts = String(i.color).split(', ');
  return picture(p, p.options.map(o => o.values.find(v => i.color === v.name || parts.includes(`${o.name}: ${v.name}`))?.name));
};
const orderCard = o => `<a class="row order" href="#/order/${esc(o.id)}"><img src="${esc(itemImage(o.items[0]))}" alt=""><div>
  <b>${esc(o.items[0].name)}${o.items.length > 1 ? ` + ${o.items.length - 1} more` : ''}</b><p class="muted">${esc(o.id)} · ${money(o.total)}</p></div>
  <div><p class="dot ${esc(o.status)}">${headline(o)}</p><p class="muted">${STAGE[o.status]}${o.location && !['delivered', 'cancelled'].includes(o.status) ? ' · ' + esc(o.location) : ''}</p></div></a>`;

function timeline(o) {
  const cancelled = o.status === 'cancelled';
  const reached = cancelled ? Math.max(0, ...o.history.filter(h => h.status !== 'cancelled').map(h => STAGES.indexOf(h.status))) : STAGES.indexOf(o.status);
  const steps = cancelled ? [...STAGES.slice(0, reached + 1), 'cancelled'] : STAGES;
  return `<ol class="timeline">${steps.map((s, i) => {
    const done = cancelled || i <= reached;
    const events = o.history.filter(h => h.status === s);
    const main = events.find(h => !h.update);
    const extra = events.filter(h => h.update || h.location || h.note);
    return `<li class="${done ? 'done' : ''} ${s === 'cancelled' ? 'bad' : ''} ${s === o.status ? 'now' : ''}"><b>${STAGE[s]}</b> <span class="muted">${when(main?.at)}</span>
      ${s === 'cancelled' && o.reason ? `<p class="warn">${esc(o.reason)}</p>` : ''}
      ${extra.map(h => `<p>${h.location ? esc(h.location) : ''}${h.location && h.note ? ' · ' : ''}${esc(h.note)}<br><span class="muted">${when(h.at)}</span></p>`).join('')}
      ${!done && s === 'delivered' && o.eta ? `<p class="muted">Expected by ${day(o.eta + 'T00:00')}</p>` : ''}</li>`;
  }).join('')}</ol>`;
}

let ordersRun = 0;
const fetchOrder = id => { const mine = myOrders.find(o => o.id === id); return mine ? api('api/track', mine).catch(() => null) : Promise.resolve(null); };
async function orderPage(id) {
  const run = ++ordersRun;
  if (!$(`[data-order="${CSS.escape(id)}"]`)) view.innerHTML = '<div class="panel">Loading…</div>';
  const o = await fetchOrder(id);
  if (run !== ordersRun) return;
  if (!o) return view.innerHTML = '<div class="panel center"><h1>Order not found</h1><p>Track it with the order number and phone used at checkout.</p><a class="btn" href="#/orders">Go to My Orders</a></div>';
  const c = o.customer;
  view.innerHTML = `<div class="split" data-order="${esc(o.id)}"><div><section class="panel section"><p class="muted">Order ${esc(o.id)}</p><h1>${headline(o)}</h1>
      ${o.location && !['delivered', 'cancelled'].includes(o.status) ? `<p>Currently at <b>${esc(o.location)}</b></p>` : ''}
      ${o.courier || o.trackingId ? `<p class="muted">${esc(o.courier)}${o.trackingId ? ' · Tracking number ' + esc(o.trackingId) : ''}</p>` : ''}
      ${timeline(o)}</section>
    <section class="panel">${o.items.map(i => `<div class="row"><img src="${esc(itemImage(i))}" alt=""><div><b>${esc(i.name)}</b><p class="muted">${esc(i.color)} · Qty ${i.qty}</p><p><b>${money(i.price * i.qty)}</b></p>
      ${o.status === 'delivered' && find(i.id) ? `<a class="link" href="#/review/${esc(o.id)}/${esc(i.id)}">${o.reviews[i.id] ? `You rated ${o.reviews[i.id].rating} ★ · Edit review` : 'Rate and review product'}</a>` : ''}</div></div>`).join('')}</section></div>
    <aside><section class="panel section"><h2>Delivery address</h2><p><b>${esc(c.name)}</b><br>${esc(c.address)}<br>${esc(c.city)} ${esc(c.pin)}<br>${esc(c.phone)}</p></section>
      <section class="panel"><h2>Price details</h2><div class="sum"><span>Items</span><span>${money(o.subtotal)}</span></div>
      <div class="sum"><span>Delivery</span><span>${o.shipping ? money(o.shipping) : 'Free'}</span></div><div class="sum total"><span>Total paid</span><span>${money(o.total)}</span></div>
      ${data.settings.supportPhone ? `<p class="muted">Need help? Call ${esc(data.settings.supportPhone)}</p>` : ''}</section></aside></div>`;
}

async function reviewPage(arg) {
  const [id, productId] = arg.split('/');
  const run = ++ordersRun;
  const o = await fetchOrder(id);
  if (run !== ordersRun) return;
  const p = find(productId);
  if (!o || !p || o.status !== 'delivered' || !o.items.some(i => i.id === productId)) { location.hash = '#/orders'; return; }
  const old = o.reviews[productId] || { rating: 0, title: '', text: '', name: o.customer.name.split(' ')[0] };
  view.innerHTML = `<section class="panel narrow"><h1>Rate ${esc(p.name)}</h1><form class="fields" id="review">
    <fieldset class="stars"><legend>Your rating</legend>${[5, 4, 3, 2, 1].map(n => `<input type="radio" name="rating" id="s${n}" value="${n}" ${old.rating === n ? 'checked' : ''} required><label for="s${n}" title="${n} stars">★</label>`).join('')}</fieldset>
    <label class="field">Title (optional)<input name="title" maxlength="80" value="${esc(old.title)}"></label>
    <label class="field">Review (optional)<textarea name="text" rows="4" maxlength="600">${esc(old.text)}</textarea></label>
    <label class="field">Name shown with your review<input name="name" maxlength="40" required value="${esc(old.name)}"></label>
    <p class="err" role="alert"></p><div class="actions"><button class="btn buy">Submit review</button><a class="btn line" href="#/order/${esc(o.id)}">Back</a></div></form></section>`;
  $('#review').onsubmit = async e => {
    e.preventDefault();
    const mine = myOrders.find(x => x.id === id);
    try {
      await api('api/reviews', { ...Object.fromEntries(new FormData(e.target)), orderId: id, phone: mine.phone, productId });
      await load(); toast('Thanks for your review'); location.hash = '#/p/' + encodeURIComponent(productId);
    } catch (err) { $('.err').textContent = err.message; }
  };
}

async function ordersPage() {
  const run = ++ordersRun;
  if (!$('#list')) view.innerHTML = `<div class="split"><section class="panel"><h2>My orders</h2><div id="list"><p class="muted">Loading…</p></div></section>
    <aside class="panel"><h2>Track another order</h2><form class="fields" id="track">
      <label class="field">Order number<input name="id" required></label><label class="field">Phone used at checkout<input name="phone" type="tel" required></label>
      <p class="err" role="alert"></p><button class="btn">Track</button></form></aside></div>`;
  $('#track').onsubmit = async e => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.target));
    try { const o = await api('api/track', form); remember(o.id, form.phone); location.hash = '#/order/' + o.id; }
    catch (err) { $('.err').textContent = err.message; }
  };
  const found = await Promise.all(myOrders.map(o => api('api/track', o).catch(() => null)));
  if (run !== ordersRun || !$('#list')) return;
  $('#list').innerHTML = found.filter(Boolean).map(orderCard).join('') || '<p class="muted">No orders from this device yet.</p>';
}

/* ---------- routing ---------- */
function route() {
  const [, page = '', ...rest] = location.hash.split('/');
  let arg = '';
  try { arg = decodeURIComponent(rest.join('/')); } catch {}
  paying = false;
  ordersRun++;
  $$('#cats a').forEach(a => a.getAttribute('href') === location.hash ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (page === 'c') listing(arg, '');
  else if (page === 's') listing('', arg);
  else if (page === 'p') product(arg);
  else if (page === 'cart') cartPage();
  else if (page === 'checkout') checkout();
  else if (page === 'orders') ordersPage();
  else if (page === 'order') orderPage(arg);
  else if (page === 'review') reviewPage(arg);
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
  // drop cart lines whose product or chosen option no longer exists
  cart = cart.filter(l => { const p = find(l.id); return p?.stock > 0 && picked(p, l.pick).every(Boolean); });
  cart.forEach(l => { const p = find(l.id); l.pick ||= []; l.color = label(p, l.pick); });
  cart.forEach(l => l.qty = Math.min(l.qty, find(l.id).stock));
  saveCart();
}
// redraw after owner changes, but never while someone is typing an address or paying
async function refresh() {
  await load();
  if (!paying && !/#\/(checkout|orders|review)/.test(location.hash)) route();
  if (location.hash === '#/orders') ordersPage();
}
try {
  await load(); route();
  new EventSource('api/events').onmessage = refresh;
} catch { view.innerHTML = '<p class="panel">The store could not load. Refresh the page to try again.</p>'; }

// lets phones install the store as an app
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
