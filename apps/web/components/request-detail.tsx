'use client'
import { arcVRFCoordinatorAbi } from '@arc-vrf/sdk'
import { useQuery } from '@tanstack/react-query'
import { concatHex, decodeFunctionData, encodePacked, keccak256, numberToHex, type Hex } from 'viem'
import Link from 'next/link'
import { usePublicClient } from 'wagmi'
import { useOnExplorer } from '@/components/explorer/data'
import { Addr, Badge, Fields, NotDeployed, PageHead, Panel, useCopy } from '@/components/ui'
import { ev } from '@/lib/events'
import { explorerTx, hex, short, usdc } from '@/lib/format'
import { useChain, useDeployment, useLogs } from '@/lib/hooks'

const b32 = (x: bigint) => numberToHex(x, { size: 32 })

/** One request: who asked, the answer, and every step of how its number was made. Shared by the dashboard
 * (/requests/<id>) and the explorer (/request/<id>). Transactions link to the Arc explorer when the chain has
 * one; otherwise they can be copied. Our own /tx view would only send the visitor straight back to this request. */
export function RequestDetail({ raw }: { raw: string }) {
  const { deployment: d } = useDeployment()
  const chain = useChain()
  const onExplorer = useOnExplorer()
  const explorer = chain?.blockExplorers?.default.url
  const client = usePublicClient()
  let requestId: bigint | undefined
  try {
    requestId = BigInt(raw)
  } catch {}

  // requestId isn't indexed on RandomWordsRequested, so filter client-side. Both stop polling once they
  // have what they need: a request and its fulfilment never change afterwards.
  const requested = useLogs(['req-all'], { address: d?.coordinator, event: ev.requested, fromBlock: d?.deployBlock }, {
    refetchMs: (logs) => (logs?.some((l) => l.args.requestId === requestId) ? false : 6000),
  })
  const fulfilled = useLogs(['ful', raw], { address: d?.coordinator, event: ev.fulfilled, args: { requestId }, fromBlock: d?.deployBlock }, {
    refetchMs: (logs) => (logs?.length ? false : 5000),
  })
  const req = requested.data?.find((l) => l.args.requestId === requestId)
  const ful = fulfilled.data?.[0]

  const fulTx = useQuery({
    queryKey: ['tx', ful?.transactionHash],
    enabled: !!ful && !!client,
    queryFn: () => client!.getTransaction({ hash: ful!.transactionHash }),
  })

  if (!d) return <NotDeployed chainName={chain?.name} />
  if (requestId === undefined) return <PageHead title="Not a request ID" />
  if (requested.isLoading) return <PageHead title="Request">Reading the chain…</PageHead>
  // A failed scan isn't proof the request doesn't exist: say the RPC failed, not "not found".
  if (!req && requested.isError) return <PageHead title="Request">Couldn’t reach the Arc RPC. Retrying…</PageHead>
  if (!req) return <PageHead title="Request not found">No request with this ID on {chain?.name}.</PageHead>

  const seed = BigInt(keccak256(encodePacked(['uint256', 'bytes32'], [req.args.preSeed!, req.blockHash])))
  let proof: { gamma: readonly [bigint, bigint]; c: bigint; s: bigint; pk: readonly [bigint, bigint] } | undefined
  if (fulTx.data && fulTx.data.to?.toLowerCase() === d.coordinator.toLowerCase()) {
    try {
      const dec = decodeFunctionData({ abi: arcVRFCoordinatorAbi, data: fulTx.data.input })
      if (dec.functionName === 'fulfillRandomWords') proof = dec.args[0] as typeof proof
    } catch {}
  }
  const randomness = ful?.args.outputSeed
  const words =
    randomness !== undefined
      ? Array.from({ length: req.args.numWords! }, (_, i) => BigInt(keccak256(concatHex([b32(randomness), b32(BigInt(i))]))))
      : []
  const gammaOk = proof && randomness !== undefined && BigInt(keccak256(concatHex([b32(3n), b32(proof.gamma[0]), b32(proof.gamma[1])]))) === randomness

  // The subscription page lives on the main domain. On the explorer host /subscriptions redirects there, and a
  // client-side (RSC) navigation can't follow that across origins, so use a plain <a> only there.
  const subHref = `/subscriptions/${req.args.subId}`
  const subText = <span className="hex">{short(req.args.subId, 8, 6)}</span>
  const subLink = onExplorer ? (
    <a href={subHref} className="text-accent underline-offset-4 hover:underline">{subText}</a>
  ) : (
    <Link href={subHref} className="text-accent underline-offset-4 hover:underline">{subText}</Link>
  )

  return (
    <>
      <PageHead title="Request">
        <span className="hex break-all text-base text-ink">{requestId.toString()}</span>
      </PageHead>
      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Asked" aside={<span>block {req.blockNumber.toLocaleString('en')}</span>}>
          <Fields
            rows={[
              ['Consumer', <Addr key="s" value={req.args.sender} explorer={explorer} />],
              ['Subscription', subLink],
              ['Words', String(req.args.numWords)],
              ['Callback gas', req.args.callbackGasLimit!.toLocaleString('en')],
              ['Confirmations', String(req.args.minimumRequestConfirmations)],
              ['Transaction', <TxCell key="t" h={req.transactionHash} explorer={explorer} />],
            ]}
          />
        </Panel>
        <Panel
          title="Answered"
          aside={!ful ? <Badge tone="waiting">Waiting for proof</Badge> : ful.args.success ? <Badge tone="verified">Delivered</Badge> : <Badge tone="fault">Callback reverted, still charged</Badge>}
        >
          {ful ? (
            <Fields
              rows={[
                ['Block', `${ful.blockNumber.toLocaleString('en')} (${(ful.blockNumber - req.blockNumber).toString()} after request)`],
                ['Charged', `${usdc(ful.args.payment)} USDC`],
                ['Transaction', <TxCell key="t" h={ful.transactionHash} explorer={explorer} />],
              ]}
            />
          ) : (
            <p className="text-muted">The node answers as soon as the request block is final (Arc: on inclusion). This page updates by itself.</p>
          )}
        </Panel>
      </div>

      <Panel title="How this number was made" className="mt-5">
        <ol className="space-y-4">
          <Step n={1} label="preSeed (from the request)" value={hex(req.args.preSeed!)} />
          <Step n={2} label={`Hash of request block ${req.blockNumber.toLocaleString('en')}`} value={req.blockHash} />
          <Step n={3} label="seed = keccak256(preSeed ‖ blockHash)" value={hex(seed)} />
          {proof && <Step n={4} label="γ, the proven curve point" value={`${hex(proof.gamma[0])}\n${hex(proof.gamma[1])}`} />}
          {randomness !== undefined && (
            <Step n={proof ? 5 : 4} label="randomness = keccak256(3, γ), checked on-chain" value={hex(randomness)} extra={gammaOk ? <Badge tone="verified">Matches γ</Badge> : undefined} />
          )}
          {words.map((w, i) => (
            <Step key={i} n={(proof ? 6 : 5) + i} label={`words[${i}] = keccak256(randomness, ${i})`} value={hex(w)} />
          ))}
        </ol>
      </Panel>
    </>
  )
}

/** Arc explorer link when the chain has one; otherwise a copy button, so the hash is still usable. */
function TxCell({ h, explorer }: { h: Hex; explorer?: string }) {
  const url = explorerTx(explorer, h)
  const [done, copy] = useCopy(h)
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      <span className="hex">{short(h)}</span>
      {url ? (
        <a className="text-xs text-muted underline-offset-4 hover:text-ink hover:underline" href={url} target="_blank" rel="noreferrer">
          Arc explorer ↗
        </a>
      ) : (
        <button type="button" onClick={copy} className="text-xs text-muted underline-offset-4 hover:text-ink hover:underline">
          {done ? 'Copied' : 'Copy hash'}
        </button>
      )}
    </span>
  )
}

function Step({ n, label, value, extra }: { n: number; label: string; value: string; extra?: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_1fr] gap-x-3">
      <span className="font-mono text-sm font-medium">{String(n).padStart(2, '0')}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 text-[0.95rem]">
          <span className="font-medium">{label}</span>
          {extra}
        </div>
        <p className="hex mt-1.5 whitespace-pre-line rounded-md bg-code px-3 py-2">{value}</p>
      </div>
    </li>
  )
}
