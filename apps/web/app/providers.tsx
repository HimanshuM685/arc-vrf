'use client'
import { RainbowKitProvider, darkTheme, lightTheme } from '@rainbow-me/rainbowkit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { WagmiProvider } from 'wagmi'
import { wagmiConfig } from '@/lib/wagmi'

/** Wallet UI matches the dashboard: always light, soft radius, Arc indigo accent. */
const theme = lightTheme({ accentColor: '#1e1f63', accentColorForeground: '#ffffff', borderRadius: 'medium', fontStack: 'system' })
/** The explorer is always dark. */
const dark = darkTheme({ accentColor: '#b3b5ff', accentColorForeground: '#0f1038', borderRadius: 'medium', fontStack: 'system' })

export function Providers({ children, theme: mode = 'light' }: { children: ReactNode; theme?: 'light' | 'dark' }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 3000 } } }))
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <RainbowKitProvider theme={mode === 'dark' ? dark : theme}>{children}</RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
