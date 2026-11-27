# ADR 0005 — Admin and CMS (phase 2)

Status: accepted for phase 2 (2026-10-15). Implementation starts after launch; prompts/09 holds the full spec.

## Context
Only Oleg will edit. He needs to change lid designs, photos, partners, texts in 3 languages and see leads. MVP keeps content in the repo (messages/*.json, content/lids.json), so every edit needs us. The admin must not block the November launch.

## Options
1. **Custom admin** (Next.js route group + FastAPI `/v1/admin/*`, S3 storage, pyvips pipeline) — prompts/09.
   + exact fit: lid texture crop and atlas rebuild for the 3D wall, audit log, 2FA, data stays on our DB in Uzbekistan.
   − largest effort (≈ 3–4 weeks with tests and security review).
2. **Payload CMS 3 inside the Next.js app** (MIT, Postgres adapter).
   + ready UI, auth, media, localisation in ~1–2 weeks.
   − second data model next to FastAPI; atlas/KTX2 pipeline still custom; another dependency to secure.
3. **Directus or Strapi** as a separate service.
   + rich UI, no code for CRUD.
   − another container and licence to check (Directus BSL above revenue threshold), translation UX for 3 languages needs config, more attack surface.
4. **sqladmin on FastAPI** for leads only, content stays in git.
   + 2–3 days, enough for leads.
   − Oleg still cannot edit texts or images.

## Decision
- MVP: no admin. Leads are read in Telegram; content edits go through us (turnaround ≤ 1 working day).
- Phase 2 (start right after launch): option 1 per prompts/09, because the lid-texture/atlas pipeline and data localisation are core requirements. Re-evaluate option 2 at phase-2 kickoff only if the timeline must be under 2 weeks.

## Update 2026-11-02 (client decision)
Building now, not after launch. Plan: docs/plans/admin-editor.md. Two changes to the decision above:
- Content is an overlay (`content_overrides`) on top of messages/*.json instead of a seeded `content_blocks` table, so the site still renders from the JSON files when the API or database is down.
- Reduced first version: no 3D wall atlas, lid catalogue, staff roles or auto-translate.

Update 2026-11-03: uploads are stored in a folder on the server (a Docker volume), not S3, and Pillow replaces pyvips: there is no atlas pipeline yet and one server is planned. Details in the plan.

The launch does not depend on the admin.

## Consequences
- MVP content files use the same shapes as the future tables (lids.json ↔ lid_designs, messages ↔ content_blocks) so seeding is a script.
- Leads table is created in MVP with `status`, so the admin leads screen needs no migration of old data.
