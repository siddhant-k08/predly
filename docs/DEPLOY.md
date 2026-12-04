# Deploying

The backend runs on one AWS EC2 instance; the web app runs on Vercel.

```
browser ──► Vercel (Next.js app)
   │
   └──► https://<ip>.sslip.io ──► Caddy (TLS) ──► supervisor :8080 ──┬─► price service   (everything else)
                                                                    ├─► indexer         (/api/*)
                                                                    ├─► liquidator
                                                                    ├─► relayer
                                                                    ├─► market sync
                                                                    └─► book recorder (only while Kalshi data is allowed)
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
  While `DATA_RIGHTS_PAUSED` allows Kalshi, it also runs the book recorder, which reads both sides'
  books from the price service's loopback port every 30 s into `data/tradability-devnet.jsonl`
  for evaluating which series stay tradable and how large closes are priced.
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
| `DATA_RIGHTS_PAUSED` | the instance's current value, else `Kalshi` | Sources whose data is paused: no prices and no new positions, while open positions and history stay visible. `none` lifts the pause |

Re-run the same command to ship new code; data and keys on the instance are kept.

To ship code to the running instance without touching the stack, for example when the AWS session has expired:

```bash
HOST=<instance ip> KEY_NAME=solpred pnpm deploy:aws:update [commit]
```

It copies a clean `git archive` export of the commit (default `HEAD`) over SSH, rebuilds the image and restarts the
backend. The instance's keys, data and `.env` stay as they are, so settings such as `DATA_RIGHTS_PAUSED` carry over.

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

`git archive` writes the exported commit into `RELEASE` (`export-subst` in `.gitattributes`). The
backend reports it as `release` in `/status`, and the web app's footer names it, so both show which
commit is live. A build from a working copy, such as a plain `pnpm deploy:aws` or `vercel deploy`
from a checkout, reports none.

## Upgrade the program in place

An upgrade keeps the program ID, the pool, every market and every open position. Since P1-21 the
config account has two more fields at its end, so the new program cannot read the old config until
it is resized: every instruction fails between the upgrade and the resize, which `pnpm upgrade:devnet`
runs back to back.

1. Fund the deployer: the upgrade buffer holds the program's rent (1.65 SOL for the 642 KB build on
   3 Dec 2026) until the upgrade lands, and is refunded then; growing the program account by 33 KB
   costs about 0.09 SOL that stays with the program. The script asks for that plus 0.7 SOL, so the
   deployer never drops under 0.5 SOL during the upgrade.
2. Put a Solana CLI 4.x first on `PATH` (v3 programs need it), then run `pnpm upgrade:devnet`
   (`ANCHOR=true` skips the rebuild, so the tested binary is the one deployed).
3. The price service reloads the config on a timer: it switches from the old LP instructions to
   signed share-price quotes, and turns on partial closes, within a minute (no redeploy needed).
4. Limits that are off after the resize are set with `pnpm --filter @solpred/scripts set-config`
   (`--min-open-price 0.02 --max-open-price 0.98`, `--side-cap-bps`, `--min-hold-secs`): it copies every
   other value from the live config, prints the change, sends only with `--yes`, and re-reads the config
   to confirm nothing else moved.

Markets created before the upgrade keep working: the new per-side reserve fits in space their source
id left free (ids up to 48 characters; the longest listed is 31).

## Uptime checks

`.github/workflows/uptime.yml` runs `scripts/src/uptime.ts` every 15 minutes from GitHub, outside the
server, so it also notices when the whole machine is down. A run fails, and GitHub emails the repo
owner, when:

- the backend's `/status` or `/markets` cannot be read, or a service is stopped, unhealthy or failing
  at its work, or the supervisor has raised an alert;
- the operator, sponsor or deployer wallet is below `LOW_BALANCE_SOL`;
- fewer than 3 markets are open, or no market has resolved with a winner for 30 hours (a void
  does not count; daily markets resolve every day);
- the web app's home page or `/market` does not answer 200.

Run it by hand with `node --experimental-strip-types scripts/src/uptime.ts` (`BACKEND_URL`,
`APP_URL`, `MIN_ACTIVE_MARKETS` and `MAX_HOURS_WITHOUT_RESULT` override the defaults), or start the
workflow from the Actions tab. For alerts within a minute, set `ALERT_WEBHOOK_URL` (a Slack or
Discord webhook) when deploying; the supervisor then posts each alert there.

## Rate limits

The price service limits what one network (IP address) can make it pay for, and how many new
token accounts the sponsor pays rent for overall. A faucet claim that creates a wallet's USDC
account, or a wallet's first LP deposit, which creates its LP account, costs the sponsor about
0.002 SOL of rent; the owner can close the account and keep that rent, so the new-account budget is
what keeps the sponsor funded.

| Variable | Default | Limits |
| --- | --- | --- |
| `FAUCET_PER_IP_HOUR` / `FAUCET_PER_IP_DAY` | 3 / 10 | faucet claims per network |
| `FAUCET_NEW_WALLETS_PER_HOUR` / `_PER_DAY` | 20 / 60 | faucet claims and LP deposits that create a token account, across all networks |
| `TX_PER_IP_MINUTE` | 60 | transactions built for one network |
| `OPENS_PER_IP_HOUR` | 60 | new positions per network (each holds rent until it closes) |
| `SUBMITS_PER_IP_MINUTE` | 60 | signed transactions submitted for the sponsor to pay |
| `READS_PER_IP_MINUTE` | 600 | reads (every GET except `/health`) for one network |
| `STREAMS_PER_IP` / `STREAMS_TOTAL` | 4 / 200 | open `/stream` connections per network and in all |
| `TRUST_PROXY_HOPS` | 0 | proxies in front of the service; `deploy/aws` sets 2 (Caddy, then the supervisor's gateway) |
| `RPC_MAX_RPS_TOTAL` | 4 | requests a second the backend sends to its Solana RPC, split between the services. Solana's public RPC allows 100 requests per 10 s per IP and 40 per 10 s for any one method, so 4 a second stays under both even if every call used the same method |

A refused request gets HTTP 429 with a `Retry-After` header and a message saying when to try again.

The services, scripts and web app also limit their own Solana RPC calls. A 429 from the RPC pauses every
call from that process for the time it asks, or a backoff that doubles up to a minute; nothing is sent
during the pause, calls that would wait longer than 20 s fail at once, and afterwards calls resume at the
process's rate (`RPC_MAX_RPS`, set per service by the supervisor; 2 a second per browser tab).
While an IP keeps sending more than the public RPC allows, every call from it is refused, retries included,
so a client that retries each 429 keeps itself locked out; on 4 Dec 2026 the RPC answered again within two
minutes of the traffic stopping. Browsers read open positions, the pool and token balances through the
price service (`/positions`, `/pool`, `/balances`), which shares each read across all wallets, so a browser
calls the RPC itself only when the backend lacks those routes or cannot be reached.
Each wallet is also limited to 30 transactions a minute and to the program's daily faucet amount.

## Operate

```bash
ssh -i ~/.ssh/solpred.pem ec2-user@<ip>
cd /opt/solpred
docker compose -f deploy/aws/docker-compose.yml logs -f backend     # logs
docker compose -f deploy/aws/docker-compose.yml restart backend     # restart everything
```

Top up the operator and sponsor with devnet SOL when an alert fires. Delete everything with
`aws cloudformation delete-stack --stack-name solpred-backend`.
