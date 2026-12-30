const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹' + Number(n).toLocaleString('en-IN');
const NEXT = { pending: [], confirmed: ['packed', 'shipped', 'out', 'delivered', 'cancelled'], packed: ['shipped', 'out', 'delivered', 'cancelled'],
  shipped: ['out', 'delivered', 'cancelled'], out: ['delivered', 'cancelled'], delivered: [], cancelled: [] };
const STAGE = { pending: 'Payment to check', confirmed: 'Order confirmed', packed: 'Packed', shipped: 'Shipped', out: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
const when = ms => ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const day = d => d ? new Date(d + 'T00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const MODELS = ['headphones', 'watch', 'speaker', 'earbuds', 'lamp', 'glasses', 'phone', 'laptop', 'shoe', 'bag', 'tshirt', 'bottle'];
const storeURL = location.pathname.startsWith('/owner') ? '/' : `${location.protocol}//${location.hostname}:3000`;

let db, view = 'dashboard', events;

async function api(url, method = 'GET', body) {
  const r = await fetch('api/' + url, { method, headers: { 'Content-Type': 'application/json', 'X-Owner': '1' }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (r.status === 401 && url !== 'login') { login(); }
  if (!r.ok) throw new Error(data.error);
  return data;
}
let timer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('show'), 3000); }

function login() {
  events?.close(); events = null; db = null;
  $('#root').innerHTML = `<div class="login"><form>
    <h1>Owner sign in</h1><label>Password<input type="password" name="password" required autocomplete="current-password" autofocus></label>
    <p class="err" role="alert"></p><button class="btn">Sign in</button></form></div>`;
  $('form').onsubmit = async e => {
    e.preventDefault();
    try { await api('login', 'POST', { password: e.target.password.value }); await start(); }
    catch (err) { $('.err').textContent = err.message; }
  };
}
async function start() {
  db = await api('data');
  shell(); render();
  events = new EventSource('api/events');
  events.onmessage = async e => {
    const before = db.orders.length;
    db = await api('data');
    if (db.orders.length > before) toast('New order received');
    if (!['settings', 'banners', 'backup'].includes(view)) render();     // don't wipe a half-typed settings form
  };
}
function shell() {
  $('#root').innerHTML = `<div class="shell"><nav class="side"><h2></h2>
    ${['dashboard', 'orders', 'products', 'reviews', 'banners', 'backup', 'settings'].map(v => `<button data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}
    <a class="end" href="bills.html" target="_blank" rel="noopener">Billing ↗</a><a href="${storeURL}" target="_blank" rel="noopener">View store ↗</a><button id="logout">Sign out</button></nav><main></main></div>`;
  $$('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; render(); });
  $('#logout').onclick = async () => { await api('logout', 'POST', {}); login(); };
}

function orderTable(orders) {
  if (!orders.length) return '<p class="muted">No orders yet. Orders placed on the store show up here instantly.</p>';
  return `<div class="scroll"><table><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th></tr>${orders.map(o => `<tr>
    <td><b>${esc(o.id)}</b><br><span class="muted">${new Date(o.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span></td>
    <td>${esc(o.customer.name)}<br>${esc(o.customer.phone)}<br><span class="muted">${esc([o.customer.address, o.customer.city, o.customer.pin].join(', '))}${o.customer.email ? '<br>' + esc(o.customer.email) : ''}</span></td>
    <td>${o.items.map(i => `${i.qty} × ${esc(i.name)} <span class="muted">${esc(i.color)}</span>`).join('<br>')}</td>
    <td><b>${money(o.total)}</b><br><span class="muted">UTR</span> <span class="utr">${esc(o.utr || '-')}</span>
      ${o.hasScreenshot ? `<br><button class="btn alt small" data-shot="${esc(o.id)}">View screenshot</button>` : ''}</td>
    <td>${o.status === 'pending'
      ? `<span class="pill">Payment to check</span><div class="finish"><button class="btn ok small" data-approve="${esc(o.id)}">Approve</button><button class="btn danger small" data-reject="${esc(o.id)}">Reject</button></div>`
      : `<span class="pill ${o.status}">${STAGE[o.status] || esc(o.status)}</span>
        ${o.eta && !['delivered', 'cancelled'].includes(o.status) ? `<br><span class="muted">Due ${day(o.eta)}</span>` : ''}
        ${o.location ? `<br><span class="muted">At ${esc(o.location)}</span>` : ''}
        <br><button class="btn alt small" data-track="${esc(o.id)}">${NEXT[o.status]?.length ? 'Update tracking' : 'View history'}</button>`}</td></tr>`).join('')}</table></div>`;
}

function tracker(id) {
  const o = db.orders.find(o => o.id === id);
  const open = NEXT[o.status].length > 0;
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const d = modal(`<form class="form"><h2>Tracking ${esc(o.id)}</h2>
    <ol class="history">${o.history.map((h, i) => `<li><b>${h.update ? 'Update' : STAGE[h.status]}</b> <span class="muted">${when(h.at)}</span>
      ${h.location ? `<br>At ${esc(h.location)}` : ''}${h.note ? `<br><span class="muted">${esc(h.note)}</span>` : ''}
      ${h.update && open ? `<br><button type="button" class="btn danger small" data-drop="${i}">Remove update</button>` : ''}</li>`).join('')}</ol>
    ${open ? `<label>Stage<select name="status"><option value="${o.status}">Stay at "${STAGE[o.status]}" (location or detail update)</option>${NEXT[o.status].map(s => `<option value="${s}">Move to: ${STAGE[s]}</option>`).join('')}</select></label>
    <div class="two"><label>Where is it now?<input name="location" maxlength="80" placeholder="e.g. Kochi sorting hub"></label><label>Date and time<input type="datetime-local" name="at" value="${local}" max="${local}"></label></div>
    <label>Note for the customer (optional)<input name="note" maxlength="160"></label>
    <div class="two"><label>Expected delivery date<input type="date" name="eta" value="${esc(o.eta)}"></label>
    <label>Courier<input name="courier" maxlength="40" value="${esc(o.courier)}"></label><label>Tracking number<input name="trackingId" maxlength="40" value="${esc(o.trackingId)}"></label></div>` : ''}
    <p class="err" role="alert"></p><div class="finish">${open ? '<button class="btn">Save update</button>' : ''}<button type="button" class="btn alt" data-x>Close</button></div></form>`);
  $('[data-x]', d).onclick = () => d.close();
  const reload = async message => { db = await api('data'); d.close(); render(); toast(message); };
  $$('[data-drop]', d).forEach(b => b.onclick = async () => {
    try { await api(`orders/${o.id}/history/${b.dataset.drop}`, 'DELETE'); await reload('Update removed'); } catch (e) { toast(e.message); }
  });
  $('form', d).onsubmit = async e => {
    e.preventDefault(); if (!open) return;
    const body = Object.fromEntries(new FormData(e.target));
    if (body.status === 'cancelled' && !await ask('Cancel this order and return its items to stock?', 'Cancel order')) return;
    if (body.status === 'delivered' && !await ask('Mark as delivered? This closes the order.', 'Mark delivered', 'Go back')) return;
    // an untouched time means "now"
    body.at = body.at && body.at !== local ? new Date(body.at).getTime() : undefined;
    try { await api('orders/' + o.id, 'PUT', body); await reload('Tracking updated'); }
    catch (err) { $('.err', d).textContent = err.message; }
  };
}

const views = {
  dashboard() {
    const live = db.orders.filter(o => !['cancelled', 'pending'].includes(o.status));
    const low = db.products.filter(p => p.active && p.stock <= 5);
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });
    const sales = days.map(d => live.filter(o => new Date(o.createdAt).toDateString() === d.toDateString()).reduce((s, o) => s + o.total, 0));
    const max = Math.max(...sales, 1);
    const unsaved = db.orders.filter(o => (o.updatedAt || o.createdAt) > lastBackup('orders')).length;
    return `<div class="top"><h1>Dashboard</h1></div>
      ${unsaved ? `<div class="card notice"><b>${unsaved} order${unsaved > 1 ? 's have' : ' has'} changes that are not in your latest backup.</b> Open Backup and download a full backup.</div>` : ''}
      <div class="stats">
        <div class="card"><span>Approved sales</span><b>${money(live.reduce((s, o) => s + o.total, 0))}</b></div>
        <div class="card"><span>Approved orders</span><b>${live.length}</b></div>
        <div class="card"><span>Payments to check</span><b>${db.orders.filter(o => o.status === 'pending').length}</b></div>
        <div class="card"><span>Low stock</span><b>${low.length}</b></div>
      </div>
      <div class="card"><h3>Last 7 days</h3><div class="chart">${days.map((d, i) => `<div><span>${sales[i] ? money(sales[i]) : ''}</span><i style="height:${sales[i] / max * 75}%"></i><span>${d.toLocaleDateString('en-IN', { weekday: 'short' })}</span></div>`).join('')}</div></div>
      ${low.length ? `<div class="card"><h3>Restock soon</h3>${low.map(p => `<p>${esc(p.name)}: <span class="low">${p.stock} left</span></p>`).join('')}</div>` : ''}
      ${db.orders.some(o => o.status === 'pending') ? `<div class="card"><h3>Payments waiting for you</h3><p class="muted">Match the amount and UTR in your payment app before approving.</p>${orderTable(db.orders.filter(o => o.status === 'pending'))}</div>` : ''}
      <div class="card"><h3>Recent orders</h3>${orderTable(db.orders.filter(o => o.status !== 'pending').slice(0, 5))}</div>`;
  },
  orders: () => `<div class="top"><h1>Orders</h1></div><div class="card">${orderTable(db.orders)}</div>`,
  products: () => `<div class="top"><h1>Products</h1><div class="finish"><button class="btn alt" id="template">CSV template</button><button class="btn alt" id="import">Import CSV</button><button class="btn" data-edit="">Add product</button></div></div>
    <div class="card scroll"><table><tr><th>Name</th><th>Price</th><th>Stock</th><th>Finishes</th><th>On store</th><th></th></tr>${db.products.map(p => `<tr>
      <td>${p.images[0] ? `<img class="thumb" src="${esc(p.images[0])}" alt="">` : ''}<b>${esc(p.name)}</b><br><span class="muted">${esc(p.category)}</span></td><td>${money(p.price)}</td>
      <td class="${p.stock <= 5 ? 'low' : ''}">${p.stock}</td><td>${p.options.map(o => `<span class="muted">${esc(o.name)}:</span> ${o.values.map(v => esc(v.name)).join(', ')}`).join('<br>') || '—'}</td>
      <td>${p.active ? 'Visible' : 'Hidden'}</td><td><button class="btn alt" data-edit="${esc(p.id)}">Edit</button></td></tr>`).join('')}</table></div>`,
  reviews() {
    const product = id => db.products.find(p => p.id === id)?.name || 'Deleted product';
    const rows = [...db.reviews].sort((a, b) => b.createdAt - a.createdAt).map(r => `<tr><td><b>${esc(product(r.productId))}</b><br><span class="muted">${esc(r.orderId)}</span></td>
      <td><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> ${esc(r.title)}<br>${esc(r.text)}<br><span class="muted">${esc(r.name)}, ${when(r.createdAt)}</span></td>
      <td>${r.hidden ? 'Hidden' : 'Showing'}</td><td><div class="finish"><button class="btn alt small" data-hide="${esc(r.id)}" data-to="${r.hidden ? 0 : 1}">${r.hidden ? 'Show' : 'Hide'}</button><button class="btn danger small" data-drop-review="${esc(r.id)}">Delete</button></div></td></tr>`);
    return `<div class="top"><h1>Reviews</h1></div><div class="card scroll">${rows.length ? `<table><tr><th>Product</th><th>Review</th><th>On store</th><th></th></tr>${rows.join('')}</table>`
      : '<p class="muted">No reviews yet. Customers can review a product once its order is marked delivered.</p>'}</div>`;
  },
  banners() {
    const row = (b, i) => `<tr><td><div class="preview" style="background:${esc(b.color)}">${b.image ? `<img src="${esc(b.image)}" alt="">` : ''}</div></td>
      <td><b>${esc(b.title || '(picture only)')}</b><br><span class="muted">${esc(b.text)}</span></td><td>${b.place === 'top' ? 'Top slider' : 'Middle of home page'}</td><td>${b.active ? 'Showing' : 'Hidden'}</td>
      <td><div class="finish"><button class="btn alt small" data-up="${esc(b.id)}" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="btn alt small" data-banner="${esc(b.id)}">Edit</button></div></td></tr>`;
    return `<div class="top"><h1>Banners</h1><button class="btn" data-banner="">Add banner</button></div>
      <div class="card scroll">${db.banners.length ? `<table><tr><th>Preview</th><th>Text</th><th>Place</th><th>On store</th><th></th></tr>${db.banners.map(row).join('')}</table>` : '<p class="muted">No banners yet.</p>'}</div>
      <div class="card"><h3>Offer strip at the very top</h3><form class="form" id="strip"><label>Message (leave empty to hide)<input name="announcement" maxlength="140" value="${esc(db.settings.announcement)}"></label><p class="err"></p><div><button class="btn">Save strip</button></div></form></div>`;
  },
  backup() {
    const when = kind => lastBackup(kind) ? 'Last downloaded on this device: ' + new Date(lastBackup(kind)).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not downloaded on this device yet';
    return `<div class="top"><h1>Backup</h1></div>
      <div class="card"><h3>Full backup</h3><p class="muted">Everything in one file: products with photos, orders with tracking, reviews, banners, store labels and settings, and the payment QR. It contains customer details, so keep it private.</p><p class="muted">${when('full')}</p>
        <div class="finish"><button class="btn" data-export="full">Download full backup</button></div></div>
      <div class="card"><h3>Products</h3><p class="muted">All products with their photos and reviews, plus banners, store settings and payment QR.</p><p class="muted">${when('products')}</p>
        <div class="finish"><button class="btn alt" data-export="products">Download products backup</button></div></div>
      <div class="card"><h3>Orders</h3><p class="muted">Every order with its tracking history, customer details, UTR and payment screenshots. Keep these files private.</p><p class="muted">${when('orders')}</p>
        <div class="finish"><button class="btn alt" data-export="orders">Download orders backup</button><button class="btn alt" id="sheet">Download for Excel (CSV)</button></div></div>
      <div class="card"><h3>Restore</h3><p class="muted">After a server restart, choose a backup file here (.json). A full backup brings back everything at once. With separate files, restore products first, then orders.</p>
        <div class="form"><label>Backup file<input type="file" id="restore" accept=".json,application/json"></label>
        <label class="check"><input type="checkbox" id="prune" checked> For a full or products file, remove products and banners that are not in it</label>
        <p id="progress" role="status"></p></div></div>
      <div class="card"><h3>Clear all data</h3><p class="muted">Permanently deletes every product, photo, order, review and banner from the website. Store settings, payment QR and your password stay. Download a full backup first if you may want anything back.</p>
        <form class="form" id="wipe"><label>Owner password<input type="password" name="password" required autocomplete="current-password"></label>
        <label class="check"><input type="checkbox" name="bills" checked> Also delete billing data (TARGET bills) saved in this browser</label>
        <p class="err" role="alert"></p><div><button class="btn">Clear all data</button></div></form></div>`;
  },
  settings() {
    const s = db.settings;
    const f = (n, l, t = 'text') => `<label>${l}<input name="${n}" type="${t}" value="${esc(s[n])}" ${t === 'number' ? 'min="0"' : ''}></label>`;
    return `<div class="top"><h1>Settings</h1></div>
      <div class="card"><h3>Storefront</h3><form class="form" id="settings">${f('storeName', 'Store name')}
        <h3>Payment</h3><img class="qr" id="qrPreview" src="${esc(s.qrImage)}" alt="Current payment QR">
        <label>Backup QR image (checkout makes its own QR from the UPI ID and order amount)<input type="file" id="qrFile" accept="image/png,image/jpeg,image/webp"></label><input type="hidden" name="qrImage">
        <div class="two">${f('upiId', 'UPI ID (all payments go to this ID)')}${f('supportPhone', 'Support phone shown to customers')}</div>
        ${f('deliveryDays', 'Usual delivery time in days', 'number')}
        <div class="two">${f('shippingFee', 'Delivery fee (₹)', 'number')}${f('freeShippingOver', 'Free delivery above (₹)', 'number')}</div><p class="err"></p><div><button class="btn">Save settings</button></div></form></div>
      <div class="card"><h3>Change password</h3><form class="form" id="password">
        <div class="two"><label>Current password<input type="password" name="current" required autocomplete="current-password"></label>
        <label>New password (8+ characters)<input type="password" name="next" required minlength="8" autocomplete="new-password"></label></div>
        <p class="err"></p><div><button class="btn">Change password</button></div></form></div>`;
  }
};

function render() {
  if (!db) return;
  $('.side h2').textContent = db.settings.storeName;
  $$('[data-view]').forEach(b => b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('main').innerHTML = views[view]();
  $$('[data-track]').forEach(b => b.onclick = () => tracker(b.dataset.track));
  $$('[data-hide]').forEach(b => b.onclick = () => change('reviews/' + b.dataset.hide, 'PUT', { hidden: b.dataset.to === '1' }, b.dataset.to === '1' ? 'Review hidden' : 'Review shown'));
  $$('[data-drop-review]').forEach(b => b.onclick = async () => {
    if (await ask('Delete this review for good?', 'Delete review')) change('reviews/' + b.dataset.dropReview, 'DELETE', undefined, 'Review deleted');
  });
  $$('[data-edit]').forEach(b => b.onclick = () => editor(db.products.find(p => p.id === b.dataset.edit)));
  const approve = async (id, status, done) => {
    try { await api('orders/' + id, 'PUT', { status }); toast(done); } catch (e) { toast(e.message); }
  };
  $$('[data-approve]').forEach(b => b.onclick = async () => {
    const o = db.orders.find(o => o.id === b.dataset.approve);
    if (await ask(`Did ${money(o.total)} with UTR ${o.utr} arrive in your account? Check your payment app, not only the screenshot.`, 'Yes, confirm order', 'Not yet'))
      approve(o.id, 'confirmed', 'Order confirmed');
  });
  $$('[data-reject]').forEach(b => b.onclick = async () => {
    if (await ask('Reject this payment and cancel the order?', 'Reject order', 'Go back')) approve(b.dataset.reject, 'cancelled', 'Order rejected');
  });
  $$('[data-shot]').forEach(b => b.onclick = async () => {
    const { image } = await api(`orders/${b.dataset.shot}/screenshot`);
    modal(`<form method="dialog" class="form"><img class="shot" src="${esc(image)}" alt="Payment screenshot from customer"><div><button class="btn">Close</button></div></form>`);
  });
  if ($('#qrFile')) $('#qrFile').onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 5e5) { e.target.value = ''; return toast('QR image must be under 500 KB'); }
    const r = new FileReader(); r.onload = () => { $('[name=qrImage]').value = $('#qrPreview').src = r.result; }; r.readAsDataURL(file);
  };
  $$('[data-banner]').forEach(b => b.onclick = () => bannerEditor(db.banners.find(x => x.id === b.dataset.banner)));
  $$('[data-up]').forEach(b => b.onclick = () => change(`banners/${b.dataset.up}/up`, 'POST', {}, 'Moved'));
  submit('#strip', async d => { await api('announcement', 'PUT', d); db.settings.announcement = d.announcement; }, 'Strip saved');
  if ($('#import')) { $('#import').onclick = importer; $('#template').onclick = template; }
  $$('[data-export]').forEach(b => b.onclick = () => download(b.dataset.export, b));
  if ($('#wipe')) $('#wipe').onsubmit = wipe;
  if ($('#sheet')) { $('#sheet').onclick = sheet; $('#restore').onchange = e => restoreFile(e.target); }
  submit('#settings', d => api('settings', 'PUT', d), 'Settings saved');
  submit('#password', d => api('password', 'PUT', d), 'Password changed', true);
}
function submit(sel, send, message, reset) {
  const form = $(sel); if (!form) return;
  form.onsubmit = async e => {
    e.preventDefault(); $('.err', form).textContent = '';
    try { await send(Object.fromEntries(new FormData(form))); toast(message); if (reset) form.reset(); }
    catch (err) { $('.err', form).textContent = err.message; }
  };
}
function modal(html) {
  const d = document.createElement('dialog'); d.innerHTML = html; document.body.append(d);
  d.addEventListener('close', () => d.remove()); d.showModal(); return d;
}
function ask(question, yes, no = 'Keep it') {
  const d = modal(`<form method="dialog" class="form"><p>${esc(question)}</p><div class="finish"><button class="btn" value="yes">${esc(yes)}</button><button class="btn alt" value="no">${esc(no)}</button></div></form>`);
  return new Promise(r => d.addEventListener('close', () => r(d.returnValue === 'yes')));
}

function editor(p) {
  const v = p || { name: '', category: 'Audio', price: '', compareAt: '', stock: 10, tagline: '', description: '', model: 'speaker', options: [], images: [], active: true, featured: false };
  const images = [...v.images];
  const f = (n, l, extra = '') => `<label>${l}<input name="${n}" value="${esc(v[n])}" ${extra}></label>`;
  const d = modal(`<form class="form"><h2>${p ? 'Edit product' : 'Add product'}</h2>
    <div class="two">${f('name', 'Name', 'required')}${f('category', 'Category', 'required')}</div>
    <div class="two">${f('price', 'Price (₹)', 'type="number" min="0" required')}${f('compareAt', 'Old price, struck through', 'type="number" min="0"')}${f('stock', 'Stock', 'type="number" min="0" required')}</div>
    ${f('tagline', 'Short line')}<label>Description<textarea name="description" rows="3">${esc(v.description)}</textarea></label>
    <div class="two"><label>Picture if no photo<select name="model">${MODELS.map(m => `<option ${m === v.model ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label>Add photos (up to 6)<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" multiple></label></div>
    <div class="photos"></div>
    <fieldset class="options"><legend>Options buyers choose (optional)</legend>
      <p class="muted">Colour, size, or anything else. Photos added to a choice are shown when the buyer picks it. Stock and price are the same for every choice.</p>
      <div id="options"></div>
      <div class="finish"><button type="button" class="btn alt small" data-new="Colour">+ Colour</button><button type="button" class="btn alt small" data-new="Size">+ Size</button><button type="button" class="btn alt small" data-new="">+ Other</button></div></fieldset>
    <label class="check"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}> Visible on store</label>
    <label class="check"><input type="checkbox" name="featured" ${v.featured ? 'checked' : ''}> Show first in listings</label>
    <p class="err" role="alert"></p>
    <div class="finish"><button class="btn">Save product</button><button type="button" class="btn alt" data-x>Close</button>${p ? '<button type="button" class="btn danger" data-del>Delete</button>' : ''}</div></form>`);
  $('[data-x]', d).onclick = () => d.close();
  const drawPhotos = () => {
    $('.photos', d).innerHTML = images.map((src, i) => `<figure><img src="${esc(src)}" alt="Photo ${i + 1}">
      <figcaption>${i ? `<button type="button" data-main="${i}">Make main</button>` : '<b>Main</b>'}<button type="button" data-remove="${i}">Remove</button></figcaption></figure>`).join('');
  };
  $('.photos', d).onclick = e => {
    const { main, remove } = e.target.dataset;
    if (main) images.unshift(...images.splice(Number(main), 1));
    if (remove) images.splice(Number(remove), 1);
    drawPhotos();
  };
  $('[name=photo]', d).onchange = async e => {
    $('.err', d).textContent = '';
    for (const file of e.target.files) {
      if (images.length >= 6) { $('.err', d).textContent = 'Only 6 photos per product'; break; }
      try { images.push(await shrink(file, 1400)); } catch { $('.err', d).textContent = `${file.name} could not be read`; }
    }
    e.target.value = ''; drawPhotos();
  };
  drawPhotos();
  const options = optionEditor($('.options', d), v.options, $('.err', d));
  if (p) $('[data-del]', d).onclick = async () => {
    if (!await ask(`Delete ${p.name}? This cannot be undone.`, 'Delete product')) return;
    try { await api('products/' + p.id, 'DELETE'); d.close(); toast('Product deleted'); } catch (e) { toast(e.message); }
  };
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const fd = e.target.elements;
    const body = { name: fd.name.value, category: fd.category.value, price: fd.price.value, compareAt: fd.compareAt.value, stock: fd.stock.value,
      tagline: fd.tagline.value, description: fd.description.value, model: fd.model.value, options: options(), images,
      active: fd.active.checked, featured: fd.featured.checked };
    try { await api(p ? 'products/' + p.id : 'products', p ? 'PUT' : 'POST', body); d.close(); toast('Product saved'); }
    catch (err) { $('.err', d).textContent = err.message; }
  };
}

// builds the option list inside the product form; returns a function that reads it back
function optionEditor(box, start, err) {
  const list = structuredClone(start);
  const isColour = name => /^colou?r$/i.test(name.trim());
  const draw = () => $('#options', box).innerHTML = list.map((o, i) => `<div class="option" data-o="${i}">
    <div class="finish"><label>Option name<input data-name value="${esc(o.name)}" placeholder="e.g. Storage, Material" maxlength="30"></label><button type="button" class="btn danger small" data-drop>Remove option</button></div>
    ${o.values.map((v, k) => `<div class="choice" data-v="${k}"><div class="finish"><input data-value value="${esc(v.name)}" aria-label="Choice name" maxlength="30">
      <label class="check"><input type="checkbox" data-dot ${v.hex ? 'checked' : ''}> Colour dot</label><input type="color" data-hex aria-label="Dot colour" value="${esc(v.hex || '#888888')}">
      <label class="btn alt small">Add photos<input type="file" data-files accept="image/png,image/jpeg,image/webp" multiple hidden></label>
      <button type="button" class="btn alt small" data-remove>Remove</button></div>
      ${v.images.length ? `<div class="photos">${v.images.map((src, n) => `<figure><img src="${esc(src)}" alt=""><figcaption><button type="button" data-unphoto="${n}">Remove</button></figcaption></figure>`).join('')}</div>` : ''}</div>`).join('')}
    <div class="finish"><input data-more placeholder="${isColour(o.name) ? 'e.g. Black, Blue, Red' : o.name === 'Size' ? 'e.g. S, M, L, XL' : 'Choices, separated by commas'}" aria-label="New choices"><button type="button" class="btn alt small" data-add>Add choices</button></div></div>`).join('');
  const at = el => {
    const o = el.closest('[data-o]'), v = el.closest('[data-v]');
    return { i: Number(o?.dataset.o), option: list[o?.dataset.o], k: Number(v?.dataset.v), value: v && list[o.dataset.o].values[v.dataset.v] };
  };
  const known = { black: '#1a1a1a', white: '#ffffff', red: '#d32f2f', blue: '#1e5fd6', green: '#2e7d32', yellow: '#f9c80e', pink: '#e86aa6', grey: '#8a8f98', gray: '#8a8f98', brown: '#7a4a2b', gold: '#c9a54e', silver: '#c0c4cc', orange: '#f26a1b', purple: '#6a3fb5' };
  const addChoices = input => {
    const { option } = at(input);
    for (const name of input.value.split(',').map(x => x.trim()).filter(Boolean))
      if (!option.values.some(v => v.name.toLowerCase() === name.toLowerCase()))
        option.values.push({ name: name.slice(0, 30), hex: isColour(option.name) ? known[name.toLowerCase()] || '#888888' : '', images: [] });
    input.value = '';
  };
  box.oninput = e => {
    const t = e.target, { option, value } = at(t);
    if (t.matches('[data-name]')) option.name = t.value;
    if (t.matches('[data-value]')) value.name = t.value;
    if (t.matches('[data-hex]')) { value.hex = t.value; $('[data-dot]', t.closest('[data-v]')).checked = true; }
    if (t.matches('[data-dot]')) value.hex = t.checked ? $('[data-hex]', t.closest('[data-v]')).value : '';
  };
  box.onchange = async e => {
    if (!e.target.matches('[data-files]')) return;
    const { value } = at(e.target);
    err.textContent = '';
    for (const file of [...e.target.files]) {
      if (value.images.length >= 6) { err.textContent = 'Only 6 photos per choice'; break; }
      try { value.images.push(await shrink(file, 1400)); } catch { err.textContent = `${file.name} could not be read`; }
    }
    draw();
  };
  box.onclick = e => {
    const t = e.target;
    if (t.dataset.new !== undefined) {
      if (list.length >= 4) return err.textContent = 'Up to 4 options';
      list.push({ name: t.dataset.new, values: [] });
    } else if (t.matches('[data-drop]')) list.splice(at(t).i, 1);
    else if (t.matches('[data-remove]')) at(t).option.values.splice(at(t).k, 1);
    else if (t.matches('[data-unphoto]')) at(t).value.images.splice(Number(t.dataset.unphoto), 1);
    else if (t.matches('[data-add]')) addChoices($('[data-more]', t.parentElement));
    else return;
    draw();
  };
  // Enter adds the choices instead of saving the whole product
  box.onkeydown = e => {
    if (e.key !== 'Enter' || !e.target.matches('input')) return;
    e.preventDefault();
    if (e.target.matches('[data-more]')) { addChoices(e.target); draw(); }
  };
  draw();
  return () => {
    $$('[data-more]', box).forEach(addChoices);        // typed but not yet added
    return list.map(o => ({ name: o.name.trim(), values: o.values.filter(v => v.name.trim()) })).filter(o => o.values.length);
  };
}

// resize in the browser so phone photos upload quickly
async function shrink(file, size) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, size / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}
async function change(url, method, body, message) {
  try { await api(url, method, body); db = await api('data'); render(); toast(message); return true; }
  catch (e) { toast(e.message); return false; }
}

