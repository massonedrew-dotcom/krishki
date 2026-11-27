import { describe, expect, it } from "vitest";
import {
  applyOverrides,
  decodeMarker,
  encodeMarker,
  flattenMessages,
  isSafeMessage,
  MARKER_PATTERN,
  markMessages,
} from "./overlay";

const tree = { about: { hero: { title: "Завод", count: "{n} крышек" } }, list: ["a", "b"], flag: 1 };

describe("flattenMessages", () => {
  it("returns dotted keys for strings, including arrays", () => {
    expect(flattenMessages(tree)).toEqual({
      "about.hero.title": "Завод",
      "about.hero.count": "{n} крышек",
      "list.0": "a",
      "list.1": "b",
    });
  });
});

describe("isSafeMessage", () => {
  it("accepts changed words with the same placeholders and tags", () => {
    expect(isSafeMessage("{n} крышек", "Всего {n} штук")).toBe(true);
    expect(isSafeMessage("<b>Да</b> нет", "Нет <b>да</b>")).toBe(true);
  });

  it("rejects lost placeholders, invented ones and broken braces", () => {
    expect(isSafeMessage("{n} крышек", "крышек")).toBe(false);
    expect(isSafeMessage("крышки", "{n} крышки")).toBe(false);
    expect(isSafeMessage("{n} крышек", "{n крышек")).toBe(false);
    expect(isSafeMessage("<b>Да</b>", "Да")).toBe(false);
  });
});

describe("applyOverrides", () => {
  it("replaces only the changed string and leaves the source untouched", () => {
    const result = applyOverrides(tree, { "about.hero.title": "Фабрика" });
    expect(flattenMessages(result)["about.hero.title"]).toBe("Фабрика");
    expect(flattenMessages(result)["about.hero.count"]).toBe("{n} крышек");
    expect(tree.about.hero.title).toBe("Завод");
  });

  it("ignores unknown keys and unsafe values", () => {
    const result = applyOverrides(tree, { "no.such.key": "x", "about.hero.count": "сломано {" });
    expect(flattenMessages(result)).toEqual(flattenMessages(tree));
  });

  it("keeps arrays as arrays and non-strings as they are", () => {
    const result = applyOverrides(tree, { "list.1": "c" });
    expect(result.list).toEqual(["a", "c"]);
    expect(result.flag).toBe(1);
  });
});

describe("markers", () => {
  it("round-trips an index, and is invisible whitespace-wise", () => {
    for (const index of [0, 1, 5, 1023]) {
      const marker = encodeMarker(index);
      const match = [...marker.matchAll(MARKER_PATTERN)][0];
      expect(decodeMarker(match?.[1] ?? "")).toBe(index);
      expect(/\s/.test(marker)).toBe(false);
    }
  });

  it("marks every string and maps the marker back to its key", () => {
    const { messages, keys } = markMessages(tree);
    const flat = flattenMessages(messages);
    const marked = flat["about.hero.title"] ?? "";
    const match = [...marked.matchAll(MARKER_PATTERN)][0];
    expect(keys[decodeMarker(match?.[1] ?? "")]).toBe("about.hero.title");
    expect(marked.replace(MARKER_PATTERN, "")).toBe("Завод");
  });

  it("does not change the source messages", () => {
    markMessages(tree);
    expect(tree.about.hero.title).toBe("Завод");
  });
});
