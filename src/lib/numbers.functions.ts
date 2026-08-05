import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { PhoneNumber } from "@/lib/numbers";

export const listPublicNumbers = createServerFn({ method: "GET" }).handler(
  async (): Promise<PhoneNumber[]> => {
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const url = process.env["SUPABASE_URL"]!;
    const client = createClient<Database>(url, key, {
      auth: { persistSession: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`)
            h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data, error } = await client
      .from("numbers")
      .select("id, number, price, category, sold, reserved, old_price, sale, pinned, pinned_at")
      .order("price", { ascending: false })
      .limit(75000);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as PhoneNumber[];
  },
);
