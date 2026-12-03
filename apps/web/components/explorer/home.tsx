'use client'
import Link from 'next/link'
import { useMemo, useState, type ReactNode } from 'react'
import { Badge, NotDeployed, useCopy } from '@/components/ui'
import { short, usdc } from '@/lib/format'
import { useChain } from '@/lib/hooks'
import { ago, logTime, useChainEstimate, useExplorerHref, useFrozen, useLatestBlock, useNow, useVrfLogs, type ChainEstimate } from './data'
import { ExplorerSearch } from './search'

const DAY = 86_400

export function ExplorerHome() {
  const vrf = useVrfLogs()
  const { requested, fulfilled } = vrf
  const { est, isError: pulseError } = useChainEstimate()
  const chain = useChain()
  const failed = requested.isError || fulfilled.isError || pulseError

  const stats = useMemo(() => {
    const req = requested.data
    const ful = fulfilled.data
    if (!req || !ful) return undefined
    const asked = new Map(req.map((l) => [l.args.requestId, l]))
    const waits = ful
      .map((f) => {
        const r = asked.get(f.args.requestId)
        const a = r && logTime(r, est)
        const b = logTime(f, est)
        return a !== undefined && b !== undefined ? b - a : undefined
      })
      .filter((x): x is number => x !== undefined)
      .sort((x, y) => x - y)
    const delivered = ful.filter((f) => f.args.success).length
    const fees = ful.reduce((s, f) => s + (f.args.payment ?? 0n), 0n)
    return {
      total: req.length,
      delivered,
      rate: ful.length ? (delivered / ful.length) * 100 : undefined,
      medianWait: waits.length ? median(waits) : undefined,
      avgFee: ful.length ? fees / BigInt(ful.length) : undefined,
    }
  }, [requested.data, fulfilled.data, est])

  // Chart waits until every request has a time, instead of drawing a fake 0 while block times load.
  const times = useMemo(() => {
    const t = requested.data?.map((l) => logTime(l, est))
    return t?.every((x) => x !== undefined) ? (t as number[]) : undefined
  }, [requested.data, est])

  return (
    <div className="space-y-8">
      <section className="explorer-hero overflow-hidden rounded-2xl border border-rule px-5 py-8 sm:px-8 sm:py-10">
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Arc VRF Explorer</h1>
        <p className="mt-2 max-w-[60ch] text-[0.95rem] text-white/75">
          Every random number requested on Arc Testnet, who asked, what it cost, and the proof behind it.
        </p>
        <div className="mt-6 max-w-4xl">
          <ExplorerSearch />
        </div>
      </section>

      {failed && (
        <p role="alert" className="rounded-lg border border-fault/40 bg-fault/10 px-4 py-3 text-sm text-fault">
          Couldn’t reach the Arc RPC. Retrying…
        </p>
      )}

      {!vrf.d ? (
        <NotDeployed chainName={chain?.name} />
      ) : (
        <>
      <section aria-label="Network stats" className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <LatestBlockStat fallback={est?.number} />
          <Stat icon={<IconClock />} label="Avg block time" value={est?.avgSec !== undefined ? `${est.avgSec.toFixed(2)}s` : undefined} />
          <Stat icon={<IconDice />} label="Total requests" value={stats?.total.toLocaleString('en')} />
          <Stat
            icon={<IconCheck />}
            label="Delivered"
            value={stats?.delivered.toLocaleString('en')}
            note={stats?.rate !== undefined ? `${stats.rate.toFixed(stats.rate === 100 ? 0 : 1)}% succeeded` : undefined}
          />
          <Stat icon={<IconBolt />} label="Median answer time" value={stats?.medianWait !== undefined ? seconds(stats.medianWait) : stats ? '–' : undefined} />
          <Stat icon={<IconCoin />} label="Avg fee per request" value={stats?.avgFee !== undefined ? `${usdc(stats.avgFee, 4)} USDC` : stats ? '–' : undefined} />
        </div>
        <DailyChart times={times} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)]">
        <LatestRequests vrf={vrf} est={est} />
        <LatestFulfilments vrf={vrf} est={est} />
      </div>
        </>
      )}
    </div>
  )
}

