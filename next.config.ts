import type { NextConfig } from "next";

import { securityHeaders } from "./src/lib/security-headers";

// Read when the config loads; Vercel and CI both set it. The local default only
// lets tools that load the config without an .env (typegen, lint) still run.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";

// Swagger UI's core imports these swagger-client modules from its ES build. Through them,
// Turbopack drops the side-effect-only modules of @swagger-api/apidom-* (each package's
// refractor/registration.mjs, which its index re-exports from), so opening an operation on
// /api-docs fails with "OpenApi3_1Element.refract is not a function". The CommonJS build
// loads apidom with require(), which runs those modules. vercel/next.js#86507; drop this once
// the fix (vercel/next.js#86584) ships.
const swaggerClientModules = [
  "execute",
  "helpers",
  "http",
  "resolver",
  "resolver/strategies/generic",
  "resolver/strategies/json-schema-2020-12-apidom",
  "resolver/strategies/openapi-2",
  "resolver/strategies/openapi-3-0",
  "resolver/strategies/openapi-3-1-apidom",
  "resolver/strategies/openapi-3-2-apidom",
  "subtree-resolver",
];

const nextConfig: NextConfig = {
  // Playwright and local Supabase redirects use 127.0.0.1 rather than localhost.
  allowedDevOrigins: ["127.0.0.1"],
  cacheComponents: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders({ supabaseUrl, isDev: process.env.NODE_ENV === "development" }),
      },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    resolveAlias: Object.fromEntries(
      swaggerClientModules.map((path) => [
        `swagger-client/es/${path}`,
        `swagger-client/lib/${path}`,
      ]),
    ),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
