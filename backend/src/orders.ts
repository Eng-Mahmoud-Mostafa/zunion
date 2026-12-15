import { CREATOR_NAME_SQL, CREATOR_NAME_JOIN } from "./creatorNames.js";
import type { PoolClient } from "pg";
import { query } from "./db.js";

export async function nextOrderNumber(client: PoolClient) {
  const { rows } = await client.query<{ n: string }>("select lpad(nextval('orders_number_seq')::text, 5, '0') as n");
  return rows[0]?.n ?? "";
}

export async function ensureCustomer(client: PoolClient, input: {
  name: string;
  code?: string;
  phone: string;
  email?: string;
  address?: string;
  source_party?: string;
  source_party_id?: string | null;
  old_balance?: number;
  notes?: string;
}, options: { linkOnly?: boolean } = {}): Promise<string | null> {
  const phone = (input.phone ?? "").trim();
  const name = (input.name ?? "").trim();
  const code = (input.code ?? "").trim();
  const incomingPartyId = input.source_party_id ? String(input.source_party_id) : "";
  let resolvedPartyId = incomingPartyId;
  const incomingPartyName = (input.source_party ?? "").trim();
  if (resolvedPartyId) {
    const pid = await client.query<{ id: string }>("select id from parties where id=$1 limit 1", [resolvedPartyId]);
    if (!pid.rows[0]) resolvedPartyId = "";
  }
  if (!resolvedPartyId && incomingPartyName) {
    const pid = await client.query<{ id: string }>("select id from parties where lower(btrim(name)) = lower($1) limit 1", [incomingPartyName]);
    resolvedPartyId = pid.rows[0]?.id ?? "";
  }
  // A blank phone identifies nobody: most customers have none, so matching on it picked an
  // unrelated customer (rejecting the party, or renaming that customer). Customers without a
  // phone are found by name and code instead.
  const existing = phone
    ? await client.query<{ id: string; source_party_id: string | null; source_party: string | null }>(
        "select id, source_party_id, source_party from customers where phone = $1 limit 1",
        [phone],
      )
    : name
      ? await client.query<{ id: string; source_party_id: string | null; source_party: string | null }>(
          `select id, source_party_id, source_party from customers
           where coalesce(btrim(phone),'')='' and lower(btrim(name)) = lower($1) and ($2 = '' or btrim(code) = $2)
           order by created_at limit 1`,
          [name, code],
        )
      : { rows: [] };
  // A draft only links to a customer that already exists. It never creates one and never
  // changes one, so half-typed names cannot pollute or overwrite the customer list.
  if (options.linkOnly) return existing.rows[0]?.id ?? null;
  if (!phone && !name) return null;
  if (existing.rows[0]) {
    const row = existing.rows[0];
    const existingPartyId = row.source_party_id ? String(row.source_party_id) : "";
    const existingPartyName = (row.source_party ?? "").trim();
    const existingHasParty = Boolean(existingPartyId || existingPartyName);
    const incomingHasParty = Boolean(resolvedPartyId || incomingPartyName);
    if (existingHasParty && incomingHasParty) {
      // Compare ids when both sides have one; a customer saved with only a party name is compared by name.
      const partiesMatch = resolvedPartyId && existingPartyId
        ? resolvedPartyId === existingPartyId
        : existingPartyName.toLowerCase() === incomingPartyName.toLowerCase();
      if (!partiesMatch) {
        const err: Error & { code?: string } = new Error("الطرف المختار لا يطابق طرف العميل");
        err.code = "ZUNION_PARTY_MISMATCH";
        throw err;
      }
    }
    const partyIdToStore = existingPartyId || resolvedPartyId || null;
    const partyNameToStore = existingPartyName || incomingPartyName;
    await client.query(
      `update customers set name=$1, code=$2, email=coalesce($3, email), address=coalesce($4, address), source_party=$5, source_party_id=$6, notes=coalesce($7, notes)
       where id=$8`,
      // The opening balance belongs to the customer record. An order only carries a snapshot of
      // it, so a stale or empty snapshot must never overwrite the balance the customer already has.
      [input.name, input.code ?? "", input.email || null, input.address || null, partyNameToStore, partyIdToStore, input.notes ?? null, row.id],
    );
    return row.id;
  }
  const inserted = await client.query<{ id: string }>(
    `insert into customers (name, code, phone, email, address, source_party, source_party_id, old_balance, notes)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [input.name, input.code ?? "", phone, input.email ?? "", input.address ?? "", incomingPartyName, resolvedPartyId || null, input.old_balance ?? 0, input.notes ?? ""],
  );
  return inserted.rows[0].id;
}

export async function loadOrder(id: string) {
  const { rows } = await query<import("./notifications.js").OrderRecord>(`select o.*, ${CREATOR_NAME_SQL} as creator_name from orders o ${CREATOR_NAME_JOIN} where o.id = $1`, [id]);
  return rows[0] ?? null;
}
