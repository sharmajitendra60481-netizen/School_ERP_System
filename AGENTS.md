# Greenfield School ERP

## Guardrails
- Never put a Supabase service-role key or secrets in the frontend.
- Every API route must authenticate, then authorize at the data boundary.
- Keep academic history immutable: create an enrollment per session; do not overwrite promotion history.
- Use soft archival (`archived_at`) for people and academic records instead of deletion.
- Test RLS policies with the least-privileged role before shipping a feature.

## Local development
1. Copy `.env.example` to `.env` and add Supabase values when ready.
2. `npm install`
3. `npm run dev`

The UI works in clearly labelled demo mode with no cloud credentials. Apply `database/schema.sql` in a free Supabase project for persistent data.
