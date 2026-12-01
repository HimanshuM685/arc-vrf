import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

// The explorer is this same app under explorer.<domain> (see deploy/nginx/): it serves the request pages
// only. `domain` is captured from the Host header, so nothing here is tied to one deployment.
const explorerHost = [{ type: 'host' as const, value: 'explorer\\.(?<domain>.+)' }]

const config: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile at the repo root).
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  transpilePackages: ['@arc-vrf/sdk'],
  turbopack: { resolveAlias: { '@base-org/account': './lib/no-base-account.ts' } },
  redirects: async () => [
    // The Playground was removed; send old links to the quick start instead of a 404. Temporary (307) so
    // browsers don't cache it if the path is reused.
    { source: '/playground', destination: '/docs#subscription', permanent: false },
    // Explorer host: the dashboard pages live on the main site.
    ...['/dashboard/:path*', '/subscriptions/:path*', '/direct-funding', '/docs'].map((source) => ({
      source,
      has: explorerHost,
      destination: `https://:domain${source}`,
      permanent: false,
    })),
  ],
  rewrites: async () => ({
    // Explorer host: its home page is the request lookup.
    beforeFiles: [{ source: '/', has: explorerHost, destination: '/requests' }],
    // Short link on every host: /request/<id>.
    afterFiles: [{ source: '/request/:id', destination: '/requests/:id' }],
    fallback: [],
  }),
}
export default config
