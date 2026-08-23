-- Greenfield ERP core schema. Run in Supabase SQL editor.
create extension if not exists pgcrypto;

create type public.app_role as enum ('student','parent','teacher','admin');
create type public.record_status as enum ('active','suspended','archived');
create type public.attendance_status as enum ('present','absent','late','excused','no_class');
create type public.leave_status as enum ('pending','approved','rejected','cancelled');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null, email text not null unique, phone text, avatar_path text,
  status public.record_status not null default 'active', archived_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((status = 'archived') = (archived_at is not null))
);
create table public.roles (id uuid primary key default gen_random_uuid(), code public.app_role unique not null, label text not null);
create table public.permissions (id uuid primary key default gen_random_uuid(), code text unique not null, description text not null);
create table public.user_roles (user_id uuid references public.profiles(id) on delete cascade, role_id uuid references public.roles(id) on delete cascade, primary key(user_id,role_id));
create table public.role_permissions (role_id uuid references public.roles(id) on delete cascade, permission_id uuid references public.permissions(id) on delete cascade, primary key(role_id,permission_id));

create table public.academic_sessions (id uuid primary key default gen_random_uuid(), name text unique not null, starts_on date not null, ends_on date not null, is_current boolean default false, archived_at timestamptz, check(ends_on >= starts_on));
create table public.classes (id uuid primary key default gen_random_uuid(), name text not null, archived_at timestamptz, created_at timestamptz default now());
create table public.sections (id uuid primary key default gen_random_uuid(), class_id uuid not null references public.classes(id), name text not null, archived_at timestamptz, unique(class_id,name));
create table public.subjects (id uuid primary key default gen_random_uuid(), name text not null, code text unique not null, archived_at timestamptz);
create table public.students (id uuid primary key references public.profiles(id), admission_no text unique not null, dob date, gender text);
create table public.guardians (id uuid primary key default gen_random_uuid(), user_id uuid unique references public.profiles(id), name text not null, email text, phone text);
create table public.student_guardians (student_id uuid references public.students(id), guardian_id uuid references public.guardians(id), relationship text not null, is_primary boolean default false, primary key(student_id,guardian_id));
create table public.teachers (id uuid primary key references public.profiles(id), employee_no text unique not null, department text, salary numeric(12,2));
create table public.admins (id uuid primary key references public.profiles(id), employee_no text unique not null);
create table public.enrollments (id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id), session_id uuid not null references public.academic_sessions(id), class_id uuid not null references public.classes(id), section_id uuid not null references public.sections(id), roll_no text not null, status text not null default 'active', archived_at timestamptz, unique(student_id,session_id), unique(session_id,class_id,section_id,roll_no));
create table public.teacher_assignments (id uuid primary key default gen_random_uuid(), teacher_id uuid not null references public.teachers(id), session_id uuid not null references public.academic_sessions(id), class_id uuid not null references public.classes(id), section_id uuid not null references public.sections(id), subject_id uuid not null references public.subjects(id), archived_at timestamptz, unique(teacher_id,session_id,class_id,section_id,subject_id));
create table public.rooms (id uuid primary key default gen_random_uuid(), name text unique not null, archived_at timestamptz);
create table public.timetables (id uuid primary key default gen_random_uuid(), session_id uuid references public.academic_sessions(id), weekday smallint check(weekday between 0 and 6), starts_at time not null, ends_at time not null, class_id uuid references public.classes(id), section_id uuid references public.sections(id), subject_id uuid references public.subjects(id), teacher_id uuid references public.teachers(id), room_id uuid references public.rooms(id), check(ends_at > starts_at));
create table public.attendance_sessions (id uuid primary key default gen_random_uuid(), session_id uuid references public.academic_sessions(id), class_id uuid references public.classes(id), section_id uuid references public.sections(id), subject_id uuid references public.subjects(id), teacher_id uuid references public.teachers(id), held_on date not null, topic text, created_at timestamptz default now(), unique(class_id,section_id,subject_id,held_on));
create table public.attendance_records (session_id uuid references public.attendance_sessions(id) on delete cascade, student_id uuid references public.students(id), status public.attendance_status not null, primary key(session_id,student_id));
create table public.examinations (id uuid primary key default gen_random_uuid(), session_id uuid references public.academic_sessions(id), name text not null, published_at timestamptz);
create table public.exam_subjects (id uuid primary key default gen_random_uuid(), exam_id uuid references public.examinations(id) on delete cascade, class_id uuid references public.classes(id), section_id uuid references public.sections(id), subject_id uuid references public.subjects(id), maximum_marks numeric(7,2) not null check(maximum_marks > 0), passing_marks numeric(7,2) not null);
create table public.results (id uuid primary key default gen_random_uuid(), exam_subject_id uuid references public.exam_subjects(id), student_id uuid references public.students(id), marks numeric(7,2) not null check(marks >= 0), grade text, status text default 'draft', unique(exam_subject_id,student_id));
create table public.quizzes (id uuid primary key default gen_random_uuid(), assignment_id uuid references public.teacher_assignments(id), topic text not null, opens_at timestamptz not null, closes_at timestamptz not null, total_marks numeric(7,2) not null, check(closes_at > opens_at));
create table public.quiz_questions (id uuid primary key default gen_random_uuid(), quiz_id uuid references public.quizzes(id) on delete cascade, question text not null, marks numeric(7,2) not null default 1, position integer not null);
create table public.quiz_options (id uuid primary key default gen_random_uuid(), question_id uuid references public.quiz_questions(id) on delete cascade, option_text text not null, is_correct boolean not null default false);
create table public.quiz_attempts (id uuid primary key default gen_random_uuid(), quiz_id uuid references public.quizzes(id), student_id uuid references public.students(id), submitted_at timestamptz, score numeric(7,2), unique(quiz_id,student_id));
create table public.quiz_answers (attempt_id uuid references public.quiz_attempts(id) on delete cascade, question_id uuid references public.quiz_questions(id), option_id uuid references public.quiz_options(id), primary key(attempt_id,question_id));
create table public.fee_structures (id uuid primary key default gen_random_uuid(), session_id uuid references public.academic_sessions(id), class_id uuid references public.classes(id), name text not null, amount numeric(12,2) not null check(amount >= 0));
create table public.student_invoices (id uuid primary key default gen_random_uuid(), student_id uuid references public.students(id), session_id uuid references public.academic_sessions(id), due_on date, status text default 'open');
create table public.invoice_lines (id uuid primary key default gen_random_uuid(), invoice_id uuid references public.student_invoices(id) on delete cascade, fee_structure_id uuid references public.fee_structures(id), description text not null, amount numeric(12,2) not null);
create table public.payments (id uuid primary key default gen_random_uuid(), invoice_id uuid references public.student_invoices(id), amount numeric(12,2) not null check(amount > 0), paid_on timestamptz default now(), method text, reference text unique);
create table public.leave_requests (id uuid primary key default gen_random_uuid(), requester_id uuid references public.profiles(id), starts_on date not null, ends_on date not null, reason text not null, status public.leave_status default 'pending', document_path text, check(ends_on >= starts_on));
create table public.notices (id uuid primary key default gen_random_uuid(), title text not null, body text not null, published_at timestamptz, allow_replies boolean default false, created_by uuid references public.profiles(id));
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id), title text not null, body text not null, read_at timestamptz, created_at timestamptz default now());
create table public.assignments (id uuid primary key default gen_random_uuid(), teacher_assignment_id uuid references public.teacher_assignments(id), title text not null, instructions text, due_at timestamptz, published_at timestamptz);
create table public.syllabi (id uuid primary key default gen_random_uuid(), teacher_assignment_id uuid not null unique references public.teacher_assignments(id), outline text not null, updated_by uuid references public.profiles(id), updated_at timestamptz not null default now());
create table public.assignment_submissions (id uuid primary key default gen_random_uuid(), assignment_id uuid references public.assignments(id), student_id uuid references public.students(id), file_path text, submitted_at timestamptz, unique(assignment_id,student_id));
create table public.files (id uuid primary key default gen_random_uuid(), owner_id uuid references public.profiles(id), bucket text not null, path text not null unique, mime_type text, created_at timestamptz default now());
create table public.audit_logs (id bigint generated always as identity primary key, actor_id uuid references public.profiles(id), action text not null, entity_type text not null, entity_id text, old_value jsonb, new_value jsonb, created_at timestamptz default now());
create table public.school_settings (id boolean primary key default true check(id), school_name text not null, logo_path text, timezone text not null default 'Asia/Kolkata');

