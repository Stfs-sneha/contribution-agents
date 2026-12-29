import type { NextConfig } from "next";

// Every page is private and built per request, so page caching stays off.
const nextConfig: NextConfig = {
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
