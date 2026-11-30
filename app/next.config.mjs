/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    domains: ['lubella.shop', 'storage.googleapis.com'],
    unoptimized: true, // Cloudflare Pages doesn't support Next.js image optimization
  },
  // The marketing app never writes to the management database.
  // All cross-app reads go through the management app's public RPCs.
}

export default nextConfig
