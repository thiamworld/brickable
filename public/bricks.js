// Brick-built 3D models, generated voxel by voxel (1 voxel = 1x1 brick with a stud).
import * as THREE from "three";

const C = {
  yellow: "#ffcc1a", black: "#22252e", red: "#d0211c", white: "#f3f1ea", gold: "#e0a91c", darkGold: "#a8790f",
  blue: "#3fb7ff", orange: "#ff7a1a", grey: "#4a5263", brown: "#a8672f", cream: "#f6e6c4", green: "#2fa65a",
  purple: "#7c3aed", gemBlue: "#2563eb", gemOrange: "#ff8a1a", gemGreen: "#16a34a", gemYellow: "#facc15",
};

class Vox {
  constructor() { this.m = new Map(); }
  set(x, y, z, c) { this.m.set(`${x},${y},${z}`, { x, y, z, c }); }
  box(x0, x1, y0, y1, z0, z1, c) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.set(x, y, z, c); }
  has(x, y, z) { return this.m.has(`${x},${y},${z}`); }
  list() { return [...this.m.values()]; }
}

const MODELS = {
  bolt() {
    const v = new Vox();
    const rows = [
      ".....####", "....####.", "...####..", "..####...", ".########", ".#######.",
      ".....###.", "....###..", "...###...", "..###....", ".###.....", ".##......", ".#.......",
    ];
    rows.forEach((r, i) => [...r].forEach((ch, x) => { if (ch === "#") for (let z = 0; z < 3; z++) v.set(x - 4, rows.length - i + 1, z, C.yellow); }));
    v.box(-6, 6, 0, 1, -2, 3, C.black);
    v.box(4, 6, 2, 2, 0, 2, C.white); v.box(4, 6, 3, 4, 0, 2, C.red); // little ball
    return v;
  },
  mech() {
    const v = new Vox();
    v.box(-4, -2, 0, 1, -1, 2, C.gold); v.box(2, 4, 0, 1, -1, 2, C.gold);           // feet
    v.box(-4, -2, 2, 6, -1, 1, C.red); v.box(2, 4, 2, 6, -1, 1, C.red);             // legs
    v.box(-4, -2, 4, 4, -1, 1, C.gold); v.box(2, 4, 4, 4, -1, 1, C.gold);           // knees
    v.box(-4, 4, 7, 8, -2, 2, C.gold);                                                // hips
    v.box(-5, 5, 9, 14, -2, 2, C.red);                                                // torso
    v.box(-2, 2, 9, 10, -2, 2, C.gold);
    v.box(-1, 1, 12, 13, 3, 3, C.blue); v.set(0, 12, 4, C.blue);                    // chest light
    v.box(-9, -6, 13, 15, -2, 2, C.red); v.box(6, 9, 13, 15, -2, 2, C.red);         // shoulders
    v.box(-8, -7, 7, 12, -1, 1, C.gold); v.box(7, 8, 7, 12, -1, 1, C.gold);         // arms
    v.box(-9, -6, 4, 6, -2, 2, C.red); v.box(6, 9, 4, 6, -2, 2, C.red);             // fists
    v.box(-2, 2, 15, 18, -2, 2, C.red); v.box(-1, 1, 16, 17, 3, 3, C.gold);         // head + face
    v.set(-1, 17, 3, C.blue); v.set(1, 17, 3, C.blue);
    return v;
  },
  flame() {
    const v = new Vox();
    v.box(-6, 6, 0, 1, -4, 4, C.black);
    for (let y = 0; y < 20; y++) {
      const r = 4.6 * Math.pow(1 - y / 21, 0.75) + 0.4, cx = Math.sin(y * 0.45) * 1.4;
      const c = y < 6 ? C.red : y < 13 ? C.orange : C.yellow;
      for (let x = -6; x <= 6; x++) for (let z = -5; z <= 5; z++) if ((x - cx) ** 2 + z * z <= r * r) v.set(x, y + 2, z, c);
    }
    v.box(-6, -5, 2, 3, 2, 3, C.green); v.box(5, 6, 2, 3, 2, 3, C.gemBlue);
    return v;
  },
  gauntlet() {
    const v = new Vox();
    v.box(-5, 5, 0, 1, -3, 3, C.black);
    v.box(-4, 4, 2, 4, -2, 2, C.darkGold);                       // cuff
    v.box(-3, 3, 5, 11, -1, 1, C.gold);                          // palm
    [[-3, 16], [-1, 17], [1, 17], [3, 15]].forEach(([x, top]) => v.box(x, x, 12, top, -1, 0, C.gold)); // fingers
    v.box(4, 5, 7, 10, -1, 0, C.gold); v.box(5, 6, 10, 12, -1, 0, C.gold);              // thumb
    [[-3, 11, C.purple], [-1, 11, C.gemBlue], [1, 11, C.red], [3, 11, C.gemOrange], [5, 10, C.gemGreen], [0, 8, C.gemYellow]]
      .forEach(([x, y, c]) => v.set(x, y, 2, c));
    return v;
  },
  rocket() {
    const v = new Vox();
    v.box(-4, 4, 0, 0, -4, 4, C.black);
    for (let y = 1; y <= 26; y++) {
      const c = [7, 8, 15, 21].includes(y) ? C.black : C.white;
      for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) if (x * x + z * z <= 5) v.set(x, y, z, c);
    }
    [[27, 3], [28, 2], [29, 1], [30, 0.2]].forEach(([y, r2]) => { for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) if (x * x + z * z <= r2) v.set(x, y, z, C.white); });
    v.set(0, 31, 0, C.red);
    [[3, 0], [-3, 0], [0, 3], [0, -3]].forEach(([x, z]) => v.box(x, x, 1, 4, z, z, C.black));
    return v;
  },
  tower() {
    const v = new Vox(); const H = 30;
    for (let y = 0; y < H; y++) {
      const w = Math.max(0, Math.round(7 * Math.pow(1 - y / H, 1.7)));
      const deck = y === 6 || y === 14;
      for (let x = -w - (deck ? 1 : 0); x <= w + (deck ? 1 : 0); x++) for (let z = -w - (deck ? 1 : 0); z <= w + (deck ? 1 : 0); z++) {
        const edge = Math.abs(x) === w || Math.abs(z) === w;
        const corner = Math.abs(x) >= w - 1 && Math.abs(z) >= w - 1;
        const arch = y < 5 && !corner;
        if (deck ? (Math.abs(x) >= w || Math.abs(z) >= w) : edge && (corner || (!arch && (x + z + y) % 2 === 0)))
          v.set(x, y, z, deck ? C.gold : C.grey);
      }
    }
    v.box(0, 0, H, H + 3, 0, 0, C.gold);
    return v;
  },
  star() {
    const v = new Vox();
    v.box(-7, 7, 0, 1, -3, 3, C.black);
    const pts = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 3.4 : 8, t = (i / 10) * Math.PI * 2 + Math.PI / 2; pts.push([Math.cos(t) * r, Math.sin(t) * r]); }
    const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
    for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) if (inside(x, y)) for (let z = 0; z < 3; z++) v.set(x, y + 10, z, x * x + y * y < 10 ? C.cream : C.brown);
    return v;
  },
};

