import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  adminDb,
  adminRpc,
  checkCredentials,
  fetchPage,
  getAdminSession,
  requireAdmin,
  toFilterPayload,
} from "@/lib/admin.server";
import {
  bulkSchemaV2,
  exportSchema,
  importSchema,
  pageSchema,
} from "@/lib/admin-schemas";
import type { PhoneNumber } from "@/lib/numbers";
import type { AdminStats as AdminStatsPayload, ImportReport as ImportReportPayload } from "@/lib/admin-filters";

const rowSchema = z.object({
  number: z.string().trim().min(5).max(32),
  price: z.number().int().min(0).max(100000000),
  category: z.string().trim().min(1).max(40),
  sold: z.boolean().optional(),
  reserved: z.boolean().optional(),
  old_price: z.number().int().min(0).max(100000000).nullable().optional(),
  sale: z.boolean().optional(),
  pinned: z.boolean().optional(),
});

export const adminLogin = createServerFn({ method: "POST" })
  .inputValidator((d: { login: string; password: string }) =>
    z.object({ login: z.string().max(100), password: z.string().max(200) }).parse(d),
  )
  .handler(async ({ data }) => {
    if (!checkCredentials(data.login, data.password)) return { ok: false as const };
    const session = await getAdminSession();
    await session.update({ admin: true });
    return { ok: true as const };
  });

export const adminLogout = createServerFn({ method: "POST" }).handler(async () => {
  const session = await getAdminSession();
  await session.clear();
  return { ok: true as const };
});

export const adminMe = createServerFn({ method: "GET" }).handler(async () => {
  const session = await getAdminSession();
  return { admin: session.data.admin === true };
});

export const adminList = createServerFn({ method: "GET" }).handler(
  async (): Promise<PhoneNumber[]> => {
    const db = await adminDb();
    const { data, error } = await db
      .from("numbers")
      .select("id, number, price, category, sold, reserved, old_price, sale, pinned, pinned_at")
      .order("created_at", { ascending: false })
      .limit(75000);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as PhoneNumber[];
  },
);

export const adminSave = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => rowSchema.extend({ id: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data }) => {
    const db = await adminDb();
    const payload = {
      number: data.number,
      price: data.price,
      category: data.category,
      sold: data.sold ?? false,
      reserved: data.reserved ?? false,
      old_price: data.old_price ?? null,
      sale: data.sale ?? false,
      pinned: data.pinned ?? false,
    };
    const res = data.id
      ? await db.from("numbers").update(payload as never).eq("id", data.id)
      : await db.from("numbers").insert(payload as never);
    if (res.error) throw new Error(res.error.message);
    return { ok: true as const };
  });

export const adminDelete = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const db = await adminDb();
    const { error } = await db.from("numbers").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const adminToggleSold = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string; sold: boolean }) =>
    z.object({ id: z.string().uuid(), sold: z.boolean() }).parse(d),
  )
  .handler(async ({ data }) => {
    const db = await adminDb();
    const { error } = await db.from("numbers").update({ sold: data.sold }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const statusEnum = z.enum(["available", "reserved", "sold"]);

function statusPayload(status: z.infer<typeof statusEnum>) {
  return {
    sold: status === "sold",
    reserved: status === "reserved",
  };
}

/** Only the administrator can change a number's status. */
export const adminSetStatus = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), status: statusEnum }).parse(d),
  )
  .handler(async ({ data }) => {
    const db = await adminDb();
    const { error } = await db
      .from("numbers")
      .update(statusPayload(data.status) as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const bulkSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(5000),
  action: z.enum([
    "category",
    "price",
    "discount",
    "removeDiscount",
    "reserve",
    "unreserve",
    "sold",
    "available",
    "pin",
    "unpin",
  ]),
  category: z.string().trim().min(1).max(40).optional(),
  price: z.number().int().min(0).max(100000000).optional(),
  percent: z.number().int().min(1).max(99).optional(),
});

export const adminBulk = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => bulkSchema.parse(d))
  .handler(async ({ data }) => {
    const db = await adminDb();

    if (data.action === "discount") {
      const percent = data.percent ?? 10;
      const { data: rows, error: readErr } = await db
        .from("numbers")
        .select("id, price, old_price, sale")
        .in("id", data.ids);
      if (readErr) throw new Error(readErr.message);
      for (const row of (rows ?? []) as unknown as {
        id: string;
        price: number;
        old_price: number | null;
        sale: boolean | null;
      }[]) {
        const base = row.sale && row.old_price ? row.old_price : row.price;
        const next = Math.max(0, Math.round((base * (100 - percent)) / 100));
        const { error } = await db
          .from("numbers")
          .update({ old_price: base, price: next, sale: true } as never)
          .eq("id", row.id);
        if (error) throw new Error(error.message);
      }
      return { ok: true as const, count: data.ids.length };
    }

    if (data.action === "removeDiscount") {
      const { data: rows, error: readErr } = await db
        .from("numbers")
        .select("id, price, old_price, sale")
        .in("id", data.ids);
      if (readErr) throw new Error(readErr.message);
      for (const row of (rows ?? []) as unknown as {
        id: string;
        price: number;
        old_price: number | null;
        sale: boolean | null;
      }[]) {
        const restored = row.sale && row.old_price ? row.old_price : row.price;
        const { error } = await db
          .from("numbers")
          .update({ price: restored, old_price: null, sale: false } as never)
          .eq("id", row.id);
        if (error) throw new Error(error.message);
      }
      return { ok: true as const, count: data.ids.length };
    }

    let payload: Record<string, unknown>;
    switch (data.action) {
      case "category":
        if (!data.category) throw new Error("Не выбрана категория");
        payload = { category: data.category };
        break;
      case "price":
        if (data.price === undefined) throw new Error("Не указана цена");
        payload = { price: data.price };
        break;
      case "reserve":
        payload = { reserved: true, sold: false };
        break;
      case "unreserve":
        payload = { reserved: false };
        break;
      case "sold":
        payload = { sold: true, reserved: false };
        break;
      case "available":
        payload = { sold: false, reserved: false };
        break;
      case "pin":
        payload = { pinned: true, pinned_at: new Date().toISOString() };
        break;
      default:
        payload = { pinned: false, pinned_at: null };
    }

    const { error } = await db
      .from("numbers")
      .update(payload as never)
      .in("id", data.ids);
    if (error) throw new Error(error.message);
    return { ok: true as const, count: data.ids.length };
  });

