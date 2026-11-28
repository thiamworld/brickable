// On-chain layer: reads BrickBox / BrickMarket on Robinhood Chain, sends transactions through the user's wallet.
// Only active when the server returns contract addresses from /api/chain; otherwise the site stays in demo mode.
import { ethers as E } from "/vendor/ethers-6.13.4/ethers.min.js"; // self-hosted copy of the npm package

const BOX_ABI = [
  "function nextId() view returns (uint256)",
  "function boxOf(uint256) view returns (tuple(uint32 setNumber, uint8 condition, uint40 vaultedAt, uint8 kind, uint96 collateral, bytes32 serial))",
  "function ownerOf(uint256) view returns (address)",
  "function priceOf(uint32) view returns (uint96)",
  "function mintBacked(uint32 setNumber, uint256 maxPrice) returns (uint256)",
  "function cashOut(uint256 id)",
  "function refund(uint256 id)",
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  "function setApprovalForAll(address operator, bool approved)",
];
const MKT_ABI = [
  "function activeListing(uint256 id) view returns (address seller, uint256 price)",
  "function list(uint256 id, uint96 price)",
  "function cancel(uint256 id)",
  "function buy(uint256 id, uint256 maxPrice)",
];
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address, address) view returns (uint256)",
  "function approve(address, uint256) returns (bool)",
];

export let CFG = null;
let rp = null, box = null, mkt = null;
export const state = { tokens: [], prices: {}, usdg: 0n, loaded: false };
export const toUsd = (v) => Number(E.formatUnits(v, 6));

export async function init() {
  try { CFG = await (await fetch("/api/chain")).json(); } catch { CFG = { live: false }; }
  if (!CFG.live) return null;
  rp = new E.JsonRpcProvider(CFG.rpc, CFG.chainId, { staticNetwork: true, batchMaxCount: 50 });
  box = new E.Contract(CFG.box, BOX_ABI, rp);
  mkt = new E.Contract(CFG.market, MKT_ABI, rp);
  return CFG;
}

/** Read every live token, its holder and listing, plus mint prices for the given set numbers. */
export async function load(setNumbers, me) {
  const next = Number(await box.nextId()), ids = Array.from({ length: Math.max(0, next - 1) }, (_, i) => i + 1);
  const rows = await Promise.all(ids.map(async (id) => {
    try {
      const [b, owner, l] = await Promise.all([box.boxOf(id), box.ownerOf(id), mkt.activeListing(id)]);
      return { id, set: String(b.setNumber), vaulted: Number(b.kind) === 0, collateral: b.collateral, serial: E.decodeBytes32String(b.serial || E.ZeroHash),
        owner, listed: l.seller !== E.ZeroAddress ? l.price : null };
    } catch { return null; } // burned
  }));
  state.tokens = rows.filter(Boolean);
  const ps = await Promise.all(setNumbers.map((n) => box.priceOf(Number(n)).catch(() => 0n)));
  state.prices = Object.fromEntries(setNumbers.map((n, i) => [String(n), ps[i]]));
  state.usdg = me ? await new E.Contract(CFG.usdg, ERC20_ABI, rp).balanceOf(me).catch(() => 0n) : 0n;
  state.loaded = true;
  return state;
}

/* ---------- wallet ---------- */
export async function connect() {
  if (!window.ethereum) throw new Error("No browser wallet found. Install MetaMask or Rabby.");
  const [a] = await window.ethereum.request({ method: "eth_requestAccounts" });
  return E.getAddress(a);
}
export async function currentAccount() {
  if (!window.ethereum) return null;
  try { const [a] = await window.ethereum.request({ method: "eth_accounts" }); return a ? E.getAddress(a) : null; } catch { return null; }
}
async function signer() {
  const hex = "0x" + CFG.chainId.toString(16);
  const cur = await window.ethereum.request({ method: "eth_chainId" });
  if (Number(cur) !== CFG.chainId) {
    try { await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
    catch (e) {
      if (e.code !== 4902 && e?.data?.originalError?.code !== 4902) throw e;
      await window.ethereum.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex, chainName: CFG.name, rpcUrls: [CFG.rpc], blockExplorerUrls: [CFG.explorer], nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } }] });
    }
  }
  return new E.BrowserProvider(window.ethereum, "any").getSigner();
}
export const errText = (e) => {
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001) return "Cancelled in your wallet.";
  return e?.shortMessage || e?.info?.error?.message || e?.reason || e?.message || String(e);
};

/* ---------- actions (each reports progress through `say`) ---------- */
async function ensureUsdg(s, spender, amount, say) {
  // Reads go through the plain RPC (fresh state); only the approval goes through the wallet.
  const r = new E.Contract(CFG.usdg, ERC20_ABI, rp), me = await s.getAddress();
  if ((await r.balanceOf(me, { blockTag: "latest" })) < amount) throw new Error(`Not enough USDG: you need ${toUsd(amount).toLocaleString("en-US")} USDG.`);
  if ((await r.allowance(me, spender, { blockTag: "latest" })) < amount) {
    say("Approve USDG in your wallet…");
    const rc = await (await new E.Contract(CFG.usdg, ERC20_ABI, s).approve(spender, amount)).wait();
    for (let i = 0; i < 10 && (await r.allowance(me, spender, { blockTag: rc.blockNumber })) < amount; i++) await new Promise((ok) => setTimeout(ok, 800));
  }
}
async function send(say, label, txp) {
  say(`Confirm ${label} in your wallet…`);
  const tx = await txp;
  say("Waiting for confirmation…");
  await tx.wait();
}

export async function buy(id, price, say) {
  const s = await signer();
  await ensureUsdg(s, CFG.market, price, say);
  await send(say, "the purchase", mkt.connect(s).buy(id, price));
}
export async function mintBacked(set, say) {
  const s = await signer(), price = await box.priceOf(Number(set));
  if (price === 0n) throw new Error("This set can't be minted right now.");
  await ensureUsdg(s, CFG.box, price, say);
  await send(say, "the mint", box.connect(s).mintBacked(Number(set), price));
}
export async function list(id, usd, say) {
  const s = await signer(), me = await s.getAddress(), price = E.parseUnits(String(usd), 6);
  if (price <= 0n) throw new Error("Enter a price.");
  if (!(await box.isApprovedForAll(me, CFG.market))) {
    say("Allow the marketplace in your wallet (once)…");
    await (await box.connect(s).setApprovalForAll(CFG.market, true)).wait();
  }
  await send(say, "the listing", mkt.connect(s).list(id, price));
}
export async function cancel(id, say) { const s = await signer(); await send(say, "removing the listing", mkt.connect(s).cancel(id)); }
export async function refund(id, say) { const s = await signer(); await send(say, "the refund", box.connect(s).refund(id)); }
export async function cashOut(id, say) { const s = await signer(); await send(say, "the burn", box.connect(s).cashOut(id)); }
export const explorerTx = (a) => `${CFG.explorer}/address/${a}`;
