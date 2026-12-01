'use client'
import { useParams } from 'next/navigation'
import { ExplorerSearch } from '@/components/explorer/search'
import { RequestDetail } from '@/components/request-detail'

const txHref = (hash: string) => `/tx/${hash}`

export default function ExplorerRequestPage() {
  const { id } = useParams<{ id: string }>()
  return (
    <>
      <ExplorerSearch compact />
      <RequestDetail raw={id} txHref={txHref} />
    </>
  )
}
