"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSafeMessage, messageTokens } from "@/lib/content/overlay";
import { cx } from "@/lib/cx";
import copy from "../../../messages/admin.ru.json";
import { ContactsPanel } from "./contacts-panel";
import { HistoryPanel } from "./history-panel";
import { fieldLabel, labelOf, sectionName } from "./labels";
import { LeadsScreen } from "./leads-screen";
import { PhotosPanel, type PagePhoto } from "./photos-panel";

export type EditorPage = { id: string; path: string; namespaces: string[] };
type Locale = "ru" | "uz" | "en";
type Mode = "text" | "contacts" | "photos" | "history" | "leads";
type Row = { locale: string; key: string; draft_value: string | null; published_value: string | null; dirty: boolean };
type Props = { pages: EditorPage[]; defaults: Record<Locale, Record<string, string>>; csrfToken: string };
type Status = { kind: "idle" | "busy" | "ok" | "error"; text: string };
type FrameMessage = { type: string; key?: string; found?: boolean; items?: PagePhoto[] };

const LOCALES: Locale[] = ["ru", "uz", "en"];
const MODES: Mode[] = ["text", "contacts", "photos", "history", "leads"];
// content_overrides scope of values shared by all languages (apps/api/app/services/site_values.py).
const SITE_SCOPE = "xx";
const SAVE_DELAY_MS = 600;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const DESKTOP_WIDTH = 1440;
const PHONE_WIDTH = 390;
const text = copy.editor;

function rowId(locale: string, key: string): string {
  return `${locale}:${key}`;
}

/** Strings with placeholders or tags cannot be swapped in place: the frame reloads after saving. */
function isRich(value: string): boolean {
  return messageTokens(value).length > 0;
}

