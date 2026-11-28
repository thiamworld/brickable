import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { buildModel, makeBrick } from "./bricks.js";
import { initScrollFx } from "./scrollfx.js";
import { brickify, brickText } from "./bricktext.js";


const loader = new GLTFLoader();
function loadGlb(num, size) {
  return new Promise((res, rej) => loader.load(`/models/${num}.glb?v=2`, (g) => {
    const obj = g.scene;
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material) { o.material.metalness = Math.min(o.material.metalness ?? 0, 0.1); o.material.roughness = Math.max(o.material.roughness ?? 0.5, 0.35); } } });
    const box = new THREE.Box3().setFromObject(obj), dim = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const s = size / Math.max(dim.y, dim.x * 0.85, dim.z * 0.85);
    obj.scale.setScalar(s); obj.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    const wrap = new THREE.Group(); wrap.add(obj); res(wrap);
  }, undefined, rej));
}

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const usd = (n, compact = false) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: compact ? "compact" : "standard", maximumFractionDigits: compact ? 1 : n < 1 ? 6 : n < 1000 ? 2 : 0 }).format(n);
const pct = (x) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
const int = (n) => new Intl.NumberFormat("en-US").format(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const backing = (s) => (s.backing === "physical" ? `<span class="bk bk-phys">${s.qty} in treasury</span>` : "");
const chip = (s) => s.isNew ? `<span class="chip flat">New</span>` : `<span class="chip ${s.change >= 0 ? "up" : "down"}">${pct(s.change)}</span>`;

function setupRenderer(r) {
  r.setPixelRatio(Math.min(devicePixelRatio, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NeutralToneMapping;
  r.toneMappingExposure = 1;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
}
function lightScene(scene, renderer) {
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(5, 10, 8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  scene.add(key, new THREE.HemisphereLight(0xffffff, 0xeeeae0, 0.6));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
}
function pedestal() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, clearcoat: 0.3 });
  const p = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.32, 64), m);
  p.position.y = 0.16; p.castShadow = p.receiveShadow = true;
  return p;
}

