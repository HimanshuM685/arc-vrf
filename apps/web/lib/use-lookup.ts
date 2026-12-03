import { useState, type FormEvent } from 'react'
import { parseLookup, type Lookup } from './format'

/** Shared state for the request-ID / tx-hash search forms. `go` runs with a valid lookup; invalid input
 * sets `error` instead. */
export function useLookupForm(go: (r: Lookup) => void) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  return {
    value,
    error,
    empty: !value.trim(),
    onChange: (v: string) => {
      setValue(v)
      setError('')
    },
    onSubmit: (e: FormEvent) => {
      e.preventDefault()
      const r = parseLookup(value)
      if ('error' in r) return setError(r.error)
      go(r)
    },
  }
}
