"use client";

import "swagger-ui-react/swagger-ui.css";

import dynamic from "next/dynamic";

// Swagger UI runs in the browser only, and its large bundle loads on this page alone.
const SwaggerUI = dynamic(() => import("swagger-ui-react"), {
  ssr: false,
  loading: () => <p className="text-muted-foreground">Loading the API reference…</p>,
});

/** The interactive API reference: Try it out calls the endpoints as the signed-in user. */
export function SwaggerDocs() {
  return <SwaggerUI url="/api/openapi" docExpansion="list" defaultModelsExpandDepth={-1} />;
}
