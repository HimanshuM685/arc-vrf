'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { parseLookup } from '@/lib/format'
import { useExplorerHref } from './data'

/** One search box for request IDs and transaction hashes. `compact`: the slim bar above detail pages. */
export function ExplorerSearch({ compact = false }: { compact?: boolean }) {
  const router = useRouter()
  const href = useExplorerHref()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const form = (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        const r = parseLookup(value)
        if ('error' in r) return setError(r.error)
        router.push(href(r.kind === 'tx' ? `/tx/${r.hash}` : `/request/${r.id}`))
      }}
    >
      <label className="relative block">
        <span className="sr-only">Search by request ID or transaction hash</span>
        <svg className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="9" cy="9" r="6" stroke="currentColor" strokeWidth="1.8" />
          <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError('')
          }}
          placeholder="Request ID or tx hash"
          spellCheck={false}
          autoComplete="off"
          className={`w-full rounded-xl border border-rule bg-code pr-24 pl-11 font-mono text-sm text-ink outline-none transition-colors focus:border-accent ${compact ? 'h-11' : 'h-12 sm:h-13'}`}
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="absolute top-1/2 right-1.5 h-8 -translate-y-1/2 rounded-lg bg-accent px-3.5 text-sm font-medium text-app transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Search
        </button>
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-fault">
          {error}
        </p>
      )}
    </form>
  )
  return compact ? <div className="mb-8">{form}</div> : form
}
