'use client'
import { ConnectButton } from '@rainbow-me/rainbowkit'
import Link from 'next/link'
import { useChains } from 'wagmi'
import { useDeployment } from '@/lib/hooks'
import { CurveMark } from '../primitives'
import { useExplorerHref } from './data'

// Plain <a> for the main-site pages: on the explorer host they redirect to the main domain, which a
// client-side (RSC) navigation can't follow across origins.
const out = 'hidden text-sm text-muted transition-colors hover:text-ink sm:inline'

/** Explorer app bar: wordmark, network, links back to the dashboard and docs, wallet. */
export function ExplorerTopBar() {
  const href = useExplorerHref()
  const { chainId, deployment } = useDeployment()
  const chain = useChains().find((c) => c.id === chainId)
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-app/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href={href('/')} className="flex items-center gap-2 font-semibold text-ink">
          <span className="text-accent">
            <CurveMark />
          </span>
          Arc VRF
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">Explorer</span>
        </Link>
        <span className="hidden items-center gap-1.5 rounded-full border border-rule px-2.5 py-1 text-xs text-muted md:inline-flex">
          <span className={`size-1.5 rounded-full ${deployment ? 'bg-verified' : 'bg-waiting'}`} aria-hidden="true" />
          {chain?.name ?? 'Unknown network'}
        </span>
        <nav className="ml-auto flex items-center gap-5">
          <a href="/dashboard" className={out}>
            Dashboard
          </a>
          <a href="/docs" className={out}>
            Docs
          </a>
          <ConnectButton
            chainStatus={{ smallScreen: 'icon', largeScreen: 'icon' }}
            showBalance={false}
            accountStatus={{ smallScreen: 'avatar', largeScreen: 'address' }}
            label="Connect"
          />
        </nav>
      </div>
    </header>
  )
}
