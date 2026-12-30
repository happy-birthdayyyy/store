// Full-screen product photos: swipe between them, pinch, double-tap or scroll to zoom, drag to look around.
export function openViewer(list, start, name, onClose) {
  const box = document.createElement('dialog');
  box.className = 'viewer';
  box.setAttribute('aria-label', `Photos of ${name}`);
  box.innerHTML = `<header><span></span><button type="button" data-zoom="-1" aria-label="Zoom out">−</button><button type="button" data-zoom="1" aria-label="Zoom in">+</button><button type="button" data-close aria-label="Close">✕</button></header>
    <div class="area"><div class="track">${list.map(() => '<figure><img alt="" draggable="false"></figure>').join('')}</div>
      ${list.length > 1 ? '<button type="button" class="move prev" data-move="-1" aria-label="Previous photo">‹</button><button type="button" class="move next" data-move="1" aria-label="Next photo">›</button>' : ''}</div>
    <footer>${list.length > 1 ? list.map((_, i) => `<button type="button" data-go="${i}" aria-label="Photo ${i + 1}"><img alt=""></button>`).join('') : ''}</footer>`;
  const q = s => box.querySelector(s), all = s => [...box.querySelectorAll(s)];
  const area = q('.area'), track = q('.track'), images = all('figure img');
  images.forEach((img, i) => { img.src = list[i]; img.alt = `${name}, photo ${i + 1}`; });
  all('footer img').forEach((img, i) => img.src = list[i]);

  let at = start, scale = 1, x = 0, y = 0;
  // never let the picture be dragged away from the screen
  function draw() {
    const img = images[at], w = area.clientWidth, h = area.clientHeight;
    const fit = Math.min(w / (img.naturalWidth || w), h / (img.naturalHeight || h));
    const maxX = Math.max(0, ((img.naturalWidth || w) * fit * scale - w) / 2), maxY = Math.max(0, ((img.naturalHeight || h) * fit * scale - h) / 2);
    x = Math.min(maxX, Math.max(-maxX, x)); y = Math.min(maxY, Math.max(-maxY, y));
    img.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    area.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
  }
  const slide = (drag = 0) => track.style.transform = `translateX(${-at * area.clientWidth + drag}px)`;
  function go(i) {
    images[at].style.transform = '';
    at = Math.min(list.length - 1, Math.max(0, i));
    scale = 1; x = y = 0;
    track.style.transition = '';
    slide(); draw();
    q('header span').textContent = `${at + 1} / ${list.length}`;
    all('footer button').forEach((b, k) => b.setAttribute('aria-pressed', k === at));
  }
  // zoom keeping the point under the finger or mouse still
  function zoom(next, cx, cy) {
    const r = area.getBoundingClientRect();
    const px = cx === undefined ? 0 : cx - r.left - r.width / 2, py = cy === undefined ? 0 : cy - r.top - r.height / 2;
    next = Math.min(5, Math.max(1, next));
    x = px - (px - x) * next / scale; y = py - (py - y) * next / scale;
    scale = next; draw();
  }

  const fingers = new Map();
  let begin, pinch, lastTap = 0, pinched = false;
  const spread = () => { const [a, b] = [...fingers.values()]; return { gap: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  area.onpointerdown = e => {
    if (e.target.closest('button')) return;
    area.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    track.style.transition = 'none';
    if (fingers.size === 1) { begin = { x: e.clientX, y: e.clientY, t: Date.now() }; pinched = false; }
    if (fingers.size === 2) { pinched = true; pinch = { ...spread(), scale }; slide(); }
  };
  area.onpointermove = e => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size >= 2) {
      const now = spread();
      x += now.x - pinch.x; y += now.y - pinch.y;
      zoom(pinch.scale * now.gap / pinch.gap, now.x, now.y);
      pinch.x = now.x; pinch.y = now.y;
    } else if (scale > 1) { x += e.clientX - old.x; y += e.clientY - old.y; draw(); }
    else if (!pinched) slide(e.clientX - begin.x);
  };
  area.onpointerup = area.onpointercancel = e => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    const dx = e.clientX - begin.x, dy = e.clientY - begin.y;
    track.style.transition = '';
    if (pinched) return slide();
    if (e.type === 'pointerup' && Math.hypot(dx, dy) < 10 && Date.now() - begin.t < 300) {
      if (Date.now() - lastTap < 320) { zoom(scale > 1 ? 1 : 2.5, e.clientX, e.clientY); lastTap = 0; }
      else lastTap = Date.now();
      return slide();
    }
    if (scale === 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(at + (dx < 0 ? 1 : -1));
    else slide();
  };
  area.addEventListener('wheel', e => { e.preventDefault(); zoom(scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY); }, { passive: false });

  box.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.close !== undefined) box.close();
    else if (b.dataset.zoom) zoom(scale * (b.dataset.zoom > 0 ? 1.6 : 1 / 1.6));
    else if (b.dataset.move) go(at + Number(b.dataset.move));
    else if (b.dataset.go) go(Number(b.dataset.go));
  };
  box.onkeydown = e => {
    if (e.key === 'ArrowRight') go(at + 1);
    if (e.key === 'ArrowLeft') go(at - 1);
    if (e.key === '+' || e.key === '=') zoom(scale * 1.6);
    if (e.key === '-') zoom(scale / 1.6);
  };
  const resized = () => { slide(); draw(); };
  // the phone's back button closes the photos instead of leaving the product
  const back = () => box.close();
  box.onclose = () => {
    removeEventListener('popstate', back); removeEventListener('resize', resized); removeEventListener('hashchange', back);
    if (history.state?.viewer) history.back();
    box.remove(); document.documentElement.style.overflow = '';
    onClose?.(at);
  };
  document.body.appendChild(box);
  document.documentElement.style.overflow = 'hidden';
  history.pushState({ viewer: true }, '');
  addEventListener('popstate', back); addEventListener('resize', resized); addEventListener('hashchange', back);
  box.showModal();
  go(start);
}
