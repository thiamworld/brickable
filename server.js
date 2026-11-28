// $LEGO landing: serveur statique + API prix/cotes. Aucune dépendance.
// Env (optionnelles) :
//   PORT                  port d'écoute (Railway le fournit)
//   BRICKECONOMY_API_KEY  clé API BrickEconomy -> cotes live des sets scellés
//   TOKEN_ADDRESS         adresse du contrat $LEGO -> cours live via DexScreener
//   BOX_ADDRESS           adresse du contrat BrickBox (Robinhood Chain) -> métadonnées publiques /api/box/<id>
//   MARKET_ADDRESS        adresse du contrat BrickMarket -> active la marketplace on-chain (sinon démo)
//   CHAIN_RPC             RPC Robinhood Chain (défaut : RPC public mainnet)
//   CHAIN_ID / USDG_ADDRESS  surcharges pour les tests locaux uniquement
//   ADMIN_ADDRESS / CARDS_KEY / DATA_DIR  stock chiffré des cartes cadeaux, géré par le wallet admin
//   GATE_PASSWORD         mot de passe d'accès au site (vérifié côté serveur). Sans lui, le site reste fermé.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// ---------- Access gate: nothing but the gate page is served without a valid cookie ----------
const GATE_PW = (process.env.GATE_PASSWORD || "").trim().toUpperCase();
const GATE_COOKIE = "bk_access";
const GATE_TOKEN = GATE_PW ? crypto.createHmac("sha256", GATE_PW).update("brickable-gate-v1").digest("hex") : null;
const GATE_PUBLIC = new Set(["/gate.js", "/styles.css", "/logo.webp", "/favicon.png", "/og.png", "/health"]);
const attempts = new Map(); // ip -> { n, t }
const MAX_TRIES = 8, WINDOW_MS = 15 * 60 * 1000;
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function hasAccess(req) {
  if (!GATE_TOKEN) return false;
  const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${GATE_COOKIE}=([a-f0-9]{64})`));
  return !!m && safeEq(m[1], GATE_TOKEN);
}
// The client can send its own X-Forwarded-For: only the last entry, added by Railway's proxy, is trusted.
function clientIp(req) { return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",").pop().trim(); }
function pruneAttempts(now) { if (attempts.size > 5000) for (const [k, v] of attempts) if (now - v.t >= WINDOW_MS) attempts.delete(k); }
function readBody(req, max = 2048) {
  return new Promise((resolve, reject) => { let b = ""; req.on("data", (c) => { b += c; if (b.length > max) { reject(new Error("too_large")); req.destroy(); } }); req.on("end", () => resolve(b)); req.on("error", reject); });
}
async function handleGate(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  const ip = clientIp(req), now = Date.now(), a = attempts.get(ip);
  pruneAttempts(now);
  if (a && now - a.t < WINDOW_MS && a.n >= MAX_TRIES) return send(res, 429, { error: "too_many", retryIn: Math.ceil((WINDOW_MS - (now - a.t)) / 60000) });
  let pw = "";
  try { pw = String(JSON.parse(await readBody(req)).pw || "").trim().toUpperCase(); } catch { return send(res, 400, { error: "bad_request" }); }
  if (GATE_PW && safeEq(pw, GATE_PW)) {
    attempts.delete(ip);
    const secure = (req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store",
      "set-cookie": `${GATE_COOKIE}=${GATE_TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${secure}` });
    return res.end('{"ok":true}');
  }
  attempts.set(ip, a && now - a.t < WINDOW_MS ? { n: a.n + 1, t: a.t } : { n: 1, t: now });
  return send(res, 401, { error: "wrong" });
}

// ---------- Token metadata: public, so wallets and explorers can show each Brickable treasury box ----------
const CHAIN_RPC = process.env.CHAIN_RPC || "https://rpc.mainnet.chain.robinhood.com";
const BOX_ADDRESS = (process.env.BOX_ADDRESS || "").trim();
const SITE = "https://www.brickable.fun";
const CONDITIONS = ["Mint sealed", "Sealed, shelf wear", "Damaged box"];
const MARKET_ADDRESS = (process.env.MARKET_ADDRESS || "").trim();
function chainConfig() {
  const ok = /^0x[0-9a-fA-F]{40}$/.test(BOX_ADDRESS) && /^0x[0-9a-fA-F]{40}$/.test(MARKET_ADDRESS);
  if (!ok) return { live: false };
  return { live: true, chainId: Number(process.env.CHAIN_ID || 4663), rpc: CHAIN_RPC, box: BOX_ADDRESS, market: MARKET_ADDRESS,
    usdg: process.env.USDG_ADDRESS || "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168", explorer: "https://robinhoodchain.blockscout.com", name: "Robinhood Chain" };
}
const isPublic = (p) => GATE_PUBLIC.has(p) || /^\/api\/box\/\d{1,9}$/.test(p) || /^\/renders\/\d{3,7}\.jpg$/.test(p) || /^\/sets\/\d{3,7}\.webp$/.test(p);

async function boxMetadata(id) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(BOX_ADDRESS)) return null;
  return cached(`box:${id}`, async () => {
    const data = "0x6ab33a3c" + BigInt(id).toString(16).padStart(64, "0"); // boxOf(uint256)
    const r = await fetch(CHAIN_RPC, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: BOX_ADDRESS, data }, "latest"] }) });
    const j = await r.json();
    if (j.error || !j.result || j.result.length < 2 + 64 * 6) return null; // reverts when the token does not exist (or was redeemed)
    const w = (i) => j.result.slice(2 + 64 * i, 2 + 64 * (i + 1));
    // Box { setNumber, condition, vaultedAt, kind (0 vaulted, 1 backed), collateral (USDG, 6 dp), serial }
    const setNumber = String(parseInt(w(0), 16)), condition = parseInt(w(1), 16), vaultedAt = parseInt(w(2), 16);
    const backed = parseInt(w(3), 16) === 1, collateral = Number(BigInt("0x" + w(4))) / 1e6;
    const serial = Buffer.from(w(5), "hex").toString("utf8").replace(/\0+$/, "");
    const feat = JSON.parse(fs.readFileSync(VAULT_FILE, "utf8")).sets.find((s) => s.number === setNumber);
    const cat = feat ? null : loadCatalog().find((c) => c.number === setNumber);
    const set = feat || (cat ? { name: cat.name, franchise: cat.theme, year: cat.year, pieces: cat.pieces } : {});
    return {
      name: `${set.name || `LEGO ${setNumber}`} #${id}`,
      description: backed
        ? `Tracks LEGO set ${setNumber}. Backed by ${collateral.toLocaleString("en-US")} USDG locked on-chain: burn this token to receive it.`
        : `One real sealed LEGO box (set ${setNumber}), stored and insured in the Brickable treasury. Burn this token to get the box shipped to you.`,
      image: cat && cat.img ? `${SITE}/sets/${setNumber}.webp` : `${SITE}/renders/${setNumber}.jpg`,
      external_url: SITE,
      attributes: [
        { trait_type: "Set number", value: setNumber },
        ...(set.franchise ? [{ trait_type: "Franchise", value: set.franchise }] : []),
        ...(set.year ? [{ trait_type: "Year", value: set.year }] : []),
        ...(set.pieces ? [{ trait_type: "Pieces", value: set.pieces }] : []),
        { trait_type: "Type", value: backed ? "USDG backed" : "Brickable treasury" },
        ...(backed
          ? [{ trait_type: "USDG locked", value: collateral }, { display_type: "date", trait_type: "Minted", value: vaultedAt }]
          : [{ trait_type: "Condition", value: CONDITIONS[condition] || "Unknown" }, { trait_type: "Treasury serial", value: serial }, { display_type: "date", trait_type: "In treasury since", value: vaultedAt }]),
      ],
    };
  });
}

