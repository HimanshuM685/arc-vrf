'use client'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { Log } from 'viem'
import { useBlockNumber, usePublicClient } from 'wagmi'
import { ev } from '@/lib/events'
import { useDeployment, useLogs } from '@/lib/hooks'

/** Every request and fulfilment log. Same query keys as the request page and network status, so the
 * explorer adds no RPC calls of its own (the /api/rpc proxy answers logs from its index). */
export function useVrfLogs() {
  const { deployment: d } = useDeployment()
  const requested = useLogs(['req-all'], { address: d?.coordinator, event: ev.requested, fromBlock: d?.deployBlock })
  const fulfilled = useLogs(['fulfilled-all'], { address: d?.coordinator, event: ev.fulfilled, fromBlock: d?.deployBlock })
  return { d, requested, fulfilled }
}

/** Latest block (live) and the average block time over the last 1,000 blocks. */
export function useChainPulse() {
  const client = usePublicClient()
  const { data: blockNumber } = useBlockNumber({ watch: true })
  const blocks = useQuery({
    queryKey: ['explorer-blocks', client?.chain.id],
    enabled: !!client,
    refetchInterval: 60_000,
    queryFn: async () => {
      const latest = await client!.getBlock()
      const earlier = await client!.getBlock({ blockNumber: latest.number - 1_000n })
      return { number: latest.number, timestamp: Number(latest.timestamp), avgSec: Number(latest.timestamp - earlier.timestamp) / 1_000 }
    },
  })
  return { blockNumber: blockNumber ?? blocks.data?.number, ...blocks.data, isError: blocks.isError }
}

/** Seconds since the epoch, ticking, for "12 s ago" labels. */
export function useNow(everyMs = 5_000) {
  const [now, setNow] = useState(() => Date.now() / 1_000)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1_000), everyMs)
    return () => clearInterval(t)
  }, [everyMs])
  return now
}

/** A log's block time in seconds. Arc RPCs include blockTimestamp; otherwise estimate it from the block number. */
export function logTime(l: Log, pulse: { number?: bigint; timestamp?: number; avgSec?: number }): number | undefined {
  const ts = (l as { blockTimestamp?: bigint | null }).blockTimestamp
  if (ts != null) return Number(ts)
  if (pulse.number === undefined || pulse.timestamp === undefined || !pulse.avgSec || l.blockNumber == null) return undefined
  return pulse.timestamp - Number(pulse.number - l.blockNumber) * pulse.avgSec
}

export function ago(sec: number | undefined, now: number): string {
  if (sec === undefined) return '…'
  const s = Math.max(0, Math.round(now - sec))
  if (s < 60) return `${s}s ago`
  if (s < 3_600) return `${Math.floor(s / 60)}m ago`
  if (s < 86_400) return `${Math.floor(s / 3_600)}h ago`
  return `${Math.floor(s / 86_400)}d ago`
}

/** Shows a list frozen at what the visitor first saw; newer items wait behind a "N new" button. */
export function useFrozen<T>(items: T[] | undefined) {
  const [seen, setSeen] = useState<number>()
  useEffect(() => {
    if (items && seen === undefined) setSeen(items.length)
  }, [items, seen])
  const count = items?.length ?? 0
  return {
    visible: items ? items.slice(0, seen ?? count) : undefined,
    fresh: seen === undefined ? 0 : count - seen,
    reveal: () => setSeen(count),
  }
}
