# Permission model

| Role | Core access |
| --- | --- |
| Student | Own profile, schedule, attendance, results, quizzes, assignments, fees and leave requests |
| Parent | Only linked children and notices addressed to them |
| Teacher | Assigned classes; attendance, results, quizzes and assignments where assigned |
| Admin | Granted operational permissions; administrator management requires `MANAGE_ADMINS` |

Routes must use the `authorize()` middleware and queries must additionally be constrained by RLS policies. UI visibility is never authorization.
