# Lemnisca Demo Script & Vercel Deployment Guide

All demo steps below use **made-up synthetic data** only (never real lab files or secrets).

---

## 1. Preparing the Synthetic Demo Experiment (`E002`)

1. Ensure base users and measurements exist:
   ```powershell
   npm run seed
   ```
2. Seed the synthetic demo experiment (`E002`):
   ```powershell
   node scripts/demo-seed.ts
   ```
   This creates **E002 — Synthetic Shake-Flask Growth & Glucose Demo** with:
   - Timed samples across `Flask-A` (`4.1`, `4.2`, `4.10`) and `Flask-B` (`B1`, `B2`, `B10`), plus `T_unknown` (`sampled_at = null`).
   - Confirmed OD600, Glucose, and pH results.
   - Intentional missing-data gap on `B2` Glucose (shows `Missing` in the sheet and a visible gap on the chart) and one flagged result (`B10` Glucose).

---

## 2. Five-Minute Live Demo Script

1. **Auth & Security**:
   - Visit `/projects` while signed out &rarr; automatically redirected to `/login`.
   - Sign in as `maya.admin@demo.lab.local` (or a member account).
2. **Experiment Sheet, Statuses & Contacts** (`/experiments/[E002-id]`):
   - Show time-ordered rows (`4.1` and `4.10` distinct; `T_unknown` sorted last).
   - Point out `B2` Glucose marked **Missing** with responsible contact (`Ask: Arjun Member`), and `B10` Glucose marked **Flagged**.
3. **Upload & Review Flow** (`/experiments/[E002-id]/upload` &rarr; `/review/[uploadId]`):
   - Upload a small made-up `.csv` or synthetic `.pdf` (<= 5 MB) showing upload progress, SHA-256 verification, and duplicate-file warning if uploaded twice.
   - Show **Review**: extracted values + source evidence beside the original file; show **Download original** returns exact unchanged bytes; confirm rows via `confirm_results`.
4. **AI Overview with Evidence Navigation** (if `AI_ENABLED=true`):
   - Click **Generate / Refresh AI overview**.
   - Show **"AI draft"** badge (separate from `human_summary`), stale indicator when data changes, and click an evidence link (`4.1 · OD600 ↗` or `File: ... ↗`) to jump directly to the sheet cell or source review page.
5. **Time-Series Chart & Comments**:
   - Select `OD600 (AU)` to compare `Flask-A` vs `Flask-B` over IST timestamps; switch to `Glucose (g/L)` to show the `B2` missing-data gap and `"Include flagged"` toggle.
   - Post a comment linked to a result; show author + IST timestamp and verify `summaries.stale` flips to outdated.
6. **Export & Audit**:
   - Click **Export .xlsx** (provenance links back to `/review/[uploadId]`) or **Export CSV**.
   - Scroll to **Audit history** showing trigger-recorded database changes.

---

## 3. Vercel Production Deployment Checklist

1. **Push `master` to GitHub**:
   ```powershell
   git push origin master
   ```
   *(Verify `.env.local` and `Sample process data/` are not tracked via `git status`.)*
2. **Import into Vercel (Hobby / non-commercial)**:
   - Connect `NEERASA-VEDA-VARSHIT/lemnisca` in Vercel Dashboard (`Next.js` preset, root directory `.`).
   - Add these **Environment Variables** in Vercel Project Settings:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
     - `SUPABASE_SERVICE_ROLE_KEY` *(Production/Preview server-only; never expose in browser)*
     - `GEMINI_API_KEY` *(optional if `AI_ENABLED=false`)*
     - `GEMINI_MODEL=gemini-3.5-flash-lite`
     - `AI_ENABLED=false` *(or `true` once `GEMINI_API_KEY` is set)*
3. **Update Supabase Auth URLs**:
   - In **Supabase Dashboard &rarr; Authentication &rarr; URL Configuration**, set **Site URL** to your `https://<your-app>.vercel.app` URL and add it to **Redirect URLs**.
4. **Verify Production Deployment**:
   - Signed-out `/projects` redirects to `/login`.
   - Sign in, open `E002`, test upload + original download + `.xlsx` export + chart + comments + (if enabled) AI overview.

---

## 4. Known Limitations (Demo v0)

- **Supabase Free storage**: Global ceiling is 50 MB; app upload limit is configured to **5 MB per file**. Free projects pause after 7 idle days—export `.xlsx`/CSV backups regularly.
- **Vercel Hobby limits**: Intended for non-commercial evaluation; long Gemini PDF/image extraction calls may hit Hobby serverless execution timeouts if files are slow or large.
- **Raw `.arw` chromatograms**: Extracts Waters Empower 3 header metadata and signal point count only; concentration calculation requires calibration curves and remains out of scope.
- **UI polish**: Dedicated light/dark theme system, responsive polish, and design-system refinements are scheduled for **Phase 7**.
