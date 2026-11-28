// Demo trading layer: wallet connect, buy/sell modal, holdings (stored in this browser only).
const usd = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 100 ? 2 : 0 }).format(n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

document.addEventListener("click", (e) => { if (e.target.closest("[data-connect]")) $("wallet-btn")?.click(); });
let chain = null; // set by the live (on-chain) layer at the bottom of this file
function holdings() { return store.get("uv-holdings", {}); }

/* ---------- item registry ---------- */
const ITEMS = {};
let MARKETS = null;
const NAMES = { sneakers: "Sneakers" };
async function loadMarkets() {
  if (MARKETS) return MARKETS;
  try { MARKETS = await (await fetch("/markets.json")).json(); } catch { MARKETS = {}; }
  for (const k of Object.keys(NAMES)) (MARKETS[k]?.items || []).forEach((it) => (ITEMS[it.id] = { ...it, img: `items/${it.id}.webp`, market: k, price: it.value }));
  return MARKETS;
}
function addSets(sets) {
  sets.forEach((s) => (ITEMS[`lego-${s.number}`] = { id: `lego-${s.number}`, name: s.name, sub: `LEGO #${s.number}`, img: s.catalog ? (s.img ? `sets/${s.number}.webp` : "") : `renders/${s.number}.jpg?v=2`, catalog: !!s.catalog, year: s.year, pieces: s.pieces, retail: s.retail, value: s.value, price: s.value, market: "lego", backing: s.backing === "physical" ? "vaulted" : "backed", qty: s.qty, change: s.change || 0, franchise: s.franchise, status: s.status, pop: s.pop || 0, owned: s.owned || 0, wanted: s.wanted || 0, ratings: s.ratings || 0, rating: s.rating || 0, proof: !!s.proof, dark: !!s.dark }));
  renderHoldings(); renderGacha();
}
if (window.UV_SETS) addSets(window.UV_SETS);
addEventListener("uv:sets", (e) => addSets(e.detail));
loadMarkets().then(renderHoldings);

/* ---------- generic market pages ---------- */
async function renderMarket(k) {
  const m = (await loadMarkets())[k]; if (!m) return;
  $("mg-badge").textContent = `${NAMES[k]} market`;
  $("mg-title").textContent = m.title;
  $("mg-lead").textContent = m.lead;
  $("mg-note").textContent = `${MARKETS.note} Demo inventory.`;
  const st = $("sn-stage"); if (st) { st.hidden = k !== "sneakers"; if (k === "sneakers") window.UV_initSneakerStage?.(m.items); }
  $("mg-items").innerHTML = m.items.map((it) => {
    const ch = (it.value - it.retail) / it.retail;
    return `<article class="item in">
      <div class="item-img gen"><img src="items/${it.id}.webp" alt="${esc(it.name)}" loading="lazy" /></div>
      <div class="item-body">
        <span class="item-fr">${esc(it.sub)}</span>
        <h3>${esc(it.name)}</h3>
        <div class="item-prices"><span><span class="v">${usd(it.value)}</span> <span class="r">vs ${usd(it.retail)}</span></span><span class="chip ${ch >= 0 ? "up" : "down"}">${ch >= 0 ? "+" : ""}${(ch * 100).toFixed(0)}%</span></div>
        <div class="item-actions"><button type="button" class="btn btn-primary btn-xs" data-trade="buy" data-id="${it.id}">Buy</button><button type="button" class="btn btn-ghost btn-xs" data-trade="sell" data-id="${it.id}">Sell</button></div>
      </div>
    </article>`;
  }).join("");
}
window.UV = { renderMarket };

/* ---------- wallet ---------- */
let wallet = store.get("uv-wallet", null);
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
function paintWallet() {
  const b = $("wallet-btn"); if (!b) return;
  b.innerHTML = wallet ? esc(short(String(wallet))) : `<span class="wl-long">Connect wallet</span><span class="wl-short">Connect</span>`;
  b.classList.toggle("connected", !!wallet);
  renderHoldings();
}
function openModal(id) { $(id).hidden = false; document.documentElement.classList.add("modal-open"); }
function closeModals() { document.querySelectorAll(".modal").forEach((m) => (m.hidden = true)); document.documentElement.classList.remove("modal-open"); }
document.querySelectorAll(".modal").forEach((m) => m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) closeModals(); }));
addEventListener("keydown", (e) => { if (e.key === "Escape") closeModals(); });

let afterConnect = null;
$("wallet-btn")?.addEventListener("click", () => {
  if (wallet) { if (confirm("Disconnect this wallet?")) { wallet = null; store.set("uv-wallet", null); paintWallet(); } return; }
  $("wm-msg").textContent = ""; openModal("wallet-modal");
});
$("wallet-modal")?.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-w]"); if (!b) return;
  if (b.dataset.w === "injected") {
    if (!window.ethereum) { $("wm-msg").textContent = chain ? "No browser wallet found. Install MetaMask or Rabby." : "No browser wallet found. Install MetaMask, or use the demo wallet."; return; }
    try { wallet = chain ? await chain.connect() : (await window.ethereum.request({ method: "eth_requestAccounts" }))[0]; }
    catch { $("wm-msg").textContent = "Connection was cancelled."; return; }
  } else {
    if (chain) { $("wm-msg").textContent = "The marketplace is live: connect a real wallet."; return; }
    wallet = "0x" + Array.from(crypto.getRandomValues(new Uint8Array(20)), (x) => x.toString(16).padStart(2, "0")).join("");
  }
  store.set("uv-wallet", wallet); closeModals(); paintWallet(); toast("Wallet connected");
  if (chain) refreshLive();
  if (afterConnect) { const f = afterConnect; afterConnect = null; f(); }
});
paintWallet();

/* ---------- trade modal ---------- */
let cur = null, side = "buy", frac = 0.25;
function openTrade(id, s) {
  const it = ITEMS[id]; if (!it) return;
  cur = it; side = s;
  $("tm-img").src = it.img; $("tm-name").textContent = it.name; $("tm-sub").textContent = `Virtual box · ${it.sub}`; $("tm-price").textContent = usd(it.price);
  paintTrade(); openModal("trade-modal");
}
function paintTrade() {
  document.querySelectorAll("[data-side]").forEach((b) => b.classList.toggle("on", b.dataset.side === side));
  document.querySelectorAll("[data-f]").forEach((b) => b.classList.toggle("on", +b.dataset.f === frac));
  const amt = cur.price * frac, fee = amt * 0.02, own = holdings()[cur.id]?.frac || 0;
  $("tm-amt").textContent = usd(amt); $("tm-fee").textContent = usd(fee);
  $("tm-tot-l").textContent = side === "buy" ? "You pay" : "You receive";
  $("tm-tot").textContent = usd(side === "buy" ? amt + fee : amt - fee);
  const go = $("tm-go"); go.textContent = side === "buy" ? `Buy ${frac === 1 ? "full box" : `${frac * 100}%`}` : `Sell ${frac === 1 ? "full box" : `${frac * 100}%`}`;
  go.classList.toggle("sell", side === "sell");
  const lacking = side === "sell" && own + 1e-9 < frac;
  $("tm-warn").textContent = !wallet ? "Connect a wallet to trade." : lacking ? (own ? `You own ${Math.round(own * 100)}% of this box.` : "You don't own this item yet.") : "";
  go.disabled = !!wallet && lacking;
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-trade]"); if (t) { if (chain) openSheet(t.dataset.id); else openTrade(t.dataset.id, t.dataset.trade); return; }
  const sd = e.target.closest("[data-side]"); if (sd) { side = sd.dataset.side; paintTrade(); return; }
  const f = e.target.closest("[data-f]"); if (f) { frac = +f.dataset.f; paintTrade(); }
});
$("tm-go")?.addEventListener("click", () => {
  if (!wallet) { afterConnect = () => openTrade(cur.id, side); closeModals(); $("wm-msg").textContent = ""; openModal("wallet-modal"); return; }
  const h = holdings(), row = h[cur.id] || { frac: 0, cost: 0 };
  if (side === "buy") { row.frac += frac; row.cost += cur.price * frac; }
  else { const avg = row.frac ? row.cost / row.frac : 0; row.frac = Math.max(0, row.frac - frac); row.cost = avg * row.frac; }
  if (row.frac <= 1e-9) delete h[cur.id]; else h[cur.id] = row;
  store.set("uv-holdings", h); closeModals(); renderHoldings();
  toast(`${side === "buy" ? "Bought" : "Sold"} ${frac === 1 ? "a full box" : `${frac * 100}%`} of ${cur.name}`);
  dispatchEvent(new CustomEvent("uv:trade", { detail: { item: cur, side, frac } }));
});

