import { buildOpenApi } from "@/features/api/openapi";
import { respond } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { fail } from "@/lib/result";

/** GET /api/openapi — the OpenAPI 3.1 document Swagger UI (/api-docs) reads. */
export async function GET(): Promise<Response> {
  if (!(await getCurrentUser())) return respond(fail("UNAUTHENTICATED", "Sign in first."));
  return Response.json(buildOpenApi(), { headers: { "Cache-Control": "no-store" } });
}
