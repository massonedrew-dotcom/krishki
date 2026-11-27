import { describe, expect, it } from "vitest";
import { photoKey, photoOverrides } from "./photos";

const NAME = `${"a".repeat(32)}-1200x800.webp`;

describe("photoKey", () => {
  it("turns a picture path into a slot the API accepts", () => {
    expect(photoKey("/images/photos/rings-box.webp")).toBe("photo.photos__rings-box");
    expect(photoKey("/images/tubes/v2/rosa-1200.webp")).toBe("photo.tubes__v2__rosa-1200");
    expect(photoKey("/images/partners/cut/a.b.webp")).toMatch(/^photo\.[A-Za-z0-9_-]+$/);
  });
});

describe("photoOverrides", () => {
  it("reads the size from the upload's name", () => {
    expect(photoOverrides({ "photo.photos__rings": NAME })).toEqual({
      "photo.photos__rings": { src: `/media/${NAME}`, width: 1200, height: 800 },
    });
  });

  it("ignores contacts and values that are not an upload", () => {
    expect(
      photoOverrides({
        "contact.email": "a@b.uz",
        "photo.a": "https://evil.example/x.webp",
        "photo.b": "../../etc/passwd",
        "photo.c": "",
      }),
    ).toEqual({});
  });
});