/* ---------- Hero carousel ---------- */
function initStage(sets, onChange, opt = {}) {
  const canvas = opt.canvas || document.getElementById("stage3d");
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch { return null; }
  setupRenderer(renderer);
  const scene = new THREE.Scene(); lightScene(scene, renderer);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  const N = sets.length, R = 4.2, step = (Math.PI * 2) / N;
  const ring = new THREE.Group(); scene.add(ring);
  const slots = sets.map((s, i) => {
    const slot = new THREE.Group();
    if (!opt.noPedestal) slot.add(pedestal());
    const model = new THREE.Group(); model.position.y = 0.32; slot.add(model);
    const fallback = buildModel(s.model || "star", 3.3); fallback.visible = false; model.add(fallback);
    loadGlb(opt.glb ? opt.glb(s) : s.number, opt.size || 3.4).then((g) => model.add(g)).catch(() => {
      // No 3D model for this set: show its real picture as a standing card rather than a rough placeholder.
      new THREE.TextureLoader().load(`/renders/${s.number}-cut.webp`, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        const h = opt.size || 3.4, w = h * (tex.image.width / tex.image.height);
        const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.03, side: THREE.DoubleSide, toneMapped: false }));
        card.position.y = h / 2; model.add(card); model.userData.flat = true;
      }, undefined, () => (fallback.visible = true));
    });
    const a = i * step; slot.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
    slot.userData = { model, phase: i };
    ring.add(slot); return slot;
  });

  const floaters = [].map(([w, d, c], i) => {
    const b = makeBrick(w, d, c);
    const a = i * 1.1 + 0.4;
    b.userData = { base: new THREE.Vector3(Math.cos(a) * 6.5, 5.2 + (i % 3) * 0.9, -4 - (i % 2) * 2), ph: i * 1.7 };
    b.rotation.set(0.4 * (i % 2 ? 1 : -1), i, 0.3); scene.add(b); return b;
  });

  let index = 0, angle = 0, target = 0, dragging = false, dx = 0, start = 0, idle = performance.now();
  const go = (i) => {
    index = ((i % N) + N) % N; let t = -index * step;
    while (t - angle > Math.PI) t -= Math.PI * 2; while (t - angle < -Math.PI) t += Math.PI * 2;
    target = t; idle = performance.now(); onChange(index);
  };
  canvas.addEventListener("pointerdown", (e) => { dragging = true; dx = e.clientX; start = angle; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (dragging) { angle = start + (e.clientX - dx) * 0.006; target = angle; } });
  const end = () => { if (dragging) { dragging = false; go(Math.round(-angle / step)); } };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  const mouse = { x: 0, y: 0 };
  addEventListener("pointermove", (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });

  const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(canvas); resize();
  let visible = true; new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(canvas);

  const clock = new THREE.Clock();
  (function frame() {
    requestAnimationFrame(frame); if (!visible) return;
    const t = clock.getElapsedTime();
    if (!reduced && !dragging && performance.now() - idle > 5000) go(index + 1);
    if (!dragging) angle += (target - angle) * 0.06;
    ring.rotation.y = angle;
    slots.forEach((s, i) => {
      const d = Math.abs((((i * step + angle) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      const k = Math.pow(1 - d / Math.PI, 3);
      s.scale.setScalar(0.48 + k * 0.5);
      s.rotation.y = -angle - i * step;
      s.userData.model.rotation.y = reduced ? 0 : s.userData.model.userData.flat ? Math.sin(t * 0.7 + s.userData.phase) * 0.3 : t * 0.45 + s.userData.phase;
      const din = reduced ? 1 : Math.min(1, Math.max(0, (t - 0.15 - i * 0.09) / 0.9));
      const bounce = 1 - Math.abs(Math.cos(din * Math.PI * 1.5)) * (1 - din) ** 2;
      s.userData.model.position.y = 0.32 + (1 - bounce) * 7;
    });
    floaters.forEach((f) => { f.position.copy(f.userData.base); f.position.y += Math.sin(t * 0.8 + f.userData.ph) * 0.2; if (!reduced) f.rotation.y += 0.004; });
    const far = camera.aspect < 1 ? 17 : 13.5;
    camera.position.set(mouse.x * 1.2, 4.2 - mouse.y * 0.6, R + far);
    camera.lookAt(0, 2.2, R * 0.5);
    renderer.render(scene, camera);
  })();
  return { next: () => go(index + 1), prev: () => go(index - 1), go };
}

/* ---------- Marketplace cards: live 3D models drawn by one shared renderer ---------- */
const GLB_SETS = new Set(["10307", "72151", "72152", "72153", "76191", "92176", "75375", "75379", "42177", "10333"]);
(function cards3d() {
  const S = 440, models = new Map(), live = new Set();
  const FRONT = { "72153": Math.PI, "75379": -0.6, "42177": -0.6 }, TILT = { "75375": 0.6 }; // per set: best side, and a tilt for flat models // per set: angle of the model's best side
  let R = null, scene, cam, failed = false, last = 0;
  function boot() {
    if (R) return true; if (failed) return false;
    try { R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { failed = true; return false; }
    setupRenderer(R); R.shadowMap.enabled = false; R.setPixelRatio(1); R.setSize(S, S);
    scene = new THREE.Scene(); lightScene(scene, R);
    cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100); cam.position.set(0, 2.9, 8.6); cam.lookAt(0, 1.5, 0);
    return true;
  }
  const model = (n) => { if (!models.has(n)) models.set(n, loadGlb(n, 3.0).catch(() => null)); return models.get(n); };
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) live.add(e.target); else live.delete(e.target); }), { rootMargin: "120px" });
  // The models sway around their front: they are only clean from that side.
  function draw(c, t) {
    const m = c._m; scene.add(m); m.rotation.x = TILT[c._n] || 0; m.rotation.y = (FRONT[c._n] || 0) + (reduced ? -0.3 : Math.sin(t * 0.0009 + c._phase) * 0.4); R.render(scene, cam); scene.remove(m);
    const x = c.getContext("2d"); x.clearRect(0, 0, S, S); x.drawImage(R.domElement, 0, 0);
    c.parentElement?.classList.add("m3d-ready");
  }
  function attach() {
    document.querySelectorAll("#mk-grid .mk-img[data-m3d]:not(.m3d-on)").forEach((box, i) => {
      const n = box.dataset.m3d; if (!GLB_SETS.has(n) || !boot()) return;
      box.classList.add("m3d-on");
      const c = document.createElement("canvas"); c.width = c.height = S; c.className = "mk-3d"; c.setAttribute("aria-hidden", "true"); c._phase = Number(n) % 7; c._n = n;
      box.prepend(c);
      model(n).then((m) => { if (!m || !c.isConnected) return; if (TILT[n]) { m.scale.setScalar(0.72); m.position.y = 1.15; } c._m = m; if (reduced) draw(c, 0); else io.observe(c); });
    });
  }
  function frame(t) {
    requestAnimationFrame(frame);
    if (!live.size || t - last < 33 || document.hidden) return; last = t;
    for (const c of live) { if (!c.isConnected) { live.delete(c); io.unobserve(c); continue; } if (c._m && c.offsetParent) draw(c, t); }
  }
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; attach(); }); }).observe(document.getElementById("market") || document.body, { childList: true, subtree: true });
  if (!reduced) requestAnimationFrame(frame);
})();

