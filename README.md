<h1 align="center">
  <img src="client/public/favicon.jpeg" alt="DocKy duck icon" width="56" height="56" align="absmiddle">
  &nbsp;DocKy
</h1>

<p align="center">
  <b>AI-powered document management for small companies.</b><br>
  Scan it. Find it. Trace it.
</p>

<p align="center">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=white">
  <img alt="Vite 5" src="https://img.shields.io/badge/Vite-5-646CFF?style=flat-square&logo=vite&logoColor=white">
  <img alt="Tailwind CSS 3" src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-3FCF8E?style=flat-square&logo=supabase&logoColor=white">
  <img alt="Google Gemini" src="https://img.shields.io/badge/Google-Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white">
</p>

<p align="center">
  <a href="https://docky-v1.vercel.app">Live app</a> ·
  <a href="#features">Features</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#installation--setup">Setup</a> ·
  <a href="#usage">Usage</a> ·
  <a href="#security-model">Security</a>
</p>

---

## Overview

Scan a paper invoice with your phone, or upload a PDF or image, and DocKy does the rest:

- reads it with Google Gemini,
- gives it a permanent index number,
- extracts the vendor, dates, and total,
- makes every word on the page searchable,
- routes it for approval, and
- records every action in an append-only audit log.

**Stack:** React 18 + Vite 5 + JavaScript · Tailwind CSS 3 · Supabase (Auth, Postgres + RLS, Storage, Realtime, Edge Functions on Deno) · Google Gemini

The repository has three parts:

| Path | What it is |
|---|---|
| `client/` | The whole application: the React SPA **and** the Supabase project (consolidated SQL, seed files, Edge Functions) |
| `docs/` | The technical documentation set: system architecture, technical documentation, and system design, written from the code |
| `supabase/` | CLI state only (`.temp/`); the real Supabase assets live in `client/supabase/` |

### Why a duck?

A duck stays afloat however muddy or choppy the water gets, and it keeps paddling underneath. Company files are the same: folders pile up, filenames are inconsistent, and paper gets mixed in with everything else. However messy the water, DocKy keeps your documents organized, summarized, and on top. It looks calm on the surface while OCR, tagging, indexing, and audit logging do the work underneath.

---

