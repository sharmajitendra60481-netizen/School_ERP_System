# Architecture

`React + TypeScript` renders role-specific portals. `Express` exposes a versioned REST API. Supabase provides Auth, PostgreSQL, private Storage and optional Realtime. The API validates a Supabase JWT, resolves permissions from `user_roles` / `role_permissions`, runs a service transaction, writes an audit log, and returns a scoped response.

The UI is deliberately usable in demo mode without a paid dependency. Cloud mode is enabled only through environment variables.
