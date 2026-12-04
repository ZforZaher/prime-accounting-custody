# نظام العُهد — PRIME ACC

Custody management web app (PWA) for Sameh Abdel Radi & Partners. See [CLAUDE.md](CLAUDE.md) for the full brief.

## Run locally

```powershell
npm install
copy .env.example .env.local   # then fill in the Supabase URL and publishable key
npm run dev
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check and build (with service worker) to `dist/` |
| `npm run preview` | Serve the production build (test PWA install here) |
| `npm run lint` | oxlint |
| `npm run test:db` | Run all migrations on in-memory Postgres and test RLS per role |

## Layout

- `src/` — React app (Arabic, RTL). `src/lib/money.ts` (integer piasters, never floats), `src/lib/dates.ts` (Cairo dates).
- `supabase/migrations/` — schema, RLS, triggers, views.
- `supabase/tests/` — policy tests.
- `supabase/seed.sql` — reference data.

PWA icons are generated from `public/favicon.svg`:

```powershell
npx @vite-pwa/assets-generator --preset minimal-2023 public/favicon.svg
```