// ---------- Security headers: only the site's own scripts may run (inline ones are pinned by hash) ----------
function inlineScriptHashes() {
  const files = [path.join(__dirname, "gate.html"), ...fs.readdirSync(path.join(__dirname, "public")).filter((f) => f.endsWith(".html")).map((f) => path.join(__dirname, "public", f))];
  const out = new Set();
  for (const f of files) {
    const html = fs.readFileSync(f, "utf8");
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) out.add(`'sha256-${crypto.createHash("sha256").update(m[1]).digest("base64")}'`);
  }
  return [...out].join(" ");
}
const CSP = [
  "default-src 'self'",
  `script-src 'self' ${inlineScriptHashes()}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  `connect-src 'self' data: blob: ${new URL(process.env.CHAIN_RPC || "https://rpc.mainnet.chain.robinhood.com").origin}`,
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
function setSecurityHeaders(req, res) {
  res.setHeader("content-security-policy", CSP);
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  res.setHeader("referrer-policy", "strict-origin-when-cross-origin");
  res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=()");
  if ((req.headers["x-forwarded-proto"] || "").includes("https")) res.setHeader("strict-transport-security", "max-age=31536000; includeSubDomains");
}

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
const VAULT_FILE = path.join(__dirname, "data", "vault.json");
const CACHE_MS = 10 * 60 * 1000; // 10 min

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
};

const cache = new Map();
async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_MS) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  return v;
}

async function fetchJson(url, headers = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { headers: { accept: "application/json", ...headers }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(timer); }
}

// ---------- Prix BrickEconomy : stockés sur disque, rafraîchis en tâche de fond dans la limite du quota ----------
// Quota BrickEconomy : 100 requêtes par jour et par clé (remise à zéro à 00:00 UTC). On en utilise au plus BE_DAILY,
// une à la fois, en commençant par les sets sans prix, puis par les prix les plus anciens. Rien n'est demandé
// pendant qu'un visiteur attend : les pages lisent toujours le dernier prix enregistré.
const CATALOG_FILE = path.join(__dirname, "data", "catalog.json");
const PRICE_DIR = process.env.DATA_DIR || path.join(__dirname, "data", "private");
const PRICE_FILE = path.join(PRICE_DIR, "prices.json");
const BE_DAILY = 90, BE_FRESH = 24 * 3600 * 1000, BE_RETRY = 6 * 3600 * 1000, BE_EVERY = 20 * 1000;
let priceDb = { quota: { day: "", used: 0 }, sets: {} };
try { priceDb = { ...priceDb, ...JSON.parse(fs.readFileSync(PRICE_FILE, "utf8")) }; } catch {}
function savePrices() {
  try { fs.mkdirSync(PRICE_DIR, { recursive: true }); fs.writeFileSync(PRICE_FILE + ".tmp", JSON.stringify(priceDb)); fs.renameSync(PRICE_FILE + ".tmp", PRICE_FILE); }
  catch (e) { console.warn("prices save:", e.message); }
}
const beKey = () => { const k = (process.env.BRICKECONOMY_API_KEY || "").trim(); return k.length >= 20 && !k.startsWith("PASTE") ? k : null; };
const utcDay = () => new Date().toISOString().slice(0, 10);
function loadCatalog() { try { return JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8")); } catch { return []; } }
function vaultNumbers() { try { return JSON.parse(fs.readFileSync(VAULT_FILE, "utf8")).sets.map((x) => x.number); } catch { return []; } }
// Dernier prix connu d'un set (quel que soit son âge), ou null.
function knownPrice(number) { const p = priceDb.sets[number]; return p && p.value > 0 ? p : null; }
async function refreshOnePrice() {
  const key = beKey(); if (!key) return;
  const today = utcDay();
  if (priceDb.quota.day !== today) priceDb.quota = { day: today, used: 0 };
  if (priceDb.quota.used >= BE_DAILY) return;
  const now = Date.now(), featured = vaultNumbers();
  const all = [...new Set([...featured, ...loadCatalog().map((c) => c.number)])];
  const due = (n) => { const p = priceDb.sets[n]; if (!p) return true; return now - p.t > (p.value > 0 ? (featured.includes(n) ? BE_FRESH : 2 * BE_FRESH) : BE_RETRY); };
  // sets without any price first (in catalogue order), then the stalest
  const next = all.find((n) => !priceDb.sets[n]) || all.filter(due).sort((x, y) => priceDb.sets[x].t - priceDb.sets[y].t)[0];
  if (!next) return;
  priceDb.quota.used++;
  const entry = { t: now, value: 0 };
  try {
    const j = await fetchJson(`https://www.brickeconomy.com/api/v1/set/${encodeURIComponent(next)}-1?currency=USD`,
      { "x-apikey": key, "user-agent": "Mozilla/5.0 (compatible; price-sync/1.0)" });
    const d = j.data || j, value = Number(d.current_value_new), retail = Number(d.retail_price_us);
    if (Number.isFinite(value) && value > 0) Object.assign(entry, { value, retail: Number.isFinite(retail) && retail > 0 ? retail : null, retired: !!d.retired });
  } catch (e) {
    console.warn(`BrickEconomy ${next}:`, e.message);
    if (/429/.test(e.message)) priceDb.quota.used = BE_DAILY; // quota reached on their side: stop for today
    if (priceDb.sets[next]) Object.assign(entry, { ...priceDb.sets[next], t: now - BE_FRESH * 2 + BE_RETRY }); // keep the old price, retry later
  }
  priceDb.sets[next] = entry;
  savePrices(); cache.delete("vault");
}
setInterval(() => refreshOnePrice().catch(() => {}), BE_EVERY).unref();
setTimeout(() => refreshOnePrice().catch(() => {}), 1500).unref();

