'use client'
import { useRouter } from 'next/navigation'
import { RecentFulfilments } from '@/components/network-status'
import { Button, Input, PageHead, Panel } from '@/components/ui'
import { useLookupForm } from '@/lib/use-lookup'

export default function RequestsPage() {
  return (
    <>
      <PageHead title="Requests">
        Look up any request to see who asked, what it cost, and every step of how its number was made.
      </PageHead>
      <div className="grid gap-5 xl:grid-cols-[1fr_1.3fr]">
        <TraceRequest />
        <RecentFulfilments limit={12} />
      </div>
    </>
  )
}

function TraceRequest() {
  const router = useRouter()
  const lookup = useLookupForm((r) => router.push(r.kind === 'tx' ? `/tx/${r.hash}` : `/requests/${r.id}`))
  return (
    <Panel title="Trace a request" className="self-start">
      <form className="flex flex-col gap-4" onSubmit={lookup.onSubmit}>
        <Input
          label="Request ID or transaction hash"
          placeholder="Decimal, 0x hex, or 0x… tx hash"
          value={lookup.value}
          onChange={(e) => lookup.onChange(e.target.value)}
          hint="The request ID from your contract’s RandomWordsRequested event, or the hash of the transaction that made or answered it."
        />
        <div>
          <Button type="submit" disabled={lookup.empty}>
            Trace
          </Button>
        </div>
      </form>
      {lookup.error && (
        <p className="alert mt-3 text-sm" role="alert">
          {lookup.error}
        </p>
      )}
    </Panel>
  )
}
