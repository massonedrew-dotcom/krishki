"use client";

import { useEffect, useRef, useState } from "react";
import { CONTACT_DEFAULTS, CONTACT_FIELDS, type ContactField } from "@/lib/contacts";
import copy from "../../../messages/admin.ru.json";

type Props = {
  /** Current draft by key. null or missing means the site's default. */
  drafts: Record<string, string | null | undefined>;
  onSave: (key: string, value: string | null) => Promise<boolean>;
};

const SAVE_DELAY_MS = 800;
const text = copy.contacts;
const REQUIRED: ReadonlySet<ContactField> = new Set(["contact.phone1", "contact.email"]);

function withoutField(
  values: Partial<Record<ContactField, string>>,
  field: ContactField,
): Partial<Record<ContactField, string>> {
  return Object.fromEntries(Object.entries(values).filter(([name]) => name !== field));
}

/** Contacts apply to every language and every place on the site that shows them. */
export function ContactsPanel({ drafts, onSave }: Props) {
  // What the owner is typing. Cleared once saved, so the field shows the normalized value from the server.
  const [typed, setTyped] = useState<Partial<Record<ContactField, string>>>({});
  const [invalid, setInvalid] = useState<ReadonlySet<ContactField>>(new Set());
  const timers = useRef(new Map<ContactField, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  function markInvalid(field: ContactField, isInvalid: boolean) {
    setInvalid((old) => {
      const next = new Set(old);
      if (isInvalid) next.add(field);
      else next.delete(field);
      return next;
    });
  }

  async function commit(field: ContactField, value: string | null) {
    const isSaved = await onSave(field, value);
    markInvalid(field, !isSaved);
    if (isSaved) {
      // Still typing? Keep what is in the field; the next save will settle it.
      setTyped((old) => (old[field] === (value ?? undefined) ? withoutField(old, field) : old));
    }
  }

  function handleChange(field: ContactField, value: string) {
    setTyped((old) => ({ ...old, [field]: value }));
    const timer = timers.current.get(field);
    if (timer) clearTimeout(timer);
    timers.current.set(field, setTimeout(() => void commit(field, value), SAVE_DELAY_MS));
  }

  function handleReset(field: ContactField) {
    const timer = timers.current.get(field);
    if (timer) clearTimeout(timer);
    setTyped((old) => withoutField(old, field));
    void commit(field, null);
  }

  return (
    <div className="admin-list admin-form">
      <p className="admin-hint">{text.hint}</p>
      {CONTACT_FIELDS.map((field) => {
        const id = `admin-${field.replace(".", "-")}`;
        const hasChange = drafts[field] !== undefined && drafts[field] !== null;
        return (
          <div key={field} className="admin-field">
            <label htmlFor={id}>{text.fields[field]}</label>
            <input
              id={id}
              value={typed[field] ?? drafts[field] ?? CONTACT_DEFAULTS[field]}
              aria-invalid={invalid.has(field)}
              aria-describedby={invalid.has(field) ? `${id}-error` : undefined}
              onChange={(event) => handleChange(field, event.target.value)}
            />
            {invalid.has(field) ? (
              <p id={`${id}-error`} role="alert" className="admin-error">
                {REQUIRED.has(field) ? text.invalidRequired : text.invalid}
              </p>
            ) : null}
            {hasChange ? (
              <button type="button" onClick={() => handleReset(field)}>
                {text.reset}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
