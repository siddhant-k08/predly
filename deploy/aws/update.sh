#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST="${HOST:?set HOST to the backend instance public IP}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/${KEY_NAME:?set KEY_NAME or SSH_KEY}.pem}"
REF="${1:-HEAD}"
REMOTE=/opt/solpred
SSH_OPTS=(-i "$SSH_KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10)
remote() { ssh "${SSH_OPTS[@]}" "ec2-user@$HOST" "$@"; }

[ -f "$SSH_KEY" ] || { echo "missing SSH key $SSH_KEY (set SSH_KEY)"; exit 1; }
COMMIT="$(git rev-parse --short "$REF^{commit}")"
remote "test -f $REMOTE/.env && test -d $REMOTE/keys" || { echo "$HOST has no $REMOTE/.env or keys: run pnpm deploy:aws first"; exit 1; }

EXPORT="$(mktemp -d)"
trap 'rm -rf "$EXPORT"' EXIT
git archive "$COMMIT" | tar -x -C "$EXPORT"
echo "shipping $COMMIT to $HOST (keys, data and .env on the instance are kept)"
rsync -az --delete -e "ssh ${SSH_OPTS[*]}" \
  --exclude .git --exclude node_modules --exclude target --exclude test-ledger --exclude .anchor \
  --exclude .next --exclude 'app/.next*' --exclude keys --exclude data --exclude logs \
  --exclude .env --exclude '.env.local' --exclude .worktrees \
  "$EXPORT/" "ec2-user@$HOST:$REMOTE/"
remote "cd $REMOTE && docker build -t solpred-backend . && docker compose --env-file .env -f deploy/aws/docker-compose.yml up -d"

SITE="$(remote "sed -n 's/^SITE_ADDRESS=//p' $REMOTE/.env")"
SITE="${SITE:-$HOST.sslip.io}"
echo "waiting for https://$SITE/status"
for _ in $(seq 60); do
  curl -fsS "https://$SITE/status" >/dev/null 2>&1 && break
  sleep 10
done
if ! curl -fsS "https://$SITE/status" >/dev/null 2>&1; then
  echo "not healthy yet; inspect with: ssh -i $SSH_KEY ec2-user@$HOST 'cd $REMOTE && docker compose -f deploy/aws/docker-compose.yml logs --tail 100'"
  exit 1
fi
echo "$COMMIT is running: https://$SITE/status"
