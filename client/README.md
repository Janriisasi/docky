# DocKy

AI-powered document management prototype for GECO Asia Solution 14. Scan or upload a paper document, and DocKy reads it with Gemini, files it with an index number, makes every word searchable, and keeps every version and every action on record.

**Stack:** React + Vite + JavaScript (JSX) + Tailwind · React Router · TanStack Query · react-hook-form + zod · Supabase (Auth, Postgres, Storage, RLS, Realtime, Edge Functions) · Gemini (server-side only) · Brevo (auth SMTP + invites).

## 1. Set up Supabase

1. Create a project at supabase.com. Copy the **Project URL**, **anon key** and **service role key** (Settings → API).
2. Install the CLI and link: `npx supabase login` then `npx supabase link --project-ref YOUR-REF`.
3. Run the migrations: `npx supabase db push`.
   (No CLI? Paste `supabase/migrations/0001…0007` into the SQL editor, in order.)
4. Load demo data: paste `supabase/seed.sql` into the SQL editor and run it. (`npx supabase db reset --linked` also works but wipes the project.)
5. Upload the sample files the seed refers to:
   ```bash
   cp .env.example .env            # fill in the three values + SUPABASE_SERVICE_ROLE_KEY
   npm install
   npm run seed:files
   ```
   The service role key is used only by this local script. Never put it in code that ships to the browser.

### Auth settings (Authentication → …)

- **URL Configuration:** Site URL = your deployed URL. Add `http://localhost:5173/**` and `https://YOUR-APP/**` to Redirect URLs.
- **Providers → Email:** keep “Confirm email” on.
- **SMTP (Brevo):** enable custom SMTP. Host `smtp-relay.brevo.com`, port `587`, username = your Brevo SMTP login, password = your Brevo SMTP key, sender = a verified Brevo sender.

### Edge Function secrets and deploy

```bash
npx supabase secrets set \
  GEMINI_API_KEY=... \
  GEMINI_MODEL=gemini-3.8-flash \
  BREVO_API_KEY=... \
  BREVO_SENDER_EMAIL=verified-sender@yourdomain.com \
  APP_URL=https://YOUR-APP.vercel.app

npx supabase functions deploy process-document ask-document ask-documents send-invite
```

| Secret | Purpose |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio key |
| `GEMINI_MODEL` | Flash model name. As of Dec 2026 `gemini-3.8-flash` is current; change it here, no redeploy of code needed beyond `secrets set` |
| `BREVO_API_KEY` | Brevo API v3 key, used by `send-invite` |
| `BREVO_SENDER_EMAIL` | Verified Brevo sender address |
| `APP_URL` | Base URL used in invite links |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected into Edge Functions automatically.

## 2. Run the app

```bash
cp .env.example .env     # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_APP_URL
npm install
npm run dev              # http://localhost:5173
```

The phone camera needs HTTPS, so test scanning on a deployed URL (or a tunnel).

**Deploy:** import the repo into Vercel (framework: Vite). Set the three `VITE_*` variables. `vercel.json` already rewrites all routes to `index.html`. Netlify works too (`public/_redirects` is included).

## 3. Demo accounts

Password for all: `DocKy-Demo-2026!`

| Role | Email |
|---|---|
| Admin | admin@geco-demo.com (Maria Santos) |
| Employee | paolo@geco-demo.com (Paolo Reyes) |
| Employee | liza@geco-demo.com (Liza Tan) |
| Reviewer | ramon@geco-demo.com (Reviewer, Ramon Cruz) |

Seeded: 8 documents in mixed statuses, one with 3 versions (DOC-2026-00001), one received by email (DOC-2026-00007), comments, shares and an audit trail.

## 4. The three-step demo

Print `demo/print-this-invoice.pdf`, or use any real invoice.

**Step 1: scan a paper invoice with a phone.** Log in as Paolo on your phone → the green camera button → *Scan with camera* → photograph the page. You'll see the upload progress, then “AI is reading your document…” with a scan line over your photo.

**Step 2: OCR is searchable and AI tags it.** On the document page, open *Details*: AI has filled the type, title, tags, vendor, dates and total. Go to *Documents* and search for a word printed on the page (for the demo invoice, “Guimaras”). The card shows an underlined snippet from the page text. Try an index number too, or *Ask AI* → “What is the total?”.

