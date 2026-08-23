# API contract

All endpoints live under `/api`. Authenticated calls send `Authorization: Bearer <Supabase access token>`.

- `GET /health` — service status
- `GET /me` — authenticated user and effective permissions
- `GET /dashboard` — data scoped to caller role
- `POST /attendance-sessions` — `MARK_ATTENDANCE`
- `POST /results` — `MANAGE_RESULTS`
- `POST /quizzes` — `CREATE_QUIZ`
- `POST /leave-requests` — self-service creation

The controller/service/validator folders are intentionally separated so each listed module can be expanded without mixing concerns.
