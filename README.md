<p align="center"><a href="https://www.brickable.fun"><img src="brand/readme-banner.jpg" alt="Brickable" width="100%" /></a></p>

# Brickable

A marketplace for sealed LEGO sets on Robinhood Chain, settled in USDG.

- `server.js`: Node server with no dependencies. Serves `public/`, the access gate, prices and token metadata.
- `public/`: the site (vanilla ES modules). `public/admin.html` deploys and runs the contracts from a connected wallet.
- `contracts/`: Foundry project with `BrickBox` (ERC-721) and `BrickMarket`. See `contracts/README.md`.
- `data/`: the treasury list, the reference catalogue and the popularity snapshot.
- `tools/`: maintenance scripts.

## Run locally

```bash
GATE_PASSWORD=choose-one PORT=3000 node server.js
```

## Configuration

All secrets are environment variables and are never committed: `GATE_PASSWORD`, `BRICKECONOMY_API_KEY`, `BRICKSET_API_KEY`, `ADMIN_ADDRESS`, `CARDS_KEY`. Once the contracts are deployed: `BOX_ADDRESS`, `MARKET_ADDRESS`.

Not affiliated with The LEGO Group. Product names, images and logos belong to their owners. The contracts have not been audited by a third party.
