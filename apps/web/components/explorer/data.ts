'use client'
import { useQuery } from '@tanstack/react-query'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import type { Log } from 'viem'
import { useBlockNumber, usePublicClient } from 'wagmi'
import { ev } from '@/lib/events'
import { useDeployment, useLogs } from '@/lib/hooks'

/** Every request and fulfilment log. Same query keys as the request page and network status, so the
 * explorer adds no RPC calls of its own (the /api/rpc proxy answers logs from its index). */
export function useVrfLogs() {
  const { chainId, deployment: d } = useDeployment()
  const requested = useLogs(['req-all'], { address: d?.coordinator, event: ev.requested, fromBlock: d?.deployBlock })
  const fulfilled = useLogs(['fulfilled-all'], { address: d?.coordinator, event: ev.fulfilled, fromBlock: d?.deployBlock })
  return { chainId, d, requested, fulfilled }
}

/** Average block time over the last 1,000 blocks (fewer on a young chain), refreshed every minute. No
 * block subscription here, so the page doesn't re-render on every block. `est` is react-query data, so it
 * keeps its identity between refetches: safe as a memo dependency. */
export function useChainEstimate() {
  const client = usePublicClient()
  const blocks = useQuery({
    queryKey: ['explorer-blocks', client?.chain.id],
    enabled: !!client,
    refetchInterval: 60_000,
    queryFn: async () => {
      const latest = await client!.getBlock()
      const span = latest.number < 1_000n ? latest.number : 1_000n
      const earlier = span > 0n ? await client!.getBlock({ blockNumber: latest.number - span }) : latest
      const avgSec = span > 0n ? Number(latest.timestamp - earlier.timestamp) / Number(span) : undefined
      return { number: latest.number, timestamp: Number(latest.timestamp), avgSec }
    },
  })
  return { est: blocks.data, isError: blocks.isError }
}

/** Latest block number, live. Only the component that shows it subscribes. `fallback` covers the first
 * moments before the subscription answers. */
export function useLatestBlock(fallback?: bigint) {
  const { data } = useBlockNumber({ watch: true })
  return data ?? fallback
}

export type ChainEstimate = NonNullable<ReturnType<typeof useChainEstimate>['est']>

/** Seconds since the epoch, ticking, for "12 s ago" labels. Undefined until mounted, so the server render
 * and hydration agree. */
export function useNow(everyMs = 5_000) {
  const [now, setNow] = useState<number>()
  useEffect(() => {
    setNow(Date.now() / 1_000)
    const t = setInterval(() => setNow(Date.now() / 1_000), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

/** A log's block time in seconds. Arc RPCs include blockTimestamp; otherwise estimate it from the block number. */
export function logTime(l: Log, pulse?: { number: bigint; timestamp: number; avgSec?: number }): number | undefined {
  const ts = (l as { blockTimestamp?: bigint | null }).blockTimestamp
  if (ts != null) return Number(ts)
  if (pulse?.avgSec === undefined || l.blockNumber == null) return undefined
  return pulse.timestamp - Number(pulse.number - l.blockNumber) * pulse.avgSec
}

export function ago(sec: number | undefined, now: number | undefined): string {
  if (sec === undefined || now === undefined) return '…'
  const s = Math.max(0, Math.round(now - sec))
  if (s < 60) return `${s}s ago`
  if (s < 3_600) return `${Math.floor(s / 60)}m ago`
  if (s < 86_400) return `${Math.floor(s / 3_600)}h ago`
  return `${Math.floor(s / 86_400)}d ago`
}

/** Shows a list frozen at what the visitor first saw; newer items wait behind a "N new" button. `key` names
 * the dataset (chain + coordinator): a new one starts a fresh freeze. */
export function useFrozen<T>(items: T[] | undefined, key: string) {
  const [frozen, setFrozen] = useState<{ key: string; n: number }>()
  const seen = frozen?.key === key ? frozen.n : undefined
  useEffect(() => {
    if (items && seen === undefined) setFrozen({ key, n: items.length })
  }, [items, seen, key])
  const count = items?.length ?? 0
  return {
    visible: items ? items.slice(0, seen ?? count) : undefined,
    fresh: seen === undefined ? 0 : count - seen,
    reveal: () => setFrozen({ key, n: count }),
  }
}

/** True on the explorer app (pages under /explorer, served on explorer.<domain> by next.config.ts rewrites). */
export function useOnExplorer() {
  return usePathname().startsWith('/explorer')
}

/** Explorer links: pretty paths on explorer.<domain> (rewritten in next.config.ts), /explorer/... elsewhere.
 * Memoized on the base so callers can list it as an effect or callback dependency. */
export function useExplorerHref() {
  const base = useOnExplorer() ? '/explorer' : ''
  return useCallback((path: string) => (base && path === '/' ? base : base + path), [base])
}