function bannerEditor(b) {
  const v = b || { title: '', text: '', button: 'Shop now', link: '#/', color: '#1f5fd6', place: 'top', image: '', active: true };
  let image = v.image;
  const cats = [...new Set(db.products.map(p => p.category))];
  const links = [['', 'Nowhere'], ['#/', 'Home page'], ...cats.map(c => ['#/c/' + encodeURIComponent(c), 'Category: ' + c]),
    ...db.products.map(p => ['#/p/' + p.id, 'Product: ' + p.name])];
  const f = (n, l, max) => `<label>${l}<input name="${n}" maxlength="${max}" value="${esc(v[n])}"></label>`;
  const d = modal(`<form class="form"><h2>${b ? 'Edit banner' : 'Add banner'}</h2>
    ${f('title', 'Title', 70)}${f('text', 'Text', 160)}
    <div class="two">${f('button', 'Button label', 24)}<label>Opens<select name="link">${links.map(([val, l]) => `<option value="${esc(val)}" ${val === v.link ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
    <div class="two"><label>Place<select name="place"><option value="top" ${v.place === 'top' ? 'selected' : ''}>Top slider</option><option value="middle" ${v.place === 'middle' ? 'selected' : ''}>Middle of home page</option></select></label>
    <label>Background colour<input type="color" name="color" value="${esc(v.color)}"></label></div>
    <label>Banner picture (optional). Best size 1600 × 600. The whole picture is shown, so keep any writing in it large for phones<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label>
    <div class="photos"></div>
    <label class="check"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}> Show on store</label>
    <p class="err" role="alert"></p>
    <div class="finish"><button class="btn">Save banner</button><button type="button" class="btn alt" data-x>Close</button>${b ? '<button type="button" class="btn danger" data-del>Delete</button>' : ''}</div></form>`);
  const draw = () => $('.photos', d).innerHTML = image ? `<figure class="wide"><img src="${esc(image)}" alt="Banner picture"><figcaption><button type="button">Remove picture</button></figcaption></figure>` : '';
  draw();
  $('.photos', d).onclick = e => { if (e.target.tagName === 'BUTTON') { image = ''; draw(); } };
  $('[name=photo]', d).onchange = async e => {
    try { if (e.target.files[0]) image = await shrink(e.target.files[0], 1600); draw(); } catch { $('.err', d).textContent = 'That picture could not be read'; }
  };
  $('[data-x]', d).onclick = () => d.close();
  if (b) $('[data-del]', d).onclick = async () => {
    if (await ask('Delete this banner?', 'Delete banner') && await change('banners/' + b.id, 'DELETE', undefined, 'Banner deleted')) d.close();
  };
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const x = e.target.elements;
    const body = { title: x.title.value, text: x.text.value, button: x.button.value, link: x.link.value, place: x.place.value, color: x.color.value, image, active: x.active.checked };
    try { await api(b ? 'banners/' + b.id : 'banners', b ? 'PUT' : 'POST', body); d.close(); db = await api('data'); render(); toast('Banner saved'); }
    catch (err) { $('.err', d).textContent = err.message; }
  };
}

const COLUMNS = ['name', 'category', 'price', 'old_price', 'stock', 'tagline', 'description', 'colors', 'options', 'image_urls', 'picture', 'featured', 'visible'];
function template() {
  const example = ['Sample Kurta', 'Fashion', '799', '1299', '25', 'Cotton, regular fit', 'Soft cotton kurta, machine washable.', 'Blue:#2f6fb5|White:#eceae4', 'Size:S|M|L|XL', '', 'tshirt', 'no', 'yes'];
  const line = row => row.map(v => /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v).join(',');
  const a = Object.assign(document.createElement('a'), { download: 'products-template.csv',
    href: URL.createObjectURL(new Blob(['\ufeff' + line(COLUMNS) + '\r\n' + line(example) + '\r\n'], { type: 'text/csv' })) });
  a.click(); URL.revokeObjectURL(a.href);
}
// handles quoted cells, commas and line breaks inside quotes, and Excel's semicolon variant
function parseCSV(text) {
  text = text.replace(/^\ufeff/, '');
  const head = text.split('\n')[0], sep = head.split(';').length > head.split(',').length ? ';' : ',';
  const rows = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  const [names, ...body] = rows;
  const keys = names.map(n => n.trim().toLowerCase().replace(/\s+/g, '_'));
  if (!keys.includes('name') || !keys.includes('price')) throw new Error('The first row must have column names, including name and price');
  return body.filter(r => r.some(v => v.trim())).map(r => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
}
function importer() {
  const d = modal(`<div class="form"><h2>Import products from CSV</h2>
    <p class="muted">Columns: ${COLUMNS.join(', ')}. Only name and price are needed for a new product. A name that already exists updates that product. Separate several colours or image links with |. Options are written like Size:S|M|L;Material:Cotton|Linen.</p>
    <label>CSV file (in Excel, save as "CSV UTF-8")<input type="file" accept=".csv,text/csv"></label>
    <p id="preview" role="status"></p><div class="finish"><button class="btn" data-go disabled>Import</button><button class="btn alt" data-x>Close</button></div></div>`);
  let rows = [];
  const out = $('#preview', d), go = $('[data-go]', d);
  $('[data-x]', d).onclick = () => d.close();
  $('input', d).onchange = async e => {
    go.disabled = true; rows = [];
    const file = e.target.files[0]; if (!file) return;
    try { rows = parseCSV(await file.text()); out.textContent = `${rows.length} product rows found`; go.disabled = !rows.length; }
    catch (err) { out.textContent = err.message; }
  };
  go.onclick = async () => {
    go.disabled = true;
    try {
      const r = await api('import', 'POST', { rows });
      db = await api('data'); render();
      out.innerHTML = `<b>${r.added} added, ${r.updated} updated.</b>${r.errors.length ? `<br><span class="err">Skipped:<br>${r.errors.slice(0, 20).map(esc).join('<br>')}</span>` : ''}`;
    } catch (err) { out.textContent = err.message; }
  };
}

function saveFile(name, content, type) {
  const a = Object.assign(document.createElement('a'), { download: name, href: URL.createObjectURL(new Blob([content], { type })) });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
const today = () => new Date().toLocaleDateString('en-CA');
function lastBackup(kind) { try { return Number(localStorage.getItem('backup-' + kind)) || 0; } catch { return 0; } }
async function download(kind, button) {
  button.disabled = true;
  try {
    const file = await api('export/' + kind);
    saveFile(`${kind}-backup-${today()}.json`, JSON.stringify(file), 'application/json');
    try { for (const k of kind === 'full' ? ['full', 'products', 'orders'] : [kind]) localStorage.setItem('backup-' + k, file.createdAt); } catch {}
    render(); toast('Backup downloaded');
  } catch (e) { toast(e.message); button.disabled = false; }
}
async function wipe(e) {
  e.preventDefault();
  const form = e.target, err = $('.err', form), { password, bills } = form.elements;
  err.textContent = '';
  if (!await ask('Delete all data for good? This cannot be undone.', 'Delete everything', 'Cancel')) return;
  try {
    await api('clear', 'POST', { password: password.value });
    try {
      if (bills.checked) for (const store of [localStorage, sessionStorage])
        for (const k of Object.keys(store)) if (/^(targetbills:|tb-)/.test(k)) store.removeItem(k);
      for (const k of ['full', 'products', 'orders']) localStorage.removeItem('backup-' + k);
    } catch {}
    db = await api('data'); render(); toast('All data deleted');
  } catch (x) { err.textContent = x.message; }
}
function sheet() {
  // a leading quote stops Excel from running customer text as a formula
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  const head = ['Order', 'Date', 'Status', 'Name', 'Phone', 'Email', 'Address', 'City', 'PIN', 'Items', 'Delivery', 'Total', 'UTR', 'Expected', 'Current location', 'Courier', 'Tracking number'];
  const rows = db.orders.map(o => [o.id, new Date(o.createdAt).toLocaleString('en-IN'), o.status, o.customer.name, o.customer.phone, o.customer.email,
    o.customer.address, o.customer.city, o.customer.pin, o.items.map(i => `${i.qty} x ${i.name} (${i.color})`).join('; '), o.shipping, o.total, o.utr, o.eta, o.location, o.courier, o.trackingId]);
  saveFile(`orders-${today()}.csv`, '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv');
}
async function restoreFile(input) {
  const file = input.files[0]; if (!file) return;
  const out = $('#progress'), prune = $('#prune').checked;
  input.value = '';
  let data;
  try { data = JSON.parse(await file.text()); if (data.app !== 'store-backup') throw 0; }
  catch { out.textContent = 'That is not a backup file from this panel.'; return; }
  const jobs = [...(data.settings ? [['settings', data.settings]] : []), ...(data.products || []).map(x => ['product', x]),
    ...(data.banners || []).map(x => ['banner', x]), ...(data.orders || []).map(x => ['order', x]), ...(data.reviews || []).map(x => ['review', x])];
  if (!await ask(`Restore the ${data.kind} backup from ${new Date(data.createdAt).toLocaleString('en-IN')}?`, 'Restore', 'Cancel')) return;
  input.disabled = true;
  let done = 0, skipped = 0; const errors = [];
  for (const [type, item] of jobs) {
    out.textContent = `Restoring ${done + errors.length + 1} of ${jobs.length}…`;
    try { const r = await api('restore', 'POST', { type, item }); done++; if (!r.added) skipped++; }
    catch (e) { errors.push(`${item.name || item.id || type}: ${e.message}`); }
  }
  // never delete anything if part of the file failed to load
  if (prune && ['products', 'full'].includes(data.kind) && !errors.length)
    await api('restore', 'POST', { type: 'prune', products: data.products.map(p => p.id), banners: data.banners.map(b => b.id) });
  db = await api('data');
  input.disabled = false;
  out.innerHTML = `<b>Restore finished: ${done - skipped} restored${skipped ? `, ${skipped} already there` : ''}.</b>${errors.length ? `<br><span class="err">${errors.slice(0, 20).map(esc).join('<br>')}</span>` : ''}`;
}

start().catch(() => login());
