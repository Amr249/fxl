# FXL portal — conventions for everyone building modules

> **Business rules first:** read `../Business Data/BUSINESS-LOGIC.md` (countries, services, shipping rules, pricing, prohibited goods) before changing any form, list or rule. If the code and that file disagree, the file wins; update both when FXL tells us something new.

Read this before writing code. The portal is a customer portal (Arabic first, English) plus a staff console for FXL.

## Stack facts (Next.js 16 — not the version you remember)
- Next.js 16 App Router, React 19, Tailwind v4, Drizzle ORM on PGlite locally (Postgres), Zod.
- `params`, `searchParams`, `cookies()`, `headers()` are **async** (`await params`). Middleware is `src/proxy.ts`.
- Route handlers: `export async function GET(req: Request, { params }: { params: Promise<{ id: string }> })`.
- If unsure about any Next API, read the guide in `node_modules/next/dist/docs/` first.
- Server modules start with `import 'server-only'`.
- Never start, stop or restart the dev server, never open the browser, never run `drizzle-kit generate` (the lead does that). Check your work with `npx tsc --noEmit` and `npx eslint <your files>` and only fix errors in **your** files (other people are editing other files at the same time).

## Layers (calls go one way)
UI (server component pages, small client components) → server action (`actions.ts`: auth check + Zod) → service (`service.ts`: rules, transactions) → repo (`repo.ts`: all SQL) → DB.
- Look at `src/modules/orders/{schema,repo,service,actions}.ts` and `src/modules/customers/*` as the reference implementation.
- Results: `src/lib/result.ts` (`ok`, `err(code, vars, field)`); actions return a state object `{ error?: string; ok?: string; fieldErrors?: ... } | null` with translated messages.
- Client forms use `useFormAction` from `@/ui/client` (NOT `useActionState` directly; it avoids React 19 wiping fields) and `SubmitButton pending={pending}`.
- Every customer action checks ownership: `const c = await requireCustomer(locale)` then filter by `customerId = c.id`. Every staff action: `const st = await requireStaff(locale, roles?)` from `@/modules/staff/session`.
- Order status changes ONLY through `canMove(from, to, actor)` in `src/modules/orders/machine.ts`, and every change writes a row to `order_status_history` in the same transaction.
- Customer-facing events: `notify(tx, customerId, type, payload)` from `@/modules/notify` inside the same transaction (writes the bell row + outbox rows for WhatsApp/email). Staff-only events: `notifyStaff(tx, type, payload)`. Staff changes: `audit(tx, {...})`.
- Numbers like `SH-2611-0001`, `INV-2611-0001`, `TK-2611-0001`: prefix-yymm-4 random digits, retry on clash (see `orders/service.ts`).
- Money columns are `numeric` → strings in TS. Convert with `Number()` for maths, store with `.toFixed(2)`.

## Database
- All tables already exist: `src/db/schema/{auth,orders,requests,billing,support,system}.ts`. Read them first.
- Do not add tables. If you truly need a column, add it to the schema file of your own domain and say so in your final report (the lead regenerates migrations); do not run drizzle-kit.
- `getDb()` from `@/db`, `schema as s`. Transactions: `db.transaction(async (tx) => …)`.
- Demo data: write `src/modules/<your module>/demo.ts` exporting `export async function seed<Name>Demo(db, ctx: { customerId: string; orderIds: Record<string, string> })` where `orderIds` maps demo order numbers (`SH-2611-1001` … `SH-2609-1008`, see `src/db/demo-seed.ts`) to ids. Don't edit `demo-seed.ts`; the lead wires your function in.

## Text (i18n)
- Core strings: `getDict(locale)` from `@/lib/i18n` (do not edit `ar.ts` / `en.ts` except the lead).
- Your module's strings: `src/modules/<module>/i18n.ts`:
  ```ts
  const ar = { title: 'الفواتير', … };
  const en: typeof ar = { title: 'Invoices', … };
  export const dict = (locale: string) => (locale === 'en' ? en : ar);
  export type ModDict = typeof ar;
  ```
