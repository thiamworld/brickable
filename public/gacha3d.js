// 3D Brick Gacha: three brick "packs" on stage; opening one shakes it, blows it into bricks and reveals a gift card.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const PACK_COLORS = { 10: 0xe9e7e0, 50: 0x2b2e36, 100: 0xd0211c };
const RARITY = { common: { glow: 0xffffff, edge: "#c9c7bf" }, uncommon: { glow: 0x3b82f6, edge: "#3b82f6" }, rare: { glow: 0xf5c542, edge: "#f5c542" } };

function makePack(id) {
  const g = new THREE.Group();
  const spec = {
    10: { w: 2, h: 1.5, d: 2, cols: 2, rows: 2, body: 0xf3f1ea, stud: { color: 0xf3f1ea, metalness: 0, roughness: 0.25 } },
    50: { w: 3.2, h: 1.3, d: 1.7, cols: 4, rows: 2, body: 0x23262e, stud: { color: 0xc9ccd3, metalness: 1, roughness: 0.18 } },
    100: { w: 2.2, h: 2.1, d: 2.2, cols: 2, rows: 2, body: 0xd0211c, stud: { color: 0xf5c542, metalness: 1, roughness: 0.15 } },
  }[id];
  const mat = new THREE.MeshPhysicalMaterial({ color: spec.body, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 });
  const studMat = new THREE.MeshPhysicalMaterial({ ...spec.stud, clearcoat: 1 });
  const body = new THREE.Mesh(new RoundedBoxGeometry(spec.w, spec.h, spec.d, 5, 0.09), mat); body.castShadow = true; g.add(body);
  const studGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.24, 40);
  const sx = spec.w / spec.cols, sz = spec.d / spec.rows;
  for (let i = 0; i < spec.cols; i++) for (let j = 0; j < spec.rows; j++) {
    const st = new THREE.Mesh(studGeo, studMat); st.position.set(-spec.w / 2 + sx * (i + 0.5), spec.h / 2 + 0.12, -spec.d / 2 + sz * (j + 0.5)); st.castShadow = true; g.add(st);
  }
  if (id === 50) { // silver band
    const band = new THREE.Mesh(new RoundedBoxGeometry(spec.w + 0.04, 0.12, spec.d + 0.04, 2, 0.04), studMat); band.position.y = -spec.h * 0.18; g.add(band);
  }
  if (id === 100) { // gold band + halo ring
    const goldMat = new THREE.MeshPhysicalMaterial({ ...spec.stud, clearcoat: 1 });
    const band = new THREE.Mesh(new RoundedBoxGeometry(spec.w + 0.05, 0.16, spec.d + 0.05, 2, 0.05), goldMat); band.position.y = -spec.h * 0.22; g.add(band);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.035, 12, 96), new THREE.MeshBasicMaterial({ color: 0xf5c542, transparent: true, opacity: 0.6 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = -spec.h / 2 + 0.05; g.add(ring); g.userData.ring = ring;
  }
  g.userData.baseY = spec.h / 2;
  return g;
}

