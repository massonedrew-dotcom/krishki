export type PhotoOverride = { src: string; width: number; height: number };

const PHOTO_PREFIX = "photo.";
const MEDIA_NAME = /^[0-9a-f]{32}-([0-9]{1,5})x([0-9]{1,5})\.webp$/;

/** `/images/photos/rings-box.webp` -> `photo.photos__rings-box`: the slot of a built-in picture, by its path. */
export function photoKey(src: string): string {
  const slot = src
    .replace(/^\/images\//, "")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\//g, "__")
    .replace(/[^A-Za-z0-9_-]/g, "_");
  return `${PHOTO_PREFIX}${slot}`;
}

/** Replaced photos by slot. An upload's file name carries its size; anything else in the value is ignored. */
export function photoOverrides(values: Readonly<Record<string, string>>): Record<string, PhotoOverride> {
  const entries = Object.entries(values).flatMap(([key, value]): [string, PhotoOverride][] => {
    const match = key.startsWith(PHOTO_PREFIX) ? MEDIA_NAME.exec(value) : null;
    if (!match) return [];
    return [[key, { src: `/media/${value}`, width: Number(match[1]), height: Number(match[2]) }]];
  });
  return Object.fromEntries(entries);
}
