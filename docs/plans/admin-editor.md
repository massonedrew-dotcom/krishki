# Admin editor: edit on the left, live site on the right

Status: approved 2026-11-02, in progress on branch `feat/admin-editor`. Replaces the timing in ADR 0005 (client asked to build it now, not after launch).

Progress 2026-11-02: steps 0-2 done and checked end to end (API tests, Playwright scenario); no separate prototype was built, at the client's request. History API done, its screen not.

Progress 2026-11-03 (later): step 5 done, leads and history screens checked end to end. Step 6 is not started. The leads screen stays empty on the real site until TASKS #9 connects the public form to the API: `LeadForm` sends nothing yet.

Progress 2026-11-03: steps 3 and 4 done and checked end to end. Differences from the design below:
- Contacts and photos are rows in `content_overrides` with the reserved locale `xx`, so publish, discard, history and rollback cover them with no extra code.
- A photo slot is the path of the built-in file, not a new name, so no page had to change. The panel lists the photos the preview actually shows.
- Storage is a folder (`MEDIA_DIR`, a Docker volume), not S3/MinIO: the production plan is one server, and it needs no extra container. Moving to S3 touches `services/media.py` and the media routes only.
- One clean WebP master up to 2400 px is kept. The original is not stored, and next/image makes the sizes and AVIF. No blur placeholder, because the site does not use one.
- Crop and per-photo alt screen are not built: a photo fills its existing frame, and alt text is edited under «Тексты». The 3D hero background and the accordion layers cannot be replaced.
- The email inside the privacy text (`privacy.*.who.d`) is plain text: changing the contact email does not change it.

Known: the preview logs a React hydration warning on the lead form in dev. The bridge strips marked attributes before lazily hydrated parts finish. Preview only; public pages log no errors.

## Goal
Oleg logs in, opens a page, changes text, photos or contacts on the left, sees the real page change on the right, presses «Опубликовать», and the public site shows it within 60 seconds without a deploy.

## Rule that protects the launch
The 9 November launch does not depend on the admin. `messages/*.json` and today's image paths stay as the defaults. The database only holds changes on top of them, so if the API or database is down, the site renders the current content.

Work happens on a separate branch and is merged only after all checks and the security review pass. If it is not ready by launch, the site ships without it and the admin follows.

## Current state (checked 2026-11-02)
- No admin code. API has only `leads` and `health`, one migration.
- Messages load in one place, `apps/web/src/i18n/request.ts`: the single point to merge changes in.
- Image paths are mostly in `apps/web/src/lib/site.ts` (45 of 72 matches in a search that also counted `t.rich` and `SplitText`; exact count to be confirmed in step 3).
- Contacts are constants in `apps/web/src/lib/contacts.ts`.
- Build has two modes: `standalone` (server) and `GITHUB_PAGES=1` static export. The admin needs the server mode.
- `split-text.tsx` and `t.rich` are in use: the known risks for the preview.

## Design

### Content as an overlay
- `content_overrides`: key (`about.hero.title`), locale, draft value, published value, updated_at. Only changed strings are stored, so no seeding, and new keys from a deploy just work.
- `request.ts` merges published overrides onto the JSON. Fetch is tagged and cached, and any failure falls back to the JSON alone.
- This differs from ADR 0005 (a seeded `content_blocks` table). It is simpler and gives the fallback for free.
- «Опубликовать» copies draft to published, writes history, and calls `POST /api/revalidate` with a secret.

### Live preview
- Right panel is an iframe of the real page in Next.js draft mode, available only with an admin session, never cached, `noindex`.
- In preview, each string gets an invisible marker with its key. A small preview-only script turns the markers into clickable, highlightable text. Almost no page or component changes.
- Typing sends the new text by `postMessage`, and the script replaces it on the spot. Strings with markup (`t.rich`) autosave the draft and reload the frame.
- Animations are off in preview so every block is visible, and `split-text` renders plain text there.
- Controls: page picker, width 1440/390, language ru/uz/en.
- Strings with no visible place (SEO title, description, aria labels) are listed in a separate «Служебное» section on the left.

### Photos
- Named slots (`about.gallery.1`) replace direct paths. A slot uses its uploaded image if one exists, otherwise today's file.
- Upload: size limit and real type check, 40 megapixel guard, EXIF removed, sRGB, WebP and AVIF sizes, blur placeholder. Runs in a thread without Redis; Pillow, licence to be recorded.
- Storage: S3-compatible, MinIO in docker-compose. Originals private, variants public.
- Replace, crop, alt text in three languages. SVG uploads are not accepted in this version.

### Login and security
- Email, password (argon2id), TOTP for every login. One owner account now, `role` column kept for later.
- Session: 256-bit token stored hashed, httpOnly, Secure, SameSite=Strict cookie, 8 h idle, 7 d absolute. CSRF token on every change. Login rate limit, owner notified in Telegram on lockout.
- Admin UI at `/admin`: own layout outside `[locale]`, `noindex`, out of the sitemap, excluded from locale middleware. Calls reach `/v1/admin/*` through a same-origin proxy.
- Every change writes `audit_log`. Rollback restores any previous value.
- Static export removes `/admin`, like it already removes the middleware (`pages.yml`).

## Steps
| # | Step | Checks when done |
|---|------|------------------|
| 0 | Preview prototype on one page (`about`) with mock drafts: markers, click to field, live typing, `split-text`, `t.rich`. Decides whether markers stay or we annotate components | Works at 1440 and 390; public page HTML has no markers |
| 1 | API foundation: migrations, login with TOTP, sessions, CSRF, overrides, publish, audit, revalidate | pytest, OpenAPI and shared types updated |
| 2 | Site reads overlay; two-panel text editor for all pages, three languages | Edit a uz text, see it on `/uz` within 60 s; API stopped, site still renders |
| 3 | Photo slots, upload pipeline, media screen | Replace a photo, see it on the site; wrong type, oversized file and bomb rejected |
| 4 | Contacts and social links: all uses of `contacts.ts`, including structured data | Change a phone, see it in the header, footer and contacts page |
| 5 | Leads list and status, edit history with rollback | Rollback restores text on the site |
| 6 | Review and guide: `security-reviewer`, `api-reviewer`, `code-reviewer`, `qa-seo`; `docs/admin-guide-ru.md` | No Critical or High; Lighthouse budget unchanged for public pages |

## Who does what
Lead in the main loop, as these steps chain on each other. Subagents only for independent verification in step 6, per the delegation rule in CLAUDE.md.

## Not in this version
3D lid wall textures and atlas (the wall is not built), 50-design catalogue editor, staff roles, auto-translate button, adding or moving page sections. The editor changes content, not layout.

## Open
- **Hosting (client):** production needs one server for Next.js, the API, PostgreSQL and storage. Development runs locally in Docker; the admin cannot go live until this is chosen.
- **Timing:** ADR 0005 estimated 3-4 weeks for the full spec; the reduced scope is a rough 2 weeks, so 9 November is not guaranteed. Launch goes ahead regardless, per the rule above.
