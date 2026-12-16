// Which orders a signed-in person may list. Used by every route that returns many orders,
// so hiding a screen is never the only thing protecting them. `o` is the orders table.
export type OrderScopeSession = { role?: string; userId?: string; permissions?: unknown } | null | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** SQL condition on `orders o`: "true" for everything, "false" for nothing. */
export function orderScope(session: OrderScopeSession): string {
  const permissions = Array.isArray(session?.permissions) ? (session!.permissions as string[]) : [];
  const has = (key: string) => permissions.includes(key);
  const stages = (...list: string[]) => `(o.draft = false and o.work_stage in (${list.map((s) => `'${s}'`).join(",")}))`;
  if (!session) return "false";
  // Worker and finishing accounts stay on their own stages whatever else they were given.
  if (session.role === "Worker") return has("operation.view") ? stages("operation", "completed") : "false";
  if (session.role === "Finish" || session.role === "Finishing") return has("finishing.view") ? stages("finishing", "operation") : "false";
  if (has("orders.view") || has("customers.view")) return "true";
  const allowed: string[] = [];
  if (has("operation.view")) allowed.push(stages("operation", "completed"));
  else if (has("orders.open")) allowed.push(stages("operation"));
  // التشطيب also sees what is about to reach it from التشغيل.
  if (has("finishing.view")) allowed.push(stages("finishing", "operation"));
  else if (has("orders.openFinishing")) allowed.push(stages("finishing"));
  if (has("orders.create") && UUID.test(session.userId ?? "")) allowed.push(`o.created_by = '${session.userId}'`);
  return allowed.length ? `(${allowed.join(" or ")})` : "false";
}
