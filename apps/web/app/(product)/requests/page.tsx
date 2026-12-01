'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { RecentFulfilments } from '@/components/network-status'
import { Button, Input, PageHead, Panel } from '@/components/ui'
import { parseLookup } from '@/lib/format'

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
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  return (
    <Panel title="Trace a request" className="self-start">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          const r = parseLookup(value)
          if ('error' in r) return setError(r.error)
          router.push(r.kind === 'tx' ? `/tx/${r.hash}` : `/requests/${r.id}`)
        }}
      >
        <Input
          label="Request ID or transaction hash"
          placeholder="Decimal, 0x hex, or 0x… tx hash"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError('')
          }}
          hint="The request ID from your contract’s RandomWordsRequested event, or the hash of the transaction that made or answered it."
        />
        <div>
          <Button type="submit" disabled={!value.trim()}>
            Trace
          </Button>
        </div>
      </form>
      {error && (
        <p className="alert mt-3 text-sm" role="alert">
          {error}
        </p>
      )}
    </Panel>
  )
}
