#!/usr/bin/env bash
# Deploys BrickBox + BrickMarket on Robinhood Chain mainnet, mints the 9 vault boxes, verifies on Blockscout.
# Needs the keystore "brickable-deployer" (cast wallet new ~/.foundry/keystores brickable-deployer) funded with ~0.001 ETH.
# Optional: TREASURY=0x... to receive the 2% fees on another wallet.
set -euo pipefail
cd "$(dirname "$0")"
RPC=https://rpc.mainnet.chain.robinhood.com
VERIFY=(--verify --verifier blockscout --verifier-url https://robinhoodchain.blockscout.com/api/)
ME=$(cast wallet address --account brickable-deployer)
echo "Deployer: $ME  balance: $(cast balance "$ME" --rpc-url $RPC --ether) ETH  chain: $(cast chain-id --rpc-url $RPC)"
read -r -p "Deploy to Robinhood Chain MAINNET? Type yes: " ok; [ "$ok" = "yes" ] || exit 1

out=$(forge script script/Deploy.s.sol --rpc-url $RPC --account brickable-deployer --sender "$ME" --broadcast "${VERIFY[@]}" 2>&1 | tee /dev/stderr)
BOX=$(echo "$out" | grep -E "^ +BrickBox +0x" | awk '{print $2}')
MKT=$(echo "$out" | grep -E "^ +BrickMarket +0x" | awk '{print $2}')
[ -n "$BOX" ] && [ -n "$MKT" ] || { echo "Could not read deployed addresses"; exit 1; }

BOX=$BOX forge script script/SeedVault.s.sol --rpc-url $RPC --account brickable-deployer --sender "$ME" --broadcast
echo
echo "BOX_ADDRESS=$BOX"
echo "MARKET_ADDRESS=$MKT"
echo "Boxes minted: $(cast call "$BOX" 'totalSupply()(uint256)' --rpc-url $RPC)"
printf 'BOX_ADDRESS=%s\nMARKET_ADDRESS=%s\n' "$BOX" "$MKT" > deployed-mainnet.env
