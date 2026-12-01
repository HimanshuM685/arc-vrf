import { ARC_LOG_HISTORY_BLOCKS, ARC_TESTNET_FULL_HISTORY_RPCS, arcTestnet, chains, getDeployment } from '@arc-vrf/sdk'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createRpcProxy } from './rpc-proxy.ts'

// One RPC proxy (with its log index) per chain, per server process. Shared by the /api/rpc route and
// instrumentation.ts, which warms the index at server start.

const proxies = new Map<number, ReturnType<typeof createRpcProxy>>()

/** The log index on disk, so a restart reads only new blocks. INDEX_DIR is a Docker volume in production;
 * locally it defaults to .data next to the app. */
function fileStore(chainId: number) {
  const dir = process.env.INDEX_DIR || '.data'
  const file = join(dir, `log-index-${chainId}.json`)
  return {
    load: () => {
      try {
        return readFileSync(file, 'utf8')
      } catch {
        return undefined
      }
    },
    save: (data: string) => {
      mkdirSync(dir, { recursive: true })
      writeFileSync(`${file}.tmp`, data) // write then rename: a crash never leaves half a file
      renameSync(`${file}.tmp`, file)
    },
  }
}

/** Arc testnet and mainnet only: local anvil is reached directly by the browser. */
export function proxyFor(chainId: number) {
  const upstream = chainId === 31337 ? undefined : chains.find((c) => c.id === chainId)?.rpcUrls.default.http
  if (!upstream) return undefined
  let proxy = proxies.get(chainId)
  if (!proxy) {
    const d = getDeployment(chainId)
    proxy = createRpcProxy({
      upstream,
      allowed: d ? [d.coordinator, d.wrapper, d.blockhashStore, d.batchCoordinator] : [],
      startBlock: d?.deployBlock ?? 0,
      historyBlocks: ARC_LOG_HISTORY_BLOCKS,
      archive: chainId === arcTestnet.id ? ARC_TESTNET_FULL_HISTORY_RPCS : undefined,
      store: fileStore(chainId),
    })
    proxies.set(chainId, proxy)
  }
  return proxy
}