const seconds = (s: number) => (s < 60 ? `${s.toFixed(s < 10 ? 1 : 0)}s` : `${Math.round(s / 60)}m`)

/** Middle value; for an even count, the mean of the two middle values. `sorted` must be ascending. */
function median(sorted: number[]) {
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** Its own component so the per-block subscription re-renders only this stat. */
function LatestBlockStat({ fallback }: { fallback?: bigint }) {
  const block = useLatestBlock(fallback)
  return <Stat icon={<IconCube />} label="Latest block" value={block?.toLocaleString('en')} />
}

function Stat({ icon, label, value, note }: { icon: ReactNode; label: string; value?: string; note?: string }) {
  return (
    <div className="flex min-w-0 items-start gap-3 rounded-xl border border-rule bg-panel px-4 py-3.5 sm:px-5 sm:py-4">
      <span className="mt-0.5 hidden text-accent sm:block">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-muted sm:text-sm">{label}</p>
        <p className="mt-0.5 truncate font-mono text-lg font-semibold tabular-nums text-ink sm:text-xl">
          {value ?? <span className="explorer-skeleton inline-block h-5 w-20 align-middle" aria-label="Loading" />}
        </p>
        {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
      </div>
    </div>
  )
}

/** Requests per UTC day for the last 14 days, as an area chart with a tooltip per day. */
function DailyChart({ times }: { times?: number[] }) {
  const [active, setActive] = useState<number>()
  // Day buckets only change once a day, so the clock here ticks once a minute. Before mount (now undefined)
  // the buckets are a placeholder: the skeleton shows and labels are hidden, so hydration matches.
  const now = useNow(60_000)
  const today = Math.floor((now ?? 0) / DAY)
  const days = useMemo(() => {
    const counts = Array.from({ length: 14 }, (_, i) => ({ day: today - 13 + i, count: 0 }))
    for (const t of times ?? []) {
      const i = Math.floor(t / DAY) - (today - 13)
      if (i >= 0 && i < 14) counts[i]!.count++
    }
    return counts
  }, [times, today])
  const ready = times && now !== undefined

  const W = 560
  const H = 150
  const max = Math.max(1, ...days.map((d) => d.count))
  const pts = days.map((d, i) => [(i / (days.length - 1)) * W, H - 8 - (d.count / max) * (H - 24)] as const)
  // Smooth line through the points (Catmull-Rom as cubic Béziers), control points clamped to the plot so the
  // curve never dips below zero next to a peak.
  const base = H - 8
  const cy = (y: number) => Math.min(base, Math.max(4, y))
  const line = pts
    .map(([x, y], i) => {
      if (i === 0) return `M${x},${y}`
      const [x0, y0] = pts[i - 2] ?? pts[i - 1]!
      const [x1, y1] = pts[i - 1]!
      const [x3, y3] = pts[i + 1] ?? [x, y]
      return `C${x1 + (x - x0) / 6},${cy(y1 + (y - y0) / 6)} ${x - (x3 - x1) / 6},${cy(y - (y3 - y1) / 6)} ${x},${y}`
    })
    .join(' ')
  const label = (day: number) => new Date(day * DAY * 1_000).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const total = days.reduce((s, d) => s + d.count, 0)
  // Screen readers get the per-day counts as a list; the SVG is decorative (hover only, no focus stops).
  const summary = `Requests per day over the last 14 days: ${total} in total, most on one day ${total ? max : 0}.`

  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-rule bg-panel p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted">Daily requests</p>
        <p className="text-xs text-muted">last 14 days</p>
      </div>
      <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-ink">
        {ready ? (active === undefined ? total : days[active]!.count).toLocaleString('en') : <span className="explorer-skeleton inline-block h-8 w-16 align-middle" aria-label="Loading" />}
      </p>
      <p className="text-xs text-muted">{active === undefined ? 'in the last 14 days' : `on ${label(days[active]!.day)} (UTC)`}</p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="mt-3 h-36 w-full flex-1"
        aria-hidden="true"
        focusable="false"
        onMouseLeave={() => setActive(undefined)}
      >
        <defs>
          <linearGradient id="explorer-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#explorer-area)" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {active !== undefined && (
          <line x1={pts[active]![0]} x2={pts[active]![0]} y1="0" y2={H} stroke="var(--muted)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        )}
        {days.map((d, i) => (
          <rect
            key={d.day}
            x={(i - 0.5) * (W / (days.length - 1))}
            y="0"
            width={W / (days.length - 1)}
            height={H}
            fill="transparent"
            onMouseEnter={() => setActive(i)}
          />
        ))}
      </svg>
      {ready && (
        <ul className="sr-only" aria-label={summary}>
          {days.map((d) => (
            <li key={d.day}>{`${label(d.day)}: ${d.count} requests`}</li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex justify-between text-[0.7rem] text-muted">
        <span>{ready && label(days[0]!.day)}</span>
        <span>{ready && label(days[days.length - 1]!.day)}</span>
      </div>
    </div>
  )
}

function ListShell({ title, live, fresh, onReveal, children }: { title: string; live: boolean; fresh: number; onReveal: () => void; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <div className="mb-3 flex items-center gap-2.5">
        <h2 className="text-lg font-semibold">{title}</h2>
        {live && (
          <span className="inline-flex items-center gap-1.5 text-xs text-verified">
            <span className="size-1.5 animate-pulse rounded-full bg-verified" aria-hidden="true" />
            live
          </span>
        )}
      </div>
      {fresh > 0 && (
        <button
          type="button"
          onClick={onReveal}
          className="mb-2 w-full rounded-lg border border-rule bg-accent-soft px-4 py-2.5 text-left text-sm text-ink transition-colors hover:border-accent"
        >
          {fresh} more {fresh === 1 ? 'has' : 'have'} come in. Show
        </button>
      )}
      <div className="overflow-hidden rounded-xl border border-rule bg-panel">{children}</div>
    </section>
  )
}

function Empty({ loading, error, children }: { loading: boolean; error: boolean; children: ReactNode }) {
  // A failed query is not an empty list: say so, instead of "No requests yet." under the RPC banner.
  if (error) return <p role="alert" className="px-4 py-10 text-center text-sm text-fault">Couldn’t reach the Arc RPC. Retrying…</p>
  return loading ? (
    <ul aria-label="Loading">
      {Array.from({ length: 5 }, (_, i) => (
        <li key={i} className="space-y-2 border-t border-rule px-4 py-4 first:border-t-0">
          <span className="explorer-skeleton block h-4 w-1/2" />
          <span className="explorer-skeleton block h-3 w-3/4" />
        </li>
      ))}
    </ul>
  ) : (
    <p className="px-4 py-10 text-center text-sm text-muted">{children}</p>
  )
}

type Shared = { vrf: ReturnType<typeof useVrfLogs>; est?: ChainEstimate }

function LatestRequests({ vrf: { chainId, d, requested, fulfilled }, est }: Shared) {
  const href = useExplorerHref()
  const now = useNow()
  const { visible, fresh, reveal } = useFrozen(requested.data, `${chainId}:${d?.coordinator}`)
  const answered = new Map(fulfilled.data?.map((f) => [f.args.requestId, f.args.success]))
  const rows = [...(visible ?? [])].reverse().slice(0, 8)
  return (
    <ListShell title="Latest requests" live={!!requested.data} fresh={fresh} onReveal={reveal}>
      {rows.length === 0 ? (
        // Unseen items behind the button mean the list isn't empty: don't say "No requests yet."
        fresh === 0 && <Empty loading={requested.isLoading} error={requested.isError}>No requests yet.</Empty>
      ) : (
        <ul>
          {rows.map((l) => {
            const ok = answered.get(l.args.requestId)
            return (
              <li key={`${l.transactionHash}-${l.logIndex}`} className="border-t border-rule px-4 py-3.5 first:border-t-0">
                <div className="flex items-center justify-between gap-3">
                  <Link href={href(`/request/${l.args.requestId}`)} className="flex min-w-0 items-center gap-2 font-mono text-sm text-accent hover:underline">
                    <span className={`size-2 shrink-0 rounded-full ${ok === undefined ? 'bg-waiting' : ok ? 'bg-verified' : 'bg-fault'}`} aria-hidden="true" />
                    <span className="truncate">{short(l.args.requestId, 8, 6)}</span>
                    <span className="sr-only">{ok === undefined ? 'waiting' : ok ? 'delivered' : 'callback reverted'}</span>
                  </Link>
                  <span className="shrink-0 text-xs text-muted">{ago(logTime(l, est), now)}</span>
                </div>
                <dl className="mt-1.5 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-y-0.5 text-xs">
                  <dt className="text-muted">Consumer</dt>
                  <dd className="truncate font-mono">{short(l.args.sender)}</dd>
                  <dt className="text-muted">Words</dt>
                  <dd className="font-mono">{l.args.numWords}</dd>
                </dl>
              </li>
            )
          })}
        </ul>
      )}
    </ListShell>
  )
}

function LatestFulfilments({ vrf: { chainId, d, fulfilled }, est }: Shared) {
  const href = useExplorerHref()
  const now = useNow()
  const { visible, fresh, reveal } = useFrozen(fulfilled.data, `${chainId}:${d?.coordinator}`)
  const rows = [...(visible ?? [])].reverse().slice(0, 8)
  return (
    <ListShell title="Latest fulfilments" live={!!fulfilled.data} fresh={fresh} onReveal={reveal}>
      {rows.length === 0 ? (
        // Unseen items behind the button mean the list isn't empty: don't say "No answers yet."
        fresh === 0 && <Empty loading={fulfilled.isLoading} error={fulfilled.isError}>No answers yet.</Empty>
      ) : (
        <ul>
          {rows.map((l) => (
            <li key={`${l.transactionHash}-${l.logIndex}`} className="grid gap-x-6 gap-y-2 border-t border-rule px-4 py-3.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={l.args.success ? 'verified' : 'fault'}>{l.args.success ? 'Delivered' : 'Callback reverted'}</Badge>
                  <span className="text-xs text-muted">{ago(logTime(l, est), now)}</span>
                </div>
                <div className="flex min-w-0 items-center gap-1.5 font-mono text-sm">
                  <svg className="size-3.5 shrink-0 text-muted" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M2 5h10l-3-3M14 11H4l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <Link href={href(`/tx/${l.transactionHash}`)} className="truncate text-accent hover:underline">
                    {short(l.transactionHash, 14, 6)}
                  </Link>
                  <Copy value={l.transactionHash} />
                </div>
              </div>
              <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-y-0.5 text-xs sm:min-w-56">
                <dt className="text-muted">Request</dt>
                <dd className="truncate font-mono">
                  <Link href={href(`/request/${l.args.requestId}`)} className="text-accent hover:underline">
                    {short(l.args.requestId, 6, 4)}
                  </Link>
                </dd>
                <dt className="text-muted">Charged</dt>
                <dd className="font-mono tabular-nums">{usdc(l.args.payment, 6)} USDC</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </ListShell>
  )
}

function Copy({ value }: { value: string }) {
  const [done, copy] = useCopy(value)
  return (
    <button
      type="button"
      aria-label={done ? 'Copied' : 'Copy'}
      title={done ? 'Copied' : 'Copy'}
      onClick={copy}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-accent-soft hover:text-ink"
    >
      {done ? (
        <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m3 8.5 3 3 7-7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M10.5 3V2.5A1.5 1.5 0 0 0 9 1H3.5A1.5 1.5 0 0 0 2 2.5V8a1.5 1.5 0 0 0 1.5 1.5H4" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      )}
    </button>
  )
}

const icon = (d: ReactNode) => (
  <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)
const IconCube = () => icon(<><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>)
const IconClock = () => icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>)
const IconDice = () => icon(<><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1" fill="currentColor" /><circle cx="15" cy="15" r="1" fill="currentColor" /><circle cx="15" cy="9" r="1" fill="currentColor" /><circle cx="9" cy="15" r="1" fill="currentColor" /></>)
const IconCheck = () => icon(<><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.5 2.5 2.5 4.5-5" /></>)
const IconBolt = () => icon(<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />)
const IconCoin = () => icon(<><circle cx="12" cy="12" r="8.5" /><path d="M14.5 9.5c-.5-1-1.4-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.9 2.5 2-1 2-2.5 2c-1.2 0-2.1-.6-2.5-1.5M12 6.5V8M12 16v1.5" /></>)
