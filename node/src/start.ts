// Starts the Arc VRF node from env vars (see .env.example). Used by the CLI (src/index.ts).
import { ARC_LOG_HISTORY_BLOCKS, ARC_TESTNET_FULL_HISTORY_RPCS, arcTestnet, getDeployment } from '@arc-vrf/sdk'
import { createPublicClient, parseEther, type Address, type Hex } from 'viem'
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import { createServer } from 'node:http'
import { alert } from './alert.ts'
import { defaultWsUrl, errMsg, log, rpcTransport } from './chain.ts'
import { runOracle, type NodeStatus } from './oracle.ts'

const env = (k: string) => {
  const v = process.env[k]
  if (!v) throw new Error(`missing env ${k}`)
  return v
}

/** Validates everything that can be wrong in config, before any network call or retry. */
function loadConfig(): { provingKey: bigint; txAccount: PrivateKeyAccount; pollMs: number } {
  const rawVrf = env('VRF_PROVING_KEY')
  let provingKey: bigint
  try {
    provingKey = BigInt(rawVrf)
  } catch {
    throw new Error('VRF_PROVING_KEY must be a decimal or 0x-hex integer')
  }
  const rawTx = env('NODE_TX_KEY')
  if (!/^0x[0-9a-fA-F]{64}$/.test(rawTx)) throw new Error('NODE_TX_KEY must be 0x followed by 64 hex characters')
  // Requests arrive over WebSocket; POLL_MS is only the safety scan, so the default is slow.
  // `||`: docker-compose passes an empty string when unset. A typo (e.g. "30s") must not become NaN,
  // which would make the scan loop run back-to-back.
  const rawPoll = process.env.POLL_MS || '30000'
  const pollMs = Number(rawPoll)
  if (!Number.isFinite(pollMs) || pollMs < 100) throw new Error(`POLL_MS must be a number of milliseconds, at least 100 (got "${rawPoll}")`)
  return { provingKey, txAccount: privateKeyToAccount(rawTx as Hex), pollMs }
}

async function startOnce(
  keys: ReturnType<typeof loadConfig>,
  status: NodeStatus,
  signal?: AbortSignal,
) {
  // Arc Testnet's public RPCs, hard-coded in the SDK, with failover. RPC_URL only overrides them (local anvil).
  const rpcUrl = process.env.RPC_URL || arcTestnet.rpcUrls.default.http.join(',')
  const chainId = await createPublicClient({ transport: rpcTransport(rpcUrl) }).getChainId()
  const deployment = getDeployment(chainId)
  // `||` not `??`: docker-compose passes an empty string when the override is unset.
  const coordinator = (process.env.COORDINATOR || deployment?.coordinator) as Address | undefined
  if (!coordinator) throw new Error(`no COORDINATOR set and no deployment for chain ${chainId}`)

  await runOracle({
    rpcUrl,
    // RPC_WS_URL, else (with an RPC_URL override) that URL's own WebSocket, else the chain's WebSocket list.
    wsUrl: process.env.RPC_WS_URL || (process.env.RPC_URL ? defaultWsUrl(process.env.RPC_URL) : undefined),
    chainId,
    coordinator,
    provingKey: keys.provingKey,
    txAccount: keys.txAccount,
    // Unset: the last ANSWERABLE_BLOCKS (see oracle.ts). Older requests can't be answered anyway.
    startBlock: process.env.START_BLOCK ? BigInt(process.env.START_BLOCK) : undefined,
    pollMs: keys.pollMs,
    // Old ranges straight to the full-history RPCs; an RPC_URL override (anvil, private RPC) is used as is.
    ...(process.env.RPC_URL || chainId !== arcTestnet.id
      ? {}
      : { archiveRpcUrl: ARC_TESTNET_FULL_HISTORY_RPCS.join(','), historyBlocks: ARC_LOG_HISTORY_BLOCKS }),
    minBalanceWei: parseEther(process.env.MIN_BALANCE_USDC ?? '1'),
    signal,
    status,
  })
}

/** Runs the node until `signal` aborts. Config errors throw immediately. Runtime and startup
 * failures (RPC down, key not registered yet) are logged and retried every 5 s. */
export async function startFromEnv(signal?: AbortSignal) {
  const keys = loadConfig()
  const status: NodeStatus = { pending: 0 }
  // lastPollAt moves on every successful scan, so allow three missed scans before "stale".
  if (process.env.HEALTH_PORT) serveHealth(Number(process.env.HEALTH_PORT), status, Math.max(30_000, 3 * keys.pollMs))
  while (!signal?.aborted) {
    try {
      await startOnce(keys, status, signal)
    } catch (e) {
      status.lastError = errMsg(e)
      log(`node stopped: ${status.lastError}; restarting in 5s`)
      void alert('node-restart', `node stopped and is restarting: ${status.lastError}`)
      await new Promise((r) => setTimeout(r, 5_000))
    }
  }
}

/** GET anything -> node status JSON; 503 when the node hasn't polled recently. No secrets.
 * Bound to loopback: the only client is the container's own HEALTHCHECK. A listen failure
 * (port in use) is logged and the node keeps running without the endpoint. */
function serveHealth(port: number, s: NodeStatus, staleMs: number) {
  const server = createServer((_req, res) => {
    const ok = !!s.lastPollAt && Date.now() - s.lastPollAt < staleMs
    res.writeHead(ok ? 200 : 503, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        node: ok ? 'ok' : 'stale',
        lastPollAt: s.lastPollAt ? new Date(s.lastPollAt).toISOString() : null,
        head: s.head?.toString() ?? null,
        pending: s.pending,
        lastFulfilAt: s.lastFulfilAt ? new Date(s.lastFulfilAt).toISOString() : null,
        balanceUsdc: s.balanceWei !== undefined ? (Number(s.balanceWei) / 1e18).toString() : null,
        lastError: s.lastError ?? null,
        websocket: s.websocket ?? null,
      }),
    )
  })
  server.on('error', (e) => log(`health endpoint disabled: ${(e as Error).message}`))
  server.listen(port, '127.0.0.1', () => log(`health on 127.0.0.1:${port}`))
}