/* ---------- holdings page ---------- */
function renderHoldings() {
  if (chain) return renderHoldingsLive();
  { const c = $("h-count"); if (c) { const n = wallet ? Object.keys(holdings()).filter((id) => ITEMS[id]).length : 0; c.hidden = !n; c.textContent = n; } }
  const list = $("h-list"); if (!list) return;
  if (!wallet) {
    $("h-sub").textContent = "Connect a wallet to see your pieces.";
    $("h-stats").innerHTML = "";
    list.innerHTML = `<div class="h-empty"><p>No wallet connected.</p><button type="button" class="btn btn-primary" data-connect>Connect wallet</button></div>`;
    return;
  }
  const h = holdings(), rows = Object.entries(h).filter(([id]) => ITEMS[id]);
  $("h-sub").textContent = `Wallet ${short(wallet)} · demo balances stored in this browser.`;
  const value = rows.reduce((a, [id, r]) => a + ITEMS[id].price * r.frac, 0), cost = rows.reduce((a, [, r]) => a + r.cost, 0), pnl = value - cost;
  $("h-stats").innerHTML = `<div><span>Portfolio value</span><b>${usd(value)}</b></div><div><span>Cost</span><b>${usd(cost)}</b></div><div><span>Profit / loss</span><b class="${pnl >= 0 ? "up" : "down"}">${pnl >= 0 ? "+" : ""}${usd(pnl)}</b></div><div><span>Items</span><b>${rows.length}</b></div>`;
  list.innerHTML = rows.length ? rows.map(([id, r]) => {
    const it = ITEMS[id], val = it.price * r.frac, p = val - r.cost;
    return `<div class="h-row"><img src="${it.img}" alt="" /><div class="h-name"><b>${esc(it.name)}</b><span>${esc(it.sub)}</span></div>
      <div><span>Owned</span><b>${r.frac >= 1 ? `${+(r.frac).toFixed(2)} box${r.frac >= 2 ? "es" : ""}` : `${Math.round(r.frac * 100)}%`}</b></div>
      <div><span>Value</span><b>${usd(val)}</b></div><div><span>P/L</span><b class="${p >= 0 ? "up" : "down"}">${p >= 0 ? "+" : ""}${usd(p)}</b></div>
      <div class="h-act"><button type="button" class="btn btn-primary btn-xs" data-trade="buy" data-id="${id}">Buy</button><button type="button" class="btn btn-ghost btn-xs" data-trade="sell" data-id="${id}">Sell</button></div></div>`;
  }).join("") : `<div class="h-empty"><p>You don't own any pieces yet.</p><a class="btn btn-primary" href="#vault">Browse the market</a></div>`;
}

/* ---------- toast ---------- */
let tt;
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 2600); }

/* ---------- Brick Gacha (demo): packs of $10 / $50 / $100. Common and uncommon pulls pay USDG; the rare pull is a LEGO set funded on Brickable ---------- */
const PACKS = [
  { id: 10, name: "Starter pack", color: "#e2e0d8", tag: "White brick" },
  { id: 50, name: "Collector pack", color: "#2b2e36", tag: "Silver studs" },
  { id: 100, name: "Grail pack", color: "#d0211c", tag: "Gold studs" },
];
// Each tier's prize list is a multiple of the pack price; values are picked uniformly inside the tier.
const TIERS = [
  { key: "common", label: "Common", chance: 0.79, mults: [0.4, 0.6, 0.8, 0.9] },
  { key: "uncommon", label: "Uncommon", chance: 0.20, mults: [1.2, 1.5, 2] },
  { key: "rare", label: "Rare", chance: 0.01, mults: [5] },
];
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const cardValue = (price, m) => Math.round(price * m);
const RTP = TIERS.reduce((t, x) => t + x.chance * avg(x.mults), 0);
function rand01() { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] / 2 ** 32; }
// LEGO sets with a market price: the rare prize is one of them, funded on Brickable.
const legoSets = () => Object.values(ITEMS).filter((i) => i.market === "lego" && (i.price || i.retail))
  .map((i) => ({ id: i.id, name: i.name, num: i.sub.replace("LEGO #", ""), px: Math.round(i.price || i.retail) }));
