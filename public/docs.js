// Brickable docs: one page per chapter, rendered into #docs (routes: #docs/<chapter-id>).
const note = (t) => `<div class="callout"><b>Note</b><p>${t}</p></div>`;
const tip = (t) => `<div class="callout tip-c"><b>Good to know</b><p>${t}</p></div>`;
const table = (rows) => `<table class="docs-table"><tbody>${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</tbody></table>`;
const steps = (items) => `<ol class="docs-steps">${items.map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join("")}</ol>`;
const cards = (items) => `<div class="docs-cards">${items.map(([t, d]) => `<div><b>${t}</b><p>${d}</p></div>`).join("")}</div>`;

const flow = `<div class="flow">
  <div class="fl-node user"><b>Collectors</b><span>Buy, sell, mint backed items</span></div>
  <div class="fl-arrow">⇄</div>
  <div class="fl-node pool"><b>Brickable marketplace</b><span>Listings settled in USDG</span></div>
  <div class="fl-arrow">→</div>
  <div class="fl-node lp"><b>2% fee</b><span>Brickable treasury</span></div>
  <div class="fl-sub">
    <div class="fl-node hedge"><b>Brickable treasury</b><span>Real sealed boxes held by Brickable</span></div>
    <div class="fl-node oracle"><b>Prices</b><span>Mint prices from BrickEconomy</span></div>
    <div class="fl-node phys"><b>Brick Gacha</b><span>Packs that pay USDG or a funded LEGO set</span></div>
  </div>
</div>`;

