"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { CONTACT_DEFAULTS, type ContactField } from "@/lib/contacts";
import copy from "../../../messages/admin.ru.json";
import { fieldLabel, formatDate } from "./labels";

type Entry = { id: number; entity_id: string; diff: { before?: string | null; after?: string | null }; at: string };

type Props = {
  call: (path: string, method: string, body?: unknown) => Promise<Response>;
  defaults: Record<string, Record<string, string>>;
  /** Tells the editor the old value is back as a draft. */
  onRestored: (row: unknown) => void;
};

const text = copy.history;
const SITE_SCOPE = "xx";

function placeLabel(locale: string, key: string): string {
  if (key.startsWith("photo.")) return text.photo;
  if (locale === SITE_SCOPE) {
    // «Telegram: ссылка или @имя» -> «Telegram»: the hint after the colon only makes sense on the input.
    const field = (copy.contacts.fields[key as ContactField] ?? key).split(":")[0] ?? key;
    return text.contacts.replace("{field}", field);
  }
  return `${locale.toUpperCase()} · ${fieldLabel(key)}`;
}

function Value({ locale, entryKey, value, defaults }: { locale: string; entryKey: string; value: string | null | undefined; defaults: Props["defaults"] }) {
  if (entryKey.startsWith("photo.")) {
    // No value means the built-in picture, whose path the slot name was made from (photoKey).
    const src = value ? `/media/${value}` : `/images/${entryKey.slice("photo.".length).replaceAll("__", "/")}.webp`;
    return <Image src={src} alt={value ? text.uploadedPhoto : text.originalPhoto} width={72} height={48} unoptimized className="admin-history-photo" />;
  }
  if (value === "") return <span>{text.hidden}</span>;
  const original = locale === SITE_SCOPE ? CONTACT_DEFAULTS[entryKey as ContactField] : defaults[locale]?.[entryKey];
  return <span>{value ?? original ?? text.original}</span>;
}

/** Everything published, newest first. Rollback puts the earlier value back as a draft, to check before publishing. */
export function HistoryPanel({ call, defaults, onRestored }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    void call("history?entity=content", "GET").then(async (response) => {
      if (!isCurrent) return;
      if (!response.ok) {
        setError(text.loadFailed);
        return;
      }
      setEntries((await response.json()) as Entry[]);
    });
    return () => {
      isCurrent = false;
    };
  }, [call]);

  async function handleRestore(id: number) {
    const response = await call(`history/${id}/restore`, "POST");
    if (!response.ok) {
      setError(text.restoreFailed);
      return;
    }
    setError(null);
    onRestored(await response.json());
  }

  return (
    <div className="admin-list admin-form">
      <p className="admin-hint">{text.hint}</p>
      {error ? (
        <p role="alert" className="admin-error">
          {error}
        </p>
      ) : null}
      {entries?.length === 0 ? <p className="admin-hint">{text.none}</p> : null}
      {entries?.map((entry) => {
        const [locale = "", key = ""] = [entry.entity_id.slice(0, 2), entry.entity_id.slice(3)];
        return (
          <article key={entry.id} className="admin-history">
            <header>
              <strong>{placeLabel(locale, key)}</strong>
              <time dateTime={entry.at}>{formatDate(entry.at)}</time>
            </header>
            <div className="admin-history-values">
              <span className="admin-hint">{text.before}</span>
              <Value locale={locale} entryKey={key} value={entry.diff.before} defaults={defaults} />
              <span className="admin-hint">{text.after}</span>
              <Value locale={locale} entryKey={key} value={entry.diff.after} defaults={defaults} />
            </div>
            <button type="button" onClick={() => void handleRestore(entry.id)}>
              {text.restore}
            </button>
          </article>
        );
      })}
    </div>
  );
}
