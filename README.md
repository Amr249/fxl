# FXL Client Portal

Customer portal for FXL (Arabic first, English) plus a staff console for the FXL team.
Workflows follow Vision Solutions' customer portal (`../portal-research/vision-portal-teardown.md`); the look follows the FXL design system (`../website design files/Design System.pdf`).
Rules for anyone changing the code: [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md).

## Run locally

```powershell
npm install
npm run dev
```

Open http://localhost:3100. No keys are needed: the database is created in `.data/pglite` (real Postgres, in-process) with cities, ports and demo data; WhatsApp / email messages and sign-in codes are printed in the terminal, and the sign-in code is also shown on the verify screen.

**Demo accounts (development only)**

| Who | Where | Sign in with |
|---|---|---|
| Customer محمد العتيبي (FXL-1001) | http://localhost:3100/ar/sign-in | `0500000000` or `demo@fxl.test` |
| Staff admin | http://localhost:3100/ar/staff/sign-in | `admin@fxl.test` (also `ops@`, `finance@`, `support@fxl.test`) |

Start over with clean demo data: stop the server, `npm run db:reset-local`, start again.

## What is built

**Customer portal** (right sidebar in Arabic)
- Code sign-in (WhatsApp or email, no passwords), sign-up, sessions, and an account page with profile, notification preferences, verifying and changing phone/email, address book (KSA national address / Sudan), and devices.
- Dashboard: KPIs, the 4 services, orders, a status summary, shipments in transit.
- Requests: international shipping (sea LCL/FCL with containers, air, door/port, consolidation, packing-list options), customs clearance, buy on behalf (product rows with links and images), and domestic transport. Each can be saved as a draft or sent for pricing, with file uploads.
- Packing list tool: cartons, dimensions, live CBM and totals, items with HS codes; CSV template.
- Orders: list with type tabs, status filters, search and pages. Order page with progress steps, details, quote (accept / reject with reason), needs-action reply with files, history, cancel, and support link.
- Shipments: list and tracking page (stage stepper and events).
- Invoices: list, invoice page, printable invoice (no VAT). No online payment: customers transfer to FXL's bank account and upload the receipt.
- Documents: every file across orders, with filters and upload.
- Support tickets as a chat with attachments.
- Notification centre, bell and sidebar badges.

**Staff console** (`/staff`)
- Code sign-in for staff (roles: admin, ops, finance, support).
- Dashboard with queues.
- Orders: queues, request information, build and send quotes (versions), create shipments, move statuses.
- Shipments: add tracking events, which notify the customer and complete the order on delivery.
- Invoices: manual invoice, void, and record a payment the customer did not upload (cash, transfer seen on the statement).
- Payments: confirm or reject bank transfer receipts uploaded by customers.
- Tickets: reply, assign, status.
- Customers: search, profile, block.
- Team (admin) and audit log (admin).

**Behind the scenes**
- Order status machine (`modules/orders/machine.ts`) with full history.
- Accepting a quote issues the invoice (no VAT: FXL does not issue tax invoices). Paying the invoice moves the order to processing.
- Every customer event goes to the bell, WhatsApp (Meta templates) and email through an outbox that is retried.
- Files are stored on local disk in development and in Cloudflare R2 in production.
- Audit log of staff changes.

## Configuration
All settings are listed with explanations in [`.env.example`](.env.example). What FXL must provide is in [`../Business Data/NEEDED-FROM-FXL.md`](../Business%20Data/NEEDED-FROM-FXL.md) (Arabic).

## Production
1. Create a Neon Postgres database and set `DATABASE_URL`, then run `npm run db:migrate` (applies `src/db/migrations`). Cities and ports load on first start; the first admin comes from `FXL_ADMIN_EMAIL`.
2. Host: any Node host (Vercel, Railway, a VPS with `npm run build && npm start`) works as is. For Cloudflare Workers, add the OpenNext adapter (`@opennextjs/cloudflare`); the code already avoids Node-only services when R2 and Neon are configured.
3. Schedule a call every minute to `POST {PORTAL_URL}/api/cron/outbox` with `Authorization: Bearer {CRON_SECRET}` (Cloudflare Cron Trigger, or any cron service). This sends WhatsApp and email messages.

## Structure

```
src/app/[locale]/(auth)          customer sign-in · sign-up · verify
src/app/[locale]/(portal)        dashboard · orders (+new/[type], [id], [id]/packing) · shipments · invoices · documents · support · notifications · account
src/app/[locale]/(print)         printable invoice
src/app/[locale]/staff/(auth)    staff sign-in · verify
src/app/[locale]/staff/(console) dashboard · orders · shipments · invoices · payments · tickets · customers · team · audit
src/app/api                      files upload/download · cron/outbox · auth/expired
src/modules/<module>/            schema.ts (Zod) · repo.ts (SQL) · service.ts (rules) · actions.ts (server actions) · components · i18n.ts · demo.ts
src/db/schema/                   Drizzle tables · migrations/ (npm run db:generate)
src/ui/                          design system: index.tsx (components) · icons.tsx (FXL icon set) · shell.tsx (sidebar) · upload.tsx · client.tsx
```

Calls go one way: UI → action → service → repo → database. Order statuses only move through `modules/orders/machine.ts`.

## Known limits / next steps
- Drafts can be sent for pricing from the order page but not reopened in the form for editing.
- An uploaded packing-list CSV is stored for staff, not read into the packing list tool.
- The ZATCA QR on invoices is a placeholder (Fatoora e-invoicing integration not done).
- Shipment tracking is manual (staff add events); a tracking API (ShipsGo / track-trace) plugs into `modules/shipments/provider.ts`.
- Cloudflare Workers deployment (OpenNext) is not set up yet.