export const CHAPTERS = [
  {
    id: "introduction", group: "Getting started", title: "Introduction", lead: "The RWA marketplace for LEGO.",
    body: `
      <p>Sealed LEGO sets are a quiet asset. Prices move slowly, then step up when a set retires. Most of that value sits on shelves: hard to buy, hard to sell, hard to price.</p>
      <p><b>Brickable</b> puts sealed sets on-chain. Every item is a token on Robinhood Chain, bought and sold in USDG. There are two kinds of items, and the difference always shows.</p>
      ${cards([
        ["Brickable treasury boxes", "A real sealed box held by Brickable. One token, one box, with a serial and a photo. Bought from Brickable, it is refundable in full until deliveries open."],
        ["Backed items", "Anyone can mint one by locking the set's price in USDG. Burn it anytime to get exactly that USDG back, or sell it at your price."],
        ["Marketplace", "List any item at your price. Buyers pay in USDG and the token moves instantly. 2% fee per sale."],
        ["Brick Gacha", "Packs that pay USDG. The rare pull is a LEGO set funded on Brickable. Coming after legal review."],
      ])}
      ${tip("Only Brickable treasury boxes carry the black “Brickable treasury” tag. Backed items have no tag.")}
    `,
  },
  {
    id: "how-it-works", group: "Getting started", title: "How it works", lead: "Two kinds of items, one marketplace.",
    body: `
      ${flow}
      ${steps([
        ["Brickable adds real boxes to its treasury", "Each sealed box gets a serial sticker and a photo, then a Brickable treasury token is minted for it."],
        ["Anyone mints backed items", "Pick a set, lock its current price in USDG, and the backed item is yours."],
        ["Everyone trades", "List an item at your price, or buy the lowest ask. Settled in USDG on Robinhood Chain."],
        ["Exit anytime", "Burn a backed item to get your USDG back. Return a Brickable treasury box for a full refund while deliveries are closed, or resell it."],
      ])}
    `,
  },
  {
    id: "vaulted", group: "Marketplace", title: "Brickable treasury boxes", lead: "One token, one real sealed box.",
    body: `
      <p>A Brickable treasury box is a token tied to one specific sealed set held by Brickable. Only Brickable can mint them, and only once the box is physically in the Brickable treasury.</p>
      ${table([["Backed by", "One physical sealed box"], ["Proof", "Serial sticker and photo, published on the token"], ["Minted by", "Brickable only"], ["Priced by", "Sellers' listings"], ["Refund", "In full, in USDG, until deliveries open and 7 days after"], ["Delivery", "Shipped to you once deliveries open"]])}
      <h3>Escrow and refund</h3>
      <p>When Brickable sells a real box, the buyer's USDG does not go to Brickable. The full price stays in escrow in the contract, with no fee. As long as box deliveries are closed, and for 7 days after they open, the holder can return the token and take that USDG back. The token then goes back to Brickable, because the real box never left.</p>
      <p>The refund right follows the token: if you resell the box on the marketplace, the buyer can use it, for the amount held in escrow. Brickable can only collect the escrow once deliveries have been open for 7 days, or when the box is shipped.</p>
      ${note("A serial can only be used once, on-chain. The same box can never get two tokens.")}
    `,
  },
  {
    id: "backed", group: "Marketplace", title: "Backed items", lead: "A set on-chain right now, covered by USDG.",
    body: `
      <p>A backed item is minted by any collector. You lock the set's current price in USDG in the contract, and the item is yours. There is no box behind it: the USDG you locked is what backs it.</p>
      ${table([["Backed by", "The USDG locked at mint, held by the contract"], ["Mint price", "Set price published by Brickable from BrickEconomy"], ["Burn", "Get exactly the USDG locked for that item, anytime"], ["Trade", "List it at any price on the marketplace"], ["Tag", "None"]])}
      ${note("Burning returns the USDG locked at mint, not today's price. To profit from a price move, sell the item on the marketplace instead.")}
    `,
  },
  {
    id: "order-book", group: "Marketplace", title: "Buying & selling", lead: "Set your price, or take the best one.",
    body: `
      <p>Every item, Brickable treasury or backed, trades the same way.</p>
      ${cards([
        ["Buy now", "Pay the lowest ask in USDG. The token moves to your wallet in the same transaction."],
        ["List for sale", "Set your price. The item stays in your wallet until someone buys it."],
        ["Unlist", "Remove your listing anytime. A listing also ends by itself if the item leaves your wallet."],
      ])}
      ${table([["Settlement", "USDG on Robinhood Chain"], ["Fee", "2% per sale, paid by the seller"], ["Custody", "Non-custodial: items never leave your wallet until sold"]])}
    `,
  },
  {
    id: "vault", group: "Protocol", title: "Treasury & custody", lead: "Where the boxes live.",
    body: `
      ${steps([
        ["Buy", "Brickable buys sealed sets from retailers, with invoices."],
        ["Tag & photograph", "Each box gets a serial sticker and a photo."],
        ["Mint", "One Brickable treasury token is minted per box. The inventory is public on-chain, box by box."],
      ])}
      ${note("Brickable does not accept boxes from collectors yet. We are setting up a structure in Switzerland to receive collectors' sets and tokenize them. Until then, collectors who want a set on-chain mint a backed item.")}
    `,
  },
  {
    id: "physical", group: "Protocol", title: "Redeem a box", lead: "From a token back to a real box on your shelf.",
    body: `
      ${steps([
        ["Request", "Choose a Brickable treasury box you hold and request delivery."],
        ["Burn", "The token is burned and the box leaves the Brickable treasury."],
        ["Ship", "The box is shipped to you. Shipping is paid by the requester."],
      ])}
      ${note("Deliveries are closed in the contract until shipping is ready, so a box can't be burned by mistake. While they are closed, a box bought from Brickable can be returned for a full USDG refund. Your address is never written on-chain.")}
    `,
  },
  {
    id: "pricing", group: "Protocol", title: "Prices", lead: "Where every number comes from.",
    body: `
      ${cards([
        ["Market prices", "Sellers set their own prices. The lowest ask is the price to buy now."],
        ["Mint prices", "Brickable publishes each set's price on-chain from BrickEconomy data for new, sealed sets."],
        ["No surprise", "You approve the exact mint price in your wallet. If the price changes before your transaction lands, it is refused."],
      ])}
    `,
  },
  {
    id: "contracts", group: "Protocol", title: "Smart contracts", lead: "What runs on-chain.",
    body: `
      ${table([["Network", "Robinhood Chain (chain ID 4663)"], ["Currency", "USDG, 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"], ["BrickBox", "The items: Brickable treasury boxes and backed items (ERC-721)"], ["BrickMarket", "Listings and purchases in USDG"], ["Addresses", "Published here at launch"]])}
      ${cards([
        ["What Brickable can do", "Mint Brickable treasury boxes, publish mint prices, set the fee (capped at 5% in the code), pause trading, open or close box deliveries, collect the escrow of sold boxes 7 days after deliveries open."],
        ["What Brickable cannot do", "Move your items, touch the USDG locked in your backed items, or turn your backed item into a Brickable treasury box."],
      ])}
    `,
  },
  {
    id: "gacha", group: "Brick Gacha", title: "Brick Gacha", lead: "Open a pack. Win USDG or a LEGO set.",
    body: `
      <p>Three packs: <b>Starter</b> ($10), <b>Collector</b> ($50) and <b>Grail</b> ($100). Packs are paid in USDG and every pack pays something back: USDG most of the time, and a LEGO set for the rare pull. Odds are published.</p>
      ${table([["Common, 79%", "USDG, 40% to 90% of the pack price"], ["Uncommon, 20%", "USDG, 120% to 200% of the pack price"], ["Rare, 1%", "A LEGO set funded on Brickable, worth up to 5× the pack price"]])}
      <p>The rare prize is a backed item: a token of that LEGO set with its full value locked in USDG, funded by Brickable. The winner can keep it, list it on the marketplace, or burn it to cash out the USDG. There are no gift cards and nothing to redeem outside Brickable.</p>
      ${note("Paid draws with prizes are regulated as gambling or lotteries in many countries. The gacha stays a demo until legal review is done, and access may be restricted.")}
    `,
  },
  {
    id: "flywheel", group: "Brick Gacha", title: "Fees", lead: "Every sale funds the Brickable treasury.",
    body: `
      <p>The marketplace takes 2% on every sale, paid to the Brickable treasury. Minting and burning backed items is free, apart from network gas.</p>
      <div class="fee-bars">
        <div style="--w:60%;--c:#303030"><span>Sealed sets for the Brickable treasury</span><b>60%</b></div>
        <div style="--w:25%;--c:#d0211c"><span>Gacha prize pool (USDG and funded sets)</span><b>25%</b></div>
        <div style="--w:10%;--c:#a0a5a9"><span>Storage & audit</span><b>10%</b></div>
        <div style="--w:5%;--c:#dcdad3"><span>Operations</span><b>5%</b></div>
      </div>
      ${note("How the treasury is spent is a plan for launch.")}
    `,
  },
  {
    id: "token", group: "Token", title: "$LEGO token", lead: "Liquidity for Exotic Goods On-chain.",
    body: `
      <div class="acro-big"><span><b>L</b>iquidity</span><span>for <b>E</b>xotic</span><span><b>G</b>oods</span><span><b>O</b>n-chain</span></div>
      <p><b>$LEGO</b> is the community token. Holders vote on which sets the Brickable treasury buys next and get discounts on gacha packs.</p>
      ${table([["Supply", "1,000,000,000"], ["Buy / sell tax", "0% / 0%"], ["Liquidity", "Burned"], ["Contract", "Coming soon"]])}
    `,
  },
  {
    id: "roadmap", group: "Token", title: "Roadmap", lead: "From a founder treasury to an open market.",
    body: `
      <ol class="roadmap">
        <li><b>Phase 1</b><span>Marketplace live on Robinhood Chain. First Brickable treasury boxes (Iron Man Mark 3). Backed items open to everyone.</span></li>
        <li><b>Phase 2</b><span>More Brickable treasury boxes with serials and photos. Delivery requests in the app.</span></li>
        <li><b>Phase 3</b><span>A Swiss vault. We are building the structure to receive collectors' sets at a secure location in Switzerland and tokenize them. The goal: a platform fully backed by real assets in our safe. It is a long road, with a lot of paperwork and legal work, and we are on it.</span></li>
        <li><b>Phase 4</b><span>Brick Gacha with real prizes in USDG and funded LEGO sets, after legal review. Holder votes on treasury purchases.</span></li>
        <li><b>Phase 5</b><span>Become a leading player in LEGO tokenization, then open to more construction toys and collectibles.</span></li>
      </ol>
    `,
  },
  {
    id: "risks", group: "Legal", title: "Risks & disclaimer", lead: "Please read before you buy or mint.",
    body: `
      ${cards([
        ["Custody risk", "Brickable treasury boxes depend on Brickable's storage and honesty. Every box is public on-chain with its serial and photo."],
        ["Smart contract risk", "The contracts are not audited yet, and one Brickable wallet holds the admin rights. Bugs or a lost key could cause losses."],
        ["Price risk", "Burning a backed item returns the USDG locked at mint, not the set's current price. Listings can sell below what you paid."],
        ["Regulatory risk", "Tokenized assets and paid draws are regulated in most countries. Access may be restricted."],
      ])}
      <p>Brickable is an independent project. It is not affiliated with, endorsed or sponsored by The LEGO Group or Robinhood. Nothing on this site is financial advice.</p>
    `,
  },
];

