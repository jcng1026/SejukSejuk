import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import SwaggerParser from "@apidevtools/swagger-parser";
import { describe, expect, it } from "vitest";

import { buildOpenApi } from "./openapi";

const API_ROOT = join(__dirname, "..", "..", "app", "api");
/** The app's own endpoints, not part of the documented workflow API. */
const UNDOCUMENTED = new Set(["/api/ai/chat", "/api/calendar", "/api/health", "/api/openapi"]);

/** Every route handler under src/app/api, as the URL path it serves ([id] → {id}). */
function routePaths(dir = API_ROOT): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return routePaths(full);
    if (entry.name !== "route.ts") return [];
    const segments = relative(API_ROOT, dir).split(sep).filter(Boolean);
    return [`/api/${segments.map((s) => s.replace(/^\[(.+)\]$/, "{$1}")).join("/")}`];
  });
}

type Doc = { paths: Record<string, Record<string, { requestBody?: unknown }>> };

/** The JSON Schema of an endpoint's request body. */
function requestSchema(path: string, method: string) {
  const { paths } = buildOpenApi() as Doc;
  const body = paths[path][method].requestBody as {
    content: {
      "application/json": { schema: { properties: Record<string, unknown>; required?: string[] } };
    };
  };
  return body.content["application/json"].schema;
}

describe("OpenAPI document (/api/openapi, shown at /api-docs)", () => {
  it("is a valid OpenAPI 3.1 document", async () => {
    await expect(
      SwaggerParser.validate(structuredClone(buildOpenApi()) as never),
    ).resolves.toBeTruthy();
  });

  it("documents every workflow endpoint, and only endpoints that exist", () => {
    const documented = Object.keys((buildOpenApi() as Doc).paths).sort();
    const routes = routePaths()
      .filter((path) => !UNDOCUMENTED.has(path))
      .sort();
    expect(documented).toEqual(routes);
  });

  it("documents only methods each route file actually handles", () => {
    const methods = ["get", "post", "put", "patch", "delete"];
    for (const [path, item] of Object.entries((buildOpenApi() as Doc).paths)) {
      const file = join(
        API_ROOT,
        ...path
          .replace(/^\/api\//, "")
          .split("/")
          .map((s) => s.replace(/^\{(.+)\}$/, "[$1]")),
        "route.ts",
      );
      const source = readFileSync(file, "utf8");
      for (const method of Object.keys(item).filter((key) => methods.includes(key))) {
        const handler = new RegExp(`export async function ${method.toUpperCase()}\\b`);
        expect(source, `${method.toUpperCase()} ${path}`).toMatch(handler);
      }
    }
  });

  it("describes request bodies with the forms' own fields", () => {
    const body = (path: string, method: string) => requestSchema(path, method).properties;

    expect(Object.keys(body("/api/orders", "post"))).toEqual(
      expect.arrayContaining([
        "customerName",
        "customerPhone",
        "quoted",
        "date",
        "time",
        "technicianId",
      ]),
    );
    expect(Object.keys(body("/api/orders/{id}/complete", "post"))).toContain("workDone");
    expect(body("/api/orders/{id}/review", "post").decision).toMatchObject({
      enum: ["approve", "send_back"],
    });
  });

  // FMEA #8: without the version the database cannot tell a stale edit from a fresh one.
  it.each([
    ["/api/orders/{id}", "patch"],
    ["/api/orders/{id}/assign", "post"],
    ["/api/orders/{id}/reschedule", "post"],
  ])("requires expectedUpdatedAt on %s", (path, method) => {
    const schema = requestSchema(path, method);

    expect(Object.keys(schema.properties)).toContain("expectedUpdatedAt");
    expect(schema.required).toContain("expectedUpdatedAt");
  });
});
