"use client";

import Image from "next/image";
import { useState } from "react";
import { cx } from "@/lib/cx";
import copy from "../../../messages/admin.ru.json";

export type PagePhoto = { key: string; thumb: string; alt: string };

type Props = {
  photos: PagePhoto[];
  selected: string | null;
  /** Current draft by key. null or missing means the built-in picture. */
  drafts: Record<string, string | null | undefined>;
  dirty: ReadonlySet<string>;
  onSelect: (key: string) => void;
  /** Resolves to an error message, or null when the photo was replaced. */
  onUpload: (key: string, file: File) => Promise<string | null>;
  onReset: (key: string) => void;
};

const text = copy.photos;

/** The photos of the page shown on the right. Click one there or here, then upload its replacement. */
export function PhotosPanel({ photos, selected, drafts, dirty, onSelect, onUpload, onReset }: Props) {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = photos.find((photo) => photo.key === selected);

  async function handleFile(file: File | undefined) {
    if (!file || !selected) return;
    setIsUploading(true);
    setError(null);
    setError(await onUpload(selected, file));
    setIsUploading(false);
  }

  return (
    <div className="admin-list admin-form">
      {current ? (
        <section className="admin-field">
          <p className="admin-photo-name">{current.alt || text.untitled}</p>
          <label className="admin-upload">
            {isUploading ? text.uploading : text.upload}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={isUploading}
              onChange={(event) => {
                void handleFile(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          {error ? (
            <p role="alert" className="admin-error">
              {error}
            </p>
          ) : null}
          <p className="admin-hint">{text.rules}</p>
          {drafts[current.key] ? (
            <button type="button" onClick={() => onReset(current.key)}>
              {text.reset}
            </button>
          ) : null}
        </section>
      ) : (
        <p className="admin-hint">{photos.length > 0 ? text.pick : text.none}</p>
      )}
      <ul className="admin-photos">
        {photos.map((photo) => (
          <li key={photo.key}>
            <button
              type="button"
              aria-current={photo.key === selected}
              aria-label={photo.alt || text.untitled}
              className={cx(dirty.has(photo.key) && "is-dirty")}
              onClick={() => {
                setError(null);
                onSelect(photo.key);
              }}
            >
              {/* unoptimized: this is the preview's own image URL, already sized. */}
              <Image src={photo.thumb} alt="" width={96} height={96} unoptimized />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