// Rare: the most valuable set worth up to 5x the pack price.
function rareBox(price) { return legoFor(price * 5); }
// Most valuable set worth up to this amount.
function legoFor(v) { return legoSets().filter((x) => x.px <= v).sort((a, b) => b.px - a.px)[0] || null; }
// Sets a pack can pay the equivalent of: the rare set, plus up to two cheaper sets above the pack price.
function packSets(price) { const r = rareBox(price); if (!r) return []; return [r, ...legoSets().filter((x) => x.id !== r.id && x.px >= price && x.px < r.px).sort((a, b) => b.px - a.px).slice(0, 2)]; }
function roll(price) {
  let r = rand01(), tier = TIERS[0];
  for (const t of TIERS) { if (r < t.chance) { tier = t; break; } r -= t.chance; }
  const m = tier.mults[Math.floor(rand01() * tier.mults.length)];
  // rare: a funded LEGO set (worth up to 5x the pack); if no set is priced yet, 5x in USDG
  const l = tier.key === "rare" ? rareBox(price) : null, value = l ? l.px : cardValue(price, m);
  return { tier, value, lego: l ? { name: l.name, num: l.num } : null };
}
const prizeText = (v, lego) => (lego ? `LEGO ${lego.name}, worth $${v}` : `$${v} USDG`);
const prizeLabel = (x) => prizeText(x.v, x.t === "rare" ? x.lego : null);
function renderGacha() {
  const packs = $("packs"); if (!packs) return;
  const brick = (body, side, top, stud, studHi) => `<svg viewBox="0 0 120 92" aria-hidden="true">
    <polygon points="60,30 110,48 110,76 60,92" fill="${side}"/><polygon points="10,48 60,30 60,92 10,76" fill="${body}"/>
    <polygon points="10,48 60,30 110,48 60,66" fill="${top}"/>
    ${[[35, 39], [60, 48], [60, 30], [85, 39]].map(([x, y]) => `<g><ellipse cx="${x}" cy="${y + 6}" rx="11" ry="5.5" fill="${stud}"/><rect x="${x - 11}" y="${y - 1}" width="22" height="7" fill="${stud}"/><ellipse cx="${x}" cy="${y - 1}" rx="11" ry="5.5" fill="${studHi}"/></g>`).join("")}
  </svg>`;
  const ART = {
    10: brick("#e9e7e0", "#d6d3ca", "#f7f6f2", "#e2dfd6", "#fbfaf7"),
    50: brick("#2a2d35", "#1c1e24", "#3a3e48", "#9ea3ad", "#e3e6ec"),
    100: brick("#c41e19", "#9c1612", "#de2c25", "#b8862a", "#f3d98a"),
  };
  packs.innerHTML = PACKS.map((p) => { const rb = rareBox(p.id); return `<div class="gp gp-${p.id}">
    <div class="gp-art">${ART[p.id]}</div>
    <div class="gp-body">
      <p class="gp-tag">${p.tag}</p>
      <h4>${p.name}</h4>
      <ul class="gp-prizes"><li><span>USDG</span><b>$${cardValue(p.id, 0.4)} to $${p.id * 2}</b></li><li><span>Rare, 1%</span><b>${rb ? `LEGO ${esc2(rb.name)}` : `$${p.id * 5} USDG`}</b></li></ul>
      <button type="button" class="gp-btn" data-pull="${p.id}"><span>Open pack</span><b>$${p.id}</b></button>
    </div>
  </div>`; }).join("");
  $("odds-rows").innerHTML = TIERS.map((t) => `<tr class="t-${t.key}"><td><span class="rar r-${t.key}">${t.label}</span></td><td>${(t.chance * 100).toFixed(0)}%</td>`
    + PACKS.map((p) => { const b = t.key === "rare" && rareBox(p.id); return `<td>${t.key === "rare" ? (b ? `LEGO ${esc2(b.name)} (worth $${b.px})` : `$${p.id * 5} USDG`) : [...new Set(t.mults.map((m) => cardValue(p.id, m)))].map((v) => "$" + v).join(" / ") + " USDG"}</td>`; }).join("") + `</tr>`).join("");
  const gin = $("gin");
  if (gin) gin.innerHTML = `<p class="gin-lead">Most pulls pay USDG. The rare prize is a LEGO set funded on Brickable: keep it, sell it on the marketplace or cash it out in USDG.</p><div class="gin-grid">${PACKS.map((p) => `<div class="gin-col gin-${p.id}"><div class="gin-h"><b>${p.name}</b><span>$${p.id}</span></div><ul>${packSets(p.id).slice(0, 1).map((x, i) => `<li><i><img src="${esc2(ITEMS[x.id]?.img || "")}" alt="" loading="lazy" /></i><span><b>${esc2(x.name)}</b><em>LEGO ${x.num}</em></span><strong><small>Rare</small>$${x.px}</strong></li>`).join("")}</ul></div>`).join("")}</div>`;
  $("odds-note").textContent = `Common and uncommon pulls pay USDG, from 0.4x to 2x the pack price. The rare pull is a LEGO set funded on Brickable, worth up to 5x the pack price. Average payout: about ${(RTP * 100).toFixed(0)}% of the pack price. Demo mode: no real payment, no real prize. 18+ only. Odds are published and every draw would be verifiable on-chain.`;
  paintPulls();
}
function paintPulls() {
  const list = $("pull-list"); if (!list) return;
  const h = store.get("uv-pulls", []);
  list.innerHTML = h.length ? h.slice(0, 8).map((x) => `<li><span class="rar r-${esc(x.t)}">${esc(x.l)}</span><span>$${esc(x.p)} pack</span><b>${esc(prizeLabel(x))}</b></li>`).join("") : `<li class="empty">No pulls yet.</li>`;
}
/* ---------- Pack opening: foil booster, charge, tear, card rise, flip, brick confetti ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FX_GLOW = { common: "#ffffff", uncommon: "#5b9bff", rare: "#f5c542" };
function packOpenFx(price, res) {
  return new Promise(async (resolve) => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pk = PACKS.find((x) => x.id === price) || PACKS[0];
    const art = document.querySelector(`.gp-${price} .gp-art svg`)?.outerHTML || "";
    const tier = res.tier.key, glow = FX_GLOW[tier];
    const lego = res.lego ? `<span class="pc-lego"><i><img src="${esc2(ITEMS[`lego-${res.lego.num}`]?.img || "")}" alt="" /></i><span>LEGO ${esc2(res.lego.name)}<small>${res.lego.num}</small></span></span>` : `<span class="pc-lego pc-lego-none"><span>Paid in USDG<small>Brick Gacha · $${price} pack</small></span></span>`;
    const el = document.createElement("div");
    el.className = `po po-${tier} po-p${price}`;
    el.innerHTML = `
      <div class="po-bg"></div><div class="po-rays"></div><canvas class="po-fx"></canvas>
      <div class="po-scene">
        <div class="po-cardwrap"><div class="po-card3d">
          <div class="pc-face pc-back"><img src="/logo.webp?v=11" alt="" /><span>Brickable</span></div>
          <div class="pc-face pc-front"><span class="pc-top"><b>${res.lego ? "LEGO set" : "USDG"}</b><i>${res.tier.label} · ${res.lego ? "Funded on Brickable" : "Prize"}</i></span><strong class="pc-val">$0</strong>${lego}<span class="pc-bar"></span></div>
        </div></div>
        <div class="po-booster">
          <div class="pb-top"><span class="pb-crimp"></span><span class="pb-notch">Tear here</span></div>
          <div class="pb-body">
            <span class="pb-tag">${pk.tag}</span>
            <div class="pb-art">${art}</div>
            <b class="pb-name">${pk.name}</b>
            <span class="pb-brand"><img src="/logo.webp?v=11" alt="" />Brickable · $${price}</span>
            <span class="pb-crimp pb-crimp-b"></span>
          </div>
          <span class="pb-holo"></span><span class="pb-leak"></span>
        </div>
        <span class="po-beam"></span>
      </div>
      <div class="po-res"><span class="rar r-${tier}">${res.tier.label}</span><b>${esc2(prizeText(res.value, res.lego))}</b><p>${res.value > price ? `+$${res.value - price} vs your $${price} pack` : `$${res.value} back from a $${price} pack`}</p></div>
      <p class="po-hint">Tap to skip</p>`;
    document.body.appendChild(el);

    // particle layer: sparks pulled in, sparks bursting out, brick confetti
    const cv = el.querySelector(".po-fx"), cx = cv.getContext("2d"), dpr = Math.min(devicePixelRatio || 1, 2);
    const fit = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }; fit();
    addEventListener("resize", fit);
    const P = []; let alive = true;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const center = () => { const r = el.querySelector(".po-scene").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const inflow = (n, x, y, col) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), d = rnd(150, 330); P.push({ k: "in", x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, tx: x, ty: y, life: rnd(.45, .85), t: 0, r: rnd(1, 2.3), c: col }); } };
    const sparks = (n, x, y, sp, col) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(sp * .25, sp); P.push({ k: "s", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * .25, life: rnd(.6, 1.4), t: 0, r: rnd(1.2, 2.8), c: Math.random() < .65 ? col : "#ffffff", g: 300 }); } };
    const bricks = (n, x, y, cols) => { for (let i = 0; i < n; i++) { const a = rnd(-Math.PI * .97, -Math.PI * .03), v = rnd(340, 900); P.push({ k: "b", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(1.9, 3), t: 0, w: rnd(12, 22), rot: rnd(0, 6), vr: rnd(-10, 10), c: cols[i % cols.length], g: 1000 }); } };
    let last = performance.now();
    (function loop(now) {
      if (!alive) return; requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, .05); last = now;
      cx.clearRect(0, 0, innerWidth, innerHeight);
      for (let i = P.length - 1; i >= 0; i--) {
        const q = P[i]; q.t += dt; if (q.t > q.life) { P.splice(i, 1); continue; }
        const f = 1 - q.t / q.life;
        if (q.k === "in") {
          const e = q.t / q.life, x = q.x + (q.tx - q.x) * e * e, y = q.y + (q.ty - q.y) * e * e;
          cx.globalCompositeOperation = "lighter"; cx.globalAlpha = Math.min(1, e * 2.5) * .9; cx.fillStyle = q.c;
          cx.beginPath(); cx.arc(x, y, q.r, 0, 6.283); cx.fill(); continue;
        }
        q.vy += q.g * dt; q.vx *= .985; q.x += q.vx * dt; q.y += q.vy * dt;
        if (q.k === "s") {
          cx.globalCompositeOperation = "lighter"; cx.globalAlpha = f; cx.strokeStyle = q.c; cx.lineWidth = q.r; cx.lineCap = "round";
          cx.beginPath(); cx.moveTo(q.x, q.y); cx.lineTo(q.x - q.vx * .035, q.y - q.vy * .035); cx.stroke();
        } else {
          q.rot += q.vr * dt; cx.globalCompositeOperation = "source-over"; cx.globalAlpha = Math.min(1, f * 2.2);
          const w = q.w, hh = w * .6, st = w * .22;
          cx.save(); cx.translate(q.x, q.y); cx.rotate(q.rot);
          cx.fillStyle = q.c; cx.fillRect(-w / 2, -hh / 2, w, hh);
          cx.fillRect(-w / 4 - st / 2, -hh / 2 - st * .6, st, st * .6); cx.fillRect(w / 4 - st / 2, -hh / 2 - st * .6, st, st * .6);
          cx.fillStyle = "rgba(255,255,255,.3)"; cx.fillRect(-w / 2, -hh / 2, w, hh * .22);
          cx.fillStyle = "rgba(0,0,0,.18)"; cx.fillRect(-w / 2, hh / 2 - hh * .2, w, hh * .2);
          cx.restore();
        }
      }
      cx.globalAlpha = 1; cx.globalCompositeOperation = "source-over";
    })(last);

    let skip = false, done = false;
    const finish = () => { if (done) return; done = true; el.classList.add("out"); setTimeout(() => { alive = false; removeEventListener("resize", fit); el.remove(); }, 380); resolve(); };
    el.addEventListener("click", () => { if (el.classList.contains("reveal")) finish(); else { skip = true; el.classList.add("skip"); } });
    const wait = async (ms) => { const end = Date.now() + (reduce ? ms / 4 : ms); while (Date.now() < end && !skip) await sleep(25); };
    const countUp = (to) => { const v = el.querySelector(".pc-val"), t0 = performance.now(), d = skip ? 1 : 1000;
      (function step(n) { const e = Math.min((n - t0) / d, 1); v.textContent = "$" + Math.round(to * (1 - Math.pow(1 - e, 3))); if (e < 1) requestAnimationFrame(step); })(t0); };
    const bcols = tier === "rare" ? ["#f5c542", "#e6c879", "#d0211c", "#ffffff", "#b98d34"] : tier === "uncommon" ? ["#3b82f6", "#ffffff", "#d0211c", "#f5c542", "#111217"] : ["#d0211c", "#f5c542", "#3b82f6", "#ffffff", "#1fa055"];

    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("in")));
    await wait(900);
    el.classList.add("charge");
    { const c = center(); for (let i = 0; i < 7; i++) setTimeout(() => { if (!skip) inflow(tier === "rare" ? 22 : 14, c.x, c.y - 120, glow); }, i * 160); }
    await wait(1250);
    el.classList.add("tear");
    { const c = center(); sparks(tier === "rare" ? 90 : 55, c.x, c.y - 150, 560, glow); }
    await wait(550);
    el.classList.add("rise");
    await wait(800);
    el.classList.add("flip");
    { const c = center(); sparks(tier === "rare" ? 150 : tier === "uncommon" ? 90 : 60, c.x, c.y, 760, glow); bricks(tier === "rare" ? 80 : tier === "uncommon" ? 50 : 30, c.x, c.y + 20, bcols); }
    countUp(res.value);
    await wait(1000);
    el.classList.add("reveal"); skip = false;
    el.querySelector(".po-hint").textContent = "Tap to continue";
    if (tier === "rare") { const c = center(); setTimeout(() => { if (!done) { sparks(90, c.x, c.y, 650, glow); bricks(40, c.x, c.y, bcols); } }, 350); }
    await wait(4200); finish();
  });
}
async function pull(price) {
  if (!wallet) { afterConnect = () => pull(price); openModal("wallet-modal"); return; }
  if (document.querySelector(".po")) return;
  window.UV_GACHA?.reset();
  const res = roll(price), out = $("g-result");
  out.hidden = true;
  await packOpenFx(price, res);
  out.className = `g-result r-${res.tier.key}`; out.hidden = false;
  out.innerHTML = `<span class="rar r-${res.tier.key}">${res.tier.label}</span><b>${esc2(prizeText(res.value, res.lego))}</b>
    <p>${res.lego ? `A LEGO ${esc2(res.lego.name)} (${res.lego.num}) funded on Brickable: keep it, sell it or cash it out. ` : ""}${res.value > price ? `+$${res.value - price} vs your $${price} pack` : `$${res.value} back from a $${price} pack`}</p>
    <div class="rv-cta"><button type="button" class="btn btn-primary" data-pull="${price}">Open another</button><button type="button" class="btn btn-ghost" data-greset>Choose a pack</button></div>`;
  out.scrollIntoView({ behavior: "smooth", block: "center" });
  const h = store.get("uv-pulls", []); h.unshift({ p: price, v: res.value, t: res.tier.key, l: res.tier.label, lego: res.lego });
  store.set("uv-pulls", h.slice(0, 30)); paintPulls();
}
document.addEventListener("pack", (e) => pull(e.detail));
document.addEventListener("click", (e) => { if (e.target.closest("[data-greset]")) { window.UV_GACHA?.reset(); $("g-result").hidden = true; } });
document.addEventListener("click", (e) => { const b = e.target.closest("[data-pull]"); if (b) pull(+b.dataset.pull); });
renderGacha();


/* ---------- Marketplace v2: sober grid, order book, offers, listings ---------- */
const MK_PAGE = 24;
const MK = { filter: "all", sort: "trending", q: "", cat: "all", limit: MK_PAGE, key: "" };
const esc2 = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pct2 = (x) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
function seeded(n) { let x = +String(n).replace(/\D/g, "") || 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647); }
function book(it) {
  const r = seeded(it.id), p = it.price;
  const asks = [1, 1.035, 1.06, 1.09, 1.12].slice(0, Math.max(1, Math.min(5, it.qty || 1))).map((m) => ({ px: p * m, q: 1 }));
  const bids = [0.965, 0.94, 0.91, 0.88].map((m) => ({ px: p * m, q: 1 + Math.floor(r() * 2) }));
  const mine = store.get("uv-asks", {})[it.id], myBid = store.get("uv-bids", {})[it.id];
  if (mine) asks.push({ px: mine, q: 1, me: true });
  if (myBid) bids.push({ px: myBid, q: 1, me: true });
  asks.sort((a, b) => a.px - b.px); bids.sort((a, b) => b.px - a.px);
  return { asks: asks.slice(0, 5), bids: bids.slice(0, 5) };
}
const legoItems = () => Object.values(ITEMS).filter((i) => i.market === "lego");
const mkImg = (it) => (it.img ? `<img src="${it.img}" alt="${esc2(it.name)}" loading="lazy" decoding="async" />` : `<span class="mk-noimg">${esc2(it.sub.replace("LEGO ", ""))}</span>`);
// Popularity index (0-100) from Brickset collectors; nothing is shown until the data is in
const nfmt = (n) => Number(n).toLocaleString("en-US");
const popTip = (it) => (it.owned || it.wanted ? `Owned by ${nfmt(it.owned)} and wanted by ${nfmt(it.wanted)} collectors on Brickset` : `Rated by ${nfmt(it.ratings)} collectors on Brickset${it.rating ? `, ${it.rating} out of 5` : ""}`);
// Treasury badge. When a photo of the real box exists, hovering (or focusing) the badge shows it as proof.
const tBadge = (it) => (it.proof
  ? `<span class="mk-badge v has-proof" tabindex="0" aria-label="Brickable treasury, show the photo of the real box">Brickable treasury<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5.2h2.4l1-1.6h5.2l1 1.6H14v7.2H2z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="8.7" r="2.1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></span><span class="mk-proof"><img src="proof/${setNum(it)}.webp?v=1" alt="Photo of the real sealed box held by Brickable" loading="lazy" decoding="async" /><em>Real box held by Brickable</em></span>`
  : `<span class="mk-badge v">Brickable treasury</span>`);
