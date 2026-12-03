'use client'
import { useParams } from 'next/navigation'
import { ExplorerSearch } from '@/components/explorer/search'
import { RequestDetail } from '@/components/request-detail'

export default function ExplorerRequestPage() {
  const { id } = useParams<{ id: string }>()
  return (
    <>
      <ExplorerSearch compact />
      <RequestDetail raw={id} onExplorer />
    </>
  )
}
