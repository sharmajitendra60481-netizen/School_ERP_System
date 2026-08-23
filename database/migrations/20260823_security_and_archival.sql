-- Apply once to projects created with the original schema.sql.
-- The API uses the service role; authenticated browser clients receive no direct
-- table access beyond the explicitly defined policies below.

alter table public.profiles add column if not exists archived_at timestamptz;
alter table public.academic_sessions add column if not exists archived_at timestamptz;
alter table public.classes add column if not exists archived_at timestamptz;
alter table public.sections add column if not exists archived_at timestamptz;
alter table public.subjects add column if not exists archived_at timestamptz;
alter table public.enrollments add column if not exists archived_at timestamptz;
alter table public.teacher_assignments add column if not exists archived_at timestamptz;
alter table public.rooms add column if not exists archived_at timestamptz;
create table if not exists public.quiz_answers (attempt_id uuid references public.quiz_attempts(id) on delete cascade, question_id uuid references public.quiz_questions(id), option_id uuid references public.quiz_options(id), primary key(attempt_id,question_id));
create table if not exists public.syllabi (id uuid primary key default gen_random_uuid(), teacher_assignment_id uuid not null unique references public.teacher_assignments(id), outline text not null, updated_by uuid references public.profiles(id), updated_at timestamptz not null default now());

alter table public.profiles drop constraint if exists profiles_id_fkey;
alter table public.profiles add constraint profiles_id_fkey foreign key (id) references auth.users(id) on delete restrict;

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles','roles','permissions','user_roles','role_permissions','academic_sessions',
    'classes','sections','subjects','students','guardians','student_guardians','teachers',
    'admins','enrollments','teacher_assignments','rooms','timetables','attendance_sessions',
    'attendance_records','examinations','exam_subjects','results','quizzes','quiz_questions',
    'quiz_options','quiz_attempts','fee_structures','student_invoices','invoice_lines',
    'payments','leave_requests','notices','notifications','assignments','assignment_submissions',
    'files','audit_logs','school_settings'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end $$;
alter table public.quiz_answers enable row level security;
alter table public.syllabi enable row level security;

-- Browser access is intentionally limited to the signed-in user's profile and
-- read-only school branding. All other reads and writes go through the API.
drop policy if exists "profile owner reads own profile" on public.profiles;
create policy "profile owner reads own profile" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "authenticated users read school settings" on public.school_settings;
create policy "authenticated users read school settings" on public.school_settings for select to authenticated using (true);
