'use client'
import { useParams } from 'next/navigation'
import { RequestDetail } from '@/components/request-detail'

export default function RequestPage() {
  const { requestId } = useParams<{ requestId: string }>()
  return <RequestDetail raw={requestId} />
}
