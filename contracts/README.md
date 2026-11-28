# Brickable contracts

Target: Robinhood Chain (Ethereum L2), settled in USDG (6 decimals).

| Contract | Role |
|---|---|
| `BrickBox` | ERC-721, two kinds. **Vaulted** (Brickable only): a real sealed box in the vault, serial sticker + photo; `redeem` burns it and the box ships. When Brickable sells one, the full price is held in escrow in the contract: the holder can `refund` it (token back to Brickable, USDG back to the holder) until deliveries open and for 7 days after. **Backed** (anyone): `mintBacked` locks the set's on-chain price in USDG (prices published by Brickable from the API with `setPrices`); `cashOut` burns it and returns exactly that USDG; it can also be sold on the market at any price. `convertToVaulted` only for Backed tokens Brickable holds itself. |
| `BrickMarket` | Fixed-price market in USDG. Non-custodial: the token stays in the seller's wallet until sold. 2% fee to the treasury, hard cap 5%. Buyer passes `maxPrice` against last-second repricing. Listings die if the box moves, even if it comes back. Owner can pause. |
| `MockUSDG` | Test-only USDG. The deploy script refuses it outside local or testnet. |

## Commands

```bash
forge install OpenZeppelin/openzeppelin-contracts@v5.1.0 foundry-rs/forge-std   # dependencies, not committed
forge test                      # 49 tests, incl. fuzzing of the fee math
anvil                           # local chain
forge script script/Deploy.s.sol --rpc-url <rpc> --account <keystore> --broadcast
BOX=<BrickBox address> forge script script/SeedVault.s.sol --rpc-url <rpc> --account <vault keystore> --broadcast
```

Deploy env: `ADMIN`, `VAULT`, `TREASURY` (default: deployer), `USDG` (real address), `TESTNET=true` to allow the mock, `BASE_URI`.

Keys: use `cast wallet import` keystores. Never put a private key in a file or in chat.

## Before mainnet
- Replace the placeholder serials in `SeedVault` with the real sticker serials.
- `ADMIN` and `VAULT` on a multisig, not a single key.
- External audit.
