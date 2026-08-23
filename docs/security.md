# Security baseline

Use Supabase Auth for passwords and session rotation. Validate all input on the server, enforce permissions server-side, use RLS for direct database access, and store private files in private buckets with short-lived signed URLs. Log sensitive changes to `audit_logs`; never log credentials or sensitive document content. Add rate limits, CSP and observability before production launch.
