import { completeJob } from "@/features/jobs/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/complete — In Progress → Job Done, with work done and payment. */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/complete">) {
  const { id } = await ctx.params;
  return handleWrite(request, (fields) => completeJob(id, fields));
}