const bodyGeo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
const studGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 20).translate(0, 0.58, 0);
const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 });

/** Returns a THREE.Group, normalised so the model stands on y=0 and fits in `size`. */
export function buildModel(name, size = 3.2) {
  const v = (MODELS[name] || MODELS.star)();
  const vox = v.list();
  const studs = vox.filter((p) => !v.has(p.x, p.y + 1, p.z));
  const bodies = new THREE.InstancedMesh(bodyGeo, mat, vox.length);
  const tops = new THREE.InstancedMesh(studGeo, mat, studs.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  vox.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); bodies.setMatrixAt(i, m); bodies.setColorAt(i, col.set(p.c)); });
  studs.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); tops.setMatrixAt(i, m); tops.setColorAt(i, col.set(p.c)); });
  bodies.castShadow = tops.castShadow = true;
  const inner = new THREE.Group(); inner.add(bodies, tops);
  const box = new THREE.Box3().setFromObject(inner), dim = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const s = size / Math.max(dim.y, dim.x * 0.9, dim.z * 0.9);
  inner.scale.setScalar(s);
  inner.position.set(-ctr.x * s, -box.min.y * s, -ctr.z * s);
  const g = new THREE.Group(); g.add(inner);
  return g;
}

export function makeBrick(w, d, color) {
  const g = new THREE.Group();
  const mm = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5 - 0.02, 0.58, d * 0.5 - 0.02), mm); body.castShadow = true; g.add(body);
  const st = new THREE.CylinderGeometry(0.15, 0.15, 0.1, 20);
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) { const s = new THREE.Mesh(st, mm); s.position.set((i - (w - 1) / 2) * 0.5, 0.34, (j - (d - 1) / 2) * 0.5); g.add(s); }
  return g;
}
