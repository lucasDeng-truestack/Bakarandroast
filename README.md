# Bakar & Roast

The code behind Bakar & Roast, a wood-fire kitchen in Petaling Jaya, and its two sister brands, The Bun Theory and The Weekend Grill. One repository holds one shared API and four web apps.

| App | Folder | Local port | What it is |
| --- | --- | --- | --- |
| Bakar & Roast site | [`bakar-roast/`](bakar-roast) | 3200 | Public brand site and online ordering (`bakarandroast.site`): menu by kitchen, checkout, pay page, optional customer sign-in |
| Bakar & Roast admin | [`bakar-roast-admin/`](bakar-roast-admin) | 3300 | Staff app (`admin.bakarandroast.site`): dashboard, orders, menu, kitchens, schedule, payment settings, team, and The Bun Theory admin |
| The Bun Theory | [`frontend/`](frontend) | 3000 | Bun ordering storefront (order batches, no account needed) |
| Weekend Grills POS | [`weekend-grills-pos/`](weekend-grills-pos) | 3011 | Point of sale: orders, kitchen and ready queues, inventory, purchases, reports |
| API | [`backend/`](backend) | 3101 | NestJS + Prisma API for all of the above (`api.bakarandroast.site`) |

More detail for each area lives in [`AGENTS.md`](AGENTS.md) and [`docs/`](docs).

## Tech stack

| Layer | Technology |
| --- | --- |
| Web apps | Next.js (App Router), React, TypeScript, Tailwind CSS |
| API | NestJS, Prisma, PostgreSQL, Better Auth (staff password or emailed code; optional customer accounts by emailed code), Socket.IO live feeds |
| Email | Resend (optional locally; codes are printed in the API log) |
| Photos | Cloudflare R2, served from `media.bakarandroast.site` (local disk in development) |
| Hosting | Vercel (web apps), Railway (API), Neon (Postgres) |

## Project structure

```
Bakarandroast/
├── backend/             # NestJS API, Prisma schema and migrations
├── bakar-roast/         # Bakar & Roast public site and ordering
├── bakar-roast-admin/   # Staff admin for every brand
├── frontend/            # The Bun Theory storefront
├── weekend-grills-pos/  # Weekend Grills point of sale
├── design/              # Design files and handoffs, one folder per brand
├── docs/                # Product, branding, setup and plan notes
├── scripts/             # Helper scripts
└── .github/workflows/   # CI and the production database sync
```

The admin shares UI and API code with the Bakar & Roast site by copy (`lib/shop-api.ts`, `lib/shop.ts`, `components/shop/*`, `components/ui/*`); there are no workspaces, so a change to shared code may need making in both.

## Getting started

Node 24 is what CI uses; Node 20.9 or newer is required by the POS. Each app has its own `package.json` and needs its own `npm install`.

### 1. Database

```bash
npm run docker:up        # Postgres 15 on localhost:5437 (docker-compose.yml)
```

### 2. API

```bash
cd backend
cp .env.example .env     # set DATABASE_URL (port 5437), BETTER_AUTH_SECRET, BETTER_AUTH_URL=http://localhost:3101
npm install
npx prisma migrate dev
npm run db:seed          # ts-node does not read .env: run with the variables exported
npm run start:dev        # http://localhost:3101
```

The seeded staff login is in `backend/src/database/seed.ts`.

### 3. Web apps

Each app reads `NEXT_PUBLIC_API_URL=http://localhost:3101` from its `.env.local` (copy `.env.local.example` where there is one).

```bash
cd bakar-roast && npm install && npm run dev          # http://localhost:3200
cd bakar-roast-admin && npm install && npm run dev    # http://localhost:3300/admin
cd frontend && npm install && npm run dev             # http://localhost:3000
cd weekend-grills-pos && npm install && npm run dev   # http://localhost:3011
```

From the repo root, `npm run dev` starts the API and all four apps together.

### Root scripts

| Script | Does |
| --- | --- |
| `npm run dev` | API and every web app at once |
| `npm run dev:bakar` / `dev:admin` / `dev:frontend` / `dev:pos` / `dev:backend` | One app |
| `npm run db:migrate` / `db:seed` / `db:studio` / `db:reset` | Prisma tasks in `backend/` |
| `npm run docker:up` / `docker:down` | Local Postgres |

## Bakar & Roast at a glance

- **Ordering (`/order`)**: the menu is grouped by kitchen (our own first, then partner kitchens such as Brunch Club and Quinnery), with packages and single items. Checkout takes the date and time slot, contact details, delivery or pickup, and pay half or in full. The order is saved before payment and lives at `/order/<token>`, which is the pay page (QR or bank transfer) until the customer taps "Payment made".
- **Admin**: Home is a dashboard (payments to check, orders to cook, earnings, best sellers). Orders has search and tabs for payments to check, not paid yet and confirmed orders. Menu has an Edit mode to tick items and move them to another kitchen, change them between single items and packages, or delete them. Kitchens renames kitchens, including our own. Schedule sets the ordering dates, time slots and days off.
- **Season**: from 1 December to 6 January (Malaysia time) the site shows its Christmas look: snow, pine trees and a sleigh over the hero.

## Deployment

| What | Where | How |
| --- | --- | --- |
| Web apps | Vercel, one project per app | Vercel's Git integration deploys `main` |
| API | Railway | Railway's Git integration deploys `main` once CI passes |
| Database | Neon | `.github/workflows/deploy.yml` runs `prisma migrate deploy` when `backend/prisma/**` changes on `main` |
| Photos | Cloudflare R2 | Uploads from the admin go to the bucket and are served from `media.bakarandroast.site` |

Production settings each app needs (API address, admin address, site addresses) are listed in `AGENTS.md`.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on every push and pull request to `main`:

- **Backend build**: Prisma validate and generate, then the Nest build.
- **Frontend build**: The Bun Theory production build.
- **Bakar & Roast site build**, **Bakar & Roast admin build**, **Weekend Grills POS build**: a production build of each, which also type-checks it.

Next.js builds download Google Fonts, which fails now and then, so each front-end build tries up to three times. A red CI run stops Railway from deploying the API.

## Documentation

| Doc | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Services, ports, environment, auth and the Bakar & Roast shop flow in detail |
| [docs/setup.md](docs/setup.md) | Database and dev commands (written for The Bun Theory) |
| [docs/product.md](docs/product.md) | Customer vs admin access, mobile and desktop goals |
| [docs/cart-and-menu.md](docs/cart-and-menu.md) | The Bun Theory cart and menu API contract |
| [docs/branding.md](docs/branding.md) | Colours, typography and UI tone |
| [docs/bakar-roast-catering-plan.md](docs/bakar-roast-catering-plan.md) | The earlier catering booking plan (online catering booking is now closed) |
| [design/](design/README.md) | Design files, one folder per brand |
