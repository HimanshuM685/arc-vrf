import { ARC_LOG_HISTORY_BLOCKS, ARC_TESTNET_FULL_HISTORY_RPCS, arcTestnet, chains, getDeployment } from '@arc-vrf/sdk'
import { createRpcProxy } from './rpc-proxy.ts'

// One RPC proxy (with its log index) per chain, per server process. Shared by the /api/rpc route and
// instrumentation.ts, which warms the index at server start.

const proxies = new Map<number, ReturnType<typeof createRpcProxy>>()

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
    })
    proxies.set(chainId, proxy)
  }
  return proxy
}