// ---------- Popularité Brickset : combien de collectionneurs possèdent ou veulent chaque set ----------
// Une synchro par jour, par lots de 50 sets (5 appels pour tout le catalogue). Stocké sur disque, jamais demandé pendant qu'un visiteur attend.
const POP_FILE = path.join(PRICE_DIR, "popularity.json");
const POP_EVERY = 24 * 3600 * 1000, POP_RETRY = 3600 * 1000, POP_BATCH = 50;
let popDb = { t: 0, tried: 0, sets: {} };
try { popDb = { ...popDb, ...JSON.parse(fs.readFileSync(POP_FILE, "utf8")) }; } catch {}
const bsKey = () => { const k = (process.env.BRICKSET_API_KEY || "").trim(); return k.length >= 8 && !k.startsWith("PASTE") ? k : null; };
let popBusy = false;
async function syncPopularity() {
  const key = bsKey(); if (!key || popBusy) return;
  const now = Date.now(), all = [...new Set([...vaultNumbers(), ...loadCatalog().map((c) => c.number)])];
  const missing = all.some((n) => !popDb.sets[n]);
  if (now - popDb.tried < POP_RETRY) return;
  if (!missing && now - popDb.t < POP_EVERY) return;
  if (missing && popDb.t && now - popDb.t < POP_RETRY) return;
  popBusy = true; popDb.tried = now;
  try {
    for (let i = 0; i < all.length; i += POP_BATCH) {
      const params = JSON.stringify({ setNumber: all.slice(i, i + POP_BATCH).map((n) => `${n}-1`).join(","), pageSize: 500 });
      const j = await fetchJson(`https://brickset.com/api/v3.asmx/getSets?apiKey=${encodeURIComponent(key)}&userHash=&params=${encodeURIComponent(params)}`,
        { "user-agent": "Mozilla/5.0 (compatible; catalogue-sync/1.0)" });
      if (j.status !== "success") throw new Error(String(j.message || "Brickset error").slice(0, 80));
      for (const s of j.sets || []) {
        const n = String(s.number || ""), c = s.collections || {};
        const owned = Number(c.ownedBy) || 0, wanted = Number(c.wantedBy) || 0, rating = Number(s.rating) || 0;
        if (/^\d{3,7}$/.test(n) && all.includes(n)) popDb.sets[n] = { owned, wanted, rating: Math.round(rating * 10) / 10 };
      }
    }
    popDb.t = now;
  } catch (e) { console.warn("Brickset:", e.message); }
  finally {
    popBusy = false;
    try { fs.mkdirSync(PRICE_DIR, { recursive: true }); fs.writeFileSync(POP_FILE + ".tmp", JSON.stringify(popDb)); fs.renameSync(POP_FILE + ".tmp", POP_FILE); } catch (e) { console.warn("popularity save:", e.message); }
    cache.delete("vault");
  }
}
setInterval(() => syncPopularity().catch(() => {}), 10 * 60 * 1000).unref();
setTimeout(() => syncPopularity().catch(() => {}), 4000).unref();
// Indice 0-100 : part des collectionneurs (possèdent + veulent) par rapport au set le plus suivi du catalogue, en échelle logarithmique.
// Sans clé Brickset : relevé hebdomadaire enregistré dans data/popularity.json (nombre de collectionneurs ayant noté le set).
let popStatic = {};
try { popStatic = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "popularity.json"), "utf8")).sets || {}; } catch {}
function popOf(number) {
  const p = popDb.sets[number];
  if (!p) {
    const q = popStatic[number]; if (!q || !(q.ratings > 0)) return {};
    const topQ = Math.max(1, ...Object.values(popStatic).map((x) => x.ratings || 0));
    return { pop: Math.max(1, Math.round((100 * Math.log1p(q.ratings)) / Math.log1p(topQ))), ratings: q.ratings, rating: q.rating || null };
  }
  const top = Math.max(1, ...Object.values(popDb.sets).map((x) => x.owned + x.wanted));
  const pop = Math.max(1, Math.round((100 * Math.log1p(p.owned + p.wanted)) / Math.log1p(top)));
  return { pop, owned: p.owned, wanted: p.wanted, rating: p.rating || null };
}