/* ---------- Static thumbnails (one offscreen renderer) ---------- */
function thumbnails(sets) {
  const W = 640, H = 480;
  let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return []; }
  setupRenderer(renderer); renderer.setPixelRatio(1); renderer.setSize(W, H);
  const scene = new THREE.Scene(); lightScene(scene, renderer);
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
  cam.position.set(2.6, 3.2, 7.4); cam.lookAt(0, 1.85, 0);
  const urls = sets.map((s) => {
    const g = new THREE.Group(); g.add(pedestal());
    const m = buildModel(s.model, 3.1); m.position.y = 0.32; m.rotation.y = -0.3; g.add(m);
    scene.add(g); renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL("image/png");
    scene.remove(g); return url;
  });
  renderer.dispose(); renderer.forceContextLoss();
  return urls;
}

/* ---------- Render data ---------- */
function renderFeature(s) {
  const f = document.getElementById("feature"); f.classList.add("swap");
  setTimeout(() => {
    document.getElementById("f-franchise").textContent = s.franchise;
    document.getElementById("f-num").textContent = `#${s.number}`;
    document.getElementById("f-name").textContent = s.name;
    document.getElementById("f-retail").textContent = usd(s.retail);
    document.getElementById("f-value").textContent = s.isNew ? "-" : usd(s.value);
    const c = document.getElementById("f-change");
    c.className = "f-v " + (s.isNew ? "" : s.change >= 0 ? "up" : "down");
    c.textContent = s.isNew ? "New" : pct(s.change);
    f.classList.remove("swap");
  }, 160);
}
function renderItems(sets, imgs) {
  document.getElementById("items-grid").innerHTML = sets.map((s, i) => `
    <article class="item reveal">
      <div class="item-img">${imgs[i] ? `<img src="${imgs[i]}" alt="${esc(s.name)} brick model" loading="lazy" />` : ""}</div>
      <div class="item-body">
        <span class="item-fr">${esc(s.franchise)} · #${esc(s.number)}</span>
        ${backing(s)}
        <h3>${esc(s.name)}</h3>
        <div class="item-prices"><span><span class="v">${usd(s.value)}</span> <span class="r">${s.isNew ? "retail" : `vs ${usd(s.retail)}`}</span></span>${chip(s)}</div>
        <div class="item-actions"><button type="button" class="btn btn-primary btn-xs" data-trade="buy" data-id="lego-${esc(s.number)}">Buy</button><button type="button" class="btn btn-ghost btn-xs" data-trade="sell" data-id="lego-${esc(s.number)}">Sell</button></div>
      </div>
    </article>`).join("");
}
const inVault = (s) => (s.backing === "physical" ? s.qty : 0);
function renderTable(v) {
  const rows = document.getElementById("vault-rows");
  rows.innerHTML = v.sets.map((s) => `<tr>
    <td><span class="num">${esc(s.number)}</span>${esc(s.name)} ${backing(s)}</td><td class="r">${inVault(s)}</td><td class="r">${usd(s.retail)}</td>
    <td class="r">${s.isNew ? "-" : usd(s.value)}</td><td class="r ${s.isNew ? "" : s.change >= 0 ? "up" : "down"}">${s.isNew ? "New" : pct(s.change)}</td><td class="r">${usd(s.value * inVault(s))}</td></tr>`).join("");
  const retail = v.sets.reduce((a, s) => a + s.retail * inVault(s), 0), boxes = v.sets.reduce((a, s) => a + inVault(s), 0), held = v.sets.reduce((a, s) => a + s.value * inVault(s), 0);
  rows.parentElement.querySelector("tfoot")?.remove();
  rows.insertAdjacentHTML("afterend", `<tfoot><tr><td>Total</td><td class="r">${int(boxes)}</td><td class="r">${usd(retail)}</td><td></td><td class="r ${held >= retail ? "up" : "down"}">${retail ? pct((held - retail) / retail) : "-"}</td><td class="r">${usd(held)}</td></tr></tfoot>`);
  const src = { brickeconomy: "Live BrickEconomy prices", mixed: "Partly live BrickEconomy prices", snapshot: "BrickEconomy prices, Nov 2026 snapshot" }[v.source] || "Indicative prices";
  document.getElementById("vault-source").textContent = `${src}. Founder stock: real boxes in the Brickable treasury.`;
}
function countUp(el, to, fmt) {
  if (reduced) return (el.textContent = fmt(to));
  const t0 = performance.now();
  const f = (now) => { const p = Math.min((now - t0) / 1200, 1); el.textContent = fmt(to * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
}

async function load() {
  let v; try { v = await (await fetch("/api/vault")).json(); } catch { return; }
  const sets = v.sets;
  { const pv = document.getElementById("p-vault"); if (pv) pv.textContent = `${int(v.setsCount)} boxes`; }
  const everything = sets.concat(v.catalog || []);
  window.UV_SETS = everything; dispatchEvent(new CustomEvent("uv:sets", { detail: everything }));
  const dots = document.getElementById("dots");
  dots.innerHTML = sets.map((s) => `<button type="button" aria-label="${esc(s.name)}"></button>`).join("");
  const onChange = (i) => { renderFeature(sets[i]); dots.querySelectorAll("button").forEach((b, j) => b.classList.toggle("on", i === j)); };
  const stage = null; onChange(0); // carousel removed: the marketplace cards show the 3D models instead
  document.getElementById("next").onclick = () => stage?.next();
  document.getElementById("prev").onclick = () => stage?.prev();
  dots.querySelectorAll("button").forEach((b, i) => (b.onclick = () => stage?.go(i)));

  renderTable(v);
  const tick = sets.map((s) => `<span><b>#${esc(s.number)}</b>${esc(s.name)} ${usd(s.value)} <em class="${s.isNew ? "" : s.change >= 0 ? "up" : "down"}">${s.isNew ? "NEW" : pct(s.change)}</em></span>`).join("");
  const tk = document.getElementById("ticker"); if (tk) tk.innerHTML = tick + tick;
  renderItems(sets, sets.map((s) => `/renders/${s.number}.jpg`));
  observeReveal();

  try {
    const t = await (await fetch("/api/token")).json();
    if (t.address) document.getElementById("ca-addr").textContent = t.address;
    const sp = document.getElementById("s-price"); if (sp) sp.innerHTML = t.live ? `${usd(t.priceUsd)} <small class="${t.change24h >= 0 ? "up" : "down"}">${t.change24h >= 0 ? "+" : ""}${(t.change24h ?? 0).toFixed(1)}%</small>` : "Soon";
  } catch {}
}

function initDonut() {
  const parts = [
    { label: "Sealed sets", v: 60, c: "#ffcc1a" }, { label: "Gacha prize pool", v: 25, c: "#111217" },
    { label: "Storage & audit", v: 10, c: "#2563eb" }, { label: "Operations", v: 5, c: "#d0d0cc" },
  ];
  const R = 80, C = 2 * Math.PI * R; let off = 0;
  document.getElementById("donut").innerHTML = parts.map((p) => { const len = (p.v / 100) * C - 2; const s = `<circle cx="100" cy="100" r="${R}" fill="none" stroke="${p.c}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"/>`; off += (p.v / 100) * C; return s; }).join("");
  document.getElementById("legend").innerHTML = parts.map((p) => `<li style="--c:${p.c}"><span class="sw"></span><span class="lt">${p.label}</span><span class="lp">${p.v}%</span></li>`).join("");
}

let io;
function observeReveal() {
  io ??= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.1 });
  document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
}

