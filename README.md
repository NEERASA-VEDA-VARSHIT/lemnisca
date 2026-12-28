# Lemnisca — Lab Data Tracker

<div align="center">

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-blue?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-3ecf8e?logo=supabase)
![Tailwind](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss)
![Gemini](https://img.shields.io/badge/AI-Gemini%203.5%20Flash--Lite-4285F4?logo=googlegemini)
![Vitest](https://img.shields.io/badge/Tests-Vitest-green)
![License](https://img.shields.io/badge/License-MIT-blue)

</div>

---

> 📖 **Project Specification & Demo Guide**: See [CLAUDE.md](CLAUDE.md) for the full system specification and [docs/demo-script.md](docs/demo-script.md) for the synthetic walkthrough and Vercel deployment checklist.

---

# Project Overview

**Lemnisca** is a wet-lab experiment data tracker designed for small research teams (5–7 researchers, 2–5 experiments a week) that capture results across heterogeneous sources: HPLC `.arw` raw files, external GC PDF reports, OD600 / plate-reader photos, and spreadsheets.

The system manages:

- Projects, experiments (`E001`, `E002`, ...), and exact text sample labels (`"4.1"` differs from `"4.10"`)
- Direct browser-to-private-Storage uploads (5 MB max) with SHA-256 verification and duplicate warnings
- Deterministic parsing for CSV/TSV, multi-sheet XLSX, and Waters Empower `.arw` chromatogram metadata
- Optional Gemini AI PDF/image extraction and evidence-linked Experiment Overviews (`AI_ENABLED=false` fallback preserved)
- A single generated, time-ordered Experiment Sheet (UTC stored, IST displayed) with cell statuses, contact resolution, and source links
- Time-series Recharts visualization, experiment/result comments, `.xlsx` / CSV exports, and trigger-enforced PostgreSQL audit trails

---

# Core Principles

- **Originals are immutable.** Uploaded files are stored in private Supabase Storage before reading and can never be overwritten or deleted by lab members.
- **AI suggests; humans confirm.** Parsing and Gemini extraction only write to `suggestions`. Confirmed results are created strictly through the single-transaction `confirm_results` database function.
- **AI is optional.** Every core workflow—projects, experiments, samples, uploads, manual/paste entry, sheet generation, charts, comments, and exports—works when `AI_ENABLED=false`.
- **Measurements are data, not schema changes.** New analytes, units, aliases, and `due_hours` are added in `/admin` with zero code or migration changes.
- **Labels are exact text; gaps are explicit.** Sample labels are never coerced to numbers, missing timestamps stay `null` (and sort last), and empty cells become `missing` only when explicitly expected and past `sampled_at + due_hours`.
- **Every AI claim requires verified evidence.** Unknown or hallucinated record IDs are stripped on the server, and `summaries.stale` flips automatically via PostgreSQL triggers whenever underlying data changes.

---

# Core Features

## Experiment Sheet & Gap Tracking

- Dynamically generated **Samples × Measurements** matrix (`lib/domain/sheet.ts`)—never stored as a separate editable spreadsheet
- Six cell statuses (`done`, `pending`, `missing`, `flagged`, `not_needed`, `blank`) computed by pure domain functions (`lib/domain/status.ts`)
- Hierarchical contact resolution: `cell expectation → experiment expectation → measurement default → experiment owner` (`lib/domain/contact.ts`)
- Atomic primary-result switching (`set_primary_result`) when multiple measurements exist for the same `(sample, measurement)` cell

## File Ingestion, Review & Exports

- Signed-URL browser uploads straight to private Storage with upload progress, server-side byte-size & SHA-256 verification, and idempotent finalization
- Side-by-side `/review/[uploadId]` view comparing the original file (with inline PDF/image preview and original download) against editable suggestion rows
- `.xlsx` export (ExcelJS) with a `Provenance` sheet and clickable app hyperlinks, plus CSV export of confirmed results only

## AI Overview & Extraction (Optional)

- **Experiment Overview**: summarizes confirmed results, gaps, uploads, and comments with server-verified hyperlinks (`#cell-...` and `/review/[uploadId]`), labeled `"AI draft"`, and kept separate from `experiments.human_summary`
- **Document Extraction**: extracts structured values, `source_location`, and verbatim `evidence` quotes from PDFs and images, leaving ambiguous sample aliases unresolved until confirmed by a researcher

## Time-Series Charts, Comments & Audit

- Recharts time-series plots against UTC `sampled_at` rendered in IST, preserving missing-data gaps (`connectNulls={false}`) and never mixing incompatible units
- Experiment and result-linked comments with author-scoped RLS
- Immutable append-only `audit_log` populated exclusively by PostgreSQL triggers (`write_audit_log()`) across `projects`, `experiments`, `samples`, `results`, `expectations`, `measurements`, `profiles`, `uploads`, and `comments`

---

# Architecture

## Layering

```text
Page / Route → Server Action (Session + Zod) → Domain / Parser / AI → Supabase (RLS + RPC + Postgres)
```

- **App Router (`app/`)** handles authenticated pages, breadcrumbs, and the `/api/experiments/[id]/export` route
- **Server Actions (`server/actions/`)** enforce `requireSession()` / `requireAdmin()` and Zod input validation
- **Domain (`lib/domain/`)** holds pure, unit-tested business rules (`status.ts`, `contact.ts`, `sheet.ts`, `chart.ts`, `dilution.ts`, `time.ts`)
- **Database (`supabase/migrations/`)** enforces Row Level Security on every table, single-transaction RPCs (`confirm_results`, `set_primary_result`, `set_expectation`), immutability triggers, stale-summary triggers, and audit triggers

## Data Hierarchy

```text
Project > Experiment > Sample × Measurement > Result
                    └─ Upload > Suggestion ───┘
```

## Upload Lifecycle

```text
uploading → stored → reading → needs_review → confirmed (or unsorted / failed with retry)
```

---

# Project Structure

```txt
├── app/
│   ├── (auth)/login/            Invited email/password sign-in
│   ├── projects/                Projects overview & [id] experiment list
│   ├── experiments/[id]/        Overview, sheet, chart, comments, expectations, audit & upload/
│   ├── review/[uploadId]/       Side-by-side original file & suggestion review
│   ├── admin/                   Admin-only measurements & member roles
│   └── api/experiments/[id]/export/  Authenticated .xlsx and CSV export endpoint
├── components/
│   ├── auth/                    Login form & sign-out button
│   ├── chart/                   Recharts time-series viewer
│   ├── experiments/             Sample management & primary-result controls
│   ├── layout/                  Shared AppShell (sidebar, breadcrumbs, mobile drawer)
│   ├── projects/                Project & experiment browsers and creation dialogs
│   ├── review/                  Upload review & inline document/image inspection
│   ├── sheet/                   Overview, sheet matrix, status badges, expectations, comments, audit
│   ├── theme/                   next-themes provider & Light/Dark/System toggle
│   ├── ui/                      shadcn/ui primitives
│   └── upload/                  Signed-URL uploader, upload list, manual & paste entry
├── docs/
│   └── demo-script.md           Synthetic E002 demo walkthrough & Vercel deploy guide
├── lib/
│   ├── ai/                      Gemini REST client, context builder, prompts, Zod schemas
│   ├── db/                      Supabase browser/server/admin clients, queries, types
│   ├── domain/                  Pure status, contact, sheet, chart, dilution, IST time rules
│   ├── export/                  ExcelJS (.xlsx) and CSV exporters
│   ├── parsers/                 CSV, XLSX (ExcelJS), Waters Empower ARW metadata, paste parser
│   └── storage/                 5 MB validation, filename sanitization, signed URL helpers
├── scripts/
│   ├── seed.ts                  Idempotent Admin API user & baseline data seed (no passwords in git)
│   └── demo-seed.ts             Idempotent synthetic E002 demo experiment seed
├── server/actions/              Session-checked, Zod-validated server actions
├── supabase/migrations/         Incremental SQL migrations (001 through 006)
├── tests/unit/                  Vitest unit & live Supabase RLS/storage/audit/AI test suites
├── CLAUDE.md                    Source-of-truth project specification
└── package.json
```

---

# Tech Stack

| Layer            | Technology                                                  |
| ---------------- | ----------------------------------------------------------- |
| Framework        | Next.js 15 (App Router)                                     |
| Language         | TypeScript 5                                                |
| Database & Auth  | Supabase (PostgreSQL, Auth, Private Storage, RLS, RPCs)     |
| Validation       | Zod                                                         |
| Styling & Theme  | Tailwind CSS 4, shadcn/ui, `next-themes` (Light/Dark/System)|
| Charts           | Recharts                                                    |
| Spreadsheets     | ExcelJS (`.xlsx` import & provenance-linked export)         |
| AI (Optional)    | Google Gemini REST API (`gemini-3.5-flash-lite`) via `fetch`|
| Tests            | Vitest                                                      |
| Deployment       | Vercel                                                      |

---

# Getting Started

## Prerequisites

- Node.js 20+ and npm
- Git
- A Supabase project (public sign-up disabled; invited email/password accounts)

## Quick Start

```bash
# Clone repository
git clone https://github.com/NEERASA-VEDA-VARSHIT/lemnisca.git
cd lemnisca

# Install dependencies
npm install

# Configure environment variables
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

# Link and push Supabase migrations (001 through 006)
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote

# Seed made-up users, measurements, and baseline experiment (E001)
npm run seed

# Seed the synthetic demo experiment (E002)
npm run seed:demo

# Start the development server
npm run dev
```

Open `http://localhost:3000` (redirects to `/login` when signed out).

---

# Environment Variables

See [.env.example](.env.example) for the template. Never commit `.env.local` or secret keys.

```env
# Supabase (public)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-or-publishable-key

# Supabase (server-only — never expose to browser)
SUPABASE_SERVICE_ROLE_KEY=your-service-role-or-secret-key

# Gemini AI (server-only; optional)
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
AI_ENABLED=false
```

---

# Testing & Quality

```bash
npm run typecheck      # TypeScript type checking (tsc --noEmit)
npm test               # Vitest unit & live Supabase RLS/storage/audit/AI checks
npm run build          # Next.js production build
```

The test suite currently covers **16 test files (41 tests)** across middleware route guards, RLS & role protections, primary-result transactions, pure status/contact/sheet/chart domain logic, CSV/XLSX/ARW/paste parsers, 5 MB storage & SHA-256 parity, Postgres audit & stale-summary triggers, comments RLS, offline `AI_ENABLED=false` fallbacks, and live Gemini extraction/overview verification using synthetic fixtures.

---

# License

This project is licensed under the MIT License.
