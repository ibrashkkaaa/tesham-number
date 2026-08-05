import { useSession } from "@tanstack/react-start/server";
import { createHash, timingSafeEqual } from "node:crypto";

export type AdminSession = { admin?: boolean };

function sessionConfig() {
  return {
    password: process.env["SESSION_SECRET"]!,
    name: "tesham-admin",
    maxAge: 60 * 60 * 24 * 7,
    cookie: {
  httpOnly: true,
  secure: process.env["NODE_ENV"] === "production",
  sameSite: "lax" as const,
  path: "/",
},
  };
}

export function getAdminSession() {
  return useSession<AdminSession>(sessionConfig());
}

function eq(a: string, b: string) {
  return timingSafeEqual(
    createHash("sha256").update(a, "utf8").digest(),
    createHash("sha256").update(b, "utf8").digest(),
  );
}

export function checkCredentials(login: string, password: string) {
  const expectedLogin = process.env["ADMIN_LOGIN"] ?? "admin";
  const expectedPassword = process.env["ADMIN_PASSWORD"];
  if (!expectedPassword) throw new Error("ADMIN_PASSWORD is not set");
  return eq(login.trim().toLowerCase(), expectedLogin.toLowerCase()) && eq(password, expectedPassword);
}

export async function requireAdmin() {
  const session = await getAdminSession();
  if (!session.data.admin) throw new Error("Unauthorized");
}

export async function adminDb() {
  await requireAdmin();
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

// =====================================================================
// Server-side query layer for the redesigned admin panel.
// Search / filter / sort / paging / bulk edits all run inside Postgres
// through the admin_numbers_* RPCs. No full-table reads.
// =====================================================================

import { parseSearch } from "@/lib/number-search";

export type AdminFilterInput = {
  search?: string | undefined;
  categories?: string[] | undefined;
  statuses?: string[] | undefined;
  sale?: boolean | undefined;
  pinned?: boolean | undefined;
  priceFrom?: number | undefined;
  priceTo?: number | undefined;
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
  updatedFrom?: string | undefined;
  updatedTo?: string | undefined;
};

/** Translates the panel's filter object into the RPC filter payload. */
export function toFilterPayload(f: AdminFilterInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  const predicate = parseSearch(f.search ?? "");
  if (predicate.regex) payload["regex"] = predicate.regex;
  if (predicate.notRegex?.length) payload["notRegex"] = predicate.notRegex;
  if (predicate.contains) payload["contains"] = predicate.contains;
  if (predicate.categoryLike) payload["categoryLike"] = predicate.categoryLike;

  if (f.categories?.length) payload["categories"] = f.categories;
  if (f.statuses?.length) payload["statuses"] = f.statuses;
  if (typeof f.sale === "boolean") payload["sale"] = f.sale;
  if (typeof f.pinned === "boolean") payload["pinned"] = f.pinned;
  if (typeof f.priceFrom === "number") payload["priceFrom"] = String(f.priceFrom);
  if (typeof f.priceTo === "number") payload["priceTo"] = String(f.priceTo);
  if (f.createdFrom) payload["createdFrom"] = f.createdFrom;
  if (f.createdTo) payload["createdTo"] = f.createdTo;
  if (f.updatedFrom) payload["updatedFrom"] = f.updatedFrom;
  if (f.updatedTo) payload["updatedTo"] = f.updatedTo;

  return payload;
}

type RpcClient = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };

/** Calls one of the admin_numbers_* RPCs with the service-role client. */
export async function adminRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const db = (await adminDb()) as unknown as RpcClient;
  const { data, error } = await db.rpc(fn, args);
  if (error) {
    const message = /admin_numbers_|last7/.test(error.message)
      ? `${error.message} — выполните sql/admin-performance-engine.sql в SQL-редакторе Supabase.`
      : error.message;
    throw new Error(message);
  }
  return data as T;
}

/** One page of rows, straight from SQL. */
export function fetchPage(args: {
  filters: AdminFilterInput;
  sort: string;
  limit: number;
  offset: number;
}) {
  return adminRpc<unknown[]>("admin_numbers_page", {
    p_filters: toFilterPayload(args.filters),
    p_sort: args.sort,
    p_limit: args.limit,
    p_offset: args.offset,
  });
}
