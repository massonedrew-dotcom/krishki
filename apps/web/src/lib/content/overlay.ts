/** Changed strings live in the database as a flat key -> value map on top of messages/*.json. */

export type MessageTree = { [key: string]: unknown };

export function flattenMessages(tree: MessageTree, prefix = ""): Record<string, string> {
  const entries = Object.entries(tree).flatMap(([name, value]): [string, string][] => {
    const key = prefix ? `${prefix}.${name}` : name;
    if (typeof value === "string") return [[key, value]];
    if (value !== null && typeof value === "object") {
      return Object.entries(flattenMessages(value as MessageTree, key));
    }
    return [];
  });
  return Object.fromEntries(entries);
}

function mapStrings(tree: MessageTree, visit: (key: string, value: string) => string, prefix = ""): MessageTree {
  const mapped = Object.entries(tree).map(([name, value]): [string, unknown] => {
    const key = prefix ? `${prefix}.${name}` : name;
    if (typeof value === "string") return [name, visit(key, value)];
    if (Array.isArray(value)) {
      const items = mapStrings({ ...value }, visit, key);
      return [name, value.map((_, i) => items[String(i)])];
    }
    if (value !== null && typeof value === "object") return [name, mapStrings(value as MessageTree, visit, key)];
    return [name, value];
  });
  return Object.fromEntries(mapped);
}

/** Placeholders and tags the code relies on, e.g. `{count}` or `<b>`. */
export function messageTokens(value: string): string[] {
  const found = value.match(/\{\s*\w+|<\/?\w+/g) ?? [];
  return [...new Set(found.map((token) => token.replace(/\s+/g, "")))].sort();
}

/** A text is safe when it keeps the same placeholders and tags, with balanced braces. */
export function isSafeMessage(original: string, candidate: string): boolean {
  const opened = (candidate.match(/\{/g) ?? []).length;
  const closed = (candidate.match(/\}/g) ?? []).length;
  if (opened !== closed) return false;
  return messageTokens(original).join("|") === messageTokens(candidate).join("|");
}

/** Applies overrides. Unknown keys and unsafe values are ignored: a bad row must never break a page. */
export function applyOverrides(tree: MessageTree, overrides: Record<string, string>): MessageTree {
  return mapStrings(tree, (key, value) => {
    const override = overrides[key];
    return override !== undefined && isSafeMessage(value, override) ? override : value;
  });
}

const FRAME = "⁠";
const ZERO = "​";
const ONE = "‌";
export const MARKER_PATTERN = /⁠([​‌]+)⁠/g;

export function encodeMarker(index: number): string {
  const bits = index.toString(2).replace(/0/g, ZERO).replace(/1/g, ONE);
  return `${FRAME}${bits}${FRAME}`;
}

export function decodeMarker(bits: string): number {
  return parseInt(bits.replaceAll(ZERO, "0").replaceAll(ONE, "1"), 2);
}

/** Preview only: prefixes every string with an invisible marker naming its key. */
export function markMessages(tree: MessageTree): { messages: MessageTree; keys: string[] } {
  const keys: string[] = [];
  const messages = mapStrings(tree, (key, value) => {
    if (value === "") return value;
    keys.push(key);
    return `${encodeMarker(keys.length - 1)}${value}`;
  });
  return { messages, keys };
}
