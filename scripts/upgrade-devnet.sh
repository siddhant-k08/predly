#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

URL="${RPC_URL:-https://api.devnet.solana.com}"
KEYPAIR="${ADMIN_KEYPAIR:-$HOME/.config/solana/id.json}"
ANCHOR="${ANCHOR:-$HOME/.avm/bin/anchor-1.2.2}"

if [ "$ANCHOR" != "true" ]; then "$ANCHOR" build --arch v3; fi

SO_BYTES="$(wc -c < target/deploy/vault.so | tr -d ' ')"
RENT="$(solana rent "$SO_BYTES" --url "$URL" | awk '/Rent-exempt minimum/ {print $3}')"
NEED="$(awk "BEGIN{print $RENT + 0.7}")"
BAL="$(solana balance --url "$URL" --keypair "$KEYPAIR" | awk '{print $1}')"
echo "deployer $(solana-keygen pubkey "$KEYPAIR") has $BAL SOL; the upgrade buffer holds $RENT SOL until the upgrade lands; need ~$NEED SOL"
if awk "BEGIN{exit !($BAL < $NEED)}"; then
  echo "need at least $NEED SOL: fund it at https://faucet.solana.com and re-run"; exit 1
fi

solana program deploy target/deploy/vault.so --skip-feature-verify \
  --program-id target/deploy/vault-keypair.json \
  --upgrade-authority "$KEYPAIR" --keypair "$KEYPAIR" --url "$URL"

CLUSTER=devnet RPC_URL="$URL" ADMIN_KEYPAIR="$KEYPAIR" pnpm --silent --filter @solpred/scripts upgrade-config

cat <<MSG

Upgraded. Instructions on accounts in the old layout failed until they were resized; the config, pool and positions are current now.
Next: redeploy the backend (KEY_NAME=solpred LOW_BALANCE_SOL=0.6 pnpm deploy:aws from a clean export)
so the price service sees the current config and turns on LP share-price quotes and partial closes.
MSG
