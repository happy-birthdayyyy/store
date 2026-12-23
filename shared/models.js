// Procedural 3D product models, so the shop needs no downloaded assets.
import * as THREE from 'three';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const metal = c => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.95, roughness: 0.24, clearcoat: 0.4 });
const matte = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0.08 });
const dark = () => matte('#15161b');
function mesh(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.rotation.set(...rot); if (scale) m.scale.set(...scale);
  return m;
}
const cyl = (r, h, r2 = r) => new THREE.CylinderGeometry(r, r2, h, 64);
const torus = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 24, 96, arc);
const lathe = pts => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 72);
const tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, r, 16);
// parts remember where they fly to in the "exploded" hero view
const part = (g, x, y, z, ...children) => {
  const p = new THREE.Group(); p.add(...children); p.userData.explode = V(x, y, z); g.add(p); return p;
};

const builders = {
  headphones(g, body) {
    const m = metal(body), pad = dark();
    part(g, 0, 0.55, 0, mesh(torus(1.15, 0.09, Math.PI), m, [0, 0.25, 0]),
      mesh(torus(1.05, 0.11, Math.PI * 0.5), pad, [0, 0.25, 0], [0, 0, Math.PI * 0.25]));
    for (const s of [-1, 1]) {
      part(g, s * 0.25, 0.1, 0, mesh(cyl(0.055, 0.5), m, [s * 1.15, 0.05, 0]));
      part(g, s * 0.85, -0.1, 0,
        mesh(lathe([[0, 0], [0.5, 0], [0.58, 0.08], [0.56, 0.24], [0.4, 0.32], [0, 0.34]]), m, [s * 1.08, -0.55, 0], [0, 0, -s * Math.PI / 2], [1.15, 1, 1]),
        mesh(torus(0.34, 0.018), metal('#f1e3c2'), [s * 1.425, -0.55, 0], [0, Math.PI / 2, 0], [1, 1.15, 1]));
      part(g, s * 0.35, -0.1, 0, mesh(torus(0.38, 0.17), pad, [s * 0.96, -0.55, 0], [0, Math.PI / 2, 0], [1, 1.15, 1]),
        mesh(cyl(0.36, 0.04), matte('#23252c'), [s * 1.03, -0.55, 0], [0, 0, Math.PI / 2], [1.15, 1, 1]));
    }
  },
  watch(g, body) {
    const m = metal(body), strap = matte('#20222a');
    g.add(mesh(cyl(0.9, 0.3), m, [0, 0, 0], [Math.PI / 2, 0, 0]), mesh(torus(0.86, 0.07), m, [0, 0, 0.16]),
      mesh(cyl(0.8, 0.02), new THREE.MeshStandardMaterial({ color: '#10182c', metalness: 0.5, roughness: 0.35 }), [0, 0, 0.16], [Math.PI / 2, 0, 0]));
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.add(mesh(new THREE.BoxGeometry(0.035, i % 3 ? 0.09 : 0.17, 0.02), metal('#ead9b0'), [Math.sin(a) * 0.66, Math.cos(a) * 0.66, 0.19], [0, 0, -a]));
    }
    const hand = (len, w, a, z, mat) => g.add(mesh(new THREE.BoxGeometry(w, len, 0.015), mat, [Math.sin(a) * len * 0.4, Math.cos(a) * len * 0.4, z], [0, 0, -a]));
    hand(0.45, 0.05, -1.05, 0.21, metal('#f4f4f4')); hand(0.68, 0.032, 1.05, 0.23, metal('#f4f4f4')); hand(0.72, 0.012, 2.8, 0.25, metal('#e0a040'));
    g.add(mesh(cyl(0.05, 0.08), m, [0, 0, 0.24], [Math.PI / 2, 0, 0]), mesh(cyl(0.13, 0.2), m, [1.0, 0, 0], [0, 0, Math.PI / 2]));
    for (const s of [-1, 1]) g.add(mesh(tube([V(0, s * 0.85, 0), V(0, s * 1.4, -0.1), V(0, s * 1.8, -0.45), V(0, s * 1.9, -0.95)], 0.16), strap, [0, 0, 0], [0, 0, 0], [2.6, 1, 0.5]));
  },
  speaker(g, body) {
    const m = matte(body), trim = metal('#c9a878');
    g.add(mesh(lathe([[0, -1.3], [0.72, -1.3], [0.82, -1.2], [0.82, 1.1], [0.72, 1.22], [0, 1.22]]), m));
    for (let i = 0; i < 26; i++) g.add(mesh(torus(0.825, 0.012), m, [0, -1.05 + i * 0.075, 0], [Math.PI / 2, 0, 0]));
    g.add(mesh(torus(0.76, 0.035), trim, [0, 1.18, 0], [Math.PI / 2, 0, 0]), mesh(cyl(0.55, 0.05), dark(), [0, 1.23, 0]),
      mesh(torus(0.28, 0.015), trim, [0, 1.265, 0], [Math.PI / 2, 0, 0]), mesh(cyl(0.7, 0.1), trim, [0, -1.33, 0]));
  },
  earbuds(g, body) {
    const m = new THREE.MeshPhysicalMaterial({ color: body, roughness: 0.22, clearcoat: 1 });
    g.add(mesh(new THREE.SphereGeometry(1, 64, 48), m, [0, -0.55, 0], [0, 0, 0], [1.15, 0.6, 0.75]),
      mesh(torus(0.99, 0.012), metal('#c9a878'), [0, -0.4, 0], [Math.PI / 2, 0, 0], [1.1, 0.72, 1]));
    for (const s of [-1, 1]) {
      const bud = new THREE.Group();
      bud.add(mesh(new THREE.SphereGeometry(0.32, 48, 32), m), mesh(new THREE.CapsuleGeometry(0.11, 0.5, 8, 24), m, [0, -0.42, 0]),
        mesh(new THREE.SphereGeometry(0.19, 32, 24), dark(), [-s * 0.2, 0.02, 0.12]), mesh(cyl(0.114, 0.08), metal('#c9a878'), [0, -0.68, 0]));
      bud.position.set(s * 0.65, 0.75, 0); bud.rotation.z = -s * 0.25; g.add(bud);
    }
  },
  lamp(g, body) {
    const m = metal(body);
    g.add(mesh(lathe([[0, -1.3], [0.7, -1.3], [0.68, -1.18], [0.12, -1.1], [0.07, -0.9], [0.07, 0.35], [0, 0.35]]), m));
    const shade = mesh(lathe([[1.15, 0.2], [1.05, 0.6], [0.75, 0.95], [0.35, 1.13], [0, 1.18]]), m);
    shade.material = m.clone(); shade.material.side = THREE.DoubleSide; g.add(shade);
    g.add(mesh(new THREE.SphereGeometry(0.33, 32, 24), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), [0, 0.38, 0]));
    const light = new THREE.PointLight('#ffb765', 4, 5); light.position.set(0, 0.2, 0); g.add(light);
  },
  glasses(g, body) {
    const m = metal(body);
    const lens = new THREE.MeshPhysicalMaterial({ color: '#31466b', metalness: 0.6, roughness: 0.06, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      g.add(mesh(torus(0.62, 0.05), m, [s * 0.78, 0, 0.5]), mesh(new THREE.CircleGeometry(0.6, 64), lens, [s * 0.78, 0, 0.5]),
        mesh(tube([V(s * 1.39, 0.12, 0.5), V(s * 1.48, 0.15, -0.3), V(s * 1.45, 0.08, -1.1), V(s * 1.38, -0.35, -1.45)], 0.04), m));
    }
    g.add(mesh(tube([V(-0.2, 0.2, 0.5), V(0, 0.34, 0.55), V(0.2, 0.2, 0.5)], 0.04), m));
  }
};

export function buildModel(type, color) {
  const g = new THREE.Group();
  (builders[type] || builders.speaker)(g, color);
  return g;
}
export function disposeModel(g) {
  g.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
  g.removeFromParent();
}
export function explode(g, t) {
  g.children.forEach(c => c.userData.explode && c.position.copy(c.userData.explode).multiplyScalar(t));
}

export function makeStage(canvas, { fov = 32, z = 7, preserve = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: preserve });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  const key = new THREE.DirectionalLight('#fff1dc', 2); key.position.set(3, 4, 5);
  const rim = new THREE.DirectionalLight('#6f8cff', 3); rim.position.set(-4, 1, -3);
  scene.add(key, rim);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 100); camera.position.z = z;
  const resize = () => {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  return { THREE, renderer, scene, camera, resize };
}
