import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the old page scripts run once per page load, like they did on the Flask site
  reactStrictMode: false,
  // the server keeps only the files it needs (a few hundred, not the whole node_modules),
  // so Docker saves the website image in seconds even on a slow hard disk
  output: "standalone",
  // the shared package is plain TypeScript, compiled by Next.js
  transpilePackages: ["@eschool/shared"],
  turbopack: {
    // project root (one level up) so the shared package next to web/ can be found
    root: path.join(__dirname, ".."),
  },
};

export default nextConfig;
