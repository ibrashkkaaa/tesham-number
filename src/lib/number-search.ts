/**
 * Search language for the admin panel.
 *
 * Everything is matched against the LAST 7 DIGITS of a number (the
 * country/operator prefix is ignored), exactly like the public site.
 * The parser turns a human query into SQL-side predicates, so the
 * browser never filters rows itself.
 *
 * Supported input
 * ---------------
 *   777          plain digits  -> matches anywhere:  **777**, 777****, ****777
 *   0000         last digits   -> matches *******0000 (anywhere, so tails work)
 *   ***0000      wildcard mask -> * = exactly one digit
 *   000****      wildcard mask
 *   7***7**      wildcard mask
 *   AAAA         pattern       -> 7777, 1111, 9999
 *   AABB         pattern       -> 7788, 1122      (A != B)
 *   AAABBB       pattern       -> 777888
 *   AAABBCC      pattern       -> 7775588
 *   ABAB         pattern       -> 1212, 5656, 9090
 *   ABBA         pattern       -> 1221, 4554
 *   ABCABC       pattern       -> 123123, 456456
 *   ABCD         pattern       -> four different digits
 *   **AAAA       wildcards combined with a pattern
 *   77AABB       literal digits combined with a pattern
 *
 * Rules
 * -----
 *   - identical letters mean identical digits
 *   - different letters mean different digits
 *   - a mask exactly 7 characters long is anchored to the whole 7-digit
 *     tail; anything shorter matches anywhere inside it
 *   - pattern letters are A-J only, so category words such as "VIP" are
 *     treated as text, not as a digit pattern
 */

export type SearchPredicate = {
  /** POSIX regex the last-7-digit column must match. */
  regex?: string;
  /**
   * Regexes the column must NOT match. Used to keep different pattern
   * letters on different digits (AABB must not match 7777). Postgres
   * forbids back references inside lookahead constraints, so distinctness
   * is expressed as exclusions instead.
   */
  notRegex?: string[];
  /** Plain substring on the last-7-digit column (trigram indexed). */
  contains?: string;
  /** Free text fallback, matched against the category name. */
  categoryLike?: string;
};

const WILDCARDS = new Set(["*", "?", "_", "#"]);
const PATTERN_LETTER = /^[A-Ja-j]$/;
const MAX_LETTERS = 9; // Postgres back references \1..\9

function isDigit(ch: string) {
  return ch >= "0" && ch <= "9";
}

/** Strip formatting characters people paste in (+7, spaces, dashes, brackets). */
function clean(raw: string) {
  return raw.trim().replace(/[\s()\-+.,]/g, "");
}

type Compiled = { regex: string; letters: string[] } | null;

/**
 * Compiles a mask into a Postgres regex.
 * `merge` optionally maps a letter onto another letter, which is how the
 * "letters must differ" exclusions are generated.
 */
function compile(mask: string, merge?: Map<string, string>): Compiled {
  const groups = new Map<string, number>();
  const letters: string[] = [];
  let hasMask = false;
  let out = "";

  for (const rawCh of mask) {
    if (isDigit(rawCh)) {
      out += rawCh;
      continue;
    }
    if (WILDCARDS.has(rawCh)) {
      hasMask = true;
      out += "[0-9]";
      continue;
    }
    if (PATTERN_LETTER.test(rawCh)) {
      hasMask = true;
      const upper = rawCh.toUpperCase();
      const key = merge?.get(upper) ?? upper;
      const existing = groups.get(key);
      if (existing !== undefined) {
        out += `\\${existing}`;
        continue;
      }
      if (groups.size >= MAX_LETTERS) return null;
      groups.set(key, groups.size + 1);
      letters.push(key);
      out += "([0-9])";
      continue;
    }
    // Unknown character: ignore it rather than failing the whole search.
  }

  if (!hasMask || !out) return null;
  // A full-length mask pins the entire 7-digit tail.
  const regex = mask.length === 7 ? `^${out}$` : out;
  return { regex, letters };
}

/**
 * Distinctness exclusions: for every pair of different letters, build the
 * variant where those two collapse onto one digit and exclude it. Any
 * accidental collapse of two letters is caught by at least one pair.
 */
function distinctnessExclusions(mask: string, letters: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < letters.length; i += 1) {
    for (let j = i + 1; j < letters.length; j += 1) {
      const a = letters[i]!;
      const b = letters[j]!;
      const merged = compile(mask, new Map([[b, a]]));
      if (merged) out.push(merged.regex);
    }
  }
  return out;
}

export function parseSearch(rawInput: string): SearchPredicate {
  const raw = rawInput ?? "";
  const mask = clean(raw);
  if (!mask) return {};

  if (/^[0-9]+$/.test(mask)) {
    // Longer than the tail: keep the significant part only.
    return { contains: mask.length > 7 ? mask.slice(-7) : mask };
  }

  if (/^[0-9*?_#A-Ja-j]+$/.test(mask)) {
    const compiled = compile(mask);
    if (compiled) {
      const notRegex = distinctnessExclusions(mask, compiled.letters);
      return notRegex.length ? { regex: compiled.regex, notRegex } : { regex: compiled.regex };
    }
  }

  // Not a number query at all - treat it as a category search.
  return { categoryLike: raw.trim() };
}

/** Human hint shown under the search box. */
export const SEARCH_HINT =
  "777 · 0000 · ***0000 · 000**** · AAAA · AABB · ABAB · ABBA · ABCABC · **AAAA";