- Arabic is the main language: write natural Saudi business Arabic, not literal translation. English is plain and short.
- Latin digits in both languages. Dates via `fmtDate` (`@/lib/format`). Money via `<Money amount currency />` from `@/ui`.
- Wrap codes, numbers, emails, phones, Latin names inside Arabic text in `<bdi dir="ltr">`.

## Design system (MANDATORY — website design files/Design System.pdf)
Use only `@/ui` components and the Tailwind tokens; no new colours, no shadows except the drawer, no rounded corners other than `rounded-xs` (2px) and `rounded-full` for status pills/dots.
- Colours: `primary` #452874 (buttons, dark blocks, icon squares), `primary-deep` (hover), `accent` #F14624 (single most important action per page, active nav, numbers), `accent-text` #C2361A (small orange text, errors), `ink` headings, `body` paragraphs, `muted` captions, `line` dividers, `tint` lavender (secondary cards, chips, hover), `bg` #F5F3F8 (page and filled inputs), white surfaces. `success` green ONLY for delivered / paid / completed.
- Typography: Bukra. Page title 28–34px, card title text-xl, body 15px, small 14, caption 12. No bold headings (weight 400–500); use size, not weight.
- Components in `src/ui/index.tsx`: `Button` / `ButtonLink` (split button with arrow block: variants primary | accent | white | outline | danger, size md | sm, `icon` = any icon name or `false`), `IconButton`, `TextLink`, `SectionLabel`, `Tag`, `Badge`, `StatusBadge` (tones in `STATUS_TONE`), `Field`, `Input`, `Select`, `Textarea`, `FormSection` (divider heading inside forms), `Choice` (radio cards), `Checkbox`, `Alert`, `Card` (label + title + action), `Frame` + `Stat` + `FeatureBlock` (framed block groups), `PageHead` (label, title, sub, actions, back link), `StepNo` ("01 / 04"), `InfoGrid`, `Timeline`, `Table`, `TabLinks`, `EmptyState`, `Money`, `Icon`.
- Uploads: `FileUpload` and `FileList` from `@/ui/upload` (uploads to `/api/files`, posts ids as hidden inputs: `formData.getAll(name)`); server side helpers in `@/modules/files/service` (`attachToOrder`, `filesForOrder`, `filesByIds`, `fileUrl`, `saveUpload`).
- Client helpers in `src/ui/client.tsx`: `useFormAction`, `SubmitButton`, `OtpInput`, `LangLink`, `useCountdown`.
- Icons: `<Icon name="…" />` from the FXL set only (24px grid, 1.5px line). Names: arrow-up-left arrow-up-right arrow-left arrow-right chevron-down chevron-up chevron-left chevron-right plus minus close check menu search external-link download upload filter globe phone mail chat send location clock calendar user bell ship plane truck container package warehouse factory car route customs inspection weight calculator document invoice contract card cash percent lock info warning success error star quote eye. Never draw other SVG icons, never use emoji.
- Layout: pages render inside the shell (right sidebar in Arabic). Start each page with `PageHead`. Use `Card` on the `bg` page; group stats/blocks in `Frame`. Forms are white cards with filled fields and `FormSection` dividers. Main action = split `Button`; only one `accent` button per page.
- Responsive: must work at 375px width without horizontal page scroll. Tables become cards on phones (`md:` breakpoints) or scroll inside their card.
- RTL: use logical classes (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`), never left/right.

## Routes
- Customer portal: `src/app/[locale]/(portal)/<section>/…` (layout already checks the session).
- Staff console: `src/app/[locale]/staff/(console)/<section>/…` (layout by the staff agent); staff auth pages in `src/app/[locale]/staff/(auth)/…`.
- Links: always `/${locale}/…`.