create index enrollments_lookup on public.enrollments(session_id,class_id,section_id);
create index attendance_student_lookup on public.attendance_records(student_id);
create index notifications_user_unread on public.notifications(user_id) where read_at is null;

alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance_records enable row level security;
alter table public.results enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.academic_sessions enable row level security;
alter table public.classes enable row level security;
alter table public.sections enable row level security;
alter table public.subjects enable row level security;
alter table public.guardians enable row level security;
alter table public.student_guardians enable row level security;
alter table public.teachers enable row level security;
alter table public.admins enable row level security;
alter table public.teacher_assignments enable row level security;
alter table public.rooms enable row level security;
alter table public.timetables enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.examinations enable row level security;
alter table public.exam_subjects enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_options enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_answers enable row level security;
alter table public.fee_structures enable row level security;
alter table public.student_invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.payments enable row level security;
alter table public.leave_requests enable row level security;
alter table public.notices enable row level security;
alter table public.notifications enable row level security;
alter table public.assignments enable row level security;
alter table public.syllabi enable row level security;
alter table public.assignment_submissions enable row level security;
alter table public.files enable row level security;
alter table public.audit_logs enable row level security;
-- Baseline policies: expand per table with role-specific policies before direct client access.
create policy "profile owner reads own profile" on public.profiles for select using (auth.uid() = id);
create policy "student reads own student record" on public.students for select using (auth.uid() = id);
