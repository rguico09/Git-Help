import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The whole site is static files. There is no server for a typed command to reach.
  output: "export",
  trailingSlash: true,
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
