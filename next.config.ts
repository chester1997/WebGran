import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || undefined,
  skipTrailingSlashRedirect: true,
  compress: true,
  cacheComponents: true,
  // Conta do Telegram (Repost): o GramJS usa recursos do Node e não deve ser empacotado
  serverExternalPackages: ["telegram"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "webgran-images.b-cdn.net",
      },
      {
        protocol: "https",
        hostname: "*.b-cdn.net",
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "25mb",
    },
    optimizePackageImports: ["lucide-react", "drizzle-orm", "next-auth"],
  },
  // A raiz do site é a landing page (HTML estático em /public/lp)
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/lp/index.html" },
        { source: "/termos", destination: "/lp/termos.html" },
        { source: "/privacidade", destination: "/lp/privacidade.html" },
        { source: "/cookies", destination: "/lp/cookies.html" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      {
        source: "/:all*(svg|jpg|jpeg|png|gif|ico|webp|avif|woff|woff2|ttf|otf)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/icons/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/sounds/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, must-revalidate",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
