#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

ANCHOR="${ANCHOR:-$HOME/.avm/bin/anchor-1.2.2}"
ADMIN_KEYPAIR="${ADMIN_KEYPAIR:-$HOME/.config/solana/id.json}"
PROGRAM_ID="$(solana-keygen pubkey target/deploy/vault-keypair.json)"
ADMIN="$(solana-keygen pubkey "$ADMIN_KEYPAIR")"

mkdir -p logs .anchor data
[ -f .env ] || cp .env.example .env
[ -f app/.env.local ] || cat > app/.env.local <<'EOF'
NEXT_PUBLIC_PRICE_SERVICE_URL=http://127.0.0.1:8787
NEXT_PUBLIC_INDEXER_URL=http://127.0.0.1:8788
NEXT_PUBLIC_SOLANA_CHAIN=solana:localnet
NEXT_PUBLIC_EXPLORER_CLUSTER=localnet
EOF
[ -f target/deploy/vault.so ] || "$ANCHOR" build --arch v3
pnpm --silent --filter @solpred/scripts keys

PIDS=()
cleanup() { echo; echo "stopping..."; kill "${PIDS[@]}" 2>/dev/null || true; wait 2>/dev/null || true; }
trap cleanup EXIT INT TERM

VALIDATOR_VERSION="$(solana-test-validator --version | awk '{print $2}')"
if [ "${VALIDATOR_VERSION%%.*}" -lt 4 ] 2>/dev/null; then
  echo "solana-test-validator $VALIDATOR_VERSION cannot run the vault, which is built for SBPF v3."
  echo "Install Agave 4.x (tested with 4.4.2) and put its bin directory first on PATH."
  exit 1
fi

echo "starting validator (program $PROGRAM_ID, Agave $VALIDATOR_VERSION)"
solana-test-validator --reset --quiet --ledger .anchor/test-ledger --mint "$ADMIN" \
  --upgradeable-program "$PROGRAM_ID" target/deploy/vault.so "$ADMIN_KEYPAIR" \
  --rpc-port 8899 > logs/validator.log 2>&1 &
PIDS+=($!)
until curl -s -X POST -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' http://127.0.0.1:8899 | grep -q '"ok"'; do sleep 1; done

rm -rf data/test-markets.json data/manual-markets.json data/price-history data/indexer-localnet.sqlite*

CLUSTER=localnet pnpm --silent --filter @solpred/scripts bootstrap
CLUSTER=localnet pnpm --silent --filter @solpred/scripts list-markets auto

start() {
  CLUSTER=localnet pnpm --silent --filter "$2" start > "logs/$1.log" 2>&1 &
  PIDS+=($!)
  echo "started $1 (logs/$1.log)"
}
start price @solpred/price
until curl -s http://127.0.0.1:8787/health | grep -q '"ok":true'; do sleep 1; done
start liquidator @solpred/liquidator
start relayer @solpred/relayer
start indexer @solpred/indexer
CLUSTER=localnet pnpm --silent --filter @solpred/scripts list-markets auto --watch 300 > logs/market-sync.log 2>&1 &
PIDS+=($!)
echo "started market-sync (logs/market-sync.log)"

echo
echo "web app: http://127.0.0.1:3000  (price API :8787, indexer :8788, RPC :8899)"
echo "real-data e2e: pnpm e2e   (add --wait-resolution to follow a market to Kalshi's result)"
pnpm --silent --filter @solpred/app dev
