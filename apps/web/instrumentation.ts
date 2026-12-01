// Runs once when the Next server starts. Builds the Arc Testnet log index right away, so the first visitor
// after a restart doesn't wait for it (request history, the explorer).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { arcTestnet } = await import('@arc-vrf/sdk')
  const { proxyFor } = await import('./lib/proxies.ts')
  void proxyFor(arcTestnet.id)?.warm()
}
