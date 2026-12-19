# Escala Viva

[Versão em português](README.md)

A volunteer scheduling system for church ministries: ministries, volunteers, services/events, and who serves at each one, with points per assignment and a general schedule for viewing and printing.

**Live at https://escala-viva.onrender.com**, in production with real ministry leaders.

> Note: the app runs on a free Render instance, so after about 15 minutes of inactivity the service sleeps and the first load can take about a minute to wake up.

## Screenshots

Fictional data, for illustration only. The interface is in Portuguese,
the language of the church that uses it; captions below are in English.

![General Schedule: monthly calendar](docs/screenshots/escala-geral.svg)

*General Schedule: monthly calendar, where a service with nobody assigned shows up as a visible gap to fill.*

![Monthly sheet for the Music Ministry](docs/screenshots/folha-musica.svg)

*Monthly sheet as PDF/PNG, one page per ministry, ready to print or send on WhatsApp.*

![Monthly sheet for Sabbath School](docs/screenshots/folha-escola-sabatina.svg)

*Sabbath School: the parts of the Saturday program as columns, with the ministry responsible for each part.*

![Sheet customization editor](docs/screenshots/editor-personalizacao.svg)

*Sheet editor: background, custom photo, and draggable stickers, never placed over the table.*

## The problem

Building volunteer schedules for church ministries (worship, media, welcome team, children's ministry...) through spreadsheets or scattered messages leads to time conflicts, people scheduled in two places at once, and nobody knowing for sure who is serving on Sunday.

This system centralizes ministries, volunteers, and events, and lets each ministry leader ("president") build their own team's schedule, while the general schedule stays open for anyone to consult.

## Stack

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS
- **Backend:** FastAPI + SQLAlchemy (JWT authentication)
- **Database:** PostgreSQL 16
- **Environment:** Docker Compose (frontend, backend, and database)

## Screens and roles

| Route | Screen | Who can access |
|---|---|---|
| `/escala-geral` | Monthly calendar + per-day detail (or whole month), search, ministry filter, and monthly PDF | Public (view only) |
| `/login` | Sign in with email and password | All users |
| `/admin` | Ministries, users, volunteers, and events (full CRUD) | `ADMIN` |
| `/presidente` | Build the ministry's schedule and manage its team | `PRESIDENT` and `ADMIN` |

Volunteers don't have logins: they are records (name, phone) assigned by the ministry presidents. Each assignment is worth 1 to 3 points, a light gamification layer that makes each volunteer's contribution visible and helps leaders keep the load fairly shared.

## Visual identity

Two themes live side by side, with a switcher at the top (Automatic / Manila / Night), defaulting to the device setting:

- **Manila** (light): file-folder paper, index cards, yellow date tags, stamps, and typewriter-style titles.
- **Night** (dark): navy, violet, and cyan, with segmented tabs, large buttons, and vivid per-ministry colors.

Switching is done through design tokens (CSS variables) mapped into Tailwind, with no hard-coded colors in the screens. Printing/PDF of the general schedule always uses the light theme. No external fonts, so it works offline.

## General schedule: calendar and monthly sheet

The general schedule opens on the month calendar. On mobile, colored dots per ministry are shown (a hollow dot means a service with nobody assigned); on desktop, each day shows the service, time, and how many people are assigned. Clicking a day shows that day's cards below, with a toggle to the full-month list. A service with nobody assigned still appears in the calendar and in the detail view, so the gap is visible.

The **Download monthly PDF** button generates the monthly sheet in landscape, one page per ministry: services in rows, roles in columns, and the name of whoever serves in each cell (a dash where nobody from that ministry is scheduled). When all ministries are selected, those with no schedule that month are skipped.

## Ministries and Sabbath School

The official ministries of the Seventh-day Adventist Church (IASD) come pre-registered with description, color, and official logo (downloaded from https://downloads.adventistas.org/pt/kits/logotipos/); the admin activates the ones the church has and can upload a logo for any of them.

**Sabbath School** (the Saturday Bible-study program) is the coordinating ministry: its president can assign volunteers from any active ministry and build the Saturday program (ordered parts, each with a responsible ministry/volunteer), which appears in the General Schedule and in its own monthly sheet. The other presidents only build their own ministry's schedule.

## Running locally (Docker)

Requirement: Docker with Compose.

```bash
git clone https://github.com/lewanelfort/sistema-escalas.git
cd sistema-escalas
cp .env.example .env   # adjust the values in .env before starting
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend: http://localhost:8000 (health check at `/api/health`)
- Database: localhost:5432

The `.env` file holds local credentials (database, JWT key, and the seeded admin user) and is **not** version-controlled; `.env.example` only lists the variable names with fictional values. On first startup the tables are created automatically and the seed creates the admin user defined in `.env` and the base ministries (Music, Media, and Welcome). Sample volunteers and services are only added with `SEED_DEMO=true`, for local demos; in production the default is `false`, with no fictional data. Restarting doesn't duplicate anything or overwrite a password already changed through the **Change password** screen.

Tests: pytest — 83 tests covering the core scheduling rules and the security hardening (daily points limit, conflict warnings, role normalization, phone validation, permissions, login rate limiting, security headers). Run with `cd backend && pip install -r requirements-dev.txt && pytest`.

## Deployment (production)

Live at **https://escala-viva.onrender.com**, hosted on **Render (free) + Neon (free PostgreSQL)**: a single service, with the root `Dockerfile` building the frontend and the backend serving both UI and API at the same address, an external database via `DATABASE_URL`, locked-down CORS, and a clean seed. `render.yaml` describes the service, and every push to `main` triggers an automatic deploy.

Full step-by-step, including creating the first ministry president's account and making backups: [docs/deploy-render-neon.md](docs/deploy-render-neon.md) (in Portuguese).

Known limitation at this stage: there is no formal migration tool (such as Alembic). A fresh database is built with `create_all`, and a few targeted additive, idempotent migrations run at startup (for example, the Google sign-in columns). Any other change to an existing table still requires a manual migration.

## Status

Live at https://escala-viva.onrender.com and in real use at a local church since December 2026, with ministry leaders building their own schedules. `docker-compose.yml` remains the development environment (Vite dev server and `uvicorn --reload`).

## Roadmap

- [x] Own visual identity with two themes (light/dark)
- [x] Split general schedule: monthly calendar + per-day detail
- [x] Monthly PDF download, one sheet per ministry
- [x] Hosting live: Render + Neon, single service, restricted CORS, and clean seed
- [x] WhatsApp notification (phase 1): ready-made message button for presidents, phone validated at registration
- [x] Google sign-in with admin approval (enable with `GOOGLE_CLIENT_ID`; without it, email/password only)
- [ ] Volunteer area, if there is demand (personal link, no account)
- [ ] Automatic WhatsApp alerts, only if demand justifies it (official channel)

The decisions behind these items are summarized in English in [docs/decisions.en.md](docs/decisions.en.md); the full log is [docs/decisoes.md](docs/decisoes.md) (in Portuguese).

## License

[MIT](LICENSE). Seventh-day Adventist and ministry logos are trademarks
of their respective owners and are not covered by the code license.
