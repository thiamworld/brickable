// Scroll story: a sealed box made of bricks breaks apart, then rebuilds as a $LEGO coin.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const Y = "#ffcc1a", RED = "#d0211c", BLK = "#22252e", WHT = "#f3f1ea", GOLD = "#f2b705", DGOLD = "#b07d00", BLUE = "#2563eb";

function boxShape() {
  const out = [], W = 12, H = 10, D = 4;
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) for (let z = 0; z < D; z++) {
    const face = z === D - 1, back = z === 0, side = x === 0 || x === W - 1, top = y === H - 1;
    if (!(face || back || side || top || y === 0)) continue; // hollow
    let c = Y;
    if (y >= H - 2) c = RED;                                  // header band
    if (y <= 1) c = BLK;                                      // footer band
    if (face && y >= 3 && y <= 6 && x >= 3 && x <= 8) c = WHT; // product window
    if (face && y >= 4 && y <= 5 && x >= 5 && x <= 6) c = BLUE;
    if (top && x >= 5 && x <= 6) c = WHT;                     // seal tape
    out.push([x - (W - 1) / 2, y, z - (D - 1) / 2, c]);
  }
  return out;
}
function coinShape() {
  const out = [], R = 6.6;
  const G = ["...#...", ".######", "##.#...", "##.#...", ".#####.", "...#.##", "...#.##", "######.", "...#..."];
  const dollar = new Set();
  G.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === "#") dollar.add(`${c - 3},${4 - r}`); }));
  for (let x = -7; x <= 7; x++) for (let y = -7; y <= 7; y++) {
    const d = Math.hypot(x, y); if (d > R) continue;
    const rim = d > R - 1.2;
    for (let z = -1; z <= 0; z++) out.push([x, y + 7.5, z, rim ? DGOLD : GOLD]);
    if (rim) { out.push([x, y + 7.5, 1, DGOLD]); out.push([x, y + 7.5, -2, DGOLD]); }
    if (dollar.has(`${x},${y}`)) out.push([x, y + 7.5, 1, BLK]);
    if (dollar.has(`${-x},${y}`)) out.push([x, y + 7.5, -2, BLK]);
  }
  return out;
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (t) => Math.min(1, Math.max(0, t));

