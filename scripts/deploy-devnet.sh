#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

URL="${RPC_URL:-https://api.devnet.solana.com}"
KEYPAIR="${ADMIN_KEYPAIR:-$HOME/.config/solana/id.json}"
ANCHOR="${ANCHOR:-$HOME/.avm/bin/anchor-1.2.2}"
OPERATOR_SOL="${OPERATOR_SOL:-2}"

"$ANCHOR" build --arch v3

SO_BYTES="$(wc -c < target/deploy/vault.so | tr -d ' ')"
RENT="$(solana rent $((SO_BYTES + 45)) --url "$URL" | awk '/Rent-exempt minimum/ {print $3}')"
NEED="${NEED_SOL:-$(awk "BEGIN{print $RENT + $OPERATOR_SOL + 0.2}")}"
BAL="$(solana balance --url "$URL" --keypair "$KEYPAIR" | awk '{print $1}')"
echo "deployer $(solana-keygen pubkey "$KEYPAIR") has $BAL SOL on devnet; program-data rent $RENT SOL, need ~$NEED SOL"
if awk "BEGIN{exit !($BAL < $NEED)}"; then
  echo "need at least $NEED SOL: fund it at https://faucet.solana.com and re-run"; exit 1
fi

solana program deploy target/deploy/vault.so --skip-feature-verify \
  --program-id target/deploy/vault-keypair.json \
  --upgrade-authority "$KEYPAIR" --keypair "$KEYPAIR" --url "$URL"

pnpm --silent --filter @solpred/scripts keys
CLUSTER=devnet RPC_URL="$URL" pnpm --silent --filter @solpred/scripts bootstrap --seed 200000 --operator-sol "$OPERATOR_SOL"
CLUSTER=devnet RPC_URL="$URL" pnpm --silent --filter @solpred/scripts list-markets auto

cat <<EOF

Deployed. Run the services against devnet with CLUSTER=devnet (and a private RPC_URL if you have one):
  CLUSTER=devnet pnpm price & CLUSTER=devnet pnpm liquidator & CLUSTER=devnet pnpm relayer & CLUSTER=devnet pnpm indexer &
  CLUSTER=devnet pnpm --filter @solpred/scripts list-markets auto --watch 300 &   # keeps new markets listed
  (app/.env.local: NEXT_PUBLIC_SOLANA_CHAIN=solana:devnet, NEXT_PUBLIC_EXPLORER_CLUSTER=devnet)
EOF
