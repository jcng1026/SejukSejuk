import { resolveFlag } from "@/features/flags/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/flags/{id}/resolve — resolve a flag with a note. */
export async function POST(request: Request, ctx: RouteContext<"/api/flags/[id]/resolve">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => resolveFlag(id, fields));
}
