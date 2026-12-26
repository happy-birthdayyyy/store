const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹' + Number(n).toLocaleString('en-IN');
const NEXT = { pending: [], confirmed: ['shipped', 'delivered', 'cancelled'], shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [] };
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
    if (view !== 'settings') render();     // don't wipe a half-typed settings form
  };
}
function shell() {
  $('#root').innerHTML = `<div class="shell"><nav class="side"><h2></h2>
    ${['dashboard', 'orders', 'products', 'settings'].map(v => `<button data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}
    <a class="end" href="${storeURL}" target="_blank" rel="noopener">View store ↗</a><button id="logout">Sign out</button></nav><main></main></div>`;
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
      : NEXT[o.status]?.length
        ? `<select data-order="${esc(o.id)}" aria-label="Status of ${esc(o.id)}">${[o.status, ...NEXT[o.status]].map(s => `<option>${s}</option>`).join('')}</select>`
        : `<span class="pill ${o.status}">${esc(o.status)}</span>`}</td></tr>`).join('')}</table></div>`;
}

const views = {
  dashboard() {
    const live = db.orders.filter(o => !['cancelled', 'pending'].includes(o.status));
    const low = db.products.filter(p => p.active && p.stock <= 5);
    const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });
    const sales = days.map(d => live.filter(o => new Date(o.createdAt).toDateString() === d.toDateString()).reduce((s, o) => s + o.total, 0));
    const max = Math.max(...sales, 1);
    return `<div class="top"><h1>Dashboard</h1></div>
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
  products: () => `<div class="top"><h1>Products</h1><button class="btn" data-edit="">Add product</button></div>
    <div class="card scroll"><table><tr><th>Name</th><th>Price</th><th>Stock</th><th>Finishes</th><th>On store</th><th></th></tr>${db.products.map(p => `<tr>
      <td><b>${esc(p.name)}</b><br><span class="muted">${esc(p.category)}</span></td><td>${money(p.price)}</td>
      <td class="${p.stock <= 5 ? 'low' : ''}">${p.stock}</td><td>${p.colors.map(c => `<span class="dot" style="background:${esc(c.hex)}" title="${esc(c.name)}"></span>`).join('')}</td>
      <td>${p.active ? 'Visible' : 'Hidden'}</td><td><button class="btn alt" data-edit="${esc(p.id)}">Edit</button></td></tr>`).join('')}</table></div>`,
  settings() {
    const s = db.settings;
    const f = (n, l, t = 'text') => `<label>${l}<input name="${n}" type="${t}" value="${esc(s[n])}" ${t === 'number' ? 'min="0"' : ''}></label>`;
    return `<div class="top"><h1>Settings</h1></div>
      <div class="card"><h3>Storefront</h3><form class="form" id="settings">${f('storeName', 'Store name')}${f('announcement', 'Announcement bar')}${f('heroTitle', 'Banner headline')}${f('heroText', 'Banner text')}
        <h3>Payment</h3><img class="qr" id="qrPreview" src="${esc(s.qrImage)}" alt="Current payment QR">
        <label>Replace QR image<input type="file" id="qrFile" accept="image/png,image/jpeg,image/webp"></label><input type="hidden" name="qrImage">
        <div class="two">${f('upiId', 'UPI ID (must match the QR)')}${f('supportPhone', 'Support phone shown to customers')}</div>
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
  $$('[data-order]').forEach(s => s.onchange = async () => {
    if (s.value === 'cancelled' && !await ask('Cancel this order and return its items to stock?', 'Cancel order')) return render();
    try { await api('orders/' + s.dataset.order, 'PUT', { status: s.value }); toast('Order updated'); }
    catch (e) { toast(e.message); render(); }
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
  const v = p || { name: '', category: 'Audio', price: '', compareAt: '', stock: 10, tagline: '', description: '', model: 'speaker', colors: [{ name: 'Graphite', hex: '#3a3d45' }], image: '', active: true, featured: false };
  let image = v.image;
  const f = (n, l, extra = '') => `<label>${l}<input name="${n}" value="${esc(v[n])}" ${extra}></label>`;
  const d = modal(`<form class="form"><h2>${p ? 'Edit product' : 'Add product'}</h2>
    <div class="two">${f('name', 'Name', 'required')}${f('category', 'Category', 'required')}</div>
    <div class="two">${f('price', 'Price (₹)', 'type="number" min="0" required')}${f('compareAt', 'Old price, struck through', 'type="number" min="0"')}${f('stock', 'Stock', 'type="number" min="0" required')}</div>
    ${f('tagline', 'Short line')}<label>Description<textarea name="description" rows="3">${esc(v.description)}</textarea></label>
    <div class="two"><label>Picture if no photo<select name="model">${MODELS.map(m => `<option ${m === v.model ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
    <label>Product photo<input type="file" name="photo" accept="image/png,image/jpeg,image/webp"></label></div>
    <label class="check" ${image ? '' : 'hidden'} id="rm"><input type="checkbox" name="removePhoto"> Remove current photo</label>
    <div><span class="muted">Finishes (leave a name empty to skip)</span>${[0, 1, 2, 3, 4].map(i => `<div class="finish"><input aria-label="Finish ${i + 1} name" data-fn placeholder="Finish name" value="${esc(v.colors[i]?.name || '')}"><input type="color" data-fc aria-label="Finish ${i + 1} colour" value="${esc(v.colors[i]?.hex || '#888888')}"></div>`).join('')}</div>
    <label class="check"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}> Visible on store</label>
    <label class="check"><input type="checkbox" name="featured" ${v.featured ? 'checked' : ''}> Show first in listings</label>
    <p class="err" role="alert"></p>
    <div class="finish"><button class="btn">Save product</button><button type="button" class="btn alt" data-x>Close</button>${p ? '<button type="button" class="btn danger" data-del>Delete</button>' : ''}</div></form>`);
  $('[data-x]', d).onclick = () => d.close();
  $('[name=photo]', d).onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 1.4e6) { e.target.value = ''; return $('.err', d).textContent = 'Photo must be under 1.4 MB'; }
    const r = new FileReader(); r.onload = () => { image = r.result; $('.err', d).textContent = ''; }; r.readAsDataURL(file);
  };
  if (p) $('[data-del]', d).onclick = async () => {
    if (!await ask(`Delete ${p.name}? This cannot be undone.`, 'Delete product')) return;
    try { await api('products/' + p.id, 'DELETE'); d.close(); toast('Product deleted'); } catch (e) { toast(e.message); }
  };
  $('form', d).onsubmit = async e => {
    e.preventDefault();
    const fd = e.target.elements;
    const colors = $$('[data-fn]', d).map((n, i) => ({ name: n.value.trim(), hex: $$('[data-fc]', d)[i].value })).filter(c => c.name);
    const body = { name: fd.name.value, category: fd.category.value, price: fd.price.value, compareAt: fd.compareAt.value, stock: fd.stock.value,
      tagline: fd.tagline.value, description: fd.description.value, model: fd.model.value, colors, image: fd.removePhoto.checked ? '' : image,
      active: fd.active.checked, featured: fd.featured.checked };
    try { await api(p ? 'products/' + p.id : 'products', p ? 'PUT' : 'POST', body); d.close(); toast('Product saved'); }
    catch (err) { $('.err', d).textContent = err.message; }
  };
}

start().catch(() => login());
