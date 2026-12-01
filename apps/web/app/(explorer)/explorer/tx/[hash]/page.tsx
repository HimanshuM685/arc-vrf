'use client'
import { useParams } from 'next/navigation'
import { ExplorerSearch } from '@/components/explorer/search'
import { TxLookup } from '@/components/tx-lookup'

const requestHref = (id: string) => `/request/${id}`

export default function ExplorerTxPage() {
  const { hash } = useParams<{ hash: string }>()
  return (
    <>
      <ExplorerSearch compact />
      <TxLookup raw={hash} requestHref={requestHref} />
    </>
  )
}
