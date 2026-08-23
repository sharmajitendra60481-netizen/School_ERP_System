# Greenfield School ERP

A free-first School Management & Learning ERP with dedicated Student, Parent, Teacher and Admin portals.

## Run locally

```bash
npm install
npm run dev
```

Open the frontend URL shown by Vite (normally `http://localhost:5173`). The role switcher is demo-only; production roles come from Supabase Auth plus database role assignments.

## Free deployment

- Database, authentication and private file storage: Supabase Free tier
- Frontend: Cloudflare Pages, Netlify, or Vercel free tier
- API: Render or Railway free/low-cost allowance, or Supabase Edge Functions

See `docs/` for the architecture, database and API contract. Before production, configure environment variables and apply the schema. Existing Supabase projects should also apply `database/migrations/20260823_security_and_archival.sql`.
