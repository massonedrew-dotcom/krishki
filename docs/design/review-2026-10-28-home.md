# Visual review — home page, 28 Oct 2026

Reviewer: web-designer. Checked on dev http://localhost:3100/ru (same build as live), Playwright 1440 and 390.
Screens: `qa/screens/review-2026-10-28/home-{1440,390}-{full,partners}.png`, mockup `partners-proto-{1440,390}.png`.
Style reference: docs/design/style-directions.md (C «Чертёж на жести», hero A). No new copy; all text below is existing message keys or partner names from `PARTNERS` in `lib/site.ts`.

## 1. What makes it look cheap / generic (most important first)

1. **Section headings have body line-height.** `.h-head h2` sets only `font-size: var(--text-48)` (home.css:305-307), so the h2 inherits 1.6 → 48px type on a 76.8px line. Every two-line heading («Завод: семь операций», «Своя лакировка и литография жести») falls apart into two loose lines; that alone reads "template". Same for h3 at 28px (`.h-index__item h3`, `.h-frame__body h3`: 44.8px line). Geo h2 uses the Tailwind `text-48` class and is correct (1.06) — so the page has two heading rhythms.
2. **Partners block is a stock "trusted by" band.** Grey `surface-sky` band (#cfd3d8, the darkest light grey on the page) + white boxes with grey borders + auto-drift + edge fade = the most generic SaaS pattern there is. It is the only block not built in the drawing language (no ink frame, no hairline grid, no captions) that the datasheet, stations and tubes use.
3. **The strip ignores the grid.** The marquee is outside `Container`: the first box starts at x=0 while the heading starts at x=48; the fade mask eats the first and last logo. At 390 only 1.8 logos are visible, the rest is a horizontal scroller with no hint.
4. **Lead is a tautology and floats.** «С кем работаем» / «Марки, с которыми мы работаем.» says the same twice; at 16px ink-700 it sits alone at x=636 on a 5fr/7fr grid, 48px gap, one short line in a 565px column — reads like a forgotten caption. Same orphan effect, milder, on products/factory/brands leads (16px vs 48px h2 — ratio 3:1 with nothing in between).
5. **Four near-identical greys.** tin #dadde0 (textured), mist #eceef0, sky #cfd3d8, white cells. Sections change background by 3–8% lightness, so the page looks muddy rather than intentionally banded; the sky band before the form looks like a rendering glitch. Style C needs two light values (tin ground + paper/mist plate) and ink for weight.
6. **Small UI type next to big type.** Buttons `size="sm"` are 13px (datasheet actions, «Все бренды», «Об услугах»), `.h-frame__tag` is 11px, tube captions 14px. At 1440 the CTAs look like footnotes under 48px headings — the "price on request" action, the main lead driver, is the weakest element on the screen.
7. **Rhythm: everything has the same vertical weight.** All light sections use the same 120px padding + 64px head gap regardless of content height; the 7-logo partners block gets the same 120/120 as the 1100px datasheet, so it reads as filler (493px tall for 112px of content).
8. **«Три пути к нам» is visually thin.** Three hairline columns of small grey text with a 2px top rule and lots of empty space — looks like a footer, though it is the routing block for the three lead directions.

## 2. Partners block — the redesign: «Реестр партнёров» (partner register)

Idea: the partners become one more plate of the drawing — a 7-cell register with hairlines and a numbered caption, like a title block on an engineering drawing. Static, on the grid, logos in their own colours (customer lithography is the only loud colour, per the design system). Mockup: `prototypes/review-partners/index.html` (before/after), screens `qa/screens/review-2026-10-28/partners-proto-1440.png`, `partners-proto-390.png`.

Contrast: caption ink-700 #434a53 on #fff = 9.0:1; index gold-700 #7a5a12 on #fff = 6.4:1 (AA).

### Markup (page.tsx:290-301, replaces the section)
```tsx
<Section tone="white" labelledBy="partners-title">
  <div className="h-head">
    <SplitText as="h2" id="partners-title" text={t("partners.title")} />
  </div>
  <ul className="h-partners" aria-label={t("partners.label")} data-reveal>
    {PARTNERS.map((p, i) => (
      <li key={p.key}>
        <div className="h-partners__logo">
          <Image src={p.img.src} width={p.img.width} height={p.img.height} alt={p.name} sizes="(min-width: 1024px) 152px, 45vw" />
        </div>
        <p className="h-partners__cap tnum" aria-hidden="true">
          <b>{String(i + 1).padStart(2, "0")}</b>{p.name}
        </p>
      </li>
    ))}
  </ul>
</Section>
```
- Drop `<p>{t("partners.lead")}</p>` (tautology). Keep the key in messages; no new copy.
- `surface-sky` → `Section tone="white"` (tin ground). After this the home no longer uses `surface-sky`.
- Remove `Marquee` from the home import. Leave `marquee.tsx` for /about and /distributors (or move them to the register too — same markup).

### CSS (home.css, new block)
```css
.h-partners {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1px;                        /* hairlines = plate showing through */
  background: var(--hair-soft);
  border: 1px solid var(--ink-950);
}
.h-partners li { background: var(--paper); display: flex; flex-direction: column; }
.h-partners li:last-child { grid-column: span 2; }          /* 7 cells close the 2-col grid */
.h-partners__logo { flex: 1; display: grid; place-items: center; padding: 1.25rem 1.5rem; min-height: 7.5rem; }
.h-partners__logo img { width: 100%; max-width: 9.5rem; height: 4.5rem; object-fit: contain; }
.h-partners__cap {
  display: flex; justify-content: space-between; gap: var(--space-2);
  max-width: none; padding: var(--space-2) var(--space-3);
  border-top: 1px solid var(--hair-soft);
  font-size: 0.75rem; line-height: 1.3; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase;
  color: var(--ink-700);
}
.h-partners__cap b { font-weight: 600; color: var(--gold-700); }
@media (min-width: 48rem) {
  .h-partners { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .h-partners li:last-child { grid-column: span 1; }
  .h-partners li:nth-child(5) { grid-column: span 2; }     /* 4 + 3 rows close */
}
@media (min-width: 64rem) {
  .h-partners { grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .h-partners li:nth-child(5) { grid-column: span 1; }
}
```
- Motion: only the existing `data-reveal` fade on the plate. No drift, no drag. Reduced motion: nothing to disable.
- Performance: removes one rAF loop, a ResizeObserver and 7 duplicated images from the home.
- Note: on 27 Oct the client asked the strip to "move with the scroll". If Oleg insists on motion, keep `Marquee` but (a) put it inside `Container`, (b) drop the mask, (c) style the `li` like `.h-partners li` with the caption, the track inside an ink 1px frame with `gap: 1px` on hair-soft. My recommendation is the static register: 7 logos fit one row at 1440, so motion only hides them.

## 3. Quick wins elsewhere (each < 15 min)

1. **Fix heading line-height** (home.css:305-307, 751-753, 862-864):
   `.h-head h2 { font-size: var(--text-48); line-height: var(--text-48--line-height); }` and
   `.h-index__item h3, .h-frame__body h3 { line-height: 1.15; }`. Biggest single improvement on the page.
2. **Leads under the heading, not in a void** (home.css:308-320): at ≥64rem change `.h-head` to
   `grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); align-items: end;` and `.h-head p { font-size: var(--text-18); line-height: 1.55; max-width: 44ch; }` — the lead closes the right edge on the heading's bottom line instead of floating at the 5fr mark.
3. **Two light greys only** (globals.css, home page): replace `tone="mist"` on brands (page.tsx brands Section) with `tone="white"` and rely on the white tube cards + ink borders for contrast; after the partners change no `surface-sky` remains on the home. Result: tin ground → dark factory → tin, with paper plates as the only lighter value.
4. **CTA size** (page.tsx): datasheet actions `size="sm"` → default size (≥15px, 44px tall) for «Запросить прайс»; «Все бренды», «Об услугах», «Как это работает» → default size. `.h-frame__tag` 0.6875rem → 0.75rem with `letter-spacing: 0.08em`.
5. **Section rhythm** (page.tsx / home.css): give the partners plate `padding-block: var(--space-16)` instead of `--section-y` (it is a short coda after services, not a chapter), and for «Три пути к нам» set `.h-index__item p { font-size: var(--text-18); }` plus `.h-index__item { padding-block: var(--space-12); }` at ≥48rem so the three routes carry weight.
