import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const config = (phase: string): NextConfig => ({
  // Keep a production build from replacing modules used by the live demo's dev server.
  distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@firstreach/contracts"],
  experimental: {
    // Register CSV uploads go through a Server Action.
    serverActions: { bodySizeLimit: "3mb" },
  },
});

export default config;
