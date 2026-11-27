import copy from "../../../messages/admin.ru.json";

const text = copy.editor;

/** `about.hero.title` -> `hero`: the block of the page this string belongs to. */
export function sectionName(key: string): string {
  return key.split(".")[1] ?? key;
}

export function labelOf(name: string, labels: Record<string, string>): string {
  return labels[name] ?? name;
}

/** `about.hero.title` -> «Первый экран · Заголовок». */
export function fieldLabel(key: string): string {
  return `${labelOf(sectionName(key), text.sections)} · ${labelOf(key.split(".").at(-1) ?? "", text.fields)}`;
}

const DATE_FORMAT = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Tashkent",
});

/** Dates in the factory's time, whatever the computer is set to. */
export function formatDate(iso: string): string {
  return DATE_FORMAT.format(new Date(iso));
}
