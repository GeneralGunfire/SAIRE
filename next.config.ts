import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The existing .env.local uses Vite-style names. Next only exposes NEXT_PUBLIC_* to the browser,
  // so map them here instead of editing the env file. The anon key is public by design.
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY,
  },
  images: { qualities: [75, 92] },
  // Work Sessions can only ever ask to share a screen: the browser is told camera and microphone are off-limits.
  async headers() {
    return [
      {
        source: '/team/work-sessions/:path*',
        headers: [{ key: 'Permissions-Policy', value: 'camera=(), microphone=(), display-capture=(self)' }]
      }
    ]
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
