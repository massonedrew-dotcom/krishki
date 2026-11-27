"use client";

import { useState, type FormEvent } from "react";
import copy from "../../../../messages/admin.ru.json";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const text = copy.login;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    try {
      const response = await fetch("/admin/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: data.get("email"), password: data.get("password"), totp: data.get("totp") }),
      });
      if (response.ok) {
        window.location.assign("/admin");
        return;
      }
      if (response.status === 429) setError(text.locked);
      else if (response.status >= 500) setError(text.unavailable);
      else setError(text.invalid);
    } catch {
      setError(text.unavailable);
    }
    setIsBusy(false);
  }

  return (
    <main className="admin-login">
      <form onSubmit={handleSubmit} className="admin-login-form">
        <h1>{text.title}</h1>
        <label>
          {text.email}
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          {text.password}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <label>
          {text.totp}
          <input name="totp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
        </label>
        {error ? <p role="alert" className="admin-error">{error}</p> : null}
        <button type="submit" className="admin-primary" disabled={isBusy}>
          {text.submit}
        </button>
      </form>
    </main>
  );
}
