import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "www.thedawoodibohras.com",
      },
      {
        protocol: "https",
        hostname: "*.thedawoodibohras.com",
      },
    ],
  },
};

export default nextConfig;
