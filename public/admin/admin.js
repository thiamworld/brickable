/* Brickable admin: deploy and run the contracts from the connected wallet. No key ever touches the server. */
(function () {
  const E = window.ethers, $ = (id) => document.getElementById(id);
  const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
  const CHAIN = { id: 4663, hex: "0x1237", name: "Robinhood Chain", rpc: "https://rpc.mainnet.chain.robinhood.com", explorer: "https://robinhoodchain.blockscout.com" };
  const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
  const BASE_URI = "https://www.brickable.fun/api/box/";
  // Boxes physically in the Brickable treasury at launch. Add one here only when it is really in the Brickable treasury.
  const SEED = [{ set: 76344, serial: "BK-76344-1" }, { set: 76344, serial: "BK-76344-2" }];
  const CONDITIONS = ["Mint sealed", "Shelf wear", "Damaged box"];
  const KEY = "bk-admin-v2"; // v2: contracts with escrow and refund
  const ESCROWED = []; // treasury boxes with USDG in escrow, filled by refreshContracts

  let C = null, provider = null, signer = null, me = null, chainId = null;
  const st = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "-");
  const link = (a) => (a && E.isAddress(a) ? `<a href="${CHAIN.explorer}/address/${a}" target="_blank" rel="noopener">${a}</a>` : "-");
  const say = (el, t, cls) => { $(el).textContent = t; $(el).className = "ad-msg" + (cls ? " " + cls : ""); };
  const errText = (e) => e?.shortMessage || e?.info?.error?.message || e?.reason || e?.message || String(e);
  const rightChain = () => chainId === CHAIN.id || (LOCAL && chainId === 31337);

  $("d-usdg").value = USDG;
  if (LOCAL) $("d-usdg").removeAttribute("readonly");

  function steps(active) {
    const s = st(), list = [["Deploy BrickBox", !!s.box], ["Deploy BrickMarket", !!s.mkt], ["Link the market to the boxes", !!s.linked], ...SEED.map((b) => [`Mint ${b.serial}`, (s.minted || []).includes(b.serial)])];
    $("d-steps").innerHTML = list.map(([t, ok], i) => `<li class="${ok ? "ok" : i === active ? "run" : ""}">${t}</li>`).join("");
  }

  async function refreshWallet() {
    if (!provider) return;
    chainId = Number((await provider.getNetwork()).chainId);
    $("w-addr").innerHTML = me ? link(me) : "Not connected";
    $("w-net").textContent = rightChain() ? (chainId === CHAIN.id ? `${CHAIN.name} (${chainId})` : `Local (${chainId})`) : `Wrong network (${chainId})`;
    $("switch").classList.toggle("ad-hide", rightChain());
    $("w-bal").textContent = me ? `${Number(E.formatEther(await provider.getBalance(me))).toFixed(5)} ETH` : "-";
    $("connect").textContent = me ? short(me) : "Connect wallet";
    if (!$("d-treasury").value && me) $("d-treasury").value = me;
    if (!$("m-to").value && me) $("m-to").value = me;
    const s = st(), done = s.box && s.mkt && s.linked && SEED.every((b) => (s.minted || []).includes(b.serial));
    $("deploy").disabled = !me || !rightChain() || done;
    $("deploy").textContent = s.box && !done ? "Resume" : done ? "Deployed" : "Deploy";
    ["mint", "setfee", "pause", "redeem-sw", "esc-go", "b-mint", "v-go", "l-go", "l-cancel", "p-sync"].forEach((id) => ($(id).disabled = !me || !rightChain() || !s.box));
    if ($("gc-login").textContent !== "Signed in") $("gc-login").disabled = !me;
    await refreshContracts();
  }

  async function connect() {
    if (!window.ethereum) return say("d-msg", "No browser wallet found. Open this page in a browser with MetaMask or Rabby.", "err");
    provider = new E.BrowserProvider(window.ethereum, "any");
    const [a] = await provider.send("eth_requestAccounts", []);
    me = E.getAddress(a); signer = await provider.getSigner();
    await refreshWallet();
  }

  async function switchChain() {
    try { await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN.hex }] }); }
    catch (e) {
      if (e.code !== 4902 && e?.data?.originalError?.code !== 4902) throw e;
      await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{ chainId: CHAIN.hex, chainName: CHAIN.name, rpcUrls: [CHAIN.rpc], blockExplorerUrls: [CHAIN.explorer], nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } }] });
    }
  }

  const boxC = (r = signer) => new E.Contract(st().box, C.BrickBox.abi, r);
  const mktC = (r = signer) => new E.Contract(st().mkt, C.BrickMarket.abi, r);
  const usdgC = (r = signer) => new E.Contract(st().usdg || USDG, C.ERC20.abi, r);

  async function deploy() {
    const s = st();
    if (s.chainId && s.chainId !== chainId) { Object.keys(s).forEach((k) => delete s[k]); }
    s.chainId = chainId; s.minted = s.minted || []; s.usdg = $("d-usdg").value.trim();
    const treasury = $("d-treasury").value.trim() || me, usdg = $("d-usdg").value.trim();
    if (!E.isAddress(treasury)) return say("d-msg", "Fee recipient is not a valid address.", "err");
    if (chainId === CHAIN.id && E.getAddress(usdg) !== USDG) return say("d-msg", "Wrong USDG address for Robinhood Chain.", "err");
    $("deploy").disabled = true;
    try {
      if (!s.box) {
        steps(0); say("d-msg", "Confirm the BrickBox deployment in your wallet…");
        const f = new E.ContractFactory(C.BrickBox.abi, C.BrickBox.bytecode, signer);
        const c = await f.deploy(me, me, usdg, BASE_URI);
        say("d-msg", "Waiting for the transaction…"); await c.waitForDeployment();
        s.box = await c.getAddress(); save(s);
      }
      if (!s.mkt) {
        steps(1); say("d-msg", "Confirm the BrickMarket deployment in your wallet…");
        const f = new E.ContractFactory(C.BrickMarket.abi, C.BrickMarket.bytecode, signer);
        const c = await f.deploy(me, usdg, s.box, treasury);
        say("d-msg", "Waiting for the transaction…"); await c.waitForDeployment();
        s.mkt = await c.getAddress(); save(s);
      }
      if (!s.linked) {
        steps(2);
        if (E.getAddress(await boxC(provider).market()) !== E.getAddress(s.mkt)) {
          say("d-msg", "Confirm the link between the two contracts in your wallet…");
          const tx = await boxC().setMarket(s.mkt);
          say("d-msg", "Waiting for the transaction…"); await tx.wait();
        }
        s.linked = true; save(s);
      }
      for (let i = 0; i < SEED.length; i++) {
        const b = SEED[i]; if (s.minted.includes(b.serial)) continue;
        steps(3 + i);
        if (!(await boxC(provider).serialUsed(E.encodeBytes32String(b.serial)))) {
          say("d-msg", `Confirm the mint of ${b.serial} in your wallet…`);
          const tx = await boxC().mint(me, b.set, E.encodeBytes32String(b.serial), 0);
          say("d-msg", "Waiting for the transaction…"); await tx.wait();
        }
        s.minted.push(b.serial); save(s);
      }
      steps(-1); say("d-msg", "Done. Contracts are live and the treasury boxes are minted.", "ok");
    } catch (e) { steps(-1); say("d-msg", errText(e), "err"); }
    await refreshWallet();
  }

  async function refreshContracts() {
    const s = st();
    $("c-box").innerHTML = link(s.box); $("c-mkt").innerHTML = link(s.mkt);
    if (!s.box || !provider || !rightChain()) return;
    try {
      const box = boxC(provider), mkt = s.mkt ? mktC(provider) : null, next = Number(await box.nextId()), rows = [];
      ESCROWED.length = 0;
      for (let id = 1; id < next; id++) {
        try {
          const [b, holder, lst] = await Promise.all([box.boxOf(id), box.ownerOf(id), mkt ? mkt.activeListing(id) : [E.ZeroAddress, 0n]]);
          const sale = lst[0] !== E.ZeroAddress ? `${Number(E.formatUnits(lst[1], 6)).toLocaleString("en-US")} USDG` : "-";
          const backed = Number(b.kind) === 1, detail = backed ? `${E.formatUnits(b.collateral, 6)} USDG` : esc(E.decodeBytes32String(b.serial)) + (b.collateral > 0n ? ` · ${E.formatUnits(b.collateral, 6)} USDG in escrow` : "");
          if (!backed && b.collateral > 0n) ESCROWED.push(id);
          rows.push(`<tr><td>${id}</td><td>${b.setNumber}</td><td>${backed ? "Backed" : "Brickable treasury"}</td><td>${detail}</td><td>${holder === me ? "You" : short(holder)}</td><td>${sale}</td></tr>`);
        } catch { rows.push(`<tr><td>${id}</td><td colspan="5">Burned</td></tr>`); }
      }
      $("boxes").innerHTML = rows.join("") || `<tr><td colspan="6">No boxes yet</td></tr>`;
      const sets = Object.keys(PRICES);
      if (sets.length) {
        const onchain = await Promise.all(sets.map((n) => box.priceOf(Number(n))));
        $("prices").innerHTML = sets.map((n, i) => `<tr><td>${n}</td><td>${PRICES[n].toLocaleString("en-US")} $</td><td>${onchain[i] > 0n ? Number(E.formatUnits(onchain[i], 6)).toLocaleString("en-US") + " USDG" : "Not published"}</td></tr>`).join("");
      }
      if (me) $("b-bal").textContent = `Your USDG: ${Number(E.formatUnits(await usdgC(provider).balanceOf(me), 6)).toLocaleString("en-US")}`;
      if (s.mkt) {
        const m = mktC(provider), [fee, rcpt, paused] = await Promise.all([m.feeBps(), m.feeRecipient(), m.paused()]);
        $("c-fee").textContent = `${Number(fee) / 100}% to ${short(rcpt)}`;
        $("c-paused").textContent = paused ? "Paused" : "Open";
        $("pause").textContent = paused ? "Resume trading" : "Pause trading";
        $("redeem-sw").textContent = (await box.redeemOpen()) ? "Close box deliveries" : "Open box deliveries";
        if (!$("s-fee").value) $("s-fee").value = Number(fee) / 100;
        if (!$("s-rcpt").value) $("s-rcpt").value = rcpt;
      }
    } catch (e) { $("boxes").innerHTML = `<tr><td colspan="6">${esc(errText(e))}</td></tr>`; }
  }

  async function run(msgEl, label, fn) {
    try { say(msgEl, `Confirm ${label} in your wallet…`); const tx = await fn(); say(msgEl, "Waiting for the transaction…"); await tx.wait(); say(msgEl, "Done.", "ok"); }
    catch (e) { say(msgEl, errText(e), "err"); }
    await refreshContracts();
    setTimeout(refreshContracts, 4000); // read again once the RPC has caught up
  }

  $("connect").addEventListener("click", () => connect().catch((e) => say("d-msg", errText(e), "err")));
  $("switch").addEventListener("click", () => switchChain().then(refreshWallet).catch((e) => say("d-msg", errText(e), "err")));
  $("deploy").addEventListener("click", deploy);
  $("load").addEventListener("click", () => {
    const b = $("l-box").value.trim(), m = $("l-mkt").value.trim();
    if (!E.isAddress(b) || (m && !E.isAddress(m))) return;
    save({ chainId, box: E.getAddress(b), mkt: m ? E.getAddress(m) : null, minted: SEED.map((x) => x.serial) });
    refreshWallet();
  });
  $("mint").addEventListener("click", async () => {
    const set = Number($("m-set").value), serial = $("m-serial").value.trim(), cond = Number($("m-cond").value), to = $("m-to").value.trim();
    if (!(set > 0 && set < 2 ** 32)) return say("m-msg", "Enter a valid set number.", "err");
    if (!serial || E.toUtf8Bytes(serial).length > 31) return say("m-msg", "Enter the serial from the sticker (max 31 characters).", "err");
    if (!E.isAddress(to)) return say("m-msg", "Recipient is not a valid address.", "err");
    if (await boxC(provider).serialUsed(E.encodeBytes32String(serial))) return say("m-msg", `Serial ${serial} was already minted.`, "err");
    run("m-msg", `the mint of ${serial} (${CONDITIONS[cond]})`, () => boxC().mint(to, set, E.encodeBytes32String(serial), cond));
  });
  $("b-mint").addEventListener("click", async () => {
    const set = Number($("b-set").value);
    if (!(set > 0 && set < 2 ** 32)) return say("b-msg", "Enter a valid set number.", "err");
    let price;
    try {
      price = await boxC(provider).priceOf(set);
      if (price === 0n) return say("b-msg", `No on-chain price for set ${set}. Publish prices first.`, "err");
      const u = usdgC(), box = st().box;
      if ((await u.balanceOf(me)) < price) return say("b-msg", "Not enough USDG in your wallet.", "err");
      if ((await u.allowance(me, box)) < price) {
        say("b-msg", `Confirm the USDG approval (${E.formatUnits(price, 6)}) in your wallet…`);
        await (await u.approve(box, price)).wait();
      }
    } catch (e) { return say("b-msg", errText(e), "err"); }
    run("b-msg", `the backed mint of set ${set} (${E.formatUnits(price, 6)} USDG)`, () => boxC().mintBacked(set, price));
  });
  $("p-sync").addEventListener("click", () => {
    const sets = Object.keys(PRICES).map(Number), prices = sets.map((n) => E.parseUnits(String(Math.round(PRICES[n] * 100) / 100), 6));
    if (!sets.length) return say("p-msg", "No prices from the API.", "err");
    (async () => {
      const N = 60, total = Math.ceil(sets.length / N);
      for (let i = 0; i < sets.length; i += N) {
        const part = Math.floor(i / N) + 1;
        try {
          say("p-msg", `Confirm batch ${part} of ${total} in your wallet…`);
          const tx = await boxC().setPrices(sets.slice(i, i + N), prices.slice(i, i + N));
          say("p-msg", `Batch ${part} of ${total}: waiting for the transaction…`); await tx.wait();
        } catch (e) { say("p-msg", `Batch ${part} of ${total}: ${errText(e)}`, "err"); return refreshContracts(); }
      }
      say("p-msg", `Done. ${sets.length} prices published.`, "ok"); refreshContracts(); setTimeout(refreshContracts, 4000);
    })();
  });
  $("v-go").addEventListener("click", async () => {
    const id = Number($("v-id").value), serial = $("v-serial").value.trim(), cond = Number($("v-cond").value);
    if (!(id > 0)) return say("v-msg", "Enter the token number.", "err");
    if (!serial || E.toUtf8Bytes(serial).length > 31) return say("v-msg", "Enter the serial from the sticker (max 31 characters).", "err");
    try {
      const b = await boxC(provider).boxOf(id);
      if (Number(b.kind) !== 1) return say("v-msg", `Token #${id} is already a Brickable treasury box.`, "err");
      if ((await boxC(provider).ownerOf(id)) !== me) return say("v-msg", `You don't hold token #${id}. Only your own Backed tokens can be converted.`, "err");
      if (await boxC(provider).serialUsed(E.encodeBytes32String(serial))) return say("v-msg", `Serial ${serial} was already used.`, "err");
    } catch (e) { return say("v-msg", `Token #${id} not found.`, "err"); }
    run("v-msg", `the conversion of #${id} to a Brickable treasury box`, () => boxC().convertToVaulted(id, E.encodeBytes32String(serial), cond));
  });
  // Market value per set, from the price API (BrickEconomy when live, snapshot otherwise)
  let PRICES = {};
  fetch("/api/vault").then((r) => r.json()).then((v) => { PRICES = Object.fromEntries(v.sets.concat(v.catalog || []).filter((x) => x.value > 0).map((x) => [x.number, x.value])); refreshContracts(); }).catch(() => {});
  $("b-set").addEventListener("input", async () => {
    $("b-amt").value = "";
    try { const p = await boxC(provider).priceOf(Number($("b-set").value)); $("b-amt").value = p > 0n ? E.formatUnits(p, 6) : "Not priced"; } catch {}
  });
  $("l-id").addEventListener("input", async () => {
    try { const b = await boxC(provider).boxOf(Number($("l-id").value)); const v = PRICES[String(b.setNumber)]; if (v) $("l-price").value = Math.round(v * 100) / 100; } catch {}
  });
  $("l-go").addEventListener("click", async () => {
    const id = Number($("l-id").value);
    let price; try { price = E.parseUnits($("l-price").value.trim() || "0", 6); } catch { price = 0n; }
    if (!(id > 0)) return say("l-msg", "Enter the token number.", "err");
    if (price <= 0n) return say("l-msg", "Enter a price in USDG.", "err");
    try {
      if ((await boxC(provider).ownerOf(id)) !== me) return say("l-msg", `You don't hold token #${id}.`, "err");
      if (!(await boxC(provider).isApprovedForAll(me, st().mkt))) {
        say("l-msg", "Confirm the market access in your wallet (once)…");
        await (await boxC().setApprovalForAll(st().mkt, true)).wait();
      }
    } catch (e) { return say("l-msg", errText(e), "err"); }
    run("l-msg", `listing #${id} at ${E.formatUnits(price, 6)} USDG`, () => mktC().list(id, price));
  });
  $("l-cancel").addEventListener("click", () => {
    const id = Number($("l-id").value);
    if (!(id > 0)) return say("l-msg", "Enter the token number.", "err");
    run("l-msg", `removing #${id} from sale`, () => mktC().cancel(id));
  });
  $("setfee").addEventListener("click", () => {
    const bps = Math.round(Number($("s-fee").value) * 100), r = $("s-rcpt").value.trim();
    if (!(bps >= 0 && bps <= 500)) return say("s-msg", "Fee must be between 0% and 5%.", "err");
    if (!E.isAddress(r)) return say("s-msg", "Recipient is not a valid address.", "err");
    run("s-msg", `a ${bps / 100}% fee`, () => mktC().setFee(bps, r));
  });
  $("esc-go").addEventListener("click", () => {
    if (!ESCROWED.length) return say("s-msg", "No box has USDG in escrow.", "err");
    run("s-msg", `collecting the escrow of ${ESCROWED.length} box${ESCROWED.length > 1 ? "es" : ""}`, () => boxC().releaseEscrow(ESCROWED.slice()));
  });
  $("redeem-sw").addEventListener("click", async () => {
    const open = await boxC(provider).redeemOpen();
    run("s-msg", open ? "closing box deliveries" : "opening box deliveries", () => boxC().setRedeemOpen(!open));
  });
  $("pause").addEventListener("click", async () => {
    const paused = await mktC(provider).paused();
    run("s-msg", paused ? "resuming trading" : "pausing trading", () => (paused ? mktC().unpause() : mktC().pause()));
  });

  /* ---------- Gift cards: wallet-signed admin session, codes sent once and stored encrypted ---------- */
  const STORES = { "amazon-us": "Amazon.com", "amazon-fr": "Amazon.fr", "amazon-de": "Amazon.de", "amazon-uk": "Amazon.co.uk" };
  const api = async (p, body) => {
    const r = await fetch(p, body === undefined ? { credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error({ admin_only: "Sign in as admin first.", not_admin: "This wallet is not the admin wallet.", expired: "Sign-in expired, try again.", admin_not_configured: "Gift cards are not configured on the server yet." }[d.error] || d.error || `HTTP ${r.status}`);
    return d;
  };
  const paintStock = (rows) => {
    $("gc-stock").innerHTML = rows.length ? rows.map((r) => `<tr><td>${esc(STORES[r.region] || r.region)}</td><td>$${esc(r.amount)}</td><td><b>${esc(r.available)}</b></td><td>${esc(r.used)}</td></tr>`).join("") : `<tr><td colspan="4">No codes yet</td></tr>`;
  };
  const gcOpen = (stockRows) => { $("gc-form").classList.remove("ad-hide"); $("gc-login").textContent = "Signed in"; $("gc-login").disabled = true; paintStock(stockRows); };
  api("/api/admin/cards").then((d) => { gcOpen(d.stock); $("gc-who").textContent = "Admin session active."; }).catch(() => {});
  $("gc-login").addEventListener("click", async () => {
    try {
      say("gc-msg", "");
      const { message } = await api("/api/admin/nonce", {});
      $("gc-who").textContent = "Sign the message in your wallet…";
      const signature = await signer.signMessage(message);
      await api("/api/admin/login", { message, signature });
      const d = await api("/api/admin/cards");
      $("gc-who").textContent = `Signed in as ${short(me)} for 12 hours.`;
      gcOpen(d.stock);
    } catch (e) { $("gc-who").textContent = errText(e); }
  });
  const countCodes = () => { const n = $("gc-codes").value.split(/[\r\n,;]+/).map((x) => x.trim()).filter(Boolean).length; $("gc-count").textContent = n ? `${n} code${n > 1 ? "s" : ""} · $${n * Number($("gc-amt").value)} total` : ""; };
  $("gc-codes").addEventListener("input", countCodes);
  $("gc-amt").addEventListener("change", countCodes);
  $("gc-add").addEventListener("click", async () => {
    const codes = $("gc-codes").value;
    if (!codes.trim()) return say("gc-msg", "Paste at least one code.", "err");
    try {
      const d = await api("/api/admin/cards", { amount: Number($("gc-amt").value), region: $("gc-region").value, codes });
      $("gc-codes").value = ""; countCodes(); paintStock(d.stock);
      say("gc-msg", `${d.added} added${d.duplicates ? `, ${d.duplicates} already in stock` : ""}${d.invalid ? `, ${d.invalid} not valid` : ""}.`, d.added ? "ok" : "err");
    } catch (e) { say("gc-msg", errText(e), "err"); }
  });

  if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", () => location.reload());
    window.ethereum.on?.("chainChanged", () => location.reload());
  }

  steps(-1);
  fetch("/admin/contracts.json?v=4").then((r) => r.json()).then((j) => { C = j; refreshContracts(); })
    .catch(() => say("d-msg", "Could not load contract code.", "err"));
})();
