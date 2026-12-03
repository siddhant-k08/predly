#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

STACK="${STACK:-solpred-backend}"
REGION="${AWS_REGION:-us-east-1}"
KEY_NAME="${KEY_NAME:?set KEY_NAME to the name of an EC2 key pair in $REGION}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/$KEY_NAME.pem}"
REMOTE=/opt/solpred
KEYS=(keys/operator.json keys/sponsor.json keys/price-signer.json)

for k in "${KEYS[@]}"; do
  [ -f "$k" ] || { echo "missing $k: run pnpm deploy:devnet first (it creates the service keys)"; exit 1; }
done
[ -f "$SSH_KEY" ] || { echo "missing SSH key $SSH_KEY (set SSH_KEY)"; exit 1; }

SSH_CIDR="${SSH_CIDR:-$(curl -fsS https://checkip.amazonaws.com)/32}"
aws cloudformation deploy --region "$REGION" --stack-name "$STACK" \
  --template-file deploy/aws/ec2.yml \
  --parameter-overrides KeyName="$KEY_NAME" SshCidr="$SSH_CIDR" \
  --no-fail-on-empty-changeset

output() {
  aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
IP="$(output PublicIp)"
SITE="${SITE_ADDRESS:-$(output SiteAddress)}"
SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
remote() { ssh "${SSH_OPTS[@]}" "ec2-user@$IP" "$@"; }

echo "waiting for $IP to finish setting up"
for _ in $(seq 60); do
  remote "cloud-init status --wait >/dev/null 2>&1; docker compose version >/dev/null 2>&1" && break
  sleep 10
done

rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  --exclude .git --exclude node_modules --exclude target --exclude test-ledger --exclude .anchor \
  --exclude .next --exclude 'app/.next*' --exclude keys --exclude data --exclude logs \
  --exclude .env --exclude '.env.local' --exclude .worktrees \
  ./ "ec2-user@$IP:$REMOTE/"
remote "install -d -m 700 $REMOTE/keys && install -d $REMOTE/data"
scp "${SSH_OPTS[@]}" "${KEYS[@]}" "ec2-user@$IP:$REMOTE/keys/"
remote "chmod 600 $REMOTE/keys/*.json"

WATCH="${WATCH_WALLETS:-operator=$(solana-keygen pubkey keys/operator.json),sponsor=$(solana-keygen pubkey keys/sponsor.json)}"
if [ -z "${WATCH_WALLETS:-}" ] && [ -f "${ADMIN_KEYPAIR:-$HOME/.config/solana/id.json}" ]; then
  WATCH="$WATCH,deployer=$(solana-keygen pubkey "${ADMIN_KEYPAIR:-$HOME/.config/solana/id.json}")"
fi
PAUSE="${DATA_RIGHTS_PAUSED:-$(remote "sed -n 's/^DATA_RIGHTS_PAUSED=//p' $REMOTE/.env 2>/dev/null" || true)}"
{
  echo "CLUSTER=devnet"
  echo "SITE_ADDRESS=$SITE"
  echo "WATCH_WALLETS=$WATCH"
  echo "LOW_BALANCE_SOL=${LOW_BALANCE_SOL:-1}"
  [ -n "${RPC_URL:-}" ] && echo "RPC_URL=$RPC_URL"
  [ -n "${PROGRAM_ID:-}" ] && echo "PROGRAM_ID=$PROGRAM_ID"
  [ -n "${ALERT_WEBHOOK_URL:-}" ] && echo "ALERT_WEBHOOK_URL=$ALERT_WEBHOOK_URL"
  [ -n "$PAUSE" ] && echo "DATA_RIGHTS_PAUSED=$PAUSE"
  true
} | remote "umask 077 && cat > $REMOTE/.env"

remote "cd $REMOTE && docker build -t solpred-backend . && docker compose --env-file .env -f deploy/aws/docker-compose.yml up -d"

echo "waiting for https://$SITE/status"
for _ in $(seq 60); do
  curl -fsS "https://$SITE/status" >/dev/null 2>&1 && break
  sleep 10
done
if ! curl -fsS "https://$SITE/status" >/dev/null 2>&1; then
  echo "not healthy yet; inspect with: ssh -i $SSH_KEY ec2-user@$IP 'cd $REMOTE && docker compose -f deploy/aws/docker-compose.yml logs --tail 100'"
  exit 1
fi

cat <<EOF

Backend: https://$SITE
Status:  https://$SITE/status
Web app: set NEXT_PUBLIC_PRICE_SERVICE_URL and NEXT_PUBLIC_INDEXER_URL to https://$SITE (docs/DEPLOY.md)
EOF