export function initScrollFx(section) {
  const canvas = section.querySelector("canvas");
  const steps = [...section.querySelectorAll("[data-step]")];
  const bar = section.querySelector(".story-bar i");
  const stepsEl = section.querySelector(".home-steps"), copy = section.querySelector(".hero-copy"), lede = copy?.querySelector(".lede"), pin = section.querySelector(".home-pin");
  steps.forEach((el, i) => el.addEventListener("click", () => scrollTo({ top: section.offsetTop + (section.offsetHeight - innerHeight) * [0, 0.45, 1][i] - (i ? 0 : 1), behavior: "smooth" })));
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.75;
  const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(7, 16, 12);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -16, right: 16, top: 22, bottom: -8, near: 1, far: 60 });
  const rim = new THREE.DirectionalLight(0xfff1c4, 0.9); rim.position.set(-10, 6, -8);
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0xe9e4d6, 0.55));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.45; floor.receiveShadow = true; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);

  const A = boxShape(), B = coinShape(), N = Math.max(A.length, B.length);
  const pick = (arr, i) => arr[i < arr.length ? i : (i * 7919) % arr.length];
  const rnd = (s) => { const x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };
  const data = Array.from({ length: N }, (_, i) => {
    const a = pick(A, i), b = pick(B, i);
    const th = rnd(i) * Math.PI * 2, ph = Math.acos(2 * rnd(i + 0.5) - 1), r = 9 + rnd(i + 0.9) * 9;
    return {
      a: new THREE.Vector3(a[0], a[1], a[2]), b: new THREE.Vector3(b[0], b[1], b[2]),
      s: new THREE.Vector3(Math.sin(ph) * Math.cos(th) * r, 6 + Math.cos(ph) * r * 0.7, Math.sin(ph) * Math.sin(th) * r * 0.6),
      ca: new THREE.Color(a[3]), cb: new THREE.Color(b[3]),
      axis: new THREE.Vector3(rnd(i + 2) - 0.5, rnd(i + 3) - 0.5, rnd(i + 4) - 0.5).normalize(), spin: 2 + rnd(i + 5) * 4,
      delay: rnd(i + 6) * 0.25,
    };
  });

  // ABS-plastic look: bevelled bodies, lathed studs with a rounded lip
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, specularIntensity: 0.6, sheen: 0.15 });
  const studGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, 0.2), new THREE.Vector2(0.25, 0.2), new THREE.Vector2(0.29, 0.18), new THREE.Vector2(0.305, 0.15), new THREE.Vector2(0.305, -0.02),
  ], 32).translate(0, 0.48, 0);
  const body = new THREE.InstancedMesh(new RoundedBoxGeometry(0.97, 0.97, 0.97, 4, 0.07), mat, N);
  const stud = new THREE.InstancedMesh(studGeo, mat, N);
  body.castShadow = stud.castShadow = true; body.receiveShadow = stud.receiveShadow = true;
  const group = new THREE.Group(); group.add(body, stud); group.scale.setScalar(0.8); scene.add(group);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  function pose(t) {
    for (let i = 0; i < N; i++) {
      const d = data[i];
      const t1 = clamp((t - 0.12 - d.delay * 0.4) / 0.3), t2 = clamp((t - 0.48 - d.delay * 0.4) / 0.3);
      const e1 = ease(t1), e2 = ease(t2);
      if (t2 > 0) p.lerpVectors(d.s, d.b, e2); else p.lerpVectors(d.a, d.s, e1);
      const air = Math.sin(Math.PI * clamp(e1 - e2)) ;
      q.setFromAxisAngle(d.axis, (e1 - e2) * d.spin * Math.PI * 0.5 + air * 0.4);
      m.compose(p, q, one);
      body.setMatrixAt(i, m); stud.setMatrixAt(i, m);
      col.copy(t > 0.47 + (d.delay - 0.12) * 0.3 ? d.cb : d.ca); // each brick swaps colour mid-air, no muddy blends
      body.setColorAt(i, col); stud.setColorAt(i, col);
    }
    body.instanceMatrix.needsUpdate = stud.instanceMatrix.needsUpdate = true;
    body.instanceColor.needsUpdate = stud.instanceColor.needsUpdate = true;
  }

  const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(canvas); resize();

  let target = 0, cur = 0.45, visible = false;
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(section);
  const onScroll = () => {
    const r = section.getBoundingClientRect();
    target = clamp(-r.top / (r.height - innerHeight));
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  const clock = new THREE.Clock();
  (function frame() {
    requestAnimationFrame(frame); if (!visible) return;
    const t = clock.getElapsedTime();
    cur += (target - cur) * (t < 2.5 ? 0.035 : 0.12);
    pose(cur);
    group.rotation.y = -(1 - cur) * Math.PI * 2 + Math.sin(t * 0.6) * 0.12;
    group.position.y = Math.sin(t * 1.2) * 0.08;
    // start low under the centered hero text, rise to center as the text fades
    const k = 1 - ease(clamp(cur / 0.16)), w = canvas.width, h = canvas.height;
    const mobile = camera.aspect < 1, far = (mobile ? 34 : 31) + 6 * k;
    camera.position.set(0, 5.5, far); camera.lookAt(0, 5, 0);
    camera.setViewOffset(w, h, 0, -h * (mobile ? 0.24 : 0.33) * k, w, h);
    section.style.setProperty("--p", cur.toFixed(3));
    // step bricks sit under the hero text, then slide down to the bottom as you scroll
    if (stepsEl && lede && copy) {
      const start = copy.offsetTop + lede.offsetTop + lede.offsetHeight + 34;
      const end = pin.clientHeight - stepsEl.offsetHeight - 34;
      stepsEl.style.top = `${start + (Math.max(start, end) - start) * (1 - k)}px`;
    }
    renderer.render(scene, camera);
    const idx = cur < 0.3 ? 0 : cur < 0.62 ? 1 : 2;
    steps.forEach((s, i) => s.classList.toggle("on", i === idx));
    if (bar) bar.style.transform = `scaleY(${cur})`;
  })();
}
