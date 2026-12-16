import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  reactCompiler: true,
  experimental: {
    proxyClientMaxBodySize: "12mb",
    serverActions: {
      allowedOrigins: [
        "localhost:3000",
        "*.app.github.dev", // any Codespaces forwarded URL
      ],
      bodySizeLimit: "12mb",
    },
  },
};

export default nextConfig;