const gauge = (label, val, pct, cls, tip, tick) => `<div class="mk-g ${cls}" title="${tip}"><div class="mk-g-top"><span>${label}</span><b>${val}</b></div><div class="mk-g-bar"><i style="width:${Math.max(4, Math.min(100, pct)).toFixed(1)}%"></i>${tick ? `<u style="left:${tick}%"></u>` : ""}</div></div>`;
const popTag = (it) => (it.pop ? gauge("Popularity", `${it.pop}<small>/100</small>`, it.pop, "pop", popTip(it)) : "");
// Price against the original retail price: the mark is retail, a full bar is 3 times retail
const retailTag = (it) => (it.change && it.retail && it.price ? gauge("Price vs retail", pct2(it.change), (100 * it.price) / it.retail / 3, it.change > 0 ? "up" : "down", `Now ${usd(it.price)}, retail was ${usd(it.retail)}. The mark is the retail price.`, 33.33) : "");
const gauges = (it) => { const g = popTag(it) + retailTag(it); return g ? `<div class="mk-gs">${g}</div>` : ""; };
function mkCard(it) {
  if (chain) return mkCardLive(it);
  const v = it.backing === "vaulted", b = book(it);
  return `<article class="mk-card" data-open="${it.id}" tabindex="0">
    <div class="mk-img${it.catalog ? " isref" : ""}${it.dark ? " dk" : ""}"${it.catalog ? "" : ` data-m3d="${setNum(it)}"`}>${mkImg(it)}${v ? tBadge(it) : ""}${v ? `<span class="mk-stock"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 14 4.5v7L8 14.5 2 11.5v-7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M2 4.5 8 7.5l6-3M8 7.5v7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg><b>${it.qty}</b><span>${it.qty > 1 ? "boxes" : "box"} in treasury</span></span>` : ""}</div>
    <div class="mk-info">
      <div class="mk-meta"><span>${esc2(it.franchise || "LEGO")}</span><span>${it.sub.replace("LEGO ", "")}</span></div>
      <h3>${esc2(it.name)}</h3>
      <div class="mk-price"><div><span>${v ? "Lowest ask" : "Price"}</span><b>${it.price ? usd(v ? b.asks[0].px : it.price) : "Price soon"}</b></div><span class="mk-chg">${it.catalog ? (it.year || "") : it.change ? "" : "New"}</span></div>
      ${gauges(it)}
    </div>
  </article>`;
}
function renderMk() {
  const root = $("mk"); if (!root) return;
  const all = legoItems(); if (!all.length) return;
  if (!root.dataset.ready) {
    root.dataset.ready = "1";
    root.innerHTML = `
      <div class="mk-head">
        <div><p class="mk-eyebrow">Marketplace</p><h2>Sealed LEGO sets</h2><p class="mk-lead">Real boxes in the Brickable treasury, traded on-chain in USDG.</p></div>
        <div class="mk-cta"><a class="btn btn-ghost" href="#docs/how-it-works">How it works</a></div>
      </div>
      <dl class="mk-stats" id="mk-stats"></dl>
      <div class="mk-bar">
        <div class="mk-seg" role="tablist"><button type="button" data-mkf="all" class="on">All</button><button type="button" data-mkf="vaulted">Brickable treasury</button></div>
        <label class="mk-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input id="mk-q" type="search" placeholder="Search sets" /></label>
        <select id="mk-sort" aria-label="Sort"><option value="trending">Trending</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="change">Biggest gain</option><option value="pop">Most popular</option></select>
      </div>
      <div class="mk-cats" id="mk-cats" role="tablist" aria-label="Themes"></div>
      <div class="mk-grid" id="mk-grid"></div>
      <p class="mk-foot">${chain ? "Live on Robinhood Chain. Settled in USDG, 2% fee per sale. Mint prices from BrickEconomy." : "Demo marketplace. Prices from BrickEconomy, order book simulated."} Not affiliated with The LEGO Group.</p>`;
    $("mk-q").addEventListener("input", (e) => { MK.q = e.target.value.toLowerCase(); paintGrid(); });
    $("mk-sort").addEventListener("change", (e) => { MK.sort = e.target.value; paintGrid(); });
  }
  const vaulted = all.filter((i) => i.backing === "vaulted"), boxes = vaulted.reduce((a, i) => a + (i.qty || 0), 0), val = vaulted.reduce((a, i) => a + i.price * (i.qty || 0), 0);
  const floor = Math.min(...all.filter((i) => i.price > 0).map((i) => i.price));
  // USDG locked on-chain by everyone who minted a backed item (0 until the contracts are live)
  const minted = chain && chain.state.tokens ? chain.state.tokens.filter((t) => !t.vaulted) : [];
  const backed = minted.reduce((a, t) => a + Number(t.collateral) / 1e6, 0);
  $("mk-stats").innerHTML = [["Brickable TVL", usd(val + backed), "Brickable treasury boxes plus the USDG locked in backed items"], ["Brickable treasury", usd(val), "Market value of the real sealed boxes held by Brickable"], ["USDG backed items", usd(backed), `${minted.length} item${minted.length === 1 ? "" : "s"} minted with USDG`]]
    .map(([k, v, tip]) => `<div title="${tip}"><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  paintGrid();
}
const CAT_LOGOS = { "Star Wars": "star-wars", "Pokémon": "pokemon", Marvel: "marvel", DC: "dc", "Harry Potter": "harry-potter", Disney: "disney", "Super Mario": "super-mario", Ninjago: "ninjago", Technic: "technic", Ideas: "ideas", Architecture: "architecture", "The Lord of the Rings": "the-lord-of-the-rings", Icons: "icons", "Creator Expert": "creator-expert" };
const catOf = (i) => String(i.franchise || "Other").split(" · ")[0];
function paintGrid() {
  const base = legoItems().filter((i) => MK.filter === "all" || i.backing === MK.filter);
  // Themes with fewer than 3 sets are grouped under "Other"
  const n = {}; base.forEach((i) => (n[catOf(i)] = (n[catOf(i)] || 0) + 1));
  const big = Object.keys(n).filter((c) => n[c] >= 3 && c !== "Other").sort((a, b) => n[b] - n[a] || a.localeCompare(b));
  const cat = (i) => (big.includes(catOf(i)) ? catOf(i) : "Other");
  const other = base.filter((i) => cat(i) === "Other").length;
  if (MK.cat !== "all" && !(big.includes(MK.cat) || (MK.cat === "Other" && other))) MK.cat = "all";
  $("mk-cats").innerHTML = [["all", "All themes", base.length], ...big.map((c) => [c, c, n[c]]), ...(other ? [["Other", "Other", other]] : [])]
    .map(([k, label, count]) => { const lg = CAT_LOGOS[k]; return `<button type="button" data-mkc="${esc2(k)}" class="${lg ? "lg " : ""}${MK.cat === k ? "on" : ""}" title="${esc2(label)}" aria-label="${esc2(label)}, ${count} sets">${lg ? `<img src="logos/${lg}.webp?v=1" alt="${esc2(label)}" />` : esc2(label)}<i>${count}</i></button>`; }).join("");
  let list = base.filter((i) => MK.cat === "all" || cat(i) === MK.cat).filter((i) => !MK.q || `${i.name} ${i.sub} ${i.franchise}`.toLowerCase().includes(MK.q));
  const px = (i, none) => (i.price > 0 ? i.price : none);
  const by = { trending: (a, b) => (b.status === "live") - (a.status === "live") || (b.qty || 0) - (a.qty || 0) || !!a.catalog - !!b.catalog, low: (a, b) => px(a, Infinity) - px(b, Infinity), high: (a, b) => px(b, -1) - px(a, -1), change: (a, b) => (b.change || 0) - (a.change || 0), pop: (a, b) => (b.pop || 0) - (a.pop || 0) }[MK.sort];
  list = list.sort(by);
  const key = `${MK.filter}|${MK.cat}|${MK.q}|${MK.sort}`;
  if (MK.key !== key) { MK.key = key; MK.limit = MK_PAGE; }
  const shown = list.slice(0, MK.limit), rest = list.length - shown.length;
  $("mk-grid").innerHTML = list.length ? shown.map(mkCard).join("") : `<p class="mk-empty">No set matches.</p>`;
  let more = $("mk-more");
  if (!more) { more = document.createElement("div"); more.id = "mk-more"; more.className = "mk-more"; $("mk-grid").after(more); }
  more.innerHTML = rest > 0 ? `<button type="button" class="btn btn-ghost" data-mkmore>Show ${Math.min(MK_PAGE, rest)} more</button><span>${shown.length} of ${list.length} sets</span>` : list.length > MK_PAGE ? `<span>${list.length} sets</span>` : "";
  document.querySelectorAll("[data-mkf]").forEach((b) => b.classList.toggle("on", b.dataset.mkf === MK.filter));
}

let mkCur = null, mkMode = null;
function openSheet(id) {
  const it = ITEMS[id]; if (!it) return;
  mkCur = it; mkMode = null; $("mk-img").src = it.img || "/logo.webp?v=11"; $("mk-img").alt = it.name; $("mk-img").parentElement.classList.toggle("isref", !!it.catalog); paintSheet(); openModal("mk-modal");
}
function paintSheet() {
  if (chain) return paintSheetLive();
  const it = mkCur, v = it.backing === "vaulted", b = book(it), own = holdings()[it.id]?.frac || 0;
  const ask = b.asks[0].px, bid = b.bids[0].px, myAsk = store.get("uv-asks", {})[it.id], myBid = store.get("uv-bids", {})[it.id];
  const row = (o, cls) => `<li class="${cls}${o.me ? " me" : ""}"><span>${usd(o.px)}</span><span>${o.q}${o.me ? " · you" : ""}</span></li>`;
  const form = mkMode ? `<div class="mk-form">
      <label class="m-field"><span>${mkMode === "offer" ? "Your offer (USDG)" : "Your ask (USDG)"}</span><input id="mk-px" type="number" min="1" step="1" value="${Math.round(mkMode === "offer" ? bid : ask)}" /></label>
      <p class="mk-hint">${mkMode === "offer" ? "Sellers see your bid and decide to accept or not. You can cancel it anytime." : "Your box stays listed until a buyer takes it or you cancel."}</p>
      <div class="m-two"><button type="button" class="btn btn-primary" data-mkdo="${mkMode}">${mkMode === "offer" ? "Place offer" : "List for sale"}</button><button type="button" class="btn btn-ghost" data-mkdo="cancel">Back</button></div>
    </div>` : "";
  $("mk-main").innerHTML = `
    <div class="mk-tags">${v ? tBadge(it) : ""}<span class="mk-num">${it.sub}</span></div>
    <h3 id="mk-name">${esc2(it.name)}</h3>
    ${it.pop ? `<div class="mk-popline">${popTag(it)}<small>${popTip(it)}</small></div>` : ""}
    <p class="mk-sub">${esc2(it.franchise || "LEGO")} · ${v ? `<b class="mk-qty">${it.qty} sealed ${it.qty > 1 ? "boxes" : "box"} in the Brickable treasury.</b> Refundable in USDG until deliveries open.` : "Follows the market price of this set."}</p>
    ${v ? `<div class="mk-quote"><div><span>Lowest ask</span><b>${usd(ask)}</b></div><div><span>Highest bid</span><b>${usd(bid)}</b></div><div><span>Retail</span><b>${usd(it.retail)}</b></div></div>`
        : `<div class="mk-quote"><div><span>Market price</span><b>${it.price ? usd(it.price) : "Soon"}</b></div><div><span>vs retail</span><b class="${it.change > 0 ? "up" : it.change < 0 ? "down" : ""}">${it.change ? pct2(it.change) : it.catalog ? "-" : "New"}</b></div><div><span>Retail</span><b>${it.retail ? usd(it.retail) : "-"}</b></div></div>`}
    ${!it.price ? `<p class="mk-hint">The market price of this set is being fetched. It can be minted or traded once it is listed.</p>` : form || (v ? `<div class="mk-actions">
        <button type="button" class="btn btn-primary" data-mkdo="buy">Buy now · ${usd(ask)}</button>
        <button type="button" class="btn btn-ghost" data-mkdo="offer-open">${myBid ? `Your offer: ${usd(myBid)}` : "Make offer"}</button>
        ${own >= 1 ? `<button type="button" class="btn btn-ghost" data-mkdo="sell">Sell now · ${usd(bid)}</button><button type="button" class="btn btn-ghost" data-mkdo="list-open">${myAsk ? `Listed at ${usd(myAsk)}` : "List for sale"}</button>` : ""}
      </div>` : `<div class="mk-actions"><button type="button" class="btn btn-primary" data-trade="buy" data-id="${it.id}">Buy</button><button type="button" class="btn btn-ghost" data-trade="sell" data-id="${it.id}">Sell</button></div>`)}
    ${v ? `<div class="mk-book"><div><p>Asks</p><ul>${b.asks.map((o) => row(o, "a")).join("")}</ul></div><div><p>Bids</p><ul>${b.bids.map((o) => row(o, "b")).join("")}</ul></div></div>` : ""}
    ${own ? `<p class="mk-own">You own ${own >= 1 ? `${Math.round(own * 100) / 100} box${own >= 2 ? "es" : ""}` : `${Math.round(own * 100)}% of a box`}.</p>` : ""}
    <p class="tm-demo">Demo mode: no real transaction is sent. Fee: 2% per trade.</p>`;
}
function needWallet(f) { if (wallet) return false; afterConnect = f; closeModals(); openModal("wallet-modal"); return true; }
document.addEventListener("click", (e) => {
  const f = e.target.closest("[data-mkf]"); if (f) { MK.filter = f.dataset.mkf; paintGrid(); return; }
  const c = e.target.closest("[data-mkc]"); if (c) { MK.cat = c.dataset.mkc; paintGrid(); return; }
  if (e.target.closest("[data-mkmore]")) { MK.limit += MK_PAGE; paintGrid(); return; }
  const o = e.target.closest("[data-open]"); if (o) { openSheet(o.dataset.open); return; }
  const d = e.target.closest("[data-mkdo]"); if (!d || !mkCur) return;
  const it = mkCur, b = book(it), act = d.dataset.mkdo;
  if (act === "offer-open") { mkMode = "offer"; return paintSheet(); }
  if (act === "list-open") { mkMode = "list"; return paintSheet(); }
  if (act === "cancel") { mkMode = null; return paintSheet(); }
  if (needWallet(() => openSheet(it.id))) return;
  const h = holdings(), r0 = h[it.id] || { frac: 0, cost: 0 };
  if (act === "buy") {
    const px = b.asks[0].px; h[it.id] = { frac: r0.frac + 1, cost: r0.cost + px }; store.set("uv-holdings", h);
    renderHoldings(); toast(`Bought ${it.name} for ${usd(px * 1.02)} incl. fee`); dispatchEvent(new CustomEvent("uv:trade", { detail: { item: it, side: "buy", frac: 1 } }));
  } else if (act === "sell") {
    const px = b.bids[0].px, avg = r0.frac ? r0.cost / r0.frac : 0; r0.frac -= 1; r0.cost = avg * r0.frac;
    if (r0.frac <= 1e-9) delete h[it.id]; else h[it.id] = r0; store.set("uv-holdings", h);
    renderHoldings(); toast(`Sold ${it.name} for ${usd(px * 0.98)} after fee`); dispatchEvent(new CustomEvent("uv:trade", { detail: { item: it, side: "sell", frac: 1 } }));
  } else if (act === "offer" || act === "list") {
    const px = Math.max(1, +$("mk-px").value || 0), key = act === "offer" ? "uv-bids" : "uv-asks", m = store.get(key, {}); m[it.id] = px; store.set(key, m);
    toast(act === "offer" ? `Offer placed at ${usd(px)}. The seller decides.` : `Listed ${it.name} at ${usd(px)}`);
  }
  mkMode = null; paintSheet(); paintGrid();
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches?.(".mk-card")) openSheet(e.target.dataset.open); });
addEventListener("uv:sets", () => setTimeout(() => (chain ? refreshLive() : renderMk())));
if (window.UV_SETS) setTimeout(renderMk);

document.addEventListener("click", (e) => { const b = e.target.closest("[data-gt]"); if (!b) return;
  document.querySelectorAll("[data-gt]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); });
  document.querySelectorAll("[data-gp]").forEach((x) => (x.hidden = x.dataset.gp !== b.dataset.gt)); });

/* ---------- Live mode: real contracts on Robinhood Chain (only when /api/chain returns addresses) ---------- */
const setNum = (it) => it.sub.replace("LEGO #", "");
const usdc = (v) => usd(chain.toUsd(v));
const sameAddr = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
function liveInfo(it) {
  const n = setNum(it), toks = chain.state.tokens.filter((t) => t.set === n);
  const listings = toks.filter((t) => t.listed != null && !sameAddr(t.owner, wallet)).sort((a, b) => (a.listed < b.listed ? -1 : 1));
  return { toks, listings, mine: toks.filter((t) => sameAddr(t.owner, wallet)), vaulted: toks.filter((t) => t.vaulted).length, mint: chain.state.prices[n] || 0n };
}
async function refreshLive() {
  if (!chain) return;
  const sets = legoItems().map(setNum); if (!sets.length) return;
  try { await chain.load(sets, wallet); } catch (e) { console.warn("chain load", e); return; }
  legoItems().forEach((it) => { const L = liveInfo(it); it.backing = L.vaulted ? "vaulted" : "backed"; it.qty = L.vaulted; });
  renderMk(); renderHoldings();
  if (mkCur && !$("mk-modal").hidden) paintSheet();
}
function mkCardLive(it) {
  const L = liveInfo(it), v = L.vaulted > 0, box = L.listings.find((t) => t.vaulted), bk = L.listings.find((t) => !t.vaulted);
  const [label, px] = box ? ["Real box from", usdc(box.listed)] : bk ? ["Backed from", usdc(bk.listed)] : L.mint ? ["Mint price", usdc(L.mint)] : ["Price", it.price ? usd(it.price) : "Price soon"];
  return `<article class="mk-card" data-open="${it.id}" tabindex="0">
    <div class="mk-img${it.catalog ? " isref" : ""}${it.dark ? " dk" : ""}"${it.catalog ? "" : ` data-m3d="${setNum(it)}"`}>${mkImg(it)}${v ? tBadge(it) : ""}${v ? `<span class="mk-stock"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 14 4.5v7L8 14.5 2 11.5v-7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M2 4.5 8 7.5l6-3M8 7.5v7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg><b>${L.vaulted}</b><span>${L.vaulted > 1 ? "boxes" : "box"} in treasury</span></span>` : ""}</div>
    <div class="mk-info">
      <div class="mk-meta"><span>${esc2(it.franchise || "LEGO")}</span><span>${it.sub.replace("LEGO ", "")}</span></div>
      <h3>${esc2(it.name)}</h3>
      <div class="mk-price"><div><span>${label}</span><b>${px}</b></div><span class="mk-chg">${L.listings.length ? `${L.listings.length} for sale` : ""}</span></div>
      ${gauges(it)}
    </div>
  </article>`;
}
function paintSheetLive() {
  const it = mkCur, L = liveInfo(it), v = L.vaulted > 0, box = L.listings.find((t) => t.vaulted), bk = L.listings.find((t) => !t.vaulted);
  const what = (t) => (t.vaulted ? `Real box · ${esc2(t.serial)}${t.collateral > 0n ? ` · ${usdc(t.collateral)} refundable` : ""}` : `${usdc(t.collateral)} locked`);
  const kind = (t) => `<span class="mk-k${t.vaulted ? " v" : ""}">${t.vaulted ? "Brickable treasury" : "Backed"}</span>`;
  $("mk-main").innerHTML = `
    <div class="mk-tags">${v ? tBadge(it) : ""}<span class="mk-num">${it.sub}</span></div>
    <h3 id="mk-name">${esc2(it.name)}</h3>
    ${it.pop ? `<div class="mk-popline">${popTag(it)}<small>${popTip(it)}</small></div>` : ""}
    <p class="mk-sub">${esc2(it.franchise || "LEGO")} · ${v ? `<b class="mk-qty">${L.vaulted} sealed ${L.vaulted > 1 ? "boxes" : "box"} in the Brickable treasury.</b>` : "Not in the Brickable treasury."} Backed items are covered by the USDG locked when they were minted.</p>
    <div class="mk-quote"><div><span>${box ? "Real box from" : "Backed from"}</span><b>${box ? usdc(box.listed) : bk ? usdc(bk.listed) : "-"}</b></div><div><span>Mint price</span><b>${L.mint ? usdc(L.mint) : "-"}</b></div><div><span>Retail</span><b>${it.retail ? usd(it.retail) : "-"}</b></div></div>
    <div class="mk-actions">
      ${box ? `<button type="button" class="btn btn-primary" data-live="buy" data-tok="${box.id}">Buy real box · ${usdc(box.listed)}</button>` : ""}
      ${bk ? `<button type="button" class="btn ${box ? "btn-ghost" : "btn-primary"}" data-live="buy" data-tok="${bk.id}">Buy backed item · ${usdc(bk.listed)}</button>` : ""}
      ${L.mint ? `<button type="button" class="btn ${box || bk ? "btn-ghost" : "btn-primary"}" data-live="mint">Mint backed · ${usdc(L.mint)}</button>` : ""}
    </div>
    ${L.listings.length ? `<div class="mk-lv"><p>For sale</p><ul>${L.listings.map((t) => `<li>${kind(t)}<span class="mk-id">#${t.id} · ${what(t)}</span><b>${usdc(t.listed)}</b><button type="button" class="btn btn-ghost btn-xs" data-live="buy" data-tok="${t.id}">Buy</button></li>`).join("")}</ul></div>` : ""}
    ${L.mine.length ? `<div class="mk-lv"><p>Yours</p><ul>${L.mine.map((t) => `<li class="mine">${kind(t)}<span class="mk-id">#${t.id}${t.vaulted ? ` · ${esc2(t.serial)}${t.collateral > 0n ? ` · ${usdc(t.collateral)} in escrow` : ""}` : ` · ${usdc(t.collateral)} locked`}</span>
        <span class="mk-lv-act">${t.listed != null ? `<em>Listed ${usdc(t.listed)}</em><button type="button" class="btn btn-ghost btn-xs" data-live="cancel" data-tok="${t.id}">Unlist</button>` : `<input class="mk-lp" data-for="${t.id}" type="number" min="1" step="1" placeholder="Price" value="${Math.round(chain.toUsd(L.mint || t.collateral) || it.price)}" aria-label="Price in USDG" /><button type="button" class="btn btn-ghost btn-xs" data-live="list" data-tok="${t.id}">List</button>`}
        ${t.vaulted ? (t.collateral > 0n ? `<button type="button" class="btn btn-ghost btn-xs" data-live="refund" data-tok="${t.id}">Refund ${usdc(t.collateral)}</button>` : "") : `<button type="button" class="btn btn-ghost btn-xs" data-live="burn" data-tok="${t.id}">Burn for ${usdc(t.collateral)}</button>`}</span></li>`).join("")}</ul></div>` : ""}
    <p class="mk-live-msg" id="mk-msg" aria-live="polite"></p>
    <p class="tm-demo">Live on Robinhood Chain · USDG · 2% fee per sale. A real box bought from Brickable is refundable in full until deliveries open. Every action is signed in your wallet.</p>`;
}
function renderHoldingsLive() {
  const mine = chain.state.loaded && wallet ? chain.state.tokens.filter((t) => sameAddr(t.owner, wallet)) : [];
  { const c = $("h-count"); if (c) { c.hidden = !mine.length; c.textContent = mine.length; } }
  const list = $("h-list"); if (!list) return;
  if (!wallet) {
    $("h-sub").textContent = "Connect a wallet to see your items.";
    $("h-stats").innerHTML = "";
    list.innerHTML = `<div class="h-empty"><p>No wallet connected.</p><button type="button" class="btn btn-primary" data-connect>Connect wallet</button></div>`;
    return;
  }
  const locked = mine.filter((t) => !t.vaulted).reduce((a, t) => a + t.collateral, 0n);
  $("h-sub").textContent = `Wallet ${short(wallet)} on Robinhood Chain.`;
  $("h-stats").innerHTML = `<div><span>USDG balance</span><b>${usdc(chain.state.usdg)}</b></div><div><span>Brickable treasury boxes</span><b>${mine.filter((t) => t.vaulted).length}</b></div><div><span>Backed items</span><b>${mine.filter((t) => !t.vaulted).length}</b></div><div><span>USDG locked</span><b>${usdc(locked)}</b></div>`;
  list.innerHTML = mine.length ? mine.map((t) => {
    const it = ITEMS[`lego-${t.set}`] || { name: `LEGO ${t.set}`, sub: `LEGO #${t.set}`, img: `renders/${t.set}.jpg` };
    return `<div class="h-row"><img src="${it.img}" alt="" /><div class="h-name"><b>${esc(it.name)}</b><span>#${t.id} · ${t.vaulted ? `Brickable treasury · ${esc(t.serial)}` : "Backed"}</span></div>
      <div><span>${t.vaulted ? (t.collateral > 0n ? "Refundable" : "Type") : "Locked"}</span><b>${t.vaulted && !(t.collateral > 0n) ? "Real box" : usdc(t.collateral)}</b></div>
      <div><span>Listed</span><b>${t.listed != null ? usdc(t.listed) : "-"}</b></div>
      <div class="h-act"><button type="button" class="btn btn-primary btn-xs" data-open="lego-${t.set}">Manage</button></div></div>`;
  }).join("") : `<div class="h-empty"><p>You don't own any items yet.</p><a class="btn btn-primary" href="#market">Browse the market</a></div>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-live]"); if (!b || !chain || !mkCur) return;
  if (needWallet(() => openSheet(mkCur.id))) return;
  const act = b.dataset.live, id = +b.dataset.tok, t = chain.state.tokens.find((x) => x.id === id);
  const msg = (txt, err) => { const m = $("mk-msg"); if (m) { m.textContent = txt; m.className = "mk-live-msg" + (err ? " err" : ""); } };
  const lock = (on) => document.querySelectorAll("[data-live]").forEach((x) => (x.disabled = on));
  lock(true);
  try {
    if (act === "buy") {
      if (!t || t.listed == null) throw new Error("This listing is no longer available.");
      if (!t.vaulted && t.listed > t.collateral * 2n && !confirm(`This backed item has ${usdc(t.collateral)} locked and costs ${usdc(t.listed)}. Burning it returns only ${usdc(t.collateral)}. Buy anyway?`)) { lock(false); return; }
      await chain.buy(id, t.listed, msg); toast(`Bought ${mkCur.name}`);
    }
    else if (act === "mint") { await chain.mintBacked(setNum(mkCur), msg); toast(`Minted a backed ${mkCur.name}`); }
    else if (act === "list") {
      const v = +(document.querySelector(`.mk-lp[data-for="${id}"]`)?.value || 0);
      if (!(v > 0)) throw new Error("Enter a price in USDG.");
      await chain.list(id, v, msg); toast(`Listed #${id} at ${usd(v)}`);
    }
    else if (act === "cancel") { await chain.cancel(id, msg); toast(`#${id} removed from sale`); }
    else if (act === "refund") {
      if (!confirm(`Return box #${id} to Brickable and get ${usdc(t.collateral)} back?`)) { lock(false); return; }
      await chain.refund(id, msg); toast(`Refunded #${id}: ${usdc(t.collateral)} back in your wallet`);
    }
    else if (act === "burn") { await chain.cashOut(id, msg); toast(`Burned #${id}: ${usdc(t.collateral)} back in your wallet`); }
    msg("Done.");
    await refreshLive();
    setTimeout(refreshLive, 4000); // read again once the RPC has caught up
  } catch (err) { msg(chain.errText(err), true); lock(false); }
});
import("./chain.js?v=5").then(async (m) => {
  if (!(await m.init())) return;
  chain = m;
  document.querySelector('[data-w="demo"]')?.setAttribute("hidden", "");
  if (wallet) { wallet = await m.currentAccount(); store.set("uv-wallet", wallet); paintWallet(); }
  window.ethereum?.on?.("accountsChanged", (a) => { wallet = a[0] || null; store.set("uv-wallet", wallet); paintWallet(); refreshLive(); });
  const mkRoot = $("mk"); if (mkRoot) delete mkRoot.dataset.ready; // re-render the shell with the live footer
  refreshLive();
}).catch((e) => console.warn("Live mode unavailable", e));