**Step 3: restore an earlier version, then show the audit log.** Open DOC-2026-00001 (or your new document) → *Versions* → *Upload new version* (any image) → on the older row click *Restore* and confirm. A new version is added at the top, marked “Restored from v…”. Open *Activity*: created, uploaded, AI reading, version uploaded, version restored, viewed. Log in as Maria (Admin) and open *Audit log* for the company-wide view.

## 5. Security checks you can run

- **Employee can't read another's unshared document.** Log in as Liza. DOC-2026-00003 and DOC-2026-00006 (Paolo's, not shared) don't appear in lists or search, and opening `/documents/<id>` shows “isn't available”. Via the API with Liza's token, `GET /rest/v1/documents?id=eq.<id>` returns `[]`, `document_versions` and `audit_logs` do too, and a signed URL can't be created for its storage path.
- **Audit log is append-only.** `update`/`delete`/`truncate` on `audit_logs` is rejected by a trigger, even for privileged roles; clients have no insert privilege.
- **Clients can't change status, ownership or deletion directly.** Column grants allow only title, type, tags, fields and summary; the rest goes through RPCs that check permissions.
- **Keys:** only the anon key is in the browser. Gemini and Brevo keys exist only as Edge Function secrets.
- **AI/OCR text is always rendered as plain text** (no `dangerouslySetInnerHTML`); search highlights are split into React nodes. All prompts treat document text as untrusted data.

## 6. Project structure

```
supabase/
  migrations/   0001 schema · 0002 helpers · 0003 triggers/audit · 0004 RPCs · 0005 RLS · 0006 storage · 0007 realtime
  functions/    process-document · ask-document · ask-documents · send-invite · _shared
  seed.sql  seed-files/  config.toml
scripts/upload-seed-files.mjs
demo/print-this-invoice.pdf
src/
  lib/          supabase client, api (upload pipeline), files, audit, export, formatters
  hooks/        auth, members, notifications (Realtime)
  components/   ui primitives, IndexCard, layout, preview, timeline, detail/* tabs
  pages/        auth/*, Dashboard, Documents, NewDocument, DocumentDetail, Review, Assistant, Trash, admin/*, Settings
```

## 7. Notes and deliberate choices

- **First admin for a new company:** the seed creates one. For another company, insert a `companies` row, sign up the person, then set their `profiles.company_id` and `role = 'admin'` in the SQL editor.
- **Restore** appends a new version pointing at the older file; the restored version's text becomes the document's searchable text. Type, tags and fields stay as last saved (edit them if the old version differs).
- **OCR text on versions** is written once by `process-document` using the service role (clients can never update versions). Everything else about versions is immutable.
- **Trash:** items older than 30 days drop out of the Trash view and can't be restored. Add a `pg_cron` purge if you want files deleted too.
- **Reviewers** see documents they own, that are shared with them, or that were assigned to them (including after the decision, so they can reference their review).
- **Dependencies beyond the listed stack:** only `@hookform/resolvers` (the standard bridge between react-hook-form and zod). Icons are drawn in-house.
- **Fonts:** Atkinson Hyperlegible Next and Mono from Google Fonts. Dark mode follows the system setting.

## 8. Landing page

Logged-out visitors to `/` see the landing page (also available at `/welcome`, even when signed in). It lives in `src/pages/landing/` and adds no dependencies:

- `scroll.js` is one scroll loop that writes progress to CSS variables (pinned scenes, parallax, drift), adds inertial wheel smoothing on desktop, and exposes `scrollTo` for the nav. Touch devices keep native momentum scrolling; `prefers-reduced-motion` turns off smoothing, parallax and looping animation.
- `Story.jsx` and `Roles.jsx` are pinned scenes driven entirely by `--p` through CSS `calc()`, so scrolling causes no React re-renders.
- `SearchDemo.jsx`, `History.jsx` and `Assistant.jsx` are interactive mock-ups with sample data, not live queries.

## 9. JavaScript, not TypeScript

The whole project is plain JavaScript: React files are `.jsx`, everything else `.js`. The `@/` import alias is set in `vite.config.js` and `jsconfig.json` (so VS Code autocompletes it). Edge Functions are `index.js` files; `supabase/config.toml` points each function at its `index.js` entrypoint, and their shared imports use explicit `.js` extensions because Deno requires them.

- `npm run build` runs `vite build` (no type-check step any more).
- `npm run format` runs Prettier (`.prettierrc` included).
- Dropped: `typescript`, `@types/*`, `tsconfig.json`, and the type-only files.
