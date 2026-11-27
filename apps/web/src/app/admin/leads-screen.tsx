"use client";

import { useCallback, useEffect, useState } from "react";
import copy from "../../../messages/admin.ru.json";
import { formatDate } from "./labels";

type LeadStatus = "new" | "in_progress" | "won" | "lost" | "spam";
type Lead = {
  id: string;
  created_at: string;
  name: string;
  company: string | null;
  phone: string;
  email: string | null;
  country: string;
  direction: keyof typeof text.directions;
  product: keyof typeof text.products;
  volume_range: string | null;
  message: string | null;
  lang: string;
  source_page: string | null;
  utm_source: string | null;
  utm_campaign: string | null;
  status: LeadStatus;
};
type LeadPage = { items: Lead[]; counts: Partial<Record<LeadStatus, number>> };

type Props = {
  call: (path: string, method: string, body?: unknown) => Promise<Response>;
  onCounts: (counts: LeadPage["counts"]) => void;
};

const text = copy.leads;
const STATUSES: LeadStatus[] = ["new", "in_progress", "won", "lost", "spam"];
const PAGE_SIZE = 50;

function LeadCard({ lead, isSaving, onStatus }: { lead: Lead; isSaving: boolean; onStatus: (status: LeadStatus) => void }) {
  const selectId = `lead-status-${lead.id}`;
  const source = [lead.source_page, lead.utm_source, lead.utm_campaign].filter(Boolean).join(" · ");
  return (
    <article className="admin-lead" data-status={lead.status}>
      <header>
        <h2>{lead.name}</h2>
        {lead.company ? <p>{lead.company}</p> : null}
        <time dateTime={lead.created_at}>{formatDate(lead.created_at)}</time>
      </header>
      <div className="admin-lead-contacts">
        <a href={`tel:${lead.phone}`}>{lead.phone}</a>
        {lead.email ? <a href={`mailto:${lead.email}`}>{lead.email}</a> : null}
        <span>{lead.country}</span>
      </div>
      <dl>
        <div>
          <dt>{text.direction}</dt>
          <dd>{text.directions[lead.direction]}</dd>
        </div>
        <div>
          <dt>{text.product}</dt>
          <dd>{text.products[lead.product]}</dd>
        </div>
        {lead.volume_range ? (
          <div>
            <dt>{text.volume}</dt>
            <dd>{lead.volume_range}</dd>
          </div>
        ) : null}
        <div>
          <dt>{text.language}</dt>
          <dd>{lead.lang.toUpperCase()}</dd>
        </div>
      </dl>
      {lead.message ? <p className="admin-lead-message">{lead.message}</p> : null}
      <footer>
        <label htmlFor={selectId}>{text.status}</label>
        <select
          id={selectId}
          value={lead.status}
          disabled={isSaving}
          onChange={(event) => onStatus(event.target.value as LeadStatus)}
        >
          {STATUSES.map((status) => (
            <option key={status} value={status}>
              {text.statusOne[status]}
            </option>
          ))}
        </select>
        {source ? <span className="admin-hint">{source}</span> : null}
      </footer>
    </article>
  );
}

/** Leads from the site's form. They also go to Telegram; here the owner keeps track of where each one stands. */
export function LeadsScreen({ call, onCounts }: Props) {
  const [filter, setFilter] = useState<LeadStatus | null>(null);
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [counts, setCounts] = useState<LeadPage["counts"]>({});
  const [hasMore, setHasMore] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (offset: number): Promise<LeadPage | null> => {
      const status = filter ? `&status=${filter}` : "";
      const response = await call(`leads?limit=${PAGE_SIZE}&offset=${offset}${status}`, "GET");
      if (!response.ok) {
        setError(text.loadFailed);
        return null;
      }
      setError(null);
      const page = (await response.json()) as LeadPage;
      setCounts(page.counts);
      onCounts(page.counts);
      setHasMore(page.items.length === PAGE_SIZE);
      return page;
    },
    [call, filter, onCounts],
  );

  useEffect(() => {
    let isCurrent = true;
    setLeads(null);
    void fetchPage(0).then((page) => {
      if (isCurrent && page) setLeads(page.items);
    });
    return () => {
      isCurrent = false;
    };
  }, [fetchPage]);

  async function handleMore() {
    const page = await fetchPage(leads?.length ?? 0);
    if (page) setLeads((old) => [...(old ?? []), ...page.items]);
  }

  async function handleStatus(lead: Lead, status: LeadStatus) {
    setSavingId(lead.id);
    const response = await call(`leads/${lead.id}/status`, "PUT", { status });
    setSavingId(null);
    if (!response.ok) {
      setError(text.saveFailed);
      return;
    }
    setError(null);
    const saved = (await response.json()) as Lead;
    // The lead stays on screen under the current filter until the next load, so a misclick can be undone.
    setLeads((old) => (old ?? []).map((item) => (item.id === saved.id ? saved : item)));
    const next = {
      ...counts,
      [lead.status]: Math.max(0, (counts[lead.status] ?? 0) - 1),
      [status]: (counts[status] ?? 0) + 1,
    };
    setCounts(next);
    onCounts(next);
  }

  const total = STATUSES.reduce((sum, status) => sum + (counts[status] ?? 0), 0);

  return (
    <main className="admin-leads">
      <div className="admin-tabs" role="group" aria-label={text.filterLabel}>
        <button type="button" aria-pressed={filter === null} onClick={() => setFilter(null)}>
          {text.all} ({total})
        </button>
        {STATUSES.map((status) => (
          <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>
            {text.statuses[status]} ({counts[status] ?? 0})
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="admin-error">
          {error}
        </p>
      ) : null}
      {leads === null && !error ? <p className="admin-hint">{text.loading}</p> : null}
      {leads?.length === 0 ? <p className="admin-hint">{filter ? text.noneHere : text.none}</p> : null}
      <div className="admin-lead-list">
        {leads?.map((lead) => (
          <LeadCard
            key={lead.id}
            lead={lead}
            isSaving={savingId === lead.id}
            onStatus={(status) => void handleStatus(lead, status)}
          />
        ))}
      </div>
      {hasMore ? (
        <button type="button" onClick={() => void handleMore()}>
          {text.more}
        </button>
      ) : null}
    </main>
  );
}
