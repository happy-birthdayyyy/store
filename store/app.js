const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => '₹' + Number(n).toLocaleString('en-IN');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = v => Math.min(1, Math.max(0, v));

async function api(url, body) {
  const r = await fetch(url.slice(1), body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}

let data = { settings: {}, products: [] }, category = 'All';
let cart = [];
try { cart = JSON.parse(localStorage.getItem('noctra-bag')) || []; } catch {}
const saveCart = () => { try { localStorage.setItem('noctra-bag', JSON.stringify(cart)); } catch {} };
const find = id => data.products.find(p => p.id === id);

/* ---------- 3D (the shop still works if WebGL is unavailable) ---------- */
let three = null, thumbStage = null, viewer = null;
const thumbs = new Map();
try {
  three = await import('./shared/models.js');
  const c = document.createElement('canvas');
  c.style.cssText = 'position:fixed;left:-999px;width:520px;height:520px';
  document.body.append(c);
  thumbStage = three.makeStage(c, { z: 8, preserve: true });
  thumbStage.renderer.setPixelRatio(1); thumbStage.resize();
} catch (e) { console.warn('3D unavailable', e); three = null; }

const POSE = { headphones: [0.1, -0.6, 1.25], watch: [-0.15, -0.45, 1.05], speaker: [0.3, 0.3, 1.2], earbuds: [0.2, -0.3, 1.3], lamp: [0.15, 0.3, 1.2], glasses: [0.25, -0.55, 1.15] };
function thumb(p, color = p.colors[0].hex) {
  if (p.image) return p.image;
  if (!three) return '';
  const key = p.model + color;
  if (!thumbs.has(key)) {
    const g = three.buildModel(p.model, color), [x, y, s] = POSE[p.model] || [0, 0, 1];
    g.rotation.set(x, y, 0); g.scale.setScalar(s);
    thumbStage.scene.add(g);
    thumbStage.renderer.render(thumbStage.scene, thumbStage.camera);
    thumbs.set(key, thumbStage.renderer.domElement.toDataURL('image/png'));
    three.disposeModel(g);
  }
  return thumbs.get(key);
}

/* ---------- catalogue ---------- */
async function load() {
  data = await api('/api/catalog');
  const s = data.settings;
  document.title = s.storeName;
  $$('[data-store]').forEach(e => e.textContent = s.storeName);
  $('#announce').textContent = s.announcement;
  $('#heroTitle').textContent = s.heroTitle;
  $('#heroText').textContent = s.heroText;
  // drop bag lines that are gone or out of stock
  cart = cart.filter(l => find(l.id)?.stock > 0);
  cart.forEach(l => l.qty = Math.min(l.qty, find(l.id).stock));
  saveCart(); renderFilters(); renderGrid(); renderCount();
  if ($('#bag').classList.contains('open') && !$('#checkout')) renderBag();
}
function renderFilters() {
  const cats = ['All', ...new Set(data.products.map(p => p.category))];
  if (!cats.includes(category)) category = 'All';
  $('#filters').innerHTML = cats.map(c => `<button aria-pressed="${c === category}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
}
function renderGrid() {
  const list = data.products.filter(p => category === 'All' || p.category === category).sort((a, b) => b.featured - a.featured);
  $('#grid').innerHTML = list.map(p => `
    <button class="card" data-open="${esc(p.id)}">
      ${p.stock < 1 ? '<span class="tag">Sold out</span>' : p.stock <= 5 ? `<span class="tag">Only ${p.stock} left</span>` : p.featured ? '<span class="tag">Signature</span>' : ''}
      <span class="shot"><img src="${thumb(p)}" alt="${esc(p.name)}"></span>
      <span class="info" style="display:block">
        <h3>${esc(p.name)}</h3><p>${esc(p.tagline)}</p>
        <span class="price">${money(p.price)}${p.compareAt > p.price ? `<s>${money(p.compareAt)}</s>` : ''}</span>
      </span>
    </button>`).join('') || '<p class="empty">Nothing here yet. New pieces are on the way.</p>';
}
$('#grid').addEventListener('pointermove', e => {
  const card = e.target.closest('.card');
  if (!card || calm || e.pointerType === 'touch') return;
  const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  card.style.transform = `rotateX(${(0.5 - y) * 10}deg) rotateY(${(x - 0.5) * 12}deg) translateY(-6px)`;
  card.style.setProperty('--mx', x * 100 + '%'); card.style.setProperty('--my', y * 100 + '%');
});
$('#grid').addEventListener('pointerout', e => { const c = e.target.closest('.card'); if (c && !c.contains(e.relatedTarget)) c.style.transform = ''; });

/* ---------- modal ---------- */
let lastFocus;
function openModal(html, label) {
  closeViewer();
  if ($('#modal').hidden) lastFocus = document.activeElement;
  closeBag();
  $('#modal').innerHTML = `<button class="x close" data-close aria-label="Close">×</button>${html}`;
  $('#modal').setAttribute('aria-label', label);
  $('#modal').hidden = $('#scrim').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#modal .close').focus();
}
function closeViewer() {
  if (!viewer) return;
  cancelAnimationFrame(viewer.raf); three.disposeModel(viewer.group); viewer.stage.renderer.dispose(); viewer.stage.renderer.forceContextLoss(); viewer = null;
}
function closeAll() {
  const wasModal = !$('#modal').hidden;
  closeViewer(); closeBag();
  $('#modal').hidden = $('#scrim').hidden = true;
  document.body.style.overflow = '';
  if (wasModal) lastFocus?.focus?.();
}

function openProduct(id) {
  const p = find(id); if (!p) return;
  let color = p.colors[0];
  openModal(`<div class="product">
    <div class="viewer">${p.image || !three ? `<img src="${thumb(p)}" alt="${esc(p.name)}">` : '<canvas></canvas><small>Drag to rotate</small>'}</div>
    <div class="detail">
      <h2>${esc(p.name)}</h2>
      <div class="price">${money(p.price)}${p.compareAt > p.price ? `<s>${money(p.compareAt)}</s>` : ''}</div>
      <p>${esc(p.description || p.tagline)}</p>
      <div class="swatches">${p.colors.map((c, i) => `<button style="background:${esc(c.hex)}" data-i="${i}" aria-label="${esc(c.name)}" aria-pressed="${!i}"></button>`).join('')}<span id="finish">${esc(color.name)}</span></div>
      <button class="btn" id="add" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Sold out' : 'Add to bag'}</button>
    </div></div>`, p.name);

  const canvas = $('#modal canvas');
  if (canvas) {
    const stage = three.makeStage(canvas, { z: 8 });
    stage.resize();
    const holder = new stage.THREE.Group(); stage.scene.add(holder);
    const [x, y, s] = POSE[p.model] || [0, 0, 1];
    viewer = { stage, group: holder, rx: x, ry: y, drag: null };
    const paint = () => {
      holder.children.slice().forEach(three.disposeModel);
      const g = three.buildModel(p.model, color.hex); g.scale.setScalar(s); holder.add(g);
    };
    paint(); viewer.paint = paint;
    const tick = () => {
      if (!viewer.drag && !calm) viewer.ry += 0.006;
      holder.rotation.set(viewer.rx, viewer.ry, 0);
      stage.renderer.render(stage.scene, stage.camera);
      viewer.raf = requestAnimationFrame(tick);
    };
    tick();
    canvas.onpointerdown = e => { viewer.drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => {
      if (!viewer.drag) return;
      viewer.ry += (e.clientX - viewer.drag[0]) * 0.01;
      viewer.rx = Math.max(-1.2, Math.min(1.2, viewer.rx + (e.clientY - viewer.drag[1]) * 0.008));
      viewer.drag = [e.clientX, e.clientY];
    };
    canvas.onpointerup = canvas.onpointercancel = () => viewer.drag = null;
  }
  $$('#modal .swatches button').forEach(b => b.onclick = () => {
    color = p.colors[b.dataset.i];
    $$('#modal .swatches button').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#finish').textContent = color.name;
    viewer?.paint();
  });
  $('#add').onclick = () => {
    const line = cart.find(l => l.id === p.id && l.color === color.name);
    const have = cart.filter(l => l.id === p.id).reduce((s, l) => s + l.qty, 0);
    if (have >= Math.min(p.stock, 20)) return toast(`Only ${p.stock} of ${p.name} available`);
    line ? line.qty++ : cart.push({ id: p.id, color: color.name, qty: 1 });
    saveCart(); renderCount(); closeAll(); openBag();
  };
}

/* ---------- bag + checkout ---------- */
function totals() {
  const sub = cart.reduce((s, l) => s + find(l.id).price * l.qty, 0);
  const ship = sub >= data.settings.freeShippingOver ? 0 : data.settings.shippingFee;
  return { sub, ship, total: sub + ship };
}
const summary = t => `<div class="sum"><span>Subtotal</span><span>${money(t.sub)}</span></div>
  <div class="sum"><span>Delivery</span><span>${t.ship ? money(t.ship) : 'Free'}</span></div>
  <div class="sum total"><span>Total</span><span>${money(t.total)}</span></div>`;
function renderCount() { $('#count').textContent = cart.reduce((s, l) => s + l.qty, 0); }
function renderBag() {
  const lines = cart.map((l, i) => {
    const p = find(l.id), c = p.colors.find(c => c.name === l.color) || p.colors[0];
    return `<div class="line"><img src="${thumb(p, c.hex)}" alt=""><div><b>${esc(p.name)}</b><small>${esc(c.name)} · ${money(p.price)}</small></div>
      <div class="qty"><button data-q="-1" data-i="${i}" aria-label="Remove one">−</button><b>${l.qty}</b><button data-q="1" data-i="${i}" aria-label="Add one">+</button></div></div>`;
  }).join('');
  $('#bag').innerHTML = `<div class="bar"><h3>Your bag</h3><button class="x" data-close aria-label="Close bag">×</button></div>` +
    (cart.length ? `${lines}<div style="margin-top:20px">${summary(totals())}<button class="btn wide" id="toCheckout">Checkout</button></div>`
      : '<p class="empty">Your bag is empty.</p><button class="btn wide" data-close data-shop>Browse the collection</button>');
}
function openBag() {
  renderBag(); const b = $('#bag');
  b.classList.add('open'); b.inert = false; b.setAttribute('aria-hidden', 'false'); $('#scrim').hidden = false;
  $('.x', b).focus();
}
function closeBag() {
  const b = $('#bag'); if (!b.classList.contains('open')) return;
  b.classList.remove('open'); b.inert = true; b.setAttribute('aria-hidden', 'true');
  if ($('#modal').hidden) $('#scrim').hidden = true;
}
$('#bag').addEventListener('click', e => {
  const q = e.target.closest('[data-q]');
  if (q) {
    const l = cart[q.dataset.i], have = cart.filter(x => x.id === l.id).reduce((s, x) => s + x.qty, 0);
    if (q.dataset.q === '1' && have >= Math.min(find(l.id).stock, 20)) return toast('No more in stock');
    l.qty += Number(q.dataset.q); if (l.qty < 1) cart.splice(q.dataset.i, 1);
    saveCart(); renderCount(); renderBag();
  }
  if (e.target.id === 'toCheckout') checkout();
});
const field = (name, label, extra = '') => `<label>${label}<input name="${name}" ${extra}></label>`;
function checkout() {
  openModal(`<div class="form-only"><h2>Delivery details</h2><p style="color:var(--muted);margin:8px 0 18px">Pay by cash or UPI when your order arrives.</p>
    <form id="checkout">
      ${field('name', 'Full name', 'required autocomplete="name"')}
      <div class="two">${field('phone', 'Phone', 'required type="tel" autocomplete="tel"')}${field('email', 'Email (optional)', 'type="email" autocomplete="email"')}</div>
      ${field('address', 'Address', 'required autocomplete="street-address"')}
      <div class="two">${field('city', 'City', 'required autocomplete="address-level2"')}${field('pin', 'PIN code', 'required autocomplete="postal-code"')}</div>
      <div>${summary(totals())}</div><p class="err" role="alert"></p>
      <button class="btn">Place order</button>
    </form></div>`, 'Checkout');
  $('#checkout').onsubmit = async e => {
    e.preventDefault();
    const btn = $('button.btn', e.target); btn.disabled = true;
    try {
      const o = await api('/api/orders', { customer: Object.fromEntries(new FormData(e.target)), items: cart });
      cart = []; saveCart(); renderCount();
      openModal(`<div class="form-only done"><h2>Order placed</h2><p>Keep this order number to track your parcel.</p><p class="code">${esc(o.id)}</p><p>${money(o.total)} due on delivery</p><button class="btn" data-close>Continue shopping</button></div>`, 'Order placed');
    } catch (err) { $('.err', e.target).textContent = err.message; btn.disabled = false; load(); }
  };
}
function track() {
  openModal(`<div class="form-only"><h2>Track your order</h2><form id="track" style="margin-top:18px">
    ${field('id', 'Order number', 'required placeholder="NC-1A2B3C4D"')}${field('phone', 'Phone used at checkout', 'required type="tel"')}
    <button class="btn">Track</button></form><div id="result" style="margin-top:20px" aria-live="polite"></div></div>`, 'Track order');
  $('#track').onsubmit = async e => {
    e.preventDefault();
    try {
      const o = await api('/api/track', Object.fromEntries(new FormData(e.target)));
      const steps = ['new', 'confirmed', 'shipped', 'delivered'], at = steps.indexOf(o.status);
      $('#result').innerHTML = (o.status === 'cancelled' ? '<p class="err">This order was cancelled.</p>'
        : `<div class="steps">${steps.map((s, i) => `<div class="${i <= at ? 'on' : ''}">${s === 'new' ? 'placed' : s}</div>`).join('')}</div>`) +
        `<p>${o.items.map(i => `${i.qty} × ${esc(i.name)} (${esc(i.color)})`).join('<br>')}</p><p><b>${money(o.total)}</b></p>`;
    } catch (err) { $('#result').innerHTML = `<p class="err">${esc(err.message)}</p>`; }
  };
}
let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

document.addEventListener('click', e => {
  const open = e.target.closest('[data-open]'), cat = e.target.closest('[data-cat]');
  if (open) openProduct(open.dataset.open);
  if (cat) { category = cat.dataset.cat; renderFilters(); renderGrid(); }
  if (e.target.closest('[data-close]') || e.target.id === 'scrim') closeAll();
  if (e.target.closest('[data-shop]')) $('#shop').scrollIntoView();
});
document.addEventListener('keydown', e => e.key === 'Escape' && closeAll());
$('#bagBtn').onclick = openBag;
$('#trackBtn').onclick = track;

/* ---------- scroll effects + hero ---------- */
const hero = $('#hero'), craft = $('#craft'), craftTrack = $('.track'), beats = $$('.beat');
let heroP = 0;
function onScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  $('#progress').style.transform = `scaleX(${clamp(scrollY / max)})`;
  const progress = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / (r.height - innerHeight)); };
  heroP = progress(hero);
  const at = heroP < 0.28 ? 0 : heroP < 0.68 ? 1 : 2;
  beats.forEach((b, i) => { b.classList.toggle('on', i === at); b.inert = i !== at; });
  $('.hint').style.opacity = heroP > 0.05 ? 0 : 1;
  craftTrack.style.transform = `translateX(${-progress(craft) * Math.max(0, craftTrack.scrollWidth - innerWidth)}px)`;
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', onScroll);
const revealer = new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); revealer.unobserve(e.target); }
}), { threshold: 0.2 });
$$('.reveal').forEach(el => revealer.observe(el));

if (three) {
  const canvas = $('#heroCanvas');
  const stage = three.makeStage(canvas, { z: 8.5 });
  const model = three.buildModel('headphones', '#c9a878');
  stage.scene.add(model);
  let narrow = false;
  const fit = () => { stage.resize(); narrow = innerWidth < 760; };
  addEventListener('resize', fit); fit();
  let p = 0, mx = 0, my = 0, visible = true;
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  new IntersectionObserver(([e]) => visible = e.isIntersecting).observe(hero);
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const frame = time => {
    requestAnimationFrame(frame);
    if (!visible) return;
    p += (heroP - p) * (calm ? 1 : 0.08);
    const apart = smooth(0.2, 0.45, p) * (1 - smooth(0.66, 0.85, p));
    three.explode(model, apart);
    // model sits opposite the text: right, then left, then right
    const side = 1 - 2 * smooth(0.18, 0.4, p) + 2 * smooth(0.6, 0.82, p);
    model.position.x = narrow ? 0 : side * 1.55;
    model.position.y = (narrow ? 1.25 : 0) + (calm ? 0 : Math.sin(time / 1100) * 0.07);
    model.scale.setScalar((narrow ? 0.58 : 1.15) * (1 - apart * 0.28));
    const turn = smooth(0.2, 0.42, p) * 0.95 + smooth(0.62, 0.92, p) * (Math.PI * 2 - 0.95);
    model.rotation.set(0.12 + my * 0.2, -0.65 + turn + mx * 0.4, 0);
    stage.renderer.render(stage.scene, stage.camera);
  };
  requestAnimationFrame(frame);
}

/* drifting dust motes with scroll parallax */
const dust = $('#dust'), ctx = dust.getContext('2d');
const motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8 }));
function drawDust(t = 0) {
  if (dust.width !== innerWidth || dust.height !== innerHeight) { dust.width = innerWidth; dust.height = innerHeight; }
  ctx.clearRect(0, 0, dust.width, dust.height);
  for (const m of motes) {
    const y = (((m.y * dust.height - scrollY * m.z * 0.25 - t * 0.006 * m.z) % dust.height) + dust.height) % dust.height;
    ctx.fillStyle = `rgba(213,180,124,${m.z * 0.45})`;
    ctx.beginPath(); ctx.arc(m.x * dust.width, y, m.z * 1.6, 0, 7); ctx.fill();
  }
  if (!calm) requestAnimationFrame(drawDust);
}
drawDust();

await load();
onScroll();
// owner changes appear without refreshing
new EventSource('api/events').onmessage = e => { if (e.data === 'catalog' || e.data === 'orders') load(); };
