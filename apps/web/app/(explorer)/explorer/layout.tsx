import '@rainbow-me/rainbowkit/styles.css'
import type { Metadata, Viewport } from 'next'
import { ExplorerTopBar } from '@/components/explorer/top-bar'
import { REPO } from '@/lib/format'
import { Providers } from '../../providers'

export const metadata: Metadata = {
  title: 'Arc VRF Explorer',
  description: 'Every Arc VRF request and answer on Arc Testnet, with the proof behind each random number.',
}
export const viewport: Viewport = { themeColor: '#0f1038' }

/** Explorer shell (explorer.<domain>, see next.config.ts): always dark, no dashboard sidebar. */
export default function ExplorerLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers theme="dark">
      <div data-explorer className="flex min-h-screen flex-col bg-app text-ink">
        <ExplorerTopBar />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-rule">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-sm text-muted sm:flex-row sm:justify-between sm:px-6 lg:px-8">
            <p>Arc VRF: verifiable randomness on Arc, paid in USDC. Not affiliated with Circle or Chainlink.</p>
            <a href={REPO} target="_blank" rel="noreferrer" className="hover:text-ink">
              GitHub ↗
            </a>
          </div>
        </footer>
      </div>
    </Providers>
  )
}
