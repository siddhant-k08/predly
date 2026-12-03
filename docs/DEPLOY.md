# Deploying

The backend runs on one AWS EC2 instance; the web app runs on Vercel.

```
browser ──► Vercel (Next.js app)
   │
   └──► https://<ip>.sslip.io ──► Caddy (TLS) ──► supervisor :8080 ──┬─► price service   (everything else)
                                                                    ├─► indexer         (/api/*)
                                                                    ├─► liquidator
                                                                    ├─► relayer
                                                                    └─► market sync
```

- **Supervisor** (`scripts/src/supervise.ts`): starts every service, restarts any that exits or
  fails its health check, serves them on one port, and reports at `/status` (503 while any
  service is unhealthy). It alerts when a service keeps failing or a watched wallet falls below
  `LOW_BALANCE_SOL`: log lines starting `ALERT`, and a post to `ALERT_WEBHOOK_URL` (Discord or
  Slack) when set. It also alerts, without restarting anything, when a running service keeps
  failing at its work: three failed transactions in a row (`HEALTH_WORK_FAILURES`), a market past
  its settling deadline, a position still stuck two minutes after a failed liquidation
  (`LIQUIDATOR_STUCK_SECS`), or a transaction the indexer has not been able to read for five
  minutes (`INDEXER_QUEUE_ALERT_SECS`). Each service's `/health` lists these under `work`.
- **Caddy** gets a Let's Encrypt certificate for `<ip-with-dashes>.sslip.io`, so no domain is
  needed. Set `SITE_ADDRESS` to use your own domain instead.
- **Docker** restarts both containers if they exit and keeps logs bounded. Service state (indexer
  database, price history) lives in `/opt/solpred/data` on the instance.

## Cost

| Item | Monthly |
| --- | --- |
| EC2 `t4g.small` (2 vCPU, 2 GB), on demand | about $12.30 |
| 20 GB gp3 volume | about $1.60 |
| Elastic IP (public IPv4) | about $3.65 |
| Vercel Hobby | $0 |

About **$18 a month** in `us-east-1`.

## Before the first deploy

1. AWS CLI configured for your account: `aws configure` (`aws sts get-caller-identity` should work).
2. An EC2 key pair in the region, saved locally:

   ```bash
   aws ec2 create-key-pair --region us-east-1 --key-name solpred \
     --query KeyMaterial --output text > ~/.ssh/solpred.pem && chmod 400 ~/.ssh/solpred.pem
   ```

3. The program deployed on devnet and the service keys created: `pnpm deploy:devnet` (creates
   `keys/operator.json`, `keys/sponsor.json`, `keys/price-signer.json`, bootstraps the pool and
   lists markets). The deployer and operator need devnet SOL (faucet.solana.com).
4. A default VPC in the region (new accounts have one).

## Deploy the backend

```bash
KEY_NAME=solpred pnpm deploy:aws
```

The script creates or updates the CloudFormation stack (`deploy/aws/ec2.yml`: instance, security
group, Elastic IP), copies the code and the three service keys to the instance, writes its `.env`,
builds the image and starts it. It prints the backend URL when `/status` is healthy.

| Variable | Default | Meaning |
| --- | --- | --- |
| `KEY_NAME` | required | EC2 key pair name |
| `SSH_KEY` | `~/.ssh/$KEY_NAME.pem` | Its private key |
| `AWS_REGION` | `us-east-1` | Region |
| `STACK` | `solpred-backend` | CloudFormation stack name |
| `SSH_CIDR` | your current IP `/32` | Who may SSH to the instance |
| `SITE_ADDRESS` | `<ip>.sslip.io` | Public hostname |
| `RPC_URL` | public devnet RPC | A private devnet RPC, if you have one |
| `PROGRAM_ID` | the ID compiled into the SDK | Program to serve |
| `ALERT_WEBHOOK_URL` | none | Discord or Slack webhook for alerts |
| `LOW_BALANCE_SOL` | `1` | Wallet alert floor |
| `WATCH_WALLETS` | operator, sponsor, deployer | `label=address,...` |

Re-run the same command to ship new code; data and keys on the instance are kept.

Only the operator, sponsor and price-signer keys leave your machine. The admin key (program
upgrade authority) stays local.

Stop any copy of the services running elsewhere against the same program: two relayers or
liquidators with the same operator key would duplicate transactions.

## Deploy the web app (Vercel)

From the repo root:

```bash
vercel link                      # answer "app" when asked for the code's directory
vercel env add NEXT_PUBLIC_PRICE_SERVICE_URL production    # https://<backend host>
vercel env add NEXT_PUBLIC_INDEXER_URL production          # the same URL
vercel env add NEXT_PUBLIC_SOLANA_CHAIN production         # solana:devnet
vercel env add NEXT_PUBLIC_EXPLORER_CLUSTER production     # devnet
vercel deploy --prod
```

`.vercelignore` keeps keys, data and build output out of the upload.

## Check it

```bash
curl https://<backend host>/status
CLUSTER=devnet PRICE_SERVICE_URL=https://<backend host> INDEXER_URL=https://<backend host> pnpm e2e
```

## Operate

```bash
ssh -i ~/.ssh/solpred.pem ec2-user@<ip>
cd /opt/solpred
docker compose -f deploy/aws/docker-compose.yml logs -f backend     # logs
docker compose -f deploy/aws/docker-compose.yml restart backend     # restart everything
```

Top up the operator and sponsor with devnet SOL when an alert fires. Delete everything with
`aws cloudformation delete-stack --stack-name solpred-backend`.