async function getVault() {
  return cached("vault", async () => {
    const raw = JSON.parse(fs.readFileSync(VAULT_FILE, "utf8"));
    let live = 0;
    const sets = raw.sets.map((s) => {
      const be = knownPrice(s.number);
      if (be) live++;
      const retail = be && be.retail ? be.retail : s.retail;
      const isNew = !be && s.value == null;
      const value = be ? be.value : isNew ? retail : s.value;
      return { ...s, value, retail, change: retail ? (value - retail) / retail : 0, live: !!be, isNew, ...popOf(s.number), proof: fs.existsSync(path.join(__dirname, "public", "proof", `${s.number}.webp`)) };
    });
    const featured = new Set(raw.sets.map((x) => x.number));
    // Reference catalogue: the main sets collectors look for. No box in the treasury; price shown once known.
    const catalog = loadCatalog().filter((c) => !featured.has(c.number)).map((c) => {
      const be = knownPrice(c.number);
      return { number: c.number, name: c.name, franchise: c.theme, year: c.year, pieces: c.pieces, img: !!c.img, catalog: true, backing: "market", qty: 0, ...popOf(c.number),
        value: be ? be.value : null, retail: be ? be.retail : null, change: be && be.retail ? (be.value - be.retail) / be.retail : 0, live: !!be };
    });
    const setsValue = sets.reduce((a, s) => a + s.value * s.qty, 0);
    return {
      source: live === sets.length ? "brickeconomy" : live > 0 ? "mixed" : "snapshot",
      updatedAt: new Date().toISOString(),
      giftCardsUsd: raw.giftCardsUsd,
      setsCount: sets.reduce((a, s) => a + s.qty, 0),
      setsValue,
      totalValue: setsValue + raw.giftCardsUsd,
      priced: catalog.filter((c) => c.value).length,
      sets,
      catalog,
    };
  });
}