export function Editor({ pages, defaults, csrfToken }: Props) {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [pageId, setPageId] = useState(pages[0]?.id ?? "home");
  const [locale, setLocale] = useState<Locale>("ru");
  const [mode, setMode] = useState<Mode>("text");
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [pagePhotos, setPagePhotos] = useState<PagePhoto[]>([]);
  const [search, setSearch] = useState("");
  const [newLeads, setNewLeads] = useState(0);
  const [publishCount, setPublishCount] = useState(0);
  const [width, setWidth] = useState(DESKTOP_WIDTH);
  const [scale, setScale] = useState(1);
  const [frameKey, setFrameKey] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "" });
  const [isMissing, setIsMissing] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const list = useRef<HTMLDivElement>(null);
  const frameScroll = useRef(0);

  const page = pages.find((p) => p.id === pageId) ?? pages[0];
  const src = `/admin/preview?path=${encodeURIComponent(`/${locale}${page?.path ?? ""}`)}`;

  const call = useCallback(
    async (path: string, method: string, body?: unknown): Promise<Response> => {
      const response = await fetch(`/admin/api/${path}`, {
        method,
        headers: { "content-type": "application/json", "x-csrf-token": csrfToken },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.status === 401) window.location.assign("/admin/login");
      return response;
    },
    [csrfToken],
  );

  const load = useCallback(async () => {
    const response = await call("content", "GET");
    if (!response.ok) return;
    const loaded = (await response.json()) as Row[];
    setRows(Object.fromEntries(loaded.map((row) => [rowId(row.locale, row.key), row])));
  }, [call]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleLeadCounts = useCallback((counts: { new?: number }) => setNewLeads(counts.new ?? 0), []);

  useEffect(() => {
    void call("leads?limit=1", "GET").then(async (response) => {
      if (response.ok) handleLeadCounts(((await response.json()) as { counts: { new?: number } }).counts);
    });
  }, [call, handleLeadCounts]);

  const send = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(message, window.location.origin);
  }, []);

  const select = useCallback(
    (key: string) => {
      setSelected(key);
      setIsMissing(false);
      send({ type: "focus", key });
    },
    [send],
  );

  const selectPhoto = useCallback(
    (key: string) => {
      setSelectedPhoto(key);
      send({ type: "focus", key });
    },
    [send],
  );

  /** Reloads the preview at the same place on the page. */
  const reloadFrame = useCallback(() => {
    frameScroll.current = frame.current?.contentWindow?.scrollY ?? 0;
    setFrameKey((n) => n + 1);
  }, []);

  const focusKey = mode === "text" ? selected : mode === "photos" ? selectedPhoto : null;
  const focusRef = useRef(focusKey);
  focusRef.current = focusKey;

  useEffect(() => {
    const onMessage = (event: MessageEvent<FrameMessage>) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow) return;
      const { type, key, found, items } = event.data;
      if (type === "ready") {
        frame.current?.contentWindow?.scrollTo(0, frameScroll.current);
        if (focusRef.current) send({ type: "focus", key: focusRef.current });
      }
      if (type === "photos" && items) setPagePhotos(items);
      if (type === "contacts") setMode("contacts");
      if (type === "select" && key?.startsWith("photo.")) {
        setMode("photos");
        setSelectedPhoto(key);
        send({ type: "focus", key });
      } else if (type === "select" && key) {
        setMode("text");
        setSelected(key);
        setIsMissing(false);
        send({ type: "focus", key });
        const owner = pages.find((p) => p.namespaces.includes(key.split(".")[0] ?? ""));
        if (owner?.id === "common" || owner?.id === pageId) setSearch("");
      }
      if (type === "located" && key === focusRef.current) setIsMissing(found === false);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [pages, pageId, send]);

  useEffect(() => {
    if (!stage.current) return;
    const observer = new ResizeObserver(([entry]) => {
      // Zero while the leads screen hides the preview.
      if (entry && entry.contentRect.width > 0) setScale(Math.min(1, entry.contentRect.width / width));
    });
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [width]);

  useEffect(() => {
    list.current?.querySelector("[aria-current='true']")?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const valueOf = (key: string): string => {
    const row = rows[rowId(locale, key)];
    return row?.draft_value ?? defaults[locale][key] ?? "";
  };

  const fields = useMemo(() => {
    const namespaces = page?.namespaces ?? [];
    const query = search.trim().toLowerCase();
    const keys = Object.keys(defaults[locale]).filter((key) => {
      const namespace = key.split(".")[0] ?? "";
      if (query) {
        const current = rows[rowId(locale, key)]?.draft_value ?? defaults[locale][key] ?? "";
        return namespace !== "styleguide" && current.toLowerCase().includes(query);
      }
      return namespaces.includes(namespace);
    });
    if (selected && !keys.includes(selected) && !query) keys.unshift(selected);
    return keys;
  }, [defaults, locale, page, rows, search, selected]);

  const sections = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const key of fields) {
      const parts = key.split(".");
      const section = parts.slice(0, 2).join(".");
      groups.set(section, [...(groups.get(section) ?? []), key]);
    }
    return [...groups.entries()];
  }, [fields]);

  const siteDrafts = useMemo(() => {
    const scoped = Object.values(rows).filter((row) => row.locale === SITE_SCOPE);
    return Object.fromEntries(scoped.map((row) => [row.key, row.draft_value]));
  }, [rows]);
  const dirtyPhotos = useMemo(
    () => new Set(Object.values(rows).filter((row) => row.locale === SITE_SCOPE && row.dirty).map((row) => row.key)),
    [rows],
  );

  const pending = Object.values(rows).filter((row) => row.dirty).length;
  const original = selected ? (defaults[locale][selected] ?? "") : "";
  const current = selected ? valueOf(selected) : "";
  const isSafe = isSafeMessage(original, current);

  async function save(key: string, targetLocale: Locale, value: string | null) {
    setStatus({ kind: "busy", text: text.saving });
    const response = await call(`content/${targetLocale}/${key}`, "PUT", { value });
    if (!response.ok) {
      setStatus({ kind: "error", text: text.saveFailed });
      return;
    }
    const saved = (await response.json()) as Row;
    setRows((old) => ({ ...old, [rowId(targetLocale, key)]: saved }));
    setStatus({ kind: "ok", text: text.saved });
    if (isRich(defaults[targetLocale][key] ?? "") || value === null) reloadFrame();
  }

  /** A contact or photo draft. The preview reloads to show it wherever the site uses it. */
  async function saveSite(key: string, value: string | null): Promise<boolean> {
    setStatus({ kind: "busy", text: text.saving });
    const response = await call(`site/${key}`, "PUT", { value });
    if (!response.ok) {
      setStatus({ kind: "error", text: text.saveFailed });
      return false;
    }
    const saved = (await response.json()) as Row;
    setRows((old) => ({ ...old, [rowId(SITE_SCOPE, key)]: saved }));
    setStatus({ kind: "ok", text: text.saved });
    reloadFrame();
    return true;
  }

  async function handleUpload(key: string, file: File): Promise<string | null> {
    if (file.size > MAX_UPLOAD_BYTES) return copy.photos.tooLarge;
    const response = await fetch("/admin/api/media", {
      method: "POST",
      headers: { "content-type": file.type || "application/octet-stream", "x-csrf-token": csrfToken },
      body: file,
    });
    if (response.status === 401) window.location.assign("/admin/login");
    if (response.status === 413) return copy.photos.tooLarge;
    if (response.status === 415) return copy.photos.badFile;
    if (!response.ok) return copy.photos.failed;
    const { name } = (await response.json()) as { name: string };
    return (await saveSite(key, name)) ? null : copy.photos.failed;
  }

  function handleChange(value: string) {
    if (!selected) return;
    const key = selected;
    const id = rowId(locale, key);
    const targetLocale = locale;
    setRows((old) => ({
      ...old,
      [id]: { locale, key, published_value: old[id]?.published_value ?? null, draft_value: value, dirty: true },
    }));
    const fallback = defaults[locale][key] ?? "";
    if (!isSafeMessage(fallback, value)) return;
    if (!isRich(fallback)) send({ type: "set", key, value });
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.set(id, setTimeout(() => void save(key, targetLocale, value), SAVE_DELAY_MS));
  }

  async function handleReset() {
    if (!selected) return;
    const timer = timers.current.get(rowId(locale, selected));
    if (timer) clearTimeout(timer);
    await save(selected, locale, null);
    await load();
  }

  async function handlePublish() {
    setStatus({ kind: "busy", text: text.saving });
    const response = await call("content/publish", "POST");
    if (!response.ok) {
      setStatus({ kind: "error", text: text.publishFailed });
      return;
    }
    const result = (await response.json()) as { published: number; revalidated: boolean };
    await load();
    setPublishCount((n) => n + 1);
    if (result.published === 0) setStatus({ kind: "idle", text: text.nothing });
    else setStatus({ kind: "ok", text: result.revalidated ? text.published : text.publishedLate });
  }

  async function handleDiscard() {
    if (!window.confirm(text.discardConfirm)) return;
    const response = await call("content/discard", "POST");
    if (response.ok) {
      await load();
      reloadFrame();
      setStatus({ kind: "idle", text: "" });
    }
  }

  function handleRestored(row: unknown) {
    const restored = row as Row;
    setRows((old) => ({ ...old, [rowId(restored.locale, restored.key)]: restored }));
    setStatus({ kind: "ok", text: copy.history.restored });
    reloadFrame();
  }

  async function handleLogout() {
    await call("auth/logout", "POST");
    window.location.assign("/admin/login");
  }

  return (
    <div className="admin-shell">
      <header className="admin-bar">
        <div className="admin-tabs" role="group" aria-label={text.modesLabel}>
          {MODES.map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
              {text.modes[m]}
              {m === "leads" && newLeads > 0 ? <span className="admin-badge">{newLeads}</span> : null}
            </button>
          ))}
        </div>
        <div className={cx("admin-preview-controls", mode === "leads" && "is-hidden")}>
        <label className="admin-inline">
          {text.page}
          <select
            value={pageId}
            onChange={(event) => {
              setPageId(event.target.value);
              setSelected(null);
              setSelectedPhoto(null);
              setSearch("");
              frameScroll.current = 0;
            }}
          >
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {text.pages[p.id as keyof typeof text.pages]}
              </option>
            ))}
          </select>
        </label>
        <div className="admin-tabs" role="group" aria-label="Язык">
          {LOCALES.map((l) => (
            <button key={l} type="button" aria-pressed={locale === l} onClick={() => setLocale(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="admin-tabs" role="group" aria-label="Ширина">
          <button type="button" aria-pressed={width === DESKTOP_WIDTH} onClick={() => setWidth(DESKTOP_WIDTH)}>
            {text.desktop}
          </button>
          <button type="button" aria-pressed={width === PHONE_WIDTH} onClick={() => setWidth(PHONE_WIDTH)}>
            {text.phone}
          </button>
        </div>
        </div>
        <span className="admin-spacer" />
        <span role="status" className={cx("admin-status", status.kind === "error" && "admin-error")}>
          {status.text}
        </span>
        {pending > 0 ? (
          <>
            <span className="admin-pending">{text.pending.replace("{count}", String(pending))}</span>
            <button type="button" onClick={handleDiscard}>
              {text.discard}
            </button>
          </>
        ) : null}
        <button type="button" className="admin-primary" onClick={handlePublish}>
          {text.publish}
        </button>
        <button type="button" onClick={handleLogout}>
          {text.logout}
        </button>
      </header>
      {mode === "leads" ? <LeadsScreen call={call} onCounts={handleLeadCounts} /> : null}
      {/* Stays mounted behind the leads screen, so the preview keeps its place. */}
      <div className={cx("admin-split", mode === "leads" && "is-hidden")}>
        <aside className="admin-panel">
          {mode === "history" ? (
            <HistoryPanel key={publishCount} call={call} defaults={defaults} onRestored={handleRestored} />
          ) : null}
          {mode === "contacts" ? <ContactsPanel drafts={siteDrafts} onSave={saveSite} /> : null}
          {mode === "photos" ? (
            <PhotosPanel
              photos={pagePhotos}
              selected={selectedPhoto}
              drafts={siteDrafts}
              dirty={dirtyPhotos}
              onSelect={selectPhoto}
              onUpload={handleUpload}
              onReset={(key) => void saveSite(key, null)}
            />
          ) : null}
          {mode === "text" ? (
            <>
              <input
                type="search"
                className="admin-search"
                aria-label={text.search}
                placeholder={text.search}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {selected ? (
                <section className="admin-field">
                  <label htmlFor="admin-value" title={selected}>
                    {fieldLabel(selected)}
                  </label>
                  <textarea id="admin-value" rows={4} value={current} onChange={(event) => handleChange(event.target.value)} />
                  {isSafe ? null : (
                    <p role="alert" className="admin-error">
                      {text.unsafe.replace("{tokens}", messageTokens(original).join(", "))}
                    </p>
                  )}
                  {isMissing ? <p className="admin-hint">{text.notOnPage}</p> : null}
                  {rows[rowId(locale, selected)] ? (
                    <button type="button" onClick={handleReset}>
                      {text.reset}
                    </button>
                  ) : null}
                </section>
              ) : (
                <p className="admin-hint">{text.pick}</p>
              )}
              <div className="admin-list" ref={list}>
                {sections.map(([section, keys]) => (
                  <details key={section} open={keys.includes(selected ?? "") || search !== ""}>
                    <summary>{labelOf(sectionName(section), text.sections)}</summary>
                    <ul>
                      {keys.map((key) => (
                        <li key={key}>
                          <button
                            type="button"
                            aria-current={key === selected}
                            className={cx(rows[rowId(locale, key)]?.dirty && "is-dirty")}
                            onClick={() => select(key)}
                          >
                            {valueOf(key) || key}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            </>
          ) : null}
        </aside>
        <div className="admin-stage" ref={stage}>
          <iframe
            key={`${src}-${frameKey}`}
            ref={frame}
            src={src}
            title={text.previewTitle}
            style={{ width, height: `${100 / scale}%`, transform: `scale(${scale})` }}
          />
        </div>
      </div>
    </div>
  );
}