document.getElementById("ca-copy").addEventListener("click", async (e) => {
  try { await navigator.clipboard.writeText(document.getElementById("ca-addr").textContent); e.target.textContent = "Copied"; } catch { e.target.textContent = "Error"; }
  setTimeout(() => (e.target.textContent = "Copy"), 1400);
});
initDonut(); observeReveal(); load();
initScrollFx(document.getElementById("home"));

/* ---------- Header routing: home = hero only, other sections are pages ---------- */
const views = [...document.querySelectorAll(".view")];
function route() {
  const id = location.hash.slice(1);
  const isDocs = id === "docs" || id.startsWith("docs/");
  const isMarket = id.startsWith("market/");
  const target = isDocs ? "docs" : isMarket ? "market" : views.some((v) => v.id === id) ? id : "home";
  if (isMarket) openMarket(id.split("/")[1]);
  if (isDocs) import("./docs.js?v=13").then(({ renderDocs }) => renderDocs(document.getElementById("docs"), id.split("/")[1]));
  views.forEach((v) => (v.hidden = v.id !== target));
  document.querySelectorAll(".nav-links a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#${target === "market" ? "vault" : target}`));
  document.body.dataset.view = target;
  window.scrollTo({ top: 0, behavior: "instant" });
}
addEventListener("hashchange", route);

/* ---------- Rewards countdown: next Sunday 18:00 UTC ---------- */
(function countdown() {
  const el = document.getElementById("rw-countdown"); if (!el) return;
  const next = () => { const d = new Date(); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + ((7 - d.getUTCDay()) % 7), 18)); if (t <= d) t.setUTCDate(t.getUTCDate() + 7); return t; };
  const tick = () => { let s = Math.max(0, (next() - Date.now()) / 1000) | 0; const d = (s / 86400) | 0; s %= 86400; const h = (s / 3600) | 0, m = ((s % 3600) / 60) | 0, sec = s % 60; el.textContent = `${d}d ${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(sec).padStart(2, "0")}s`; };
  tick(); setInterval(tick, 1000);
})();

