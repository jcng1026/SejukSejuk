import { startJob } from "@/features/jobs/commands";
import { handleWrite } from "@/lib/api";

/** POST /api/orders/{id}/start — Assigned → In Progress (the assigned technician). */
export async function POST(request: Request, ctx: RouteContext<"/api/orders/[id]/start">) {
  const { id } = await ctx.params;
  return handleWrite(request, () => startJob(id));
}
