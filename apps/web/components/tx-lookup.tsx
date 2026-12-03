'use client'
import { arcVRFCoordinatorAbi } from '@arc-vrf/sdk'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { parseEventLogs, TransactionNotFoundError, TransactionReceiptNotFoundError, type Hex } from 'viem'
import { usePublicClient } from 'wagmi'
import { NotDeployed, PageHead, Panel } from '@/components/ui'
import { explorerTx, short } from '@/lib/format'
import { useChain, useDeployment } from '@/lib/hooks'

/** /tx/<hash>: finds the VRF request a transaction made or answered and opens it. Anything else is
 * sent to the normal Arc explorer. A 32-byte value that isn't a transaction at all is tried as a request ID. */
export function TxLookup({ raw, requestHref }: { raw: string; requestHref: (id: string) => string }) {
  const router = useRouter()
  const { chainId, deployment: d } = useDeployment()
  const chain = useChain()
  const client = usePublicClient()
  const valid = /^0x[0-9a-fA-F]{64}$/.test(raw)

  // Not mined yet: keep checking, so the page resolves when the transaction lands.
  const receipt = useQuery({
    queryKey: ['receipt', chainId, raw],
    enabled: !!client && !!d && valid,
    refetchInterval: (q) => (q.state.data === null ? 3_000 : false),
    queryFn: async () => {
      try {
        return await client!.getTransactionReceipt({ hash: raw as Hex })
      } catch (e) {
        if (e instanceof TransactionReceiptNotFoundError) return null
        throw e
      }
    },
  })

  // No receipt: either pending (the RPC knows the transaction) or unknown. Only unknown may be a request ID.
  const pending = useQuery({
    queryKey: ['pending-tx', chainId, raw],
    enabled: !!client && !!d && valid && receipt.data === null,
    queryFn: async () => {
      try {
        return await client!.getTransaction({ hash: raw as Hex })
      } catch (e) {
        if (e instanceof TransactionNotFoundError) return null
        throw e
      }
    },
  })

  const ids =
    receipt.data && d
      ? [
          ...new Set(
            parseEventLogs({
              abi: arcVRFCoordinatorAbi,
              eventName: ['RandomWordsRequested', 'RandomWordsFulfilled'],
              logs: receipt.data.logs.filter((l) => l.address.toLowerCase() === d.coordinator.toLowerCase()),
            }).map((l) => l.args.requestId),
          ),
        ]
      : []

  const waiting = receipt.data === null && pending.data === undefined
  const inMempool = receipt.data === null && !!pending.data
  const unknown = receipt.data === null && pending.data === null
  // One request: open it. Unknown transaction: the value may be a request ID written in hex.
  const target = ids.length === 1 ? ids[0]!.toString() : unknown ? BigInt(raw).toString() : undefined
  useEffect(() => {
    if (target) router.replace(requestHref(target))
  }, [target, router, requestHref])

  if (!d) return <NotDeployed chainName={chain?.name} />
  if (!valid) return <PageHead title="Not a transaction hash">Expected 0x followed by 64 hex characters.</PageHead>
  if (receipt.isError || pending.isError) return <PageHead title="Transaction">Couldn’t reach the Arc RPC. Retrying…</PageHead>
  if (receipt.isLoading || waiting || target) return <PageHead title="Transaction">Reading the chain…</PageHead>
  if (inMempool) return <PageHead title="Transaction">Pending. This transaction isn’t in a block yet; this page updates when it is.</PageHead>

  const onExplorer = explorerTx(chain?.blockExplorers?.default.url, raw)
  if (ids.length === 0) {
    return (
      <PageHead title="Not an Arc VRF transaction">
        This transaction didn’t request or deliver randomness through Arc VRF.{' '}
        {onExplorer && (
          <a href={onExplorer} className="text-ink underline underline-offset-4">
            Open it on the Arc explorer ↗
          </a>
        )}
      </PageHead>
    )
  }
  return (
    <>
      <PageHead title="Transaction">
        <span className="hex break-all text-base text-ink">{raw}</span>
      </PageHead>
      <Panel title={`${ids.length} requests in this transaction`}>
        <ul className="divide-y divide-rule">
          {ids.map((id) => (
            <li key={id.toString()}>
              <Link href={requestHref(id.toString())} className="hex flex min-h-11 items-center underline-offset-4 hover:underline">
                {short(id, 10, 8)} →
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  )
}
