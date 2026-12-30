import type { NextConfig } from "next";

// BASE_PATH: the folder of the site when it is not at the root, as on GitHub Pages.
const nextConfig: NextConfig = { output: "export", basePath: process.env.BASE_PATH || undefined, turbopack: { root: import.meta.dirname } };

export default nextConfig;