/* ---------- Theme toggle ---------- */
document.getElementById("theme-btn")?.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("bv-theme", next); } catch {}
});

/* ---------- 3D tilt on market category tiles ---------- */
document.querySelectorAll(".cat").forEach((el) => {
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 14).toFixed(2)}deg`); el.style.setProperty("--ry", `${(x * 16).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${(x + 0.5) * 100}%`); el.style.setProperty("--gy", `${(y + 0.5) * 100}%`);
  });
  el.addEventListener("pointerleave", () => { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); });
});

/* ---------- Entry riddle: build "LIQUIDRWA" from bricks to unlock ---------- */
(function gate() {
  const el = document.getElementById("gate"); if (!el) return;
  let passed = false; try { passed = sessionStorage.getItem("uv-gate") === "1"; } catch {}  if (passed) { el.remove(); return; }
  document.documentElement.classList.add("gated");
  const WORD = "LIQUIDRWA", COLORS = ["#d01012", "#0055bf", "#f2cd37", "#237841", "#fe8a18", "#3b2f8f", "#00a3da", "#e4adc8"];
  const letters = [...WORD, "S", "E", "T"].map((c, i) => ({ c, i, col: COLORS[i % COLORS.length] }));
  for (let i = letters.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [letters[i], letters[j]] = [letters[j], letters[i]]; }
  const slots = document.getElementById("gate-slots"), bricks = document.getElementById("gate-bricks"), enter = document.getElementById("gate-enter");
  const placed = [];
  slots.innerHTML = [...WORD].map(() => `<span class="slot"></span>`).join("");
  const light = (c) => ["#f2cd37", "#e4adc8"].includes(c);
  const cube = (l) => {
    // Technic-style 2x2 brick: oblique view, hollow studs, pin holes on the face, moulded lip, engraved letter
    const c = l.col, dx = 14, dy = -10, X = 3, Y = 22, W = 46, H = 38;
    const stud = (u, v) => { const cx = X + 11 + u * 24 + v * dx * 0.5, cy = Y - 1 + v * dy * 0.5 - 0.5;
      return `<g><path d="M${cx - 7} ${cy} v-5 a7 3.2 0 0 0 14 0 v5 a7 3.2 0 0 1 -14 0z" fill="${c}"/><path d="M${cx - 7} ${cy} v-5 a7 3.2 0 0 0 14 0 v5 a7 3.2 0 0 1 -14 0z" fill="url(#bs)"/>`
        + `<ellipse cx="${cx}" cy="${cy - 5}" rx="7" ry="3.2" fill="${c}"/><ellipse cx="${cx}" cy="${cy - 5}" rx="7" ry="3.2" fill="#fff" opacity=".25"/>`
        + `<ellipse cx="${cx}" cy="${cy - 5}" rx="3.6" ry="1.6" fill="#000" opacity=".35"/><ellipse cx="${cx - 3.2}" cy="${cy - 6}" rx="1.6" ry=".6" fill="#fff" opacity=".75"/></g>`; };
    const hole = (hx) => `<g><circle cx="${hx}" cy="${Y + 13}" r="5.2" fill="#000" opacity=".22"/><circle cx="${hx}" cy="${Y + 13}" r="4.2" fill="${c}"/><circle cx="${hx}" cy="${Y + 13}" r="4.2" fill="#000" opacity=".18"/>`
      + `<circle cx="${hx}" cy="${Y + 13}" r="2.6" fill="#000" opacity=".55"/><path d="M${hx - 4.2} ${Y + 12} a4.2 4.2 0 0 1 8.4 0" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".8"/></g>`;
    const sideHole = `<g><ellipse cx="${X + W + dx / 2}" cy="${Y + 13 + dy / 2}" rx="3" ry="4.4" fill="#000" opacity=".45"/><ellipse cx="${X + W + dx / 2}" cy="${Y + 13 + dy / 2}" rx="1.6" ry="2.6" fill="#000" opacity=".5"/></g>`;
    return `<svg class="gbk${light(c) ? " lt" : ""}" viewBox="2 8 64 56" aria-hidden="true">
      <defs><linearGradient id="bs" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".35" stop-color="#fff" stop-opacity=".18"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
      <linearGradient id="bf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".25" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient></defs>
      <polygon points="${X + W},${Y} ${X + W + dx},${Y + dy} ${X + W + dx},${Y + H + dy} ${X + W},${Y + H}" fill="${c}"/><polygon points="${X + W},${Y} ${X + W + dx},${Y + dy} ${X + W + dx},${Y + H + dy} ${X + W},${Y + H}" fill="#000" opacity=".32"/>
      ${sideHole}
      <polygon points="${X},${Y} ${X + W},${Y} ${X + W + dx},${Y + dy} ${X + dx},${Y + dy}" fill="${c}"/><polygon points="${X},${Y} ${X + W},${Y} ${X + W + dx},${Y + dy} ${X + dx},${Y + dy}" fill="#fff" opacity=".22"/>
      ${stud(0, 1)}${stud(1, 1)}${stud(0, 0)}${stud(1, 0)}
      <rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="1.5" fill="${c}"/><rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="1.5" fill="url(#bf)"/>
      <rect x="${X}" y="${Y + 24}" width="${W}" height=".8" fill="#000" opacity=".22"/><rect x="${X}" y="${Y + 24.8}" width="${W}" height=".6" fill="#fff" opacity=".25"/>
      ${hole(X + 9)}${hole(X + W - 9)}
      <rect x="${X}" y="${Y + H - 3}" width="${W}" height="3" fill="#000" opacity=".2"/><rect x="${X}" y="${Y}" width="${W}" height="1" fill="#fff" opacity=".45"/>
      <path d="M${X} ${Y}H${X + W}L${X + W + dx} ${Y + dy}H${X + dx}Z M${X + W} ${Y}V${Y + H}L${X + W + dx} ${Y + H + dy}" fill="none" stroke="#000" stroke-opacity=".2" stroke-width=".7"/>
      <text x="${X + W / 2}" y="${Y + 19}" text-anchor="middle" class="gbk-l">${l.c}</text>
    </svg>`; };
  bricks.innerHTML = letters.map((l, k) => `<button type="button" class="gbrick" data-k="${k}" aria-label="${l.c}">${cube(l)}</button>`).join("");
  const render = () => {
    [...slots.children].forEach((s, i) => { const l = placed[i]; const want = l ? l.c + l.col : ""; if (s.dataset.k !== want) { s.innerHTML = l ? cube(l) : ""; s.dataset.k = want; } s.classList.toggle("on", !!l); });
    bricks.querySelectorAll(".gbrick").forEach((b) => { const u = placed.includes(letters[b.dataset.k]); b.classList.toggle("used", u); b.setAttribute("aria-pressed", u); });
    const word = placed.map((l) => l.c).join("");
    const ok = word === WORD;
    el.classList.toggle("solved", ok);
    if (placed.length === WORD.length && !ok) { slots.classList.add("shake"); setTimeout(() => { slots.classList.remove("shake"); placed.length = 0; render(); }, 450); }
    if (ok) setTimeout(() => enter.focus(), 50);
  };
  const add = (l) => { if (placed.length < WORD.length && !placed.includes(l)) { placed.push(l); render(); } };
  const drop = (l) => { const i = placed.indexOf(l); if (i >= 0) { placed.splice(i, 1); render(); } };
  bricks.addEventListener("click", (e) => { const b = e.target.closest(".gbrick"); if (!b) return; const l = letters[b.dataset.k]; placed.includes(l) ? drop(l) : add(l); });
  slots.addEventListener("click", (e) => { const sl = e.target.closest(".slot"); const i = [...slots.children].indexOf(sl); if (i >= 0 && placed[i]) drop(placed[i]); });
  addEventListener("keydown", (e) => {
    if (!document.getElementById("gate")) return;
    if (e.key === "Backspace") { placed.pop(); render(); return; }
    if (e.key === "Enter" && el.classList.contains("solved")) { enter.click(); return; }
    const k = e.key.toUpperCase(); const l = letters.find((x) => x.c === k && !placed.includes(x)); if (l) add(l);
  });
  enter.addEventListener("click", () => {
    try { sessionStorage.setItem("uv-gate", "1"); } catch {}
    el.classList.add("out"); document.documentElement.classList.remove("gated");
    setTimeout(() => el.remove(), 700);
  });
  render();
})();


/* ---------- Earn: the gift card bursts into vouchers as you scroll ---------- */
(function earnBurst() {
  const wrap = document.getElementById("earn-scroll"), stage = document.getElementById("earn-stage"); if (!wrap) return;
  const vs = [...stage.querySelectorAll(".voucher")], card = stage.querySelector(".earn-card");
  const clamp = (t) => Math.min(1, Math.max(0, t)), ease = (t) => 1 - Math.pow(1 - t, 3);
  const rnd = (i) => { const x = Math.sin(i * 91.7) * 43758.5; return x - Math.floor(x); };
  function layout() {
    const narrow = innerWidth < 760, cols = narrow ? 4 : 7, gap = narrow ? 10 : 16, w = vs[0].offsetWidth, h = vs[0].offsetHeight;
    vs.forEach((v, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, vs.length - r * cols);
      v._tx = (c - (inRow - 1) / 2) * (w + gap); v._ty = (r - (Math.ceil(vs.length / cols) - 1) / 2) * (h + gap);
      v._r0 = (rnd(i) - 0.5) * 70; v._arc = 60 + rnd(i + 3) * 90;
    });
  }
  function frame() {
    if (!wrap.offsetParent) return;
    const r = wrap.getBoundingClientRect(), p = clamp(-r.top / (r.height - innerHeight));
    const a = clamp((p - 0.06) / 0.16);
    card.style.transform = `scale(${1 + a * 0.18}) rotate(${-3 + a * 3}deg)`; card.style.opacity = String(1 - a);
    card.style.filter = `brightness(${1 + a * 0.8}) blur(${a * 4}px)`;
    vs.forEach((v, i) => {
      const e = ease(clamp((p - 0.12 - i * 0.025) / 0.55));
      const lift = Math.sin(e * Math.PI) * -v._arc;
      v.style.transform = `translate(${v._tx * e}px, ${v._ty * e + lift}px) rotate(${v._r0 * (1 - e)}deg) scale(${0.45 + 0.55 * e})`;
      v.style.opacity = String(clamp(e * 4));
    });
    stage.style.setProperty("--done", String(clamp((p - 0.72) / 0.15)));
    wrap.style.setProperty("--p", p.toFixed(3));
  }
  layout(); addEventListener("resize", () => { layout(); frame(); });
  addEventListener("scroll", frame, { passive: true }); addEventListener("hashchange", () => setTimeout(() => { layout(); frame(); }, 50));
  frame();
})();

/* ---------- Market: open one category ---------- */
var MARKETS = { lego: "LEGO", sneakers: "Sneakers" };
function openMarket(k) {
  const lego = k === "lego" || !MARKETS[k];
  document.getElementById("market-lego").hidden = !lego;
  document.getElementById("market-generic").hidden = lego;
  if (!lego) window.UV?.renderMarket(k);
  setTimeout(() => dispatchEvent(new Event("resize")), 30); // let the 3D stage size itself
}

/* ---------- Market: last transactions (demo feed) ---------- */
(async function txFeed() {
  const list = document.getElementById("tx-list"); if (!list) return;
  let sets = []; try { sets = (await (await fetch("/api/vault")).json()).sets; } catch { return; }
  const rnd = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
  const wallets = () => `0x${Math.floor(rnd() * 0xffff).toString(16).padStart(4, "0")}…${Math.floor(rnd() * 0xffff).toString(16).padStart(4, "0")}`;
  const make = (ago) => { const s = sets[Math.floor(rnd() * sets.length)], side = rnd() > 0.45 ? "Buy" : "Sell", frac = [1, 0.5, 0.25, 0.1][Math.floor(rnd() * 4)];
    return { s, side, frac, price: s.value * frac * (0.97 + rnd() * 0.06), who: wallets(), ago }; };
  let rows = Array.from({ length: 8 }, (_, i) => make(i * 3 + 1 + Math.floor(rnd() * 3)));
  const ago = (m) => (m < 1 ? "now" : m < 60 ? `${Math.round(m)}m ago` : `${Math.round(m / 60)}h ago`);
  const draw = () => { list.innerHTML = rows.map((r, i) => `<li class="${i === 0 ? "new" : ""}">
      <img src="${r.img || `/renders/${r.s.number}.jpg`}" alt="" width="56" height="56" loading="lazy" />
      <div class="tx-set"><b>${esc(r.s.name)}</b><span>${r.label || `LEGO #${esc(r.s.number)}`} · ${r.frac === 1 ? "Full box" : `${r.frac * 100}% of box`}</span></div>
      <span class="tx-side ${r.side.toLowerCase()}">${r.side}</span>
      <span class="tx-price">${usd(r.price)}</span>
      <span class="tx-who">${r.mine ? "You" : r.who}</span>
      <span class="tx-ago">${ago(r.ago)}</span></li>`).join(""); };
  draw();
  setInterval(() => { rows = [make(0), ...rows.slice(0, 7)]; rows.forEach((r, i) => i && (r.ago += 0.2)); draw(); }, 6000);
  addEventListener("uv:trade", (e) => { const { item, side, frac } = e.detail;
    rows = [{ s: { name: item.name }, img: item.img, label: item.sub, side: side === "buy" ? "Buy" : "Sell", frac, price: item.price * frac, who: "", mine: true, ago: 0 }, ...rows.slice(0, 7)]; draw(); });
})();


/* ---------- Sneakers: same rotating 3D carousel as LEGO ---------- */
var snStage = null;
window.UV_initSneakerStage = (items) => {
  if (snStage) { setTimeout(() => dispatchEvent(new Event("resize")), 30); return; }
  const dots = document.getElementById("sn-dots");
  dots.innerHTML = items.map((it) => `<button type="button" aria-label="${esc(it.name)}"></button>`).join("");
  const onChange = (i) => {
    const it = items[i], ch = (it.value - it.retail) / it.retail, f = document.getElementById("sn-feature");
    f.classList.add("swap");
    setTimeout(() => {
      document.getElementById("sn-sub").textContent = it.sub;
      document.getElementById("sn-name").textContent = it.name;
      document.getElementById("sn-retail").textContent = usd(it.retail);
      document.getElementById("sn-value").textContent = usd(it.value);
      const c = document.getElementById("sn-change"); c.className = "f-v " + (ch >= 0 ? "up" : "down"); c.textContent = pct(ch);
      f.classList.remove("swap");
    }, 160);
    dots.querySelectorAll("button").forEach((b, j) => b.classList.toggle("on", i === j));
  };
  snStage = initStage(items, onChange, { canvas: document.getElementById("stage-sn"), glb: (it) => `sn-${it.id}`, size: 3.2, noPedestal: true });
  onChange(0);
  document.getElementById("sn-next").onclick = () => snStage?.next();
  document.getElementById("sn-prev").onclick = () => snStage?.prev();
  dots.querySelectorAll("button").forEach((b, i) => (b.onclick = () => snStage?.go(i)));
};


/* ---------- Earn card: light follows the pointer ---------- */
(function cardShine() {
  const c = document.getElementById("earn-card"); if (!c) return;
  c.addEventListener("pointermove", (e) => { const r = c.getBoundingClientRect(); c.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`); c.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`); });
  c.addEventListener("pointerleave", () => { c.style.removeProperty("--mx"); c.style.removeProperty("--my"); });
})();

/* initial route runs last, once everything above is defined */
route();