function cardTexture(res) {
  const value = res.value, rarity = res.tier.key;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 646;
  const x = c.getContext("2d");
  const grd = x.createLinearGradient(0, 0, 0, 646); grd.addColorStop(0, "#22242b"); grd.addColorStop(1, "#0b0c0f");
  x.fillStyle = grd; x.fillRect(0, 0, 1024, 646);
  for (let i = 40; i < 1024; i += 64) for (let j = 40; j < 646; j += 64) { x.beginPath(); x.arc(i, j, 20, 0, 7); x.fillStyle = "rgba(255,255,255,.05)"; x.fill(); }
  x.strokeStyle = RARITY[rarity].edge; x.lineWidth = 14; x.strokeRect(7, 7, 1010, 632);
  if (res.box) {
    x.fillStyle = RARITY[rarity].edge; x.font = "bold 44px Arial, Helvetica, sans-serif"; x.fillText("SEALED BOX", 60, 120);
    x.fillStyle = "#a9abb4"; x.font = "500 30px Arial, Helvetica, sans-serif"; x.fillText(res.box.number, 1024 - 60 - x.measureText(res.box.number).width, 112);
    let size = 110; x.font = `bold ${size}px Arial, Helvetica, sans-serif`;
    while (x.measureText(res.box.name).width > 900 && size > 50) { size -= 6; x.font = `bold ${size}px Arial, Helvetica, sans-serif`; }
    x.fillStyle = "#fff"; x.fillText(res.box.name, 56, 330);
    x.fillStyle = "#d9dae0"; x.font = "bold 90px Arial, Helvetica, sans-serif"; x.fillText(`$${value}`, 56, 470);
  } else {
    x.fillStyle = "#fff"; x.font = "bold 64px Arial, Helvetica, sans-serif"; x.fillText("amazon", 60, 120);
    x.fillStyle = "#a9abb4"; x.font = "500 30px Arial, Helvetica, sans-serif"; x.fillText("GIFT CARD", 790, 112);
    x.fillStyle = "#fff"; x.font = "bold 230px Arial, Helvetica, sans-serif"; x.fillText(`$${value}`, 56, 470);
  }
  x.fillStyle = RARITY[rarity].edge; x.font = "bold 40px Arial, Helvetica, sans-serif"; x.fillText(rarity.toUpperCase(), 60, 580);
  const red = x.createLinearGradient(0, 0, 1024, 0); red.addColorStop(0, "#d0211c"); red.addColorStop(0.38, "#d0211c"); red.addColorStop(0.38, "#fff"); red.addColorStop(0.62, "#fff"); red.addColorStop(0.62, "#111217");
  x.fillStyle = red; x.fillRect(0, 620, 1024, 26);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function initGacha3D(canvas) {
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.8;
  const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(4, 9, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  const glow = new THREE.PointLight(0xffffff, 0, 12); glow.position.set(0, 2.5, 2);
  scene.add(key, glow, new THREE.HemisphereLight(0xffffff, 0xe4e1d6, 0.6));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.12 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100); cam.position.set(0, 4.2, 12); cam.lookAt(0, 1.2, 0);

  const packs = {}; const ids = [10, 50, 100];
  ids.forEach((id, i) => { const p = makePack(id); p.position.set((i - 1) * 3.9, p.userData.baseY, 0); p.userData.home = p.position.clone(); p.userData.phase = i; packs[id] = p; scene.add(p); });

  // debris bricks for the explosion
  const N = 70, debrisMat = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1 });
  const debris = new THREE.InstancedMesh(new RoundedBoxGeometry(0.42, 0.3, 0.42, 2, 0.04), debrisMat, N); debris.castShadow = true; debris.visible = false; scene.add(debris);
  const parts = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3() }));
  const card = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.02), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, toneMapped: false })); card.visible = false; scene.add(card);

  let state = "idle", active = null, t0 = 0, resolveOpen = null, hovered = null;
  const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.position.z = w < 600 ? 19 : 13; cam.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(canvas); resize();
  let visible = true; new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  // pointer: hover lifts a pack, click opens it
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pick = (e) => { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(Object.values(packs), true)[0]; if (!hit) return null; let o = hit.object; while (o.parent && !ids.some((id) => packs[id] === o)) o = o.parent; return ids.find((id) => packs[id] === o) ?? null; };
  canvas.addEventListener("pointermove", (e) => { hovered = state === "idle" ? pick(e) : null; canvas.style.cursor = hovered ? "pointer" : "default"; });
  canvas.addEventListener("click", (e) => { const id = state === "idle" && pick(e); if (id) canvas.dispatchEvent(new CustomEvent("pack", { detail: id, bubbles: true })); });

  function explode(at, color) {
    const col = new THREE.Color(), palette = [color, 0x2b2e36, 0xffffff, 0x9aa0a8];
    parts.forEach((q, i) => {
      q.p.copy(at).add(new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.8, (Math.random() - 0.5)));
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.4, Math.random() - 0.5).normalize();
      q.v.copy(dir.multiplyScalar(5 + Math.random() * 6)); q.r.set(Math.random() * 6, Math.random() * 6, 0); q.w.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
      debris.setColorAt(i, col.set(palette[i % palette.length]));
    });
    debris.instanceColor.needsUpdate = true; debris.visible = true;
  }

  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const clock = new THREE.Clock();
  (function frame() {
    requestAnimationFrame(frame); if (!visible) return;
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    ids.forEach((id) => {
      const p = packs[id]; if (!p.visible) return; if (p.userData.ring) { p.userData.ring.rotation.z = t * 0.8; p.userData.ring.material.opacity = 0.35 + Math.sin(t * 2) * 0.25; }
      if (state === "idle") {
        const lift = hovered === id ? 0.45 : 0;
        p.position.lerp(new THREE.Vector3(p.userData.home.x, p.userData.home.y + lift + Math.sin(t * 1.6 + p.userData.phase) * 0.08, 0), 0.12);
        p.rotation.y += ((hovered === id ? 0.5 : Math.sin(t * 0.6 + p.userData.phase) * 0.25) - p.rotation.y) * 0.08;
        p.scale.lerp(one, 0.1);
      } else if (id !== active) {
        p.scale.lerp(new THREE.Vector3(0.6, 0.6, 0.6), 0.1); p.position.y += (0.4 - p.position.y) * 0.1;
      }
    });
    const ap = active && packs[active], k = t - t0;
    if (state === "charging" && ap) {
      ap.position.lerp(new THREE.Vector3(0, 1.6, 1.5), 0.1);
      const amp = Math.min(k / 1.3, 1) * 0.18;
      ap.rotation.set(Math.sin(t * 60) * amp, ap.rotation.y + dt * (2 + k * 10), Math.cos(t * 55) * amp);
      ap.scale.setScalar(1 + k * 0.12);
      glow.intensity = k * 30; glow.color.set(0xffffff);
      if (k > 1.3) { state = "burst"; t0 = t; explode(ap.position, PACK_COLORS[active]); ap.visible = false; card.visible = true; card.scale.setScalar(0.01); card.position.set(0, 2.2, 1.5); }
    }
    if (state === "burst" || state === "shown") {
      parts.forEach((q, i) => { q.v.y -= 14 * dt; q.p.addScaledVector(q.v, dt); if (q.p.y < 0.15) { q.p.y = 0.15; q.v.y *= -0.35; q.v.x *= 0.8; q.v.z *= 0.8; }
        q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt; qt.setFromEuler(q.r); m4.compose(q.p, qt, one); debris.setMatrixAt(i, m4); });
      debris.instanceMatrix.needsUpdate = true;
      const e = Math.min((t - t0) / 0.8, 1), s = 1 - Math.pow(1 - e, 3) * Math.cos(e * 6) ;
      card.scale.setScalar(Math.max(0.01, s));
      card.rotation.y = (1 - e) * Math.PI * 2 + Math.sin(t * 1.4) * 0.18; card.position.y = 2.4 + Math.sin(t * 1.8) * 0.08;
      glow.intensity += ((state === "burst" ? 60 : 25) - glow.intensity) * 0.1;
      if (state === "burst" && e >= 1) { state = "shown"; resolveOpen?.(); }
    }
    renderer.render(scene, cam);
  })();

  return {
    open(price, res) {
      return new Promise((resolve) => {
        if (state !== "idle") return resolve();
        active = price; state = "charging"; t0 = clock.elapsedTime; resolveOpen = resolve;
        card.material.map?.dispose(); card.material.map = cardTexture(res); card.material.needsUpdate = true;
        glow.color.set(RARITY[res.tier.key].glow);
      });
    },
    reset() {
      state = "idle"; active = null; card.visible = false; debris.visible = false; glow.intensity = 0;
      ids.forEach((id) => { const p = packs[id]; p.visible = true; p.rotation.set(0, 0, 0); p.position.copy(p.userData.home); p.scale.setScalar(1); });
    },
    get busy() { return state !== "idle"; },
  };
}
