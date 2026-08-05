/**
 * Client-side matcher for the public site.
 *
 * Mirrors the admin search language (see number-search.ts) but runs in the
 * browser against the already-loaded public list, and additionally reports
 * WHICH digits matched so the UI can highlight them.
 *
 * Everything matches against the LAST 7 DIGITS of a number.
 *
 * Supported tokens:
 *   0-9   literal digit
 *   *     wildcard (exactly one digit)
 *   A-J   pattern letter (same letter = same digit, different letters differ)
 */

export type Token =
  | { kind: "digit"; value: string }
  | { kind: "any" }
  | { kind: "letter"; value: string };

export const SLOT_VALUES = [
  "*",
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "A",
  "B",
  "C",
  "D",
  "E",
] as const;

export type SlotValue = (typeof SLOT_VALUES)[number];

const WILDCARDS = new Set(["*", "?", "_", "#"]);

export function tail7(raw: string) {
  return raw.replace(/\D/g, "").slice(-7);
}

export function tokenize(mask: string): Token[] {
  const out: Token[] = [];
  for (const ch of mask.trim().replace(/[\s()\-+.,]/g, "")) {
    if (ch >= "0" && ch <= "9") out.push({ kind: "digit", value: ch });
    else if (WILDCARDS.has(ch)) out.push({ kind: "any" });
    else if (/^[A-Ja-j]$/.test(ch)) out.push({ kind: "letter", value: ch.toUpperCase() });
  }
  return out;
}

/** True when the mask carries no information (empty or all wildcards). */
export function isEmptyMask(tokens: Token[]) {
  return tokens.length === 0 || tokens.every((t) => t.kind === "any");
}

function matchAt(tokens: Token[], tail: string, offset: number): number[] | null {
  const letters = new Map<string, string>();
  const used = new Map<string, string>();
  const hits: number[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    const digit = tail[offset + i];
    if (digit === undefined) return null;
    if (token.kind === "any") continue;
    if (token.kind === "digit") {
      if (digit !== token.value) return null;
      hits.push(offset + i);
      continue;
    }
    const bound = letters.get(token.value);
    if (bound === undefined) {
      // different letters must map to different digits
      if (used.has(digit)) return null;
      letters.set(token.value, digit);
      used.set(digit, token.value);
    } else if (bound !== digit) {
      return null;
    }
    hits.push(offset + i);
  }
  return hits;
}

/**
 * Matches a mask against a phone number.
 * Returns the indices (0..6, inside the 7-digit tail) that matched, or null.
 * A 7-character mask is anchored; shorter masks slide across the tail.
 */
export function matchNumber(tokens: Token[], rawNumber: string): number[] | null {
  if (isEmptyMask(tokens)) return [];
  const tail = tail7(rawNumber);
  if (tail.length < 7) return null;
  if (tokens.length > 7) return null;
  if (tokens.length === 7) return matchAt(tokens, tail, 0);
  for (let offset = 0; offset + tokens.length <= 7; offset += 1) {
    const hit = matchAt(tokens, tail, offset);
    if (hit) return hit;
  }
  return null;
}

/** Turn the 7 constructor slots into a mask string ("" when fully wildcard). */
export function slotsToMask(slots: SlotValue[]) {
  const mask = slots.join("");
  return /^[*]{7}$/.test(mask) ? "" : mask;
}

export const EMPTY_SLOTS: SlotValue[] = ["*", "*", "*", "*", "*", "*", "*"];