## Table of Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Requirements](#requirements)
- [Installation & setup](#installation--setup)
- [Usage](#usage)
- [Configuration](#configuration)
- [Data model](#data-model)
- [Edge Functions](#edge-functions)
- [PWA](#pwa-and-offline-behaviour)
- [Security model](#security-model)
- [Development scripts](#development-scripts)

---

## Features

**Capture**
- Scan with the phone camera (`capture="environment"`), upload files, or record a document received by email.
- **Multi-file uploads:** select several files at once. A background queue (`src/lib/uploadQueue.js`) processes up to 3 concurrently, and because it lives outside the page, in-flight progress, index numbers, and Retry buttons survive navigating away and back.
- **Multi-page scans:** photograph several pages and DocKy combines them into a single PDF in the browser (`src/lib/pdf.js`), with a combined 10 MB limit.
- Accepted types: PDF, JPG, PNG. Hard limit 10 MB. Phone photos are compressed in the browser (`browser-image-compression`, max 2 MB / 2400 px) before upload.
- Three-layer quality & document gate:
  1. **Browser check (`src/lib/uploadChecks.js`):** runs on JPG/PNG images before compression and upload. Rejects photos that are too small (shorter side under 600 px), too dark or flat, or blurry (4×4 tiled Laplacian variance, top-quarter average), with a per-file **Retake / Choose another** action. PDFs skip this layer.
  2. **Pre-upload AI check (`check-upload`):** sends the compressed image (max 3 MB) to Gemini before any document row, index number, or storage object is created. Rejects non-documents (rooms, selfies, blank walls, etc.) and illegible photos. Partial legibility is accepted and flagged **Needs review**.
  3. **Backstop in `process-document`:** covers PDFs and anything else that reaches extraction. Non-documents or illegible files are marked `rejected` with a reason, excluded from search, document lists, and Ask DocKy, and logged as `ai.rejected` in the audit log.
- Real upload progress (direct Storage REST + XHR, because `supabase-js` has no progress callback) and an on-screen "AI is reading your document" stage.
- **Duplicate detection:**
  - **Exact duplicates:** before any image compression, the browser computes the SHA-256 hash of the original file (`crypto.subtle.digest`) and checks `find_duplicate_upload(p_hash)` (`SECURITY INVOKER`, respecting RLS and excluding trashed/rejected documents) after quality checks and before creating a document row, index number, or storage object. Selecting the same file twice in one batch is also caught in the queue. Duplicate rows offer **Open existing**, **Add as new version** (when editable), and **Skip**.
  - **Identical versions:** uploading a file that is byte-identical to a document's *current* version is refused before any work is spent on it, re-checked right before the upload, and enforced again in the database (`b_version_identical_check` trigger, SQLSTATE `DK409`). Older versions never block — restoring or re-uploading an earlier file is legitimate.
  - **Likely duplicates:** after `process-document` finishes, `find_possible_duplicates(p_document_id)` checks for other viewable, non-trashed documents in the same company with matching `fields.vendor` and `fields.document_number` (case-insensitive, trimmed). Matches show a **Possible duplicate** badge on cards and a warning banner on the Details tab with a **Not a duplicate** dismissal (`dismiss_possible_duplicate`, stored in `duplicate_dismissals`) logged in the audit trail (`document.duplicate_detected`, `document.duplicate_dismissed`).

**AI reading (`process-document`)**
- Full OCR text, document classification (`invoice`, `receipt`, `purchase_order`, `contract`, `memo`, `report`, `letter`, `id_document`, `other`), a title, a 1–2 sentence summary, and up to 6 lowercase tags.
- Structured field extraction: vendor, customer, document number, date, due date, total amount, and ISO currency, returned as schema-constrained JSON.
- Per-version processing. The detail page offers **Retry** if the AI call fails, and the uploaded file is never lost.

**Search**
- Postgres full-text search over OCR text, titles, tags, and index numbers via the `search_documents` RPC, with a rank boost for index-number and title matches.
- Snippets with `⟦ ⟧` headline markers rendered as React `<mark>` nodes. No HTML is ever injected.
- Filters for type, status, owner, date range, and file format. The query is debounced into the URL, so searches are shareable and back-button friendly.

**Versioning**
- Every upload becomes an immutable version (`v1`, `v2`, …). Restoring an older version goes through the `restore_version` RPC, which appends a new version marked "Restored from v…" and makes its text the searchable text.
- Files are served only through 60-second signed URLs from a private bucket, and stored objects cannot be updated.

**Review & approval**
- Submit a document to a reviewer, then approve or reject it (a comment is required to reject). Reviewers see documents they own, that are shared with them, or that were assigned to them.
- Sharing with `view` or `edit` permission, comments, and a live notification bell.

**Ask DocKy (AI assistant)**
- `ask-document`: answers a question from one document only.
- `ask-documents`: retrieval-augmented Q&A across the company's documents, with inline citations by index number (`[DOC-2026-00042]`), awareness of recent conversation turns for follow-ups, small-talk short-circuiting, and refusal to answer from outside knowledge.
- Conversations persist in Supabase, and chat state survives navigation (external store in `src/lib/chatStore.js`).

**Admin**
- Company-wide audit log (append-only, enforced by trigger), user role management, invitations with revoke, admin hand-over, and join-request approval.
- "Export everything": a ZIP of every file across all versions plus `metadata.json` and `audit-log.json` (`jszip`, loaded lazily).

**Company lifecycle**
- Onboarding flow to create a company or request to join an existing one, email invitations (`/invite/:token`), and email verification.

**PWA**
- Installable on desktop and Android, with an in-app install prompt and an install card in Settings. iOS gets Share → Add to Home Screen guidance.
- App shortcuts (Add document / Documents / Ask DocKy). `registerType: 'prompt'` means updates are never swapped in silently. Update checks run hourly and on visibility change, and offline/online toasts keep users informed.
- Private data is never cached: every `*.supabase.co` request is `NetworkOnly`.

**Landing page**
- Logged-out visitors to `/` see a marketing landing page (also at `/welcome`) with pinned scroll scenes, parallax, and interactive mock-ups. It is driven by CSS variables from a single scroll loop, so scrolling causes no React re-renders, and it respects `prefers-reduced-motion`.

---

## Quick start

For a short path to a running app. Each step is explained in [Installation & setup](#installation--setup).

```bash
cd client
npm install

# 1. Create client/.env with your Supabase URL and anon key (see Configuration)
# 2. Create a Supabase project, then paste the consolidated SQL
#    (client/supabase/complete-database-snippets/docky.sql — schema + demo seed)
#    into the dashboard SQL editor and run it.
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF

# 3. Set the Edge Function secrets and deploy the functions
npx supabase secrets set GEMINI_API_KEY=... APP_URL=http://localhost:5173
npx supabase functions deploy check-upload process-document ask-document ask-documents send-invite

# 4. Start the app
npm run dev        # http://localhost:5173
```

> [NOTE]
> The phone camera needs HTTPS. Test scanning against a deployed URL or a tunnel.

---

## Architecture

```
Browser (React SPA, anon key only)
   │
   ├─ PostgREST / RPC ────────► Postgres  ── RLS + triggers + SECURITY INVOKER RPCs
   ├─ Storage REST ───────────► private "documents" bucket (signed URLs, 60 s)
   ├─ Realtime ───────────────► notifications channel (RLS-filtered per user)
   └─ Functions invoke ───────► Supabase Edge Functions (Deno)
                                    ├─ check-upload     ──► Gemini (document? legible?)
                                    ├─ process-document ──► Gemini (OCR + classify + extract)
                                    ├─ ask-document     ──► Gemini (single-doc Q&A)
                                    ├─ ask-documents    ──► full-text retrieve → Gemini (RAG)
                                    └─ send-invite      ──► SMTP / Resend / Brevo
```

Everything privileged happens in Postgres or in an Edge Function. The browser only ever holds the **anon** key. Gemini and mail credentials exist solely as Edge Function secrets.

---

## Repository layout

<details>
<summary><b>Show the full tree</b></summary>

```
├── client
│   ├── demo
│   │   └── print-this-invoice.pdf
│   ├── public
│   │   ├── _redirects
│   │   ├── apple-touch-icon.png
│   │   ├── auth-page-bg.png
│   │   ├── favicon.jpeg
│   │   ├── icons.svg
│   │   ├── pwa-192x192.png
│   │   ├── pwa-512x512.png
│   │   └── pwa-maskable-512x512.png
│   ├── scripts
│   │   ├── duplicate-detection.test.mjs
│   │   ├── esm-loader.mjs
│   │   └── upload-seed-files.mjs
│   ├── src
│   │   ├── assets
│   │   │   ├── hero.png
│   │   │   ├── react.svg
│   │   │   └── vite.svg
│   │   ├── components
│   │   │   ├── detail
│   │   │   │   ├── ActivityTab.jsx
│   │   │   │   ├── AskTab.jsx
│   │   │   │   ├── CommentsTab.jsx
│   │   │   │   ├── DetailsTab.jsx
│   │   │   │   ├── ReviewControls.jsx
│   │   │   │   ├── ShareTab.jsx
│   │   │   │   └── VersionsTab.jsx
│   │   │   ├── ActivityTimeline.jsx
│   │   │   ├── AppLayout.jsx
│   │   │   ├── Brand.jsx
│   │   │   ├── DocumentPreview.jsx
│   │   │   ├── Guards.jsx
│   │   │   ├── Highlight.jsx
│   │   │   ├── Icon.jsx
│   │   │   ├── IndexCard.jsx
│   │   │   ├── NotificationBell.jsx
│   │   │   ├── PillNav.jsx
│   │   │   └── ui.jsx
│   │   ├── hooks
│   │   │   ├── useAuth.jsx
│   │   │   ├── useMembers.js
│   │   │   └── useNotifications.js
│   │   ├── lib
│   │   │   ├── api.js
│   │   │   ├── audit.js
│   │   │   ├── avatar.js
│   │   │   ├── chatStore.js
│   │   │   ├── exportAll.js
│   │   │   ├── files.js
│   │   │   ├── format.js
│   │   │   ├── pdf.js
│   │   │   ├── supabase.js
│   │   │   ├── uploadChecks.js
│   │   │   └── uploadQueue.js
│   │   ├── pages
│   │   │   ├── admin
│   │   │   │   ├── Audit.jsx
│   │   │   │   └── Users.jsx
│   │   │   ├── auth
│   │   │   │   ├── AuthShell.jsx
│   │   │   │   ├── Invite.jsx
│   │   │   │   ├── Login.jsx
│   │   │   │   ├── NoCompany.jsx
│   │   │   │   ├── Onboarding.jsx
│   │   │   │   ├── Signup.jsx
│   │   │   │   └── VerifyEmail.jsx
│   │   │   ├── landing
│   │   │   │   ├── Assistant.jsx
│   │   │   │   ├── Hero.jsx
│   │   │   │   ├── History.jsx
│   │   │   │   ├── Landing.jsx
│   │   │   │   ├── Marquee.jsx
│   │   │   │   ├── Roles.jsx
│   │   │   │   ├── SearchDemo.jsx
│   │   │   │   ├── Security.jsx
│   │   │   │   ├── Story.jsx
│   │   │   │   ├── landing.css
│   │   │   │   ├── mocks.jsx
│   │   │   │   └── scroll.js
│   │   │   ├── Assistant.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   ├── DocumentDetail.jsx
│   │   │   ├── Documents.jsx
│   │   │   ├── NewDocument.jsx
│   │   │   ├── Review.jsx
│   │   │   ├── Settings.jsx
│   │   │   └── Trash.jsx
│   │   ├── pwa
│   │   │   ├── InstallCard.jsx
│   │   │   ├── InstallPromptModal.jsx
│   │   │   ├── install.js
│   │   │   └── register.js
│   │   ├── App.css
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── supabase
│   │   ├── complete-database-snippets
│   │   │   └── docky.sql
│   │   ├── functions
│   │   │   ├── _shared
│   │   │   │   ├── gemini.js
│   │   │   │   ├── http.js
│   │   │   │   ├── mail.js
│   │   │   │   └── supabase.js
│   │   │   ├── ask-document
│   │   │   │   └── index.js
│   │   │   ├── ask-documents
│   │   │   │   └── index.js
│   │   │   ├── check-upload
│   │   │   │   └── index.js
│   │   │   ├── process-document
│   │   │   │   └── index.js
│   │   │   ├── send-invite
│   │   │   │   └── index.js
│   │   │   └── deno.json
│   │   ├── seed-files
│   │   │   ├── 01-invoice-v1.png
│   │   │   ├── 01-invoice-v2.png
│   │   │   ├── 01-invoice-v3.png
│   │   │   ├── 02-receipt.png
│   │   │   ├── 03-purchase-order.png
│   │   │   ├── 04-memo.pdf
│   │   │   ├── 05-invoice.png
│   │   │   ├── 06-taxi.png
│   │   │   ├── 07-email-invoice.png
│   │   │   ├── 08-lease.pdf
│   │   │   └── manifest.json
│   │   └── config.toml
│   ├── .gitignore
│   ├── .prettierrc
│   ├── README.md
│   ├── eslint.config.js
│   ├── index.html
│   ├── jsconfig.json
│   ├── package-lock.json
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vercel.json
│   └── vite.config.js
├── docs
│   ├── 01-system-architecture.md
│   ├── 02-technical-documentation.md
│   ├── 03-system-design.md
│   └── README.md
└── README.md
```

</details>

Import alias: `@/` maps to `client/src/` (configured in both `vite.config.js` and `jsconfig.json`).

---

## Requirements

- **Node.js 18+** (Vite 5). Developed on Node 24. Node 22+ is needed for the module-mock test runner.
- **npm** (a `package-lock.json` is committed).
- A **Supabase** project (the free tier is fine).
- A **Google AI Studio API key** for Gemini.
- A transactional email provider for invitations: **SMTP (e.g. Gmail, port 465)**, **Resend**, or **Brevo**. Supabase dashboard SMTP is configured separately and is what sends auth emails (verification, password reset).
- Supabase CLI (`npx supabase`) for linking, secrets, and function deploys. The database schema itself is applied by running one SQL file in the dashboard SQL editor.
- HTTPS for camera access (localhost is treated as secure; a phone camera is not).

---

## Installation & setup

All commands run from the `client/` directory.

### 1. Create and link the Supabase project

```bash
cd client
npm install

# Create a project at supabase.com, then:
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
```

Copy from **Settings → API**: Project URL, `anon` key, and `service_role` key.

### 2. Apply the schema and seed

The entire database — schema, helpers, triggers, RPCs, RLS, storage policies, realtime, chat history, upload rejection, duplicate detection, company onboarding, **and the demo seed data** — lives in one consolidated file:

```
client/supabase/complete-database-snippets/docky.sql
```

Paste it into the Supabase dashboard **SQL editor** and run it. (The old per-file `migrations/` folder and separate `seed.sql` were removed; this file replaces both.)

Upload the sample files the seed refers to:

```bash
# create client/.env (see Configuration) including SUPABASE_SERVICE_ROLE_KEY
npm run seed:files
```

The service-role key is used **only** by this local script. It is never imported by browser code, and `.env` is gitignored.

### 3. Auth and SMTP settings

In the Supabase dashboard:

- **Authentication → URL Configuration**: set Site URL to your deployed URL. Add `http://localhost:5173/**` and `https://YOUR-APP/**` to Redirect URLs.
- **Authentication → Providers → Email**: keep **Confirm email** on.
- **Authentication → SMTP** (used for verification and password-reset emails only): for example Brevo, with host `smtp-relay.brevo.com`, port `587`, username = your Brevo SMTP login, password = your Brevo SMTP key, and sender = a verified Brevo sender.

### 4. Edge Function secrets and deploy

```bash
npx supabase secrets set \
  GEMINI_API_KEY=... \
  GEMINI_MODEL=gemini-3.8-flash \
  APP_URL=https://YOUR-APP.vercel.app

# then one mail provider:
npx supabase secrets set SMTP_USER=... SMTP_PASSWORD=... MAIL_FROM=you@yourdomain.com
#   or: RESEND_API_KEY=...   or: BREVO_API_KEY=... BREVO_SENDER_EMAIL=...

npx supabase functions deploy check-upload process-document ask-document ask-documents send-invite
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected into Edge Functions automatically.

### 5. Run the client

```bash
cd client
# create .env with VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_APP_URL
npm install
npm run dev        # http://localhost:5173
```

If the two `VITE_SUPABASE_*` values are missing, the app renders a "DocKy isn't configured yet" screen instead of crashing (`src/lib/supabase.js` → `src/main.jsx`).

The phone camera needs HTTPS, so test scanning against a deployed URL or a tunnel.

### 6. Deploy

- **Vercel**: import the repo with **Root Directory = `client`**, framework preset **Vite**, and set the three `VITE_*` variables. `client/vercel.json` already rewrites all routes to `index.html` and sets `Service-Worker-Allowed` plus cache headers for `sw.js`, `manifest.webmanifest`, and `/assets/*`.
- **Netlify**: also supported. `client/public/_redirects` provides the SPA fallback.
- Build output is `client/dist`.

---

## Usage

### Demo accounts

Password for all seeded accounts: `DocKy-Demo-2026!`

| Role | Email | Person |
|---|---|---|
| Admin | `admin@geco-demo.com` | Maria Santos |
| Employee | `paolo@geco-demo.com` | Paolo Reyes |
| Employee | `liza@geco-demo.com` | Liza Tan |
| Reviewer | `ramon@geco-demo.com` | Ramon Cruz |

Seeded: 8 documents in mixed statuses (one with 3 versions, `DOC-2026-00001`, and one received by email, `DOC-2026-00007`), plus shares, comments, and an audit trail.

### The three-step demo

Print `client/demo/print-this-invoice.pdf`, or use any real invoice.

1. **Scan a paper invoice with a phone.** Sign in as Paolo on your phone, tap the green camera button, choose *Scan with camera*, and photograph the page. You'll see upload progress, then "AI is reading your document…" with a scan line over the photo.
2. **OCR is searchable and AI tags it.** On the document page open *Details*: type, title, tags, vendor, dates, and total are already filled in. Go to *Documents* and search a word printed on the page (for the demo invoice, "Guimaras"). The card shows an underlined snippet from the page text. Try an index number too, or *Ask AI* → "What is the total?".
3. **Restore a version, then show the audit log.** Open `DOC-2026-00001` → *Versions* → *Upload new version*, then on the older row click *Restore* and confirm. A new version appears at the top marked "Restored from v…". Open *Activity*: created, uploaded, AI reading, version uploaded, version restored, viewed. Sign in as Maria (Admin) → *Audit log* for the company-wide view.

### Routes

<details>
<summary><b>Public and auth routes</b></summary>

| Route | Page |
|---|---|
| `/` (signed out) | Landing page |
| `/welcome` | Landing page (available even when signed in) |
| `/login`, `/signup` | Auth (guest-only; signed-in users are redirected) |
| `/verify-email` | Email confirmation step |
| `/invite/:token` | Accept an invitation |
| `/onboarding` | Create a company or request to join one |
| `/no-company` | Redirects to `/onboarding` |

</details>

<details>
<summary><b>App routes</b> (<code>RequireAuth</code> → <code>RequireCompany</code> → <code>AppLayout</code>)</summary>

| Route | Page |
|---|---|
| `/` (index) | Dashboard: quick capture, recent documents, activity |
| `/documents` | Search + filters |
| `/documents/new` | Scan / upload (multi-file queue, multi-page scan-to-PDF) |
| `/documents/:id` | Detail: Details, Versions, Activity, Comments, Share, Ask tabs (lazy-loaded with the PDF renderer) |
| `/review` | Review queue: approve / reject |
| `/assistant` | Ask DocKy across all documents |
| `/trash` | Soft-deleted documents (restore, or delete permanently) |
| `/settings` | Profile, avatar, install the app, export everything |
| `/admin/users` | Invite, roles, join requests, admin hand-over (**admin only**) |
| `/admin/audit` | Company-wide audit log (**admin only**) |

Any unknown path redirects to `/`.

</details>

### Roles and permissions

| | Admin | Employee | Reviewer |
|---|---|---|---|
| Own documents | full | full | full |
| Documents shared with them | per permission | per permission (`view` / `edit`) | per permission |
| Assigned for review | — | — | yes, including after the decision |
| Unshared documents of others | company-wide | **not visible** | **not visible** |
| Users, roles, invites, audit log | yes | no | no |

---

## Configuration

### Client environment (`client/.env`)

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_APP_URL=http://localhost:5173        # optional
SUPABASE_SERVICE_ROLE_KEY=                # only for `npm run seed:files`; never commit
```

| Variable | Required | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL` | yes | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | yes | Public anon key (RLS does the rest) |
| `VITE_APP_URL` | no | Canonical app URL; falls back to `window.location.origin`. Used for invite/redirect links |
| `SUPABASE_SERVICE_ROLE_KEY` | only for `npm run seed:files` | Local script only, never shipped to the browser |

Create `client/.env` manually with the keys above.

`.env`, `.env.local`, `node_modules`, `dist`, `supabase/.temp`, and `supabase/.branches` are gitignored.

### Edge Function secrets

| Secret | Purpose |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio key. Without it, functions return `500 GEMINI_API_KEY is not set on the server` |
| `GEMINI_MODEL` | Model name, default `gemini-3.8-flash`. Change it with `secrets set`; no code change needed |
| `MAIL_PROVIDER` | Optional: `smtp` \| `resend` \| `brevo`. Auto-detected from whichever secrets are present |
| `MAIL_FROM`, `MAIL_FROM_NAME` | Sender address and display name (default name: `DocKy`) |
| `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_HOST`, `SMTP_PORT` | SMTP path. Host defaults to `smtp.gmail.com`, port to `465`. Edge Functions block ports 25 and 587, so use implicit TLS |
| `RESEND_API_KEY` | Resend path |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Brevo path |
| `APP_URL` | Base URL used in invitation links (trailing slash stripped) |

### Build and UI configuration

- `client/vite.config.js`: PWA manifest (name, icons, theme colours, shortcuts), Workbox `globPatterns`, `navigateFallback`, runtime caching rules, and the `@` alias.
- `client/tailwind.config.js`: design tokens (the palette uses names like `ink`, `steel`, `card`, `rule`, `margin`).
- `client/supabase/config.toml`: one entry per function with `verify_jwt = true` and an explicit `index.js` entrypoint. Deno requires explicit `.js` extensions on the `_shared/` imports.
- Fonts: Atkinson Hyperlegible Next and Atkinson Hyperlegible Mono from Google Fonts. Dark mode follows the system setting.

---

## Data model

All SQL lives in `client/supabase/complete-database-snippets/docky.sql`, organised in labelled sections (`0001` schema, `0002` helpers, `0003` triggers, `0004` RPCs, `0005` RLS, `0006` storage, `0007` realtime, `0008`+ chat history, upload rejection, duplicate detection, service-role grants, and company onboarding), followed by the demo seed.

Tables (all with RLS enabled):

| Table | Notes |
|---|---|
| `companies` | Multi-tenant root; duplicate-name guard via `normalize_company_name()` |
| `profiles` | 1:1 with `auth.users`; `role` enum `admin \| employee \| reviewer`; created by the `handle_new_user` trigger |
| `invitations` | Status `pending \| accepted \| revoked \| expired` |
| `join_requests` | One pending request per user; admins approve / decline |
| `documents` | `index_no` (`DOC-YYYY-NNNNN`, permanent, from a sequence), `status` (`draft \| pending \| approved \| rejected`), `source` (`upload \| scan \| email`), `processing_status` (`queued \| processing \| done \| failed`), `needs_review` flag from the pre-upload AI check, GIN-indexed `search_vector`, `deleted_at` for Trash |
| `document_versions` | Immutable; `version_no` assigned by trigger; SHA-256 `file_hash` of the original bytes (the `b_version_identical_check` trigger refuses a file identical to the current version, SQLSTATE `DK409`); OCR text written once by `process-document` using the service role |
| `document_shares` | `(document_id, user_id)` PK, permission `view \| edit` |
| `duplicate_dismissals` | Canonical `(doc_a, doc_b)` pairs dismissed as "not a duplicate" |
| `comments` | Per-document thread |
| `chat_history` | Private per-user Ask DocKy conversations |
| `notifications` | Added to the `supabase_realtime` publication |
| `audit_logs` | `bigint identity` PK; insert-only, with `update`/`delete`/`truncate` rejected by trigger |

**Helper functions** (§0002): `auth_company_id()`, `auth_role()`, `can_view_document()`, `can_edit_document()`, `can_manage_document()`, `storage_doc_id()`, `write_audit()`, `notify()`, `display_name()`, `doc_label()`.

**RPCs** (`SECURITY INVOKER` so the caller's RLS applies, unless noted): `search_documents`, `restore_version`, `submit_for_review`, `review_document`, `soft_delete_document`, `restore_from_trash`, `purge_document`, `log_document_view`, `log_document_download`, `get_invitation`, `accept_invitation`, `admin_set_role`, `revoke_invitation`, `create_company`, `search_companies`, `request_to_join`, `my_join_request`, `cancel_join_request`, `list_join_requests`, `approve_join_request`, `decline_join_request`, `transfer_admin`, `find_duplicate_upload`, `find_possible_duplicates`, `dismiss_possible_duplicate`.

**Storage** (§0006): private bucket `documents`, 10 MB limit, MIME types restricted to `application/pdf`, `image/jpeg`, and `image/png`. Object path `{company_id}/{document_id}/v{n}-{uuid}.{ext}`. Select and insert policies, no update policy, and a delete policy only for objects of trashed documents that the caller can manage (used by `purge_document`).

---

## Edge Functions

All five require a valid user JWT (`verify_jwt = true`).

| Function | Input | Behaviour |
|---|---|---|
| `check-upload` | `image` (base64, max 3 MB), `mime_type`, `file_name` | Pre-upload gate for images: returns schema-constrained `{ is_document, legibility: clear \| partial \| poor, reason }`. Runs before any document row, index number, or storage object exists |
| `process-document` | `document_id`, `version_id` | Downloads the file, sends it to Gemini with a JSON response schema, writes OCR text + type + title + summary + tags + fields, sets `processing_status`, and writes audit entries |
| `ask-document` | `document_id`, `question` | Grounded single-document Q&A. `404` if not viewable, `409` if there is no OCR text yet (with a "retry AI processing" hint when processing failed) |
| `ask-documents` | `question`, optional `conversation_id` | Keyword-normalises the question (stopwords stripped, max 8 terms joined with `or`), short-circuits greetings and thanks, retrieves via full-text search under the caller's RLS, answers with inline `[DOC-YYYY-NNNNN]` citations, and uses the last 4 conversation turns for reference resolution only |
| `send-invite` | email, role | Creates the invitation and emails a branded HTML link. Reports a clear error when no mail provider is configured |

Shared modules in `client/supabase/functions/_shared/`: `http.js` (`serve`, `json`, `HttpError`, validators), `supabase.js` (`getContext` returns both a user-scoped and a service-role client, plus `getProfile`), `gemini.js` (REST client, `INJECTION_GUARD`, `safeText`, `documentBlock`), and `mail.js` (provider-agnostic sender).

---

## PWA

- `registerType: 'prompt'`: a new deployment downloads in the background and waits for the user to tap **Reload**. It is never swapped in while someone is editing.
- Update checks run hourly while the app is open and again on `visibilitychange`.
- A persistent "You're offline" toast appears when the connection drops, and "Back online" on reconnect.
- **Cached:** the app shell (`js, css, html, ico, png, svg, jpeg, woff2`), the PDF worker (`CacheFirst`), Google Fonts, and DiceBear avatars (deterministic per seed, cached 30 days).
- **Never cached:** anything on `*.supabase.co`. Database, auth, storage signed URLs, and Edge Functions are `NetworkOnly`.
- **Install:** `beforeinstallprompt` is captured before React mounts (`src/pwa/install.js`) and surfaced through an install modal, an install card in Settings, and the desktop app icon. iOS never fires the event, so iOS users get Share → Add to Home Screen instructions.

---

## Security model

- **RLS on every table.** Visibility is decided in Postgres, so an unviewable document is indistinguishable from a missing one, including in Edge Functions, which query with the caller's JWT.
- **Column-level grants.** Clients can update only title, type, tags, fields, and summary. Status, ownership, and deletion changes must go through RPCs that check permissions.
- **Append-only audit log.** A trigger rejects `update`/`delete`/`truncate` on `audit_logs`, even for privileged roles, and clients have no insert privilege.
- **Private storage.** Files are only reachable through 60-second signed URLs, and creating one requires `can_view_document` on the path's document ID.
- **Key hygiene.** Only the anon key reaches the browser. `GEMINI_API_KEY`, mail credentials, and the service-role key live exclusively in Edge Function secrets or the local seed script.
- **Prompt-injection defence.** Every system instruction appends `INJECTION_GUARD`. Untrusted document text and questions pass through `safeText()` so they cannot open or close the `<document>` / `<conversation>` tags, and conversation history is explicitly "not a source of facts".
- **No HTML injection.** AI/OCR output is always rendered as plain text (no `dangerouslySetInnerHTML`), and search highlights are split into React nodes.
- **Upload integrity.** Duplicate and identical-version checks run under the caller's RLS (`find_duplicate_upload` never reveals an unviewable document), and the identical-current-version rule is enforced again by a database trigger, so a bypassed client check still fails.
- **Trash retention.** Items older than 30 days drop out of the Trash view and can no longer be restored. Permanent deletion (`purge_document`) is limited to the owner or an admin, only for documents already in Trash, and leaves the audit trail intact.

For the full RLS policy, trigger, and RPC reference, see [docs/02-technical-documentation.md](docs/02-technical-documentation.md).

---

## Development scripts

Run from `client/`:

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server on `http://localhost:5173` |
| `npm run build` | Production build to `dist/` (no type-check step, since the project is plain JavaScript) |
| `npm run preview` | Serve the production build locally |
| `npm run seed:files` | Upload `supabase/seed-files/` to the Storage bucket (needs `SUPABASE_SERVICE_ROLE_KEY`) |
| `npm run format` | Prettier over `src/**/*.{js,jsx,css}` and `supabase/functions/**/*.js` |

**Tests:** a `node:test` suite covers the upload pipeline and duplicate detection against an in-memory Supabase simulator (RLS, RPCs, triggers, and Edge Function behaviour mirrored in `scripts/duplicate-detection.test.mjs`):

```bash
node --experimental-test-module-mocks --import ./scripts/esm-loader.mjs --test scripts/duplicate-detection.test.mjs
```

ESLint is configured (`eslint.config.js`) but has no npm script, and `eslint`, `@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, and `globals` are **not** listed in `package.json`. Install them before `npx eslint src` will run.

There is no CI configuration in the repository.