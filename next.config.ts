import type { NextConfig } from "next";

// Pages in the app are private and built per request, so page caching stays off. Only /welcome and /login are public.
const nextConfig: NextConfig = {
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
