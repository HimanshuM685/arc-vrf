'use client'
import { useParams } from 'next/navigation'
import { TxLookup } from '@/components/tx-lookup'

const requestHref = (id: string) => `/requests/${id}`

export default function TxPage() {
  const { hash } = useParams<{ hash: string }>()
  return <TxLookup raw={hash} requestHref={requestHref} />
}
