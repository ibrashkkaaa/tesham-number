/**
 * Shared filter / sort description for the admin panel.
 * The same object shape travels from the UI to the server function and
 * straight into the SQL predicate builder, so filtering, sorting and
 * paging always happen in Postgres.
 */

export const SORT_OPTIONS = [
  { value: "newest", label: "Сначала новые" },
  { value: "oldest", label: "Сначала старые" },
  { value: "priceDesc", label: "Цена ↓" },
  { value: "priceAsc", label: "Цена ↑" },
  { value: "category", label: "По категории" },
  { value: "pinned", label: "Закреплённые" },
  { value: "discount", label: "По скидке" },
  { value: "alpha", label: "По номеру" },
  { value: "updated", label: "По изменению" },
] as const;

export type SortValue = (typeof SORT_OPTIONS)[number]["value"];

export const STATUS_OPTIONS = [
  { value: "available", label: "Свободен" },
  { value: "reserved", label: "Забронирован" },
  { value: "sold", label: "Продан" },
] as const;

export type StatusValue = (typeof STATUS_OPTIONS)[number]["value"];

export type AdminFilters = {
  /** Raw search box text; parsed into SQL predicates on the server. */
  search: string;
  categories: string[];
  statuses: StatusValue[];
  /** undefined = any, true = only discounted, false = only without discount */
  sale?: boolean | undefined;
  pinned?: boolean | undefined;
  priceFrom?: number | undefined;
  priceTo?: number | undefined;
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
  updatedFrom?: string | undefined;
  updatedTo?: string | undefined;
};

export const EMPTY_FILTERS: AdminFilters = {
  search: "",
  categories: [],
  statuses: [],
};

export const PAGE_SIZES = [50, 100, 200] as const;

export function isFilterActive(f: AdminFilters) {
  return (
    !!f.search.trim() ||
    f.categories.length > 0 ||
    f.statuses.length > 0 ||
    f.sale !== undefined ||
    f.pinned !== undefined ||
    f.priceFrom !== undefined ||
    f.priceTo !== undefined ||
    !!f.createdFrom ||
    !!f.createdTo ||
    !!f.updatedFrom ||
    !!f.updatedTo
  );
}

export type BulkAction =
  | "category"
  | "price"
  | "addAmount"
  | "subAmount"
  | "percentUp"
  | "percentDown"
  | "discount"
  | "removeDiscount"
  | "reserve"
  | "unreserve"
  | "sold"
  | "available"
  | "pin"
  | "unpin"
  | "delete";

/** Which rows a bulk action applies to. */
export type BulkScope = "ids" | "filtered" | "all";

export type ImportReport = {
  total: number;
  inserted: number;
  updated: number;
  skipped: number;
  errors: number;
};

export type AdminStats = {
  total: number;
  available: number;
  reserved: number;
  sold: number;
  discounted: number;
  pinned: number;
  avgPrice: number;
  maxPrice: number;
  minPrice: number;
  totalValue: number;
  todayChanges: number;
  todayAdded: number;
  byCategory: Record<string, number>;
};