export const adminImport = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ rows: z.array(rowSchema).max(5000) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await adminDb();
    const rows = data.rows.map((r) => ({
      number: r.number,
      price: r.price,
      category: r.category,
      sold: r.sold ?? false,
      reserved: r.reserved ?? false,
      old_price: r.old_price ?? null,
      sale: r.sale ?? false,
      pinned: r.pinned ?? false,
    }));
    const { error, count } = await db
      .from("numbers")
      .upsert(rows as never, { onConflict: "number", count: "exact" });
    if (error) throw new Error(error.message);
    return { ok: true as const, count: count ?? rows.length };
  });

// =====================================================================
// Redesigned, server-side admin API.
// Everything below runs the work inside Postgres and returns at most
// one page of rows, so the browser never holds the database in memory.
// The legacy functions above are kept untouched for compatibility.
// =====================================================================

export const adminPage = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => pageSchema.parse(d))
  .handler(async ({ data }): Promise<PhoneNumber[]> => {
    const rows = await fetchPage({
      filters: data.filters,
      sort: data.sort,
      limit: data.limit,
      offset: data.offset,
    });
    return (rows ?? []) as unknown as PhoneNumber[];
  });

export const adminStats = createServerFn({ method: "GET" }).handler(async (): Promise<AdminStatsPayload> => {
  await requireAdmin();
  const raw = await adminRpc<AdminStatsPayload | null>("admin_numbers_stats", {});
  return (
    raw ?? {
      total: 0,
      available: 0,
      reserved: 0,
      sold: 0,
      discounted: 0,
      pinned: 0,
      avgPrice: 0,
      maxPrice: 0,
      minPrice: 0,
      totalValue: 0,
      todayChanges: 0,
      todayAdded: 0,
      byCategory: {},
    }
  );
});

export const adminBulkApply = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => bulkSchemaV2.parse(d))
  .handler(async ({ data }) => {
    if (data.scope === "ids" && data.ids.length === 0) {
      throw new Error("Ничего не выбрано");
    }
    const value: Record<string, unknown> = {};
    if (data.category !== undefined) value["category"] = data.category;
    if (data.price !== undefined) value["price"] = String(data.price);
    if (data.amount !== undefined) value["amount"] = String(data.amount);
    if (data.percent !== undefined) value["percent"] = String(data.percent);

    const count = await adminRpc<number>("admin_numbers_bulk", {
      p_action: data.action,
      p_filters: data.scope === "filtered" ? toFilterPayload(data.filters) : {},
      p_ids: data.scope === "ids" ? data.ids : null,
      p_value: value,
    });
    return { ok: true as const, count: Number(count ?? 0) };
  });

export const adminImportFile = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => importSchema.parse(d))
  .handler(async ({ data }): Promise<ImportReportPayload> => {
    await requireAdmin();
    const report = await adminRpc<ImportReportPayload | null>("admin_numbers_import", {
      p_rows: data.rows,
      p_mode: data.mode,
    });
    return report ?? { total: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 };
  });

export const adminDuplicates = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const rows = await adminRpc<{ last7: string; copies: number; numbers: string[] }[]>(
    "admin_numbers_duplicates",
    { p_limit: 200 },
  );
  return rows ?? [];
});

export const adminExportRows = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => exportSchema.parse(d))
  .handler(async ({ data }): Promise<PhoneNumber[]> => {
    if (data.scope === "ids" && data.ids.length === 0) throw new Error("Ничего не выбрано");

    // Paged server-side collection: the database is read in chunks and
    // only the finished export payload leaves the server.
    const chunk = 500;
    const out: PhoneNumber[] = [];
    const filters = data.scope === "all" ? { search: "", categories: [], statuses: [] } : data.filters;

    if (data.scope === "ids") {
      const db = await adminDb();
      const { data: rows, error } = await db
        .from("numbers")
        .select("id, number, price, category, sold, reserved, old_price, sale, pinned, pinned_at")
        .in("id", data.ids);
      if (error) throw new Error(error.message);
      return (rows ?? []) as unknown as PhoneNumber[];
    }

    for (let offset = 0; offset < data.max; offset += chunk) {
      const rows = (await fetchPage({
        filters,
        sort: data.sort,
        limit: chunk,
        offset,
      })) as unknown as PhoneNumber[];
      out.push(...rows);
      if (rows.length < chunk) break;
    }
    return out;
  });