// Cours de $LEGO via DexScreener (gratuit, sans clé).
async function getToken() {
  const addr = process.env.TOKEN_ADDRESS;
  if (!addr) return { live: false, address: null };
  return cached("token", async () => {
    try {
      const j = await fetchJson(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(addr)}`);
      const pairs = (j.pairs || []).sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
      const p = pairs[0];
      if (!p) return { live: false, address: addr };
      return {
        live: true, address: addr,
        priceUsd: Number(p.priceUsd), change24h: p.priceChange?.h24 ?? null,
        marketCap: p.marketCap ?? p.fdv ?? null, liquidityUsd: p.liquidity?.usd ?? null,
        volume24h: p.volume?.h24 ?? null, url: p.url,
      };
    } catch (e) {
      console.warn("DexScreener:", e.message);
      return { live: false, address: addr };
    }
  });
}

// ---------- Admin (wallet-signed) + gift-card stock ----------
// ADMIN_ADDRESS  wallet allowed to manage gift cards (the one that deployed the contracts)
// CARDS_KEY      secret used to encrypt codes at rest and sign the admin session (Railway env only)
// DATA_DIR       persistent folder for the encrypted stock (a Railway volume)
const ADMIN_ADDRESS = (process.env.ADMIN_ADDRESS || "").trim().toLowerCase();
const CARDS_KEY = process.env.CARDS_KEY || "";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data", "private");
const CARDS_FILE = path.join(DATA_DIR, "cards.json");
const ENC_KEY = CARDS_KEY ? crypto.createHash("sha256").update("cards-enc:" + CARDS_KEY).digest() : null;
const MAC_KEY = CARDS_KEY ? crypto.createHash("sha256").update("cards-mac:" + CARDS_KEY).digest() : null;
const ADMIN_COOKIE = "bk_admin", ADMIN_TTL = 12 * 3600 * 1000;
const REGIONS = ["amazon-us", "amazon-fr", "amazon-de", "amazon-uk"];
const nonces = new Map(); // nonce -> expiry
let ethersLib = null;
async function ethersMod() {
  if (!ethersLib) ethersLib = (await import(require("url").pathToFileURL(path.join(PUBLIC, "vendor", "ethers-6.13.4", "ethers.min.js")).href)).ethers;
  return ethersLib;
}
const adminReady = () => /^0x[0-9a-f]{40}$/.test(ADMIN_ADDRESS) && CARDS_KEY.length >= 32;
const mac = (t) => crypto.createHmac("sha256", MAC_KEY).update(t).digest("hex");
function isAdmin(req) {
  if (!adminReady()) return false;
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)bk_admin=(\d{13})\.([a-f0-9]{64})/);
  return !!m && Number(m[1]) > Date.now() && safeEq(m[2], mac("admin:" + m[1]));
}
async function readJson(req) { try { return JSON.parse(await readBody(req, 256 * 1024)); } catch { return null; } }
function loadCards() { try { return JSON.parse(fs.readFileSync(CARDS_FILE, "utf8")); } catch { return { cards: [] }; } }
function saveCards(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  const tmp = CARDS_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(tmp, CARDS_FILE);
}
function encrypt(code) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", ENC_KEY, iv);
  const enc = Buffer.concat([c.update(code, "utf8"), c.final()]);
  return { iv: iv.toString("base64"), enc: enc.toString("base64"), tag: c.getAuthTag().toString("base64") };
}
function stock(db) {
  const by = {};
  for (const c of db.cards) {
    const k = `${c.region}:${c.amount}`;
    by[k] ??= { region: c.region, amount: c.amount, available: 0, used: 0 };
    by[k][c.usedAt ? "used" : "available"]++;
  }
  return Object.values(by).sort((a, b) => a.region.localeCompare(b.region) || a.amount - b.amount);
}
async function handleAdmin(req, res, p) {
  if (!adminReady()) return send(res, 503, { error: "admin_not_configured" });
  if (p === "/api/admin/nonce" && req.method === "POST") {
    const nonce = crypto.randomBytes(16).toString("hex"), now = Date.now();
    for (const [k, t] of nonces) if (t < now) nonces.delete(k);
    nonces.set(nonce, now + 5 * 60 * 1000);
    return send(res, 200, { message: `Brickable admin sign-in\nThis only proves you own this wallet. It costs nothing.\nNonce: ${nonce}` });
  }
  if (p === "/api/admin/login" && req.method === "POST") {
    const b = await readJson(req); if (!b || typeof b.message !== "string" || typeof b.signature !== "string") return send(res, 400, { error: "bad_request" });
    const nonce = (b.message.match(/Nonce: ([a-f0-9]{32})$/) || [])[1];
    if (!nonce || !(nonces.get(nonce) > Date.now())) return send(res, 401, { error: "expired" });
    nonces.delete(nonce);
    let who = "";
    try { who = (await ethersMod()).verifyMessage(b.message, b.signature).toLowerCase(); } catch { return send(res, 401, { error: "bad_signature" }); }
    if (who !== ADMIN_ADDRESS) return send(res, 403, { error: "not_admin" });
    const exp = String(Date.now() + ADMIN_TTL), secure = (req.headers["x-forwarded-proto"] || "").includes("https") ? "; Secure" : "";
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store",
      "set-cookie": `${ADMIN_COOKIE}=${exp}.${mac("admin:" + exp)}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${ADMIN_TTL / 1000}${secure}` });
    return res.end('{"ok":true}');
  }
  if (!isAdmin(req)) return send(res, 401, { error: "admin_only" });
  if (p === "/api/admin/cards" && req.method === "GET") return send(res, 200, { stock: stock(loadCards()) });
  if (p === "/api/admin/cards" && req.method === "POST") {
    const b = await readJson(req); if (!b) return send(res, 400, { error: "bad_request" });
    const amount = Number(b.amount), region = String(b.region || "");
    if (!(Number.isInteger(amount) && amount >= 1 && amount <= 2000)) return send(res, 400, { error: "bad_amount" });
    if (!REGIONS.includes(region)) return send(res, 400, { error: "bad_region" });
    const lines = String(b.codes || "").split(/[\r\n,;]+/).map((x) => x.trim()).filter(Boolean);
    const db = loadCards(), seen = new Set(db.cards.map((c) => c.hash));
    let added = 0, duplicates = 0, invalid = 0;
    for (const code of lines.slice(0, 500)) {
      if (!/^[A-Za-z0-9-]{6,64}$/.test(code)) { invalid++; continue; }
      const hash = mac("code:" + code.toUpperCase());
      if (seen.has(hash)) { duplicates++; continue; }
      seen.add(hash);
      db.cards.push({ id: crypto.randomUUID(), region, amount, hash, ...encrypt(code), addedAt: new Date().toISOString(), usedAt: null });
      added++;
    }
    if (added) saveCards(db);
    return send(res, 200, { added, duplicates, invalid, stock: stock(db) });
  }
  if (p === "/api/admin/logout" && req.method === "POST") {
    res.writeHead(200, { "content-type": "application/json", "set-cookie": `${ADMIN_COOKIE}=; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=0` });
    return res.end('{"ok":true}');
  }
  return send(res, 404, { error: "not_found" });
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  setSecurityHeaders(req, res);
  try {
    if (url.pathname === "/api/gate") return await handleGate(req, res);
    if (url.pathname.startsWith("/api/box/") && isPublic(url.pathname)) {
      const meta = await boxMetadata(url.pathname.split("/").pop()).catch(() => null);
      return meta ? send(res, 200, meta) : send(res, 404, { error: "not_found" });
    }
    if (!hasAccess(req) && !isPublic(url.pathname)) {
      const wantsPage = req.method === "GET" && (url.pathname === "/" || url.pathname.endsWith(".html") || (req.headers.accept || "").includes("text/html"));
      if (!wantsPage) return send(res, 401, { error: "locked" });
      return fs.readFile(path.join(__dirname, "gate.html"), (err, data) => {
        if (err) return send(res, 500, "Locked", "text/plain");
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" });
        res.end(data);
      });
    }
    if (url.pathname.startsWith("/api/admin/")) return await handleAdmin(req, res, url.pathname);
    if (url.pathname === "/api/chain") return send(res, 200, chainConfig());
    if (url.pathname === "/api/vault") return send(res, 200, await getVault());
    if (url.pathname === "/api/token") return send(res, 200, await getToken());
    if (url.pathname === "/health") return send(res, 200, { ok: true });

    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC)) return send(res, 403, "Forbidden", "text/plain");
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, "Not found", "text/plain");
      res.writeHead(200, {
        "content-type": MIME[path.extname(file)] || "application/octet-stream",
        "cache-control": "private, no-cache",
      });
      res.end(data);
    });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: "server_error" });
  }
}).listen(PORT, () => console.log(`$LEGO on :${PORT}`));
