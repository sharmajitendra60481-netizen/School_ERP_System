# Decisions

- Supabase is the free-first PostgreSQL/Auth/Storage platform.
- RLS plus API authorization provides defense in depth.
- A demo repository makes the visual application testable without credentials; it is not a production data store.
- The application is organized by domain modules so fees, payroll, messaging and reporting can ship independently.
