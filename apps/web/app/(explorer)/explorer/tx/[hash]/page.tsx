'use client'
import { useParams } from 'next/navigation'
import { useCallback } from 'react'
import { ExplorerSearch } from '@/components/explorer/search'
import { useExplorerHref } from '@/components/explorer/data'
import { TxLookup } from '@/components/tx-lookup'

export default function ExplorerTxPage() {
  const { hash } = useParams<{ hash: string }>()
  const href = useExplorerHref()
  const requestHref = useCallback((id: string) => href(`/request/${id}`), [href])
  return (
    <>
      <ExplorerSearch compact />
      <TxLookup raw={hash} requestHref={requestHref} />
    </>
  )
}
