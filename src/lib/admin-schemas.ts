import { z } from "zod";

/** Validation for the redesigned admin server functions. */

export const filtersSchema = z.object({
  search: z.string().max(64).default(""),
  categories: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  statuses: z.array(z.enum(["available", "reserved", "sold"])).max(3).default([]),
  sale: z.boolean().optional(),
  pinned: z.boolean().optional(),
  priceFrom: z.number().int().min(0).max(100000000).optional(),
  priceTo: z.number().int().min(0).max(100000000).optional(),
  createdFrom: z.string().max(32).optional(),
  createdTo: z.string().max(32).optional(),
  updatedFrom: z.string().max(32).optional(),
  updatedTo: z.string().max(32).optional(),
});

export const sortSchema = z
  .enum([
    "newest",
    "oldest",
    "priceDesc",
    "priceAsc",
    "category",
    "pinned",
    "discount",
    "alpha",
    "updated",
  ])
  .default("newest");

export const pageSchema = z.object({
  filters: filtersSchema,
  sort: sortSchema,
  limit: z.number().int().min(1).max(500).default(50),
  offset: z.number().int().min(0).max(5000000).default(0),
});

export const bulkActionSchema = z.enum([
  "category",
  "price",
  "addAmount",
  "subAmount",
  "percentUp",
  "percentDown",
  "discount",
  "removeDiscount",
  "reserve",
  "unreserve",
  "sold",
  "available",
  "pin",
  "unpin",
  "delete",
]);

export const bulkSchemaV2 = z.object({
  action: bulkActionSchema,
  scope: z.enum(["ids", "filtered", "all"]),
  ids: z.array(z.string().uuid()).max(1000).default([]),
  filters: filtersSchema,
  category: z.string().trim().min(1).max(40).optional(),
  price: z.number().int().min(0).max(100000000).optional(),
  amount: z.number().int().min(0).max(100000000).optional(),
  percent: z.number().min(0.1).max(100).optional(),
});

export const importRowSchema = z.object({
  number: z.string().trim().min(1).max(32),
  price: z.number().int().min(0).max(100000000).default(0),
  category: z.string().trim().max(40).default("Премиум"),
  sold: z.boolean().default(false),
  reserved: z.boolean().default(false),
  old_price: z.number().int().min(0).max(100000000).nullable().default(null),
  sale: z.boolean().default(false),
  pinned: z.boolean().default(false),
});

export const importSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(20000),
  mode: z.enum(["skip", "update"]).default("skip"),
});

export const exportSchema = z.object({
  filters: filtersSchema,
  sort: sortSchema,
  ids: z.array(z.string().uuid()).max(1000).default([]),
  scope: z.enum(["ids", "filtered", "all"]),
  max: z.number().int().min(1).max(50000).default(50000),
});
