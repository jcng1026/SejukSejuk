import { createOrder } from "@/features/orders/commands";
import { parseOrderFilters } from "@/features/orders/filters";
import { listOrders, PAGE_SIZE } from "@/features/orders/queries";
import { handleRead, handleWrite } from "@/lib/api";

/** GET /api/orders?q=&status=&technician=&from=&to=&flagged=1&page= — RLS scopes the rows. */
export async function GET(request: Request): Promise<Response> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filters = parseOrderFilters(params);
  return handleRead(async () => {
    const { rows, total } = await listOrders(filters);
    return { ok: true, data: { rows, total, page: filters.page, pageSize: PAGE_SIZE } };
  });
}

/** POST /api/orders — create an order (admin). */
export async function POST(request: Request): Promise<Response> {
  return handleWrite(request, createOrder, 201);
}
