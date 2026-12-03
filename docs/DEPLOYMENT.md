# Deployment

Set up Arc VRF from scratch and run it in production. For how it works, see [ARCHITECTURE.md](ARCHITECTURE.md).

## Requirements

- Docker with the Compose plugin
- Node 22+ and pnpm 10
- [Foundry](https://getfoundry.sh)
- git
- USDC for gas: ~2.5 for the deployer, ~1 for the node. Testnet faucet: https://faucet.circle.com

## 1. Install

```bash
git clone https://github.com/HimanshuM685/arc-vrf.git
cd arc-vrf
make install
```

## 2. Configure

```bash
make keys
```

Creates `.env` with three fresh keys and prints the deployer and node addresses. Edit `.env` for anything else in the table below. Never commit `.env`.

| Variable | Required | Default | What it does |
|---|---|---|---|
| `RPC_URL` | no | Arc Testnet public RPCs | Replaces the node's built-in RPC list (comma-separated, tried in order), e.g. a private or archive RPC. Also the target of `make deploy-contracts` (e.g. local anvil). The dashboard always uses the built-in list. |
| `RPC_WS_URL` | no | `RPC_URL` with `http` → `ws`, else the built-in WebSocket list | WebSocket URL the node subscribes to requests on. |
| `VRF_PROVING_KEY` | yes | set by `make keys` | Computes the randomness. Never fund it. Anyone holding it can predict results. |
| `NODE_TX_KEY` | yes | set by `make keys` | Pays gas for answers (~0.005 USDC each). |
| `DEPLOYER_KEY` | deploy only | set by `make keys` | Deploys and owns the contracts. Remove from `.env` after step 4. |
| `ALERT_WEBHOOK_URL` | no | off | Discord or Slack webhook for alerts. |
| `MIN_BALANCE_USDC` | no | `1` | Alert when the node's gas balance drops below this. |
| `WEB_PORT` | no | `3000` | Port the website is published on (also used without Docker). Change it, then run `make up`. |
| `WEB_BIND` | no | all interfaces | Address the website port listens on (IPv4 and IPv6 when empty). Set `127.0.0.1` behind a reverse proxy on the same host (step 6). |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | no | empty | Enables WalletConnect / mobile wallets ([cloud.reown.com](https://cloud.reown.com)). |
| `COORDINATOR` | no | from deployment file | Override the coordinator address. |
| `START_BLOCK` | no | last 8,000 blocks | Block the node starts scanning from. Older requests can't be answered: the coordinator only sees ~8,191 blocks of hash history. |
| `POLL_MS` | no | `30000` | Safety scan interval, in ms. Requests normally arrive instantly over WebSocket; the scan catches anything the socket missed. Each scan is one eth_blockNumber + one eth_getLogs on the public RPCs. |
| `HEALTH_PORT` | no | off | Port for the node's health endpoint, bound to `127.0.0.1`. Set it when running the node without Docker. In Docker, Compose hard-codes `8080` and ignores this value, and `make health` reads that port. If the port is in use, the endpoint is disabled, the log says so, and the node keeps running. |
| `PREMIUM_PCT` | no | `50` | Subscription fee on top of gas, %. Used by step 4. |
| `WRAPPER_PREMIUM_PCT` | no | `60` | Direct-funding fee on top of gas, %. Used by step 4. |
| `FLAT_FEE_PPM` | no | `0` | Flat fee per request, millionths of a USDC. Used by step 4. |
| `MAX_GAS_PRICE_GWEI` | no | `500` | Gas price cap for answers, set on-chain as the coordinator's gas lane. Above it, the coordinator refuses the answer (`GasPriceExceeded`). Used by step 4 only; the node itself doesn't read it. |
| `WRAPPER_FUNDING_USDC` | no | `1` | Starting balance of the wrapper's subscription. Used by step 4. |

`NEXT_PUBLIC_*` values are built into the website: run `make up` again after changing them.

## 3. Fund

Send USDC to the two addresses `make keys` printed: ~2.5 to the deployer, ~1 to the node.

## 4. Deploy the contracts

```bash
make deploy-contracts
git add contracts/deployments packages/sdk
git commit -m "deploy: arc testnet"
git push
sed -i.bak '/^DEPLOYER_KEY=/d' .env && rm .env.bak
```

Deploys the coordinator, wrapper, `BlockhashStore` and batch helper, registers the proving key, sets fees, funds the wrapper’s subscription, and writes the addresses to `contracts/deployments/<chainId>.json`. The last line removes `DEPLOYER_KEY` so the running services never have it; keep a backup of it somewhere safe, it owns the contracts.

## 5. Run

```bash
make up
make health
```

Expected:

```
{"web":"ok"}
{"node":"ok","lastPollAt":"…","head":"…","pending":0,"lastFulfilAt":null,"balanceUsdc":"1","lastError":null,"websocket":"subscribed"}
```

`make health` is the node check: `"node":"ok"` means it is watching the chain. `lastPollAt` moves on every successful safety scan (and the faster scans while a request is waiting), so it can be up to `POLL_MS` old (~30 s by default). The node is reported `stale` after three `POLL_MS` without a scan (90 s at the default, never less than 30 s). Run it again after a minute; if `lastPollAt` hasn't moved, check `make logs`. The dashboard's “Live” badge next to **Network** on `/dashboard` only shows that your browser reaches a public RPC, not that the node works.

The website is on port `WEB_PORT` (default 3000). To test a real request end to end, create a subscription, add your consumer contract, and request randomness: `lastFulfilAt` in `make health` updates and the answer arrives within a few seconds. Both services restart automatically after a crash or reboot.

## 6. HTTPS

```bash
WEB_PORT=$(grep -E '^WEB_PORT=' .env | cut -d= -f2)   # only the port: the proxy never needs the keys
caddy reverse-proxy --from vrf.example.com --to "127.0.0.1:${WEB_PORT:-3000}"
```

Or any load balancer, nginx or Cloudflare Tunnel in front of port `WEB_PORT`. Point uptime monitors at `https://vrf.example.com/api/health`.

### Explorer subdomain

The same web container also serves a public explorer on `explorer.<your domain>`. `/` shows network stats, a 14-day request chart, the latest requests and answers, and a search box. `/request/<id>` shows a request. `/tx/<hash>` opens the request a transaction made or answered. Any other transaction links to the normal Arc explorer. Dashboard pages on that host (`/dashboard`, `/subscriptions`, `/direct-funding`, `/docs`) redirect to the main domain. No new container or setting: the app reads the `Host` header, so the proxy must pass it through.

With host nginx and Let's Encrypt, point the subdomain's DNS at the server, then use [`deploy/nginx/explorer.arcvrf.007575.xyz.conf`](../deploy/nginx/explorer.arcvrf.007575.xyz.conf). Edit `server_name` and the port (`WEB_PORT`) for another domain.

```bash
sudo cp deploy/nginx/explorer.arcvrf.007575.xyz.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/explorer.arcvrf.007575.xyz.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d explorer.arcvrf.007575.xyz
```

When the proxy runs on the same host, set `WEB_BIND=127.0.0.1` in `.env` and run `make up`. Otherwise plain HTTP on `WEB_PORT` stays reachable from the internet, and a host firewall such as ufw does not block it: Docker opens published ports itself.

## What runs

| Service | Copies | Has keys | Public |
|---|---|---|---|
| `web` | 1 or more ([Scaling](#scaling)) | No | `WEB_PORT` (default 3000), one copy per host |
| `vrf-node` | **Exactly 1** | Proving + node keys | No port |

Both come from one Docker image. The website never receives a key.

## Operations

### Commands

| Command | Does |
|---|---|
| `make up` | Build and (re)start both services |
| `make down` | Stop both services |
| `make logs` | Follow logs from both services |
| `make health` | Print web and node health |
| `make update` | `git pull`, rebuild, restart |

Logs are rotated automatically (3 files × 10 MB per service).

### Alerts

Set `ALERT_WEBHOOK_URL` to a Discord or Slack incoming webhook. The node sends a message when:

| Alert | Trigger |
|---|---|
| Low gas balance | Node balance below `MIN_BALANCE_USDC` |
| RPC outage | No successful poll for `max(60 s, 3 × POLL_MS)` (90 s at the default) |
| RPC recovered | Polling works again after an outage |
| Request failing | A request still fails after 5 attempts (it keeps retrying). The alert clears once the request is answered. |
| Node restart | The node crashed and is restarting |

Each kind is sent at most once every 30 minutes, so a long outage produces one message, not hundreds.

### Keeping the node funded

Each answer costs the node about 0.005 USDC in gas. Send USDC to the node address (printed by `make keys` and in the node's startup log). The subscriptions reimburse the coordinator, not the node, so top-ups come from fees you withdraw (below).

### Collecting fees

Fees accrue in the coordinator (subscriptions) and the wrapper (direct funding). The deployer calls `withdrawNative(recipient)` on each. Keep the wrapper's subscription funded: you can top it up from the **Direct funding** page on the dashboard.

### Updating

```bash
make update
```

Pending requests survive restarts: the node re-reads them from the chain and answers each exactly once. After redeploying contracts, commit the new deployment file and run `make update` so the image picks up the new addresses.

### Scaling

- **Website:** holds no keys, but each copy keeps its own log index in a volume (`web-data`). Run more copies on other servers behind your load balancer, each with its own volume. Don't use `--scale web=N` on one host: all copies would share the one `web-data` volume.
- **Node:** never run more than one per proving key. Two nodes race to answer the same requests and waste gas on reverted transactions. If throughput ever becomes a limit, the next step is batch fulfilment through `BatchArcVRFCoordinator` (deployed, not yet used by the node).

### RPC (public, hard-coded)

No RPC account or key. Both services use Arc's public RPCs from `packages/sdk/src/chains.ts`, in this order: publicnode, Blockdaemon, Circle (`rpc.testnet.arc.io`), QuickNode, dRPC. publicnode and Blockdaemon go first because they serve batched calls; Circle and QuickNode rate limit batches. All four serve 10,000-block `eth_getLogs`; dRPC's free tier only 100 blocks. To change the list, edit that file and run `make update`.

publicnode and Blockdaemon prune logs older than about 2.5 days and answer "pruned history unavailable"; Circle and QuickNode keep full history. So the node reads ranges older than ~300,000 blocks straight from Circle and QuickNode (`ARC_TESTNET_FULL_HISTORY_RPCS`), and the dashboard fails over to them: the node's startup scan and the dashboard's request history both go back to the deployment block. A node that was down for days picks up every unanswered request on restart. The node's startup backfill from the deployment block takes about 20 seconds on testnet. A backfill of a minute or more logs its progress (`backfilling: block … (N%)`, then `backfill done`), and `make health` stays `ok` while it runs, because each chunk read counts as progress. If a call hangs instead, the `safety scan failing` alert names the step it is stuck in.

- **Node:** every call goes to the first RPC and fails over to the next on any error (viem `fallback`). Requests arrive by WebSocket `eth_subscribe` on the first of the chain's WebSocket URLs; a dropped socket is resubscribed with backoff on the next one. A safety scan every `POLL_MS` (eth_blockNumber + eth_getLogs from the last scanned block, at most 10,000 blocks per call, which every listed RPC but dRPC serves; if the RPC that answers allows less, the node uses its limit for 10 minutes) catches anything the socket missed; meanwhile requests take up to `POLL_MS` to be noticed.
- **Dashboard:** browsers call the web app's `/api/rpc/<chainId>`, which forwards to the same list, failing over in order. An RPC that is down, times out (10 seconds), or rate limits is tried last for 30 seconds; one that only can't answer a particular request (a range it won't serve, a backend behind the chain) is skipped for that request alone. The proxy only allows read methods, only `eth_call`/`eth_getLogs` against this deployment's contracts, and batches of at most 50. It keeps every log of the deployment's contracts in memory and answers all eth_getLogs calls from that index. The RPCs see at most one eth_blockNumber and one eth_getLogs every 5 seconds, and only while someone is using the dashboard; the index is built when the web server starts, from the deployment block: the last ~300,000 blocks in batched round trips, older ones one 10,000-block read at a time, straight from the full-history RPCs (Circle, QuickNode). Those allow only about a dozen quick calls before refusing for a minute, so a rate-limited read waits (20 s, 40 s, 80 s) and retries in place. The settled part of the index is saved to the `web-data` volume (`INDEX_DIR=/app/data`), so after a restart or `make update` only the blocks since the last save are read: the full history is read once, on the very first start. `docker volume rm arc-vrf_web-data` forces a rebuild. eth_blockNumber is cached for 1 second, so wallets see receipts promptly. Other reads are shared between visitors and cached for 5 seconds.
- If every RPC fails or rate limits at once, the node backs off and retries, and the dashboard shows "Couldn't reach the Arc RPC. Retrying…".

### Rotating the proving key

1. Generate a new key. `VRF_PROVING_KEY=0x… pnpm --filter @arc-vrf/node register-key` prints its public key and key hash; the owner passes the public key to `registerProvingKey` on the coordinator.
2. Point the node at the new key (`VRF_PROVING_KEY`) and restart.
3. Update the wrapper's key hash and tell consumers to use the new key hash.
4. Once no requests use the old key hash, deregister it.

On testnet, redeploying with a fresh `.env` is simpler.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| `make up` fails with `set VRF_PROVING_KEY in .env` | `.env` is missing or a required key is empty. |
| Node logs `missing env …` or a key error and exits | A key is malformed. Config errors stop the node at once instead of retrying. |
| Node logs `keyHash … is not registered` and keeps restarting | The deployment used a different proving key, or `COORDINATOR` points elsewhere. Redeploy, or register the key. |
| Dashboard request history never loads; `Every dashboard RPC refused 10,000-block eth_getLogs` | publicnode and Blockdaemon are both down or limited, and the rest only serve small ranges. It retries every minute; if it lasts, put another wide-range RPC near the top of the list in `packages/sdk/src/chains.ts` and `make update`. |
| `make health` shows `"node":"stale"` | No RPC in the list answered for three scans. Check `make logs` for the error; `curl` the first URLs from the server to see which are down. |
| Node logs `health endpoint disabled: listen EADDRINUSE` | `HEALTH_PORT` is already in use on the host (running the node without Docker). Set a free port in `.env` and restart the node. The node itself keeps answering requests. |
| Requests stay "Waiting for proof" | Check the node log for `fulfil … failed`. Common causes: the subscription balance is too low (fund it; the node retries automatically), the node is out of gas (top up), or Arc's gas price is above the gas lane cap set at deploy (`MAX_GAS_PRICE_GWEI`; the coordinator reverts with `GasPriceExceeded`). |
| Dashboard says "Arc VRF isn't deployed on … yet" | The image was built before the deployment file existed. Commit it and run `make update`. |
| Dashboard can't connect mobile wallets | Set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` and run `make up`. |

## Running without Docker

```bash
set -a && . ./.env && set +a
pnpm vrf-node          # the node
pnpm --filter web build && PORT=${WEB_PORT:-3000} pnpm --filter web start   # the website
```

Use a process manager (systemd, pm2) to restart them on failure.