export function renderDocs(root, id) {
  const i = Math.max(0, CHAPTERS.findIndex((c) => c.id === id));
  const c = CHAPTERS[i], prev = CHAPTERS[i - 1], next = CHAPTERS[i + 1];
  const groups = [...new Set(CHAPTERS.map((x) => x.group))];
  root.querySelector(".docs-nav").innerHTML = `<p class="docs-nav-title">Documentation</p>` + groups.map((g) => `
    <div class="docs-group"><p>${g}</p>${CHAPTERS.map((x, n) => x.group === g ? `<a href="#docs/${x.id}" class="${x.id === c.id ? "on" : ""}"><span>${String(n + 1).padStart(2, "0")}</span>${x.title}</a>` : "").join("")}</div>`).join("");
  root.querySelector(".docs-body").innerHTML = `
    <div class="docs-hero">
      <span class="docs-num">${String(i + 1).padStart(2, "0")}</span>
      <div><p class="docs-group-label">${c.group}</p><h2>${c.title}</h2><p class="docs-lead">${c.lead}</p></div>
    </div>
    ${c.body}
    <nav class="docs-pager">
      ${prev ? `<a href="#docs/${prev.id}" class="prev"><span>Previous</span><b>${prev.title}</b></a>` : "<span></span>"}
      ${next ? `<a href="#docs/${next.id}" class="next"><span>Next</span><b>${next.title}</b></a>` : "<span></span>"}
    </nav>`;
}
