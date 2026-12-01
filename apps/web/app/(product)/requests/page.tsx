'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { RecentFulfilments } from '@/components/network-status'
import { Button, Input, PageHead, Panel } from '@/components/ui'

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
          const v = value.trim()
          // A 32-byte hex value is usually a transaction hash; /tx falls back to it as a request ID.
          if (/^0x[0-9a-fA-F]{64}$/.test(v)) return router.push(`/tx/${v}`)
          let id: bigint
          try {
            id = BigInt(v)
          } catch {
            return setError('Enter a request ID (decimal or 0x hex) or a transaction hash.')
          }
          if (id < 0n) return setError('Request IDs are never negative.')
          router.push(`/requests/${id}`)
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
