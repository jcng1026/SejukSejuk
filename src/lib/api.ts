import "server-only";

import { getCurrentUser } from "@/lib/auth";
import { fail, type ErrorCode, type Result } from "@/lib/result";

// Shared plumbing for the REST endpoints (docs/3-design/05-api-spec.md §3b): the same
// envelope as the Server Actions, mapped to HTTP status codes. The AI codes are listed for
// completeness only; these endpoints never return them (the AI route has its own mapping).

export const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_TRANSITION: 409,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  AI_BLOCKED: 422,
  AI_UNAVAILABLE: 503,
  INTERNAL: 500,
};

export function respond<T>(result: Result<T>, successStatus = 200): Response {
  const status = result.ok ? successStatus : HTTP_STATUS[result.error.code];
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * A JSON body as the text values a form would send: numbers become their text, and true/false
 * act like a checkbox (true is a ticked box, "on"; false is left out, like an unticked one).
 */
export function toFieldValues(body: unknown): Result<Record<string, string>> {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return fail("VALIDATION", "Send a JSON object.");
  }
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === "string") fields[key] = value;
    else if (typeof value === "number") fields[key] = String(value);
    else if (value === true) fields[key] = "on";
    else return fail("VALIDATION", `${key} must be text, a number or true/false.`, key);
  }
  return { ok: true, data: fields };
}

/** True when a browser says the request came from another site (Sec-Fetch-Site or Origin). */
function isCrossSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return true;
  // Older browsers send no Sec-Fetch-Site; they still send Origin on a POST.
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== new URL(request.url).host;
  } catch {
    return true; // "null" or garbage: an opaque origin is never this app
  }
}

/** Reads a write request's body: refused when cross-site, not JSON, or not an object. */
async function readFields(request: Request): Promise<Result<Record<string, string>>> {
  // Defence in depth on top of the SameSite=Lax session cookie.
  if (isCrossSite(request)) {
    return fail("FORBIDDEN", "Call the API from the Sejuk Sejuk app or a tool, not another site.");
  }
  const text = await request.text();
  if (text.trim() === "") return { ok: true, data: {} };
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return fail("VALIDATION", "Send the body as JSON (Content-Type: application/json).");
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail("VALIDATION", "The body is not valid JSON.");
  }
  return toFieldValues(body);
}

/**
 * A write endpoint: same-site, JSON in, the shared command, the envelope out. Signed-out
 * callers get 401 from the proxy, and every command checks the user again (deactivated
 * accounts included), so no second profile lookup happens here.
 */
export async function handleWrite<T>(
  request: Request,
  run: (fields: Record<string, string>) => Promise<Result<T>>,
  successStatus = 200,
): Promise<Response> {
  const fields = await readFields(request);
  if (!fields.ok) return respond(fields);
  return respond(await run(fields.data), successStatus);
}

/** A read endpoint: signed in, then the query; RLS decides which rows the caller sees. */
export async function handleRead<T>(run: () => Promise<Result<T>>): Promise<Response> {
  if (!(await getCurrentUser())) {
    return respond(fail("UNAUTHENTICATED", "Sign in first."));
  }
  return respond(await run());
}
