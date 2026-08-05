import data from "@/data/numbers.json";

export type PhoneNumber = {
  id?: string;
  number: string;
  price: number;
  category: string;
  sold?: boolean;
  reserved?: boolean | null;
  old_price?: number | null;
  sale?: boolean | null;
  pinned?: boolean | null;
  pinned_at?: string | null;
};

export type NumberStatus = "available" | "reserved" | "sold";

export function statusOf(n: PhoneNumber): NumberStatus {
  if (n.sold) return "sold";
  if (n.reserved) return "reserved";
  return "available";
}

export const STATUS_LABEL: Record<NumberStatus, string> = {
  available: "Свободен",
  reserved: "Забронирован",
  sold: "Продан",
};

export function hasSale(n: PhoneNumber) {
  return !!n.sale && typeof n.old_price === "number" && n.old_price > n.price;
}

export function discountPercent(n: PhoneNumber) {
  if (!hasSale(n)) return 0;
  return Math.round(((n.old_price! - n.price) / n.old_price!) * 100);
}

function normalizeCategory(c: string) {
  switch (c) {
    case "Золотые":
    case "Gold":
      return "Премиум";
    case "Серебряные":
    case "Silver":
      return "Бюджет";
    default:
      return c;
  }
}

export const FALLBACK_NUMBERS: PhoneNumber[] = (data as PhoneNumber[]).map((n) => ({
  ...n,
  category: normalizeCategory(n.category),
}));

export function publicList(list: PhoneNumber[]): PhoneNumber[] {
  const visible = list
    .filter((n) => !n.sold)
    .map((n) => ({ ...n, category: normalizeCategory(n.category) }));
  // Pinned first, relative order preserved (stable partition).
  return [...visible.filter((n) => n.pinned), ...visible.filter((n) => !n.pinned)];
}

export const CATEGORIES = ["Все", "Премиум", "VIP", "Бюджет"] as const;
export const ADMIN_CATEGORIES = ["VIP", "Премиум", "Золотые", "Серебряные", "Бюджет"] as const;

export function formatNumber(raw: string) {
  const d = raw.replace(/\D/g, "").slice(-10);
  return `+7 (${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8, 10)}`;
}

export function formatPrice(price: number) {
  return `${price.toLocaleString("ru-RU")} ₽`;
}

export function ratingFor(category: string) {
  switch (category) {
    case "VIP":
      return 5;
    case "Премиум":
      return 4;
    default:
      return 3;
  }
}

export function searchNumbers(list: PhoneNumber[], query: string, category: string, limit = 24) {
  // Search uses ONLY the last 7 digits of a number (country/operator code ignored).
  const digits = query.replace(/\D/g, "").slice(-7);
  let items = list;
  if (category !== "Все") items = items.filter((n) => n.category === category);
  if (digits)
    items = items.filter((n) => n.number.replace(/\D/g, "").slice(-7).includes(digits));
  return { total: items.length, items: items.slice(0, limit) };
}
