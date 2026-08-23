import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env') });
const app = express();
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
app.use(express.json({ limit: '1mb' }));
const supabaseAdmin = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;
async function requireAdministrator(req) {
  if (!supabaseAdmin) throw Object.assign(new Error('Server Supabase configuration is missing.'), { status: 503 });
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw Object.assign(new Error('Authentication required.'), { status: 401 });
  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
  if (authError || !authData.user) throw Object.assign(new Error('Invalid session.'), { status: 401 });
  const { data: profile, error: profileError } = await supabaseAdmin.from('profiles').select('status').eq('id', authData.user.id).maybeSingle();
  if (profileError) throw profileError;
  if (!profile || profile.status !== 'active') throw Object.assign(new Error('This account is inactive.'), { status: 403 });
  const { data: assignment, error: assignmentError } = await supabaseAdmin.from('user_roles').select('role_id').eq('user_id', authData.user.id).limit(1).maybeSingle();
  if (assignmentError) throw assignmentError;
  const { data: role, error: roleError } = assignment?.role_id
    ? await supabaseAdmin.from('roles').select('code').eq('id', assignment.role_id).maybeSingle()
    : { data: null, error: null };
  if (roleError) throw roleError;
  if (role?.code !== 'admin') throw Object.assign(new Error('Administrator access required.'), { status: 403 });
  return authData.user;
}
async function requireUser(req) {
  if (!supabaseAdmin) throw Object.assign(new Error('Server Supabase configuration is missing.'), { status: 503 });
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw Object.assign(new Error('Authentication required.'), { status: 401 });
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) throw Object.assign(new Error('Invalid session.'), { status: 401 });
  const { data: profile, error: profileError } = await supabaseAdmin.from('profiles').select('status').eq('id', data.user.id).maybeSingle();
  if (profileError) throw profileError;
  if (!profile || profile.status !== 'active') throw Object.assign(new Error('This account is inactive.'), { status: 403 });
  return data.user;
}
async function roleForUser(userId) {
  const { data: assignment, error: assignmentError } = await supabaseAdmin.from('user_roles').select('role_id').eq('user_id', userId).limit(1).maybeSingle();
  if (assignmentError) throw assignmentError;
  if (!assignment) return null;
  const { data: role, error: roleError } = await supabaseAdmin.from('roles').select('code').eq('id', assignment.role_id).maybeSingle();
  if (roleError) throw roleError;
  return role?.code ?? null;
}
app.get('/api/health', (_req,res) => res.json({ ok:true, mode: process.env.SUPABASE_URL ? 'supabase' : 'demo' }));
app.get('/api/auth/role', async (req, res, next) => {
  try {
    if (!supabaseAdmin) return res.status(503).json({ error: 'Server Supabase configuration is missing.' });
    const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Authentication required.' });
    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !authData.user) return res.status(401).json({ error: 'Invalid session.' });
    const { data: assignment, error: assignmentError } = await supabaseAdmin
      .from('user_roles').select('role_id').eq('user_id', authData.user.id).limit(1).maybeSingle();
    if (assignmentError) throw assignmentError;
    const { data: role, error: roleError } = assignment?.role_id
      ? await supabaseAdmin.from('roles').select('code').eq('id', assignment.role_id).maybeSingle()
      : { data: null, error: null };
    if (roleError) throw roleError;
    res.json({ role: role?.code ?? null });
  } catch (error) { next(error); }
});
app.get('/api/me', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    res.json({ user: { id: user.id, email: user.email, role: await roleForUser(user.id) } });
  } catch (error) { next(error); }
});
app.get('/api/dashboard/admin', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [students, teachers, classes, sessions] = await Promise.all([
      supabaseAdmin.from('students').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('teachers').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('classes').select('*', { count: 'exact', head: true }),
      supabaseAdmin.from('attendance_sessions').select('*', { count: 'exact', head: true })
    ]);
    for (const result of [students, teachers, classes, sessions]) if (result.error) throw result.error;
    res.json({ students: students.count ?? 0, teachers: teachers.count ?? 0, classes: classes.count ?? 0, attendanceSessions: sessions.count ?? 0 });
  } catch (error) { next(error); }
});
app.get('/api/dashboard/role', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    if (!role) return res.status(403).json({ error: 'A portal role is required.' });
    const notices = await supabaseAdmin.from('notices').select('id, title, body, published_at').not('published_at', 'is', null).order('published_at', { ascending: false }).limit(4);
    if (notices.error) throw notices.error;
    if (role === 'admin') {
      const [students, teachers, classes, attendance, leaves, invoices, lines, payments, recent] = await Promise.all([
        supabaseAdmin.from('students').select('*', { count: 'exact', head: true }), supabaseAdmin.from('teachers').select('*', { count: 'exact', head: true }), supabaseAdmin.from('classes').select('*', { count: 'exact', head: true }), supabaseAdmin.from('attendance_sessions').select('*', { count: 'exact', head: true }), supabaseAdmin.from('leave_requests').select('*', { count: 'exact', head: true }).eq('status','pending'), supabaseAdmin.from('student_invoices').select('id'), supabaseAdmin.from('invoice_lines').select('invoice_id, amount'), supabaseAdmin.from('payments').select('invoice_id, amount'), supabaseAdmin.from('audit_logs').select('action, entity_type, created_at').order('created_at',{ascending:false}).limit(5)
      ]);
      for (const result of [students, teachers, classes, attendance, leaves, invoices, lines, payments, recent]) if (result.error) throw result.error;
      const charged = (lines.data ?? []).reduce((sum, item) => sum + Number(item.amount), 0); const paid = (payments.data ?? []).reduce((sum, item) => sum + Number(item.amount), 0);
      return res.json({ role, stats: { students: students.count ?? 0, teachers: teachers.count ?? 0, classes: classes.count ?? 0, attendanceSessions: attendance.count ?? 0, pendingLeaves: leaves.count ?? 0, charged, paid, outstanding: Math.max(0, charged - paid) }, notices: notices.data ?? [], activities: recent.data ?? [] });
    }
    if (role === 'teacher') {
      const [assignments, timetable, leaves] = await Promise.all([supabaseAdmin.from('teacher_assignments').select('*').eq('teacher_id', user.id), supabaseAdmin.from('timetables').select('*').eq('teacher_id', user.id).order('weekday').order('starts_at'), supabaseAdmin.from('leave_requests').select('*', { count:'exact', head:true }).eq('status','pending')]);
      for (const result of [assignments,timetable,leaves]) if(result.error) throw result.error;
      return res.json({ role, stats:{subjects:assignments.data?.length ?? 0, classes:new Set((assignments.data??[]).map(x=>`${x.class_id}:${x.section_id}`)).size, sessions:timetable.data?.length ?? 0, pendingLeaves:leaves.count??0}, assignments:assignments.data??[], timetable:timetable.data??[], notices:notices.data??[] });
    }
    if (role === 'student') {
      const [enrollments, invoices, lines, payments, records] = await Promise.all([supabaseAdmin.from('enrollments').select('*').eq('student_id',user.id).eq('status','active'), supabaseAdmin.from('student_invoices').select('id').eq('student_id',user.id), supabaseAdmin.from('invoice_lines').select('invoice_id, amount'), supabaseAdmin.from('payments').select('invoice_id, amount'), supabaseAdmin.from('attendance_records').select('status').eq('student_id',user.id)]);
      for(const result of [enrollments,invoices,lines,payments,records])if(result.error)throw result.error;
      const ids=new Set((invoices.data??[]).map(x=>x.id)); const due=(lines.data??[]).filter(x=>ids.has(x.invoice_id)).reduce((sum,x)=>sum+Number(x.amount),0)-(payments.data??[]).filter(x=>ids.has(x.invoice_id)).reduce((sum,x)=>sum+Number(x.amount),0); const total=records.data?.length??0;const present=(records.data??[]).filter(x=>x.status==='present'||x.status==='late').length;
      return res.json({role,stats:{enrollments:enrollments.data?.length??0,attendance:total?Math.round(present*100/total):null,outstanding:Math.max(0,due)},enrollments:enrollments.data??[],notices:notices.data??[]});
    }
    const guardian = await supabaseAdmin.from('guardians').select('id').eq('user_id',user.id).maybeSingle(); if(guardian.error) throw guardian.error;
    const children = guardian.data ? await supabaseAdmin.from('student_guardians').select('student_id').eq('guardian_id',guardian.data.id) : {data:[],error:null}; if(children.error)throw children.error;
    return res.json({role,stats:{children:children.data?.length??0},children:children.data??[],notices:notices.data??[]});
  } catch (error) { next(error); }
});
app.get('/api/profile', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const { data, error } = await supabaseAdmin.from('profiles').select('full_name, email, phone, avatar_path, status').eq('id', user.id).single();
    if (error) throw error;
    let avatarUrl = null;
    if (data.avatar_path) {
      const signed = await supabaseAdmin.storage.from('profile-images').createSignedUrl(data.avatar_path, 60 * 60);
      if (signed.error) throw signed.error;
      avatarUrl = signed.data.signedUrl;
    }
    res.json({ ...data, avatarUrl });
  } catch (error) { next(error); }
});
app.put('/api/profile', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const fullName = String(req.body.fullName ?? '').trim();
    const phone = String(req.body.phone ?? '').trim() || null;
    if (!fullName) return res.status(422).json({ error: 'Full name is required.' });
    const { data, error } = await supabaseAdmin.from('profiles').update({ full_name: fullName, phone, updated_at: new Date().toISOString() }).eq('id', user.id).select('full_name, phone').single();
    if (error) throw error;
    res.json(data);
  } catch (error) { next(error); }
});
app.post('/api/profile/avatar', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const dataUrl = String(req.body.dataUrl ?? '');
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
    if (!match) return res.status(422).json({ error: 'Upload a PNG, JPEG, or WebP image.' });
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > 500 * 1024) return res.status(422).json({ error: 'Profile image must be 500 KB or smaller.' });
    const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
    const path = `profiles/${user.id}/${Date.now()}.${ext}`;
    const created = await supabaseAdmin.storage.createBucket('profile-images', { public: false, fileSizeLimit: '500KB', allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'] });
    if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
    const { error: uploadError } = await supabaseAdmin.storage.from('profile-images').upload(path, bytes, { contentType: match[1], upsert: false });
    if (uploadError) throw uploadError;
    const { error: profileError } = await supabaseAdmin.from('profiles').update({ avatar_path: path }).eq('id', user.id);
    if (profileError) throw profileError;
    const { data: signed, error: signedError } = await supabaseAdmin.storage.from('profile-images').createSignedUrl(path, 60 * 60);
    if (signedError) throw signedError;
    res.json({ avatarUrl: signed.signedUrl });
  } catch (error) { next(error); }
});
app.get('/api/settings/school', async (req, res, next) => {
  try {
    await requireUser(req);
    const { data, error } = await supabaseAdmin.from('school_settings').select('school_name, timezone, logo_path').eq('id', true).maybeSingle();
    if (error) throw error;
    let logoUrl = null;
    if (data?.logo_path) {
      const signed = await supabaseAdmin.storage.from('school-assets').createSignedUrl(data.logo_path, 60 * 60);
      if (signed.error) throw signed.error;
      logoUrl = signed.data.signedUrl;
    }
    res.json({ ...(data ?? { school_name: '', timezone: 'Asia/Kolkata' }), logoUrl });
  } catch (error) { next(error); }
});
app.post('/api/settings/school', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const schoolName = String(req.body.schoolName ?? '').trim();
    const timezone = String(req.body.timezone ?? 'Asia/Kolkata');
    if (!schoolName) return res.status(422).json({ error: 'School name is required.' });
    const { data, error } = await supabaseAdmin.from('school_settings').upsert({ id: true, school_name: schoolName, timezone }, { onConflict: 'id' }).select('school_name, timezone').single();
    if (error) throw error;
    res.json(data);
  } catch (error) { next(error); }
});
app.post('/api/settings/school-logo', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const dataUrl = String(req.body.dataUrl ?? '');
    const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
    if (!match) return res.status(422).json({ error: 'Upload a PNG, JPEG, or WebP image.' });
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length > 1024 * 1024) return res.status(422).json({ error: 'School logo must be 1 MB or smaller.' });
    const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
    const path = `logos/school-${Date.now()}.${ext}`;
    const created = await supabaseAdmin.storage.createBucket('school-assets', { public: false, fileSizeLimit: '1MB', allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'] });
    if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
    const { error: uploadError } = await supabaseAdmin.storage.from('school-assets').upload(path, bytes, { contentType: match[1], upsert: false });
    if (uploadError) throw uploadError;
    const { data: current, error: currentError } = await supabaseAdmin.from('school_settings').select('school_name, timezone').eq('id', true).maybeSingle();
    if (currentError) throw currentError;
    const { error: saveError } = await supabaseAdmin.from('school_settings').upsert({ id: true, school_name: current?.school_name || 'Your school', timezone: current?.timezone || 'Asia/Kolkata', logo_path: path }, { onConflict: 'id' });
    if (saveError) throw saveError;
    const signed = await supabaseAdmin.storage.from('school-assets').createSignedUrl(path, 60 * 60);
    if (signed.error) throw signed.error;
    res.json({ logoUrl: signed.data.signedUrl, message: 'School logo saved.' });
  } catch (error) { next(error); }
});
app.post('/api/people', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const fullName = String(req.body.fullName ?? '').trim();
    const email = String(req.body.email ?? '').trim().toLowerCase();
    const password = String(req.body.password ?? '');
    const phone = String(req.body.phone ?? '').trim() || null;
    const roleCode = String(req.body.role ?? '');
    if (!fullName || !email || password.length < 8) return res.status(422).json({ error: 'Name, email, and a password of at least 8 characters are required.' });
    if (!['student', 'parent', 'teacher', 'admin'].includes(roleCode)) return res.status(422).json({ error: 'Choose a valid account role.' });
    const { data: created, error: createError } = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (createError) return res.status(422).json({ error: createError.message });
    const userId = created.user.id;
    const { data: role, error: roleError } = await supabaseAdmin.from('roles').select('id').eq('code', roleCode).single();
    if (roleError) throw roleError;
    const { error: profileError } = await supabaseAdmin.from('profiles').upsert({ id: userId, full_name: fullName, email, phone }, { onConflict: 'id' });
    if (profileError) throw profileError;
    const { error: assignmentError } = await supabaseAdmin.from('user_roles').upsert({ user_id: userId, role_id: role.id }, { onConflict: 'user_id,role_id' });
    if (assignmentError) throw assignmentError;
    const shortId = userId.slice(0, 8).toUpperCase();
    if (roleCode === 'student') {
      const { error } = await supabaseAdmin.from('students').insert({ id: userId, admission_no: `STU-${shortId}` }); if (error) throw error;
    } else if (roleCode === 'teacher') {
      const { error } = await supabaseAdmin.from('teachers').insert({ id: userId, employee_no: `TCH-${shortId}` }); if (error) throw error;
    } else if (roleCode === 'parent') {
      const { error } = await supabaseAdmin.from('guardians').insert({ user_id: userId, name: fullName, email, phone }); if (error) throw error;
    } else {
      const { error } = await supabaseAdmin.from('admins').insert({ id: userId, employee_no: `ADM-${shortId}` }); if (error) throw error;
    }
    res.status(201).json({ id: userId, message: `${roleCode[0].toUpperCase()}${roleCode.slice(1)} account created.` });
  } catch (error) { next(error); }
});
app.get('/api/people', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const { data: profiles, error: profilesError } = await supabaseAdmin.from('profiles').select('id, full_name, email, phone, avatar_path, status, created_at').order('created_at', { ascending: false });
    if (profilesError) throw profilesError;
    const { data: assignments, error: assignmentsError } = await supabaseAdmin.from('user_roles').select('user_id, role_id');
    if (assignmentsError) throw assignmentsError;
    const { data: roles, error: rolesError } = await supabaseAdmin.from('roles').select('id, code');
    if (rolesError) throw rolesError;
    const codeByRoleId = new Map(roles.map((role) => [role.id, role.code]));
    const people = await Promise.all(profiles.map(async (profile) => {
      let avatarUrl = null;
      if (profile.avatar_path) { const signed = await supabaseAdmin.storage.from('profile-images').createSignedUrl(profile.avatar_path, 60 * 60); if (signed.error) throw signed.error; avatarUrl = signed.data.signedUrl; }
      return { ...profile, avatar_path: undefined, avatarUrl, role: codeByRoleId.get(assignments.find((item) => item.user_id === profile.id)?.role_id) ?? 'unassigned' };
    }));
    res.json(people);
  } catch (error) { next(error); }
});
app.get('/api/people/family-links', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [students, guardians, links] = await Promise.all([
      supabaseAdmin.from('students').select('id, admission_no, profiles!students_id_fkey(full_name,email,status)').order('admission_no'),
      supabaseAdmin.from('guardians').select('id,user_id,name,email,phone,profiles!guardians_user_id_fkey(status)').order('name'),
      supabaseAdmin.from('student_guardians').select('student_id,guardian_id,relationship,is_primary')
    ]);
    for (const result of [students, guardians, links]) if (result.error) throw result.error;
    res.json({ students: students.data ?? [], guardians: guardians.data ?? [], links: links.data ?? [] });
  } catch (error) { next(error); }
});
app.post('/api/people/family-links', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const studentId = String(req.body.studentId ?? ''); const guardianId = String(req.body.guardianId ?? '');
    const relationship = String(req.body.relationship ?? '').trim(); const isPrimary = Boolean(req.body.isPrimary);
    if (!studentId || !guardianId || !relationship) return res.status(422).json({ error: 'Student, parent/guardian, and relationship are required.' });
    const [student, guardian] = await Promise.all([supabaseAdmin.from('students').select('id').eq('id', studentId).maybeSingle(), supabaseAdmin.from('guardians').select('id').eq('id', guardianId).maybeSingle()]);
    if (student.error) throw student.error; if (guardian.error) throw guardian.error;
    if (!student.data || !guardian.data) return res.status(422).json({ error: 'Choose an active student and parent/guardian account.' });
    if (isPrimary) { const cleared = await supabaseAdmin.from('student_guardians').update({ is_primary: false }).eq('student_id', studentId); if (cleared.error) throw cleared.error; }
    const { error } = await supabaseAdmin.from('student_guardians').upsert({ student_id: studentId, guardian_id: guardianId, relationship, is_primary: isPrimary }, { onConflict: 'student_id,guardian_id' });
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'linked', entity_type: 'student_guardian', entity_id: `${studentId}:${guardianId}`, new_value: { relationship, isPrimary } });
    res.status(201).json({ message: 'Student and parent account linked.' });
  } catch (error) { next(error); }
});
app.delete('/api/people/family-links/:studentId/:guardianId', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const { error } = await supabaseAdmin.from('student_guardians').delete().match({ student_id:req.params.studentId, guardian_id:req.params.guardianId });
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'unlinked', entity_type: 'student_guardian', entity_id: `${req.params.studentId}:${req.params.guardianId}` });
    res.json({ message: 'Student and parent account unlinked.' });
  } catch (error) { next(error); }
});
app.get('/api/directory/search', async (req, res, next) => {
  try {
    await requireUser(req);
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return res.json([]);
    const { data: profiles, error: profilesError } = await supabaseAdmin.from('profiles').select('id, full_name, avatar_path').eq('status', 'active').ilike('full_name', `%${q.replace(/[%_]/g, '')}%`).order('full_name').limit(12);
    if (profilesError) throw profilesError;
    const { data: assignments, error: assignmentsError } = await supabaseAdmin.from('user_roles').select('user_id, role_id'); if (assignmentsError) throw assignmentsError;
    const { data: roles, error: rolesError } = await supabaseAdmin.from('roles').select('id, code'); if (rolesError) throw rolesError;
    const codeByRole = new Map((roles ?? []).map(role => [role.id, role.code]));
    const data = await Promise.all((profiles ?? []).map(async (profile) => { let avatarUrl = null; if(profile.avatar_path){const signed=await supabaseAdmin.storage.from('profile-images').createSignedUrl(profile.avatar_path,60*60);if(signed.error)throw signed.error;avatarUrl=signed.data.signedUrl;} return { id:profile.id, full_name:profile.full_name, role:codeByRole.get((assignments??[]).find(item=>item.user_id===profile.id)?.role_id)??'member', avatarUrl }; }));
    res.json(data);
  } catch (error) { next(error); }
});
app.get('/api/people/:id/details', async (req, res, next) => {
  try {
    await requireAdministrator(req); const id = req.params.id;
    const [profile, roleAssignment, roles, student, teacher, guardian, admin, enrollments, assignments, invoices, invoiceLines, payments] = await Promise.all([
      supabaseAdmin.from('profiles').select('*').eq('id', id).single(), supabaseAdmin.from('user_roles').select('role_id').eq('user_id', id).maybeSingle(), supabaseAdmin.from('roles').select('id, code'), supabaseAdmin.from('students').select('*').eq('id', id).maybeSingle(), supabaseAdmin.from('teachers').select('*').eq('id', id).maybeSingle(), supabaseAdmin.from('guardians').select('*').eq('user_id', id).maybeSingle(), supabaseAdmin.from('admins').select('*').eq('id', id).maybeSingle(), supabaseAdmin.from('enrollments').select('*').eq('student_id', id), supabaseAdmin.from('teacher_assignments').select('*').eq('teacher_id', id), supabaseAdmin.from('student_invoices').select('*').eq('student_id', id), supabaseAdmin.from('invoice_lines').select('*'), supabaseAdmin.from('payments').select('*')
    ]);
    for (const result of [profile, roleAssignment, roles, student, teacher, guardian, admin, enrollments, assignments, invoices, invoiceLines, payments]) if (result.error) throw result.error;
    let avatarUrl = null; if (profile.data.avatar_path) { const signed = await supabaseAdmin.storage.from('profile-images').createSignedUrl(profile.data.avatar_path, 60*60); if(signed.error) throw signed.error; avatarUrl = signed.data.signedUrl; }
    const invoiceIds = new Set((invoices.data??[]).map(row=>row.id)); const charged=(invoiceLines.data??[]).filter(row=>invoiceIds.has(row.invoice_id)).reduce((sum,row)=>sum+Number(row.amount),0);const paid=(payments.data??[]).filter(row=>invoiceIds.has(row.invoice_id)).reduce((sum,row)=>sum+Number(row.amount),0);
    const role = (roles.data??[]).find(item=>item.id===roleAssignment.data?.role_id)?.code ?? 'unassigned';
    res.json({ profile: {...profile.data, avatar_path:undefined, avatarUrl}, role, student:student.data, teacher:teacher.data, guardian:guardian.data, admin:admin.data, enrollments:enrollments.data??[], teachingAssignments:assignments.data??[], finance:{charged, paid, outstanding:Math.max(0,charged-paid), invoices:(invoices.data??[]).length} });
  } catch(error) { next(error); }
});
app.put('/api/people/:id', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const targetId = req.params.id;
    const fullName = String(req.body.fullName ?? '').trim();
    const phone = String(req.body.phone ?? '').trim() || null;
    const roleCode = String(req.body.role ?? '');
    if (!fullName || !['student', 'parent', 'teacher', 'admin'].includes(roleCode)) return res.status(422).json({ error: 'Name and valid role are required.' });
    if (actor.id === targetId && roleCode !== 'admin') return res.status(422).json({ error: 'You cannot remove your own administrator role.' });
    const { data: target, error: targetError } = await supabaseAdmin.from('profiles').select('id').eq('id', targetId).single();
    if (targetError || !target) return res.status(404).json({ error: 'Person not found.' });
    const { data: desiredRole, error: roleError } = await supabaseAdmin.from('roles').select('id').eq('code', roleCode).single();
    if (roleError) throw roleError;
    const { error: profileError } = await supabaseAdmin.from('profiles').update({ full_name: fullName, phone }).eq('id', targetId);
    if (profileError) throw profileError;
    const { error: removeRolesError } = await supabaseAdmin.from('user_roles').delete().eq('user_id', targetId);
    if (removeRolesError) throw removeRolesError;
    const { error: addRoleError } = await supabaseAdmin.from('user_roles').insert({ user_id: targetId, role_id: desiredRole.id });
    if (addRoleError) throw addRoleError;
    const shortId = targetId.slice(0, 8).toUpperCase();
    if (roleCode === 'student') {
      const { error } = await supabaseAdmin.from('students').upsert({ id: targetId, admission_no: `STU-${shortId}` }, { onConflict: 'id' }); if (error) throw error;
    } else if (roleCode === 'teacher') {
      const { error } = await supabaseAdmin.from('teachers').upsert({ id: targetId, employee_no: `TCH-${shortId}` }, { onConflict: 'id' }); if (error) throw error;
    } else if (roleCode === 'parent') {
      const { error } = await supabaseAdmin.from('guardians').upsert({ user_id: targetId, name: fullName, email: (await supabaseAdmin.from('profiles').select('email').eq('id', targetId).single()).data?.email ?? null, phone }, { onConflict: 'user_id' }); if (error) throw error;
    } else {
      const { error } = await supabaseAdmin.from('admins').upsert({ id: targetId, employee_no: `ADM-${shortId}` }, { onConflict: 'id' }); if (error) throw error;
    }
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'updated', entity_type: 'person', entity_id: targetId, new_value: { fullName, phone, role: roleCode } });
    res.json({ message: 'Person updated.' });
  } catch (error) { next(error); }
});
app.post('/api/people/:id/archive', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    if (actor.id === req.params.id) return res.status(422).json({ error: 'You cannot archive your own account.' });
    const { error } = await supabaseAdmin.from('profiles').update({ status: 'archived', archived_at: new Date().toISOString() }).eq('id', req.params.id);
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'archived', entity_type: 'person', entity_id: req.params.id });
    res.json({ message: 'Account archived. Historical school records are preserved.' });
  } catch (error) { next(error); }
});
app.post('/api/people/:id/restore', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const { error } = await supabaseAdmin.from('profiles').update({ status: 'active', archived_at: null }).eq('id', req.params.id);
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'restored', entity_type: 'person', entity_id: req.params.id });
    res.json({ message: 'Account restored and able to sign in.' });
  } catch (error) { next(error); }
});
app.get('/api/my/schedule', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    let enrollment = null;
    if (role === 'student') {
      const result = await supabaseAdmin.from('enrollments').select('session_id,class_id,section_id').eq('student_id', user.id).eq('status', 'active').limit(1).maybeSingle(); if (result.error) throw result.error; enrollment = result.data;
    } else if (role === 'parent') {
      const guardian = await supabaseAdmin.from('guardians').select('id').eq('user_id', user.id).maybeSingle(); if (guardian.error) throw guardian.error;
      const linked = guardian.data ? await supabaseAdmin.from('student_guardians').select('student_id').eq('guardian_id', guardian.data.id).limit(1).maybeSingle() : { data:null, error:null }; if (linked.error) throw linked.error;
      if (linked.data) { const result = await supabaseAdmin.from('enrollments').select('session_id,class_id,section_id').eq('student_id', linked.data.student_id).eq('status', 'active').limit(1).maybeSingle(); if(result.error) throw result.error; enrollment=result.data; }
    } else if (role === 'teacher') {
      const entries = await supabaseAdmin.from('timetables').select('*').eq('teacher_id', user.id).order('weekday').order('starts_at'); if(entries.error) throw entries.error; return res.json({ entries:entries.data ?? [] });
    } else return res.status(403).json({ error: 'Schedules are available in the relevant portal.' });
    if (!enrollment) return res.json({ entries: [] });
    const result = await supabaseAdmin.from('timetables').select('*').match(enrollment).order('weekday').order('starts_at'); if(result.error) throw result.error;
    res.json({ entries:result.data ?? [] });
  } catch (error) { next(error); }
});
app.get('/api/parent/children', async (req, res, next) => {
  try {
    const user = await requireUser(req); if (await roleForUser(user.id) !== 'parent') return res.status(403).json({ error:'Parent access required.' });
    const guardian = await supabaseAdmin.from('guardians').select('id').eq('user_id', user.id).maybeSingle(); if(guardian.error) throw guardian.error;
    const links = guardian.data ? await supabaseAdmin.from('student_guardians').select('student_id,relationship').eq('guardian_id', guardian.data.id) : {data:[],error:null}; if(links.error) throw links.error;
    const ids=(links.data??[]).map(link=>link.student_id); if(!ids.length) return res.json({ children:[] });
    const [profiles,students,enrollments,invoices,lines,payments,attendance,results] = await Promise.all([supabaseAdmin.from('profiles').select('id,full_name,avatar_path,status').in('id',ids),supabaseAdmin.from('students').select('id,admission_no').in('id',ids),supabaseAdmin.from('enrollments').select('*').in('student_id',ids).eq('status','active'),supabaseAdmin.from('student_invoices').select('*').in('student_id',ids),supabaseAdmin.from('invoice_lines').select('*'),supabaseAdmin.from('payments').select('*'),supabaseAdmin.from('attendance_records').select('student_id,status').in('student_id',ids),supabaseAdmin.from('results').select('student_id,marks,status').in('student_id',ids).eq('status','published')]);
    for(const result of [profiles,students,enrollments,invoices,lines,payments,attendance,results]) if(result.error) throw result.error;
    const children=await Promise.all((profiles.data??[]).map(async profile=>{let avatarUrl=null;if(profile.avatar_path){const signed=await supabaseAdmin.storage.from('profile-images').createSignedUrl(profile.avatar_path,3600);if(signed.error)throw signed.error;avatarUrl=signed.data.signedUrl;}const invoiceIds=new Set((invoices.data??[]).filter(x=>x.student_id===profile.id).map(x=>x.id));const charged=(lines.data??[]).filter(x=>invoiceIds.has(x.invoice_id)).reduce((s,x)=>s+Number(x.amount),0);const paid=(payments.data??[]).filter(x=>invoiceIds.has(x.invoice_id)).reduce((s,x)=>s+Number(x.amount),0);const attendanceRows=(attendance.data??[]).filter(x=>x.student_id===profile.id);const present=attendanceRows.filter(x=>['present','late'].includes(x.status)).length;const resultRows=(results.data??[]).filter(x=>x.student_id===profile.id);const average=resultRows.length?resultRows.reduce((s,x)=>s+Number(x.marks),0)/resultRows.length:null;return {...profile,avatar_path:undefined,avatarUrl,admission_no:(students.data??[]).find(x=>x.id===profile.id)?.admission_no??'—',enrollment:(enrollments.data??[]).find(x=>x.student_id===profile.id)??null,attendance:{present,total:attendanceRows.length,percent:attendanceRows.length?Math.round(present/attendanceRows.length*100):null},results:{published:resultRows.length,average},fee:{charged,paid,outstanding:Math.max(0,charged-paid)}};}));
    res.json({children});
  } catch(error){next(error);}
});
app.get('/api/academics', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [sessions, classes, sections, subjects, teachers, students, assignments] = await Promise.all([
      supabaseAdmin.from('academic_sessions').select('*').order('starts_on', { ascending: false }),
      supabaseAdmin.from('classes').select('*').order('name'),
      supabaseAdmin.from('sections').select('*').order('name'),
      supabaseAdmin.from('subjects').select('*').order('name'),
      supabaseAdmin.from('teachers').select('id, employee_no, profiles(full_name, email)').order('employee_no'),
      supabaseAdmin.from('students').select('id, admission_no, profiles(full_name, email)').order('admission_no'),
      supabaseAdmin.from('teacher_assignments').select('*')
    ]);
    for (const result of [sessions, classes, sections, subjects, teachers, students, assignments]) if (result.error) throw result.error;
    res.json({ sessions: sessions.data, classes: classes.data, sections: sections.data, subjects: subjects.data, teachers: teachers.data, students: students.data, assignments: assignments.data });
  } catch (error) { next(error); }
});
app.post('/api/academics', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const type = String(req.body.type ?? '');
    if (type === 'session') {
      const name = String(req.body.name ?? '').trim(); const startsOn = String(req.body.startsOn ?? ''); const endsOn = String(req.body.endsOn ?? '');
      if (!name || !startsOn || !endsOn || endsOn <= startsOn) return res.status(422).json({ error: 'Session name and valid start/end dates are required.' });
      const { error } = await supabaseAdmin.from('academic_sessions').insert({ name, starts_on: startsOn, ends_on: endsOn }); if (error) throw error;
    } else if (type === 'class') {
      const name = String(req.body.name ?? '').trim(); if (!name) return res.status(422).json({ error: 'Class name is required.' });
      const { error } = await supabaseAdmin.from('classes').insert({ name }); if (error) throw error;
    } else if (type === 'section') {
      const name = String(req.body.name ?? '').trim(); const classId = String(req.body.classId ?? ''); if (!name || !classId) return res.status(422).json({ error: 'Class and section name are required.' });
      const { error } = await supabaseAdmin.from('sections').insert({ name, class_id: classId }); if (error) throw error;
    } else if (type === 'subject') {
      const name = String(req.body.name ?? '').trim(); const code = String(req.body.code ?? '').trim().toUpperCase(); if (!name || !code) return res.status(422).json({ error: 'Subject name and code are required.' });
      const { error } = await supabaseAdmin.from('subjects').insert({ name, code }); if (error) throw error;
    } else return res.status(422).json({ error: 'Unknown academic record type.' });
    res.status(201).json({ message: 'Academic record created.' });
  } catch (error) { next(error); }
});
app.post('/api/academics/:type/:id/archive', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req); const type = String(req.params.type); const table = ({ session: 'academic_sessions', class: 'classes', section: 'sections', subject: 'subjects' })[type];
    if (!table) return res.status(422).json({ error: 'This academic record cannot be archived.' });
    const { error } = await supabaseAdmin.from(table).update({ archived_at: new Date().toISOString() }).eq('id', req.params.id); if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'archived', entity_type: type, entity_id: req.params.id }); res.json({ message: `${type[0].toUpperCase()}${type.slice(1)} archived. Historical records remain preserved.` });
  } catch (error) { next(error); }
});
app.post('/api/academics/teacher-assignments', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const { teacherId, sessionId, classId, sectionId, subjectId } = req.body;
    if (![teacherId, sessionId, classId, sectionId, subjectId].every(Boolean)) return res.status(422).json({ error: 'Teacher, session, class, section, and subject are required.' });
    const { error } = await supabaseAdmin.from('teacher_assignments').insert({ teacher_id: teacherId, session_id: sessionId, class_id: classId, section_id: sectionId, subject_id: subjectId });
    if (error) throw error;
    res.status(201).json({ message: 'Teacher assignment created.' });
  } catch (error) { next(error); }
});
app.post('/api/academics/enrollments', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const { studentId, sessionId, classId, sectionId, rollNo } = req.body;
    if (![studentId, sessionId, classId, sectionId, rollNo].every(Boolean)) return res.status(422).json({ error: 'Student, session, class, section, and roll number are required.' });
    const { error } = await supabaseAdmin.from('enrollments').insert({ student_id: studentId, session_id: sessionId, class_id: classId, section_id: sectionId, roll_no: String(rollNo), status: 'active' });
    if (error) throw error;
    res.status(201).json({ message: 'Student enrolled successfully.' });
  } catch (error) { next(error); }
});
app.get('/api/promotions', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [sessions, classes, sections, enrollments, students] = await Promise.all([
      supabaseAdmin.from('academic_sessions').select('id,name,starts_on,ends_on').order('starts_on', { ascending: false }), supabaseAdmin.from('classes').select('id,name').order('name'), supabaseAdmin.from('sections').select('id,class_id,name').order('name'), supabaseAdmin.from('enrollments').select('*').eq('status','active'), supabaseAdmin.from('students').select('id,admission_no,profiles(full_name)').order('admission_no')
    ]); for (const result of [sessions, classes, sections, enrollments, students]) if (result.error) throw result.error;
    res.json({ sessions: sessions.data ?? [], classes: classes.data ?? [], sections: sections.data ?? [], enrollments: enrollments.data ?? [], students: students.data ?? [] });
  } catch (error) { next(error); }
});
app.post('/api/promotions', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req); const { enrollmentId, targetSessionId, targetClassId, targetSectionId, rollNo, outcome } = req.body;
    if (!enrollmentId || !targetSessionId || !targetClassId || !targetSectionId || !String(rollNo ?? '').trim()) return res.status(422).json({ error: 'Select the student, target session, class, section and roll number.' });
    const source = await supabaseAdmin.from('enrollments').select('*').eq('id', enrollmentId).eq('status','active').single(); if (source.error) throw source.error;
    if (String(outcome ?? 'promoted') !== 'promoted') return res.status(422).json({ error: 'Only promotion is supported in this workflow.' });
    const target = await supabaseAdmin.from('enrollments').insert({ student_id: source.data.student_id, session_id: targetSessionId, class_id: targetClassId, section_id: targetSectionId, roll_no: String(rollNo).trim(), status: 'active' }).select().single(); if (target.error) throw target.error;
    const close = await supabaseAdmin.from('enrollments').update({ status: 'promoted', archived_at: new Date().toISOString() }).eq('id', enrollmentId); if (close.error) throw close.error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'promoted', entity_type: 'enrollment', entity_id: source.data.id, old_value: source.data, new_value: target.data }); res.status(201).json({ enrollment: target.data, message: 'Student promoted. The previous enrollment remains in history.' });
  } catch (error) { next(error); }
});
app.get('/api/timetable', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [rooms, sessions, classes, sections, subjects, teachers, entries] = await Promise.all([
      supabaseAdmin.from('rooms').select('*').order('name'),
      supabaseAdmin.from('academic_sessions').select('id, name').order('starts_on', { ascending: false }),
      supabaseAdmin.from('classes').select('id, name').order('name'),
      supabaseAdmin.from('sections').select('id, class_id, name').order('name'),
      supabaseAdmin.from('subjects').select('id, name, code').order('name'),
      supabaseAdmin.from('teachers').select('id, employee_no, profiles(full_name)').order('employee_no'),
      supabaseAdmin.from('timetables').select('*').order('weekday').order('starts_at')
    ]);
    for (const result of [rooms, sessions, classes, sections, subjects, teachers, entries]) if (result.error) throw result.error;
    res.json({ rooms: rooms.data, sessions: sessions.data, classes: classes.data, sections: sections.data, subjects: subjects.data, teachers: teachers.data, entries: entries.data });
  } catch (error) { next(error); }
});
app.post('/api/timetable/rooms', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const name = String(req.body.name ?? '').trim();
    if (!name) return res.status(422).json({ error: 'Room name is required.' });
    const { data, error } = await supabaseAdmin.from('rooms').insert({ name }).select().single();
    if (error) throw error;
    res.status(201).json({ room: data, message: 'Room created.' });
  } catch (error) { next(error); }
});
app.post('/api/timetable', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const { sessionId, weekday, startsAt, endsAt, classId, sectionId, subjectId, teacherId, roomId } = req.body;
    if (![sessionId, weekday, startsAt, endsAt, classId, sectionId, subjectId, teacherId, roomId].every((value) => value !== undefined && value !== '')) return res.status(422).json({ error: 'Every timetable field is required.' });
    const day = Number(weekday);
    if (!Number.isInteger(day) || day < 0 || day > 6 || String(endsAt) <= String(startsAt)) return res.status(422).json({ error: 'Choose a valid day and time range.' });
    const { data: assignment, error: assignmentError } = await supabaseAdmin.from('teacher_assignments').select('id').match({ teacher_id: teacherId, session_id: sessionId, class_id: classId, section_id: sectionId, subject_id: subjectId }).maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) return res.status(422).json({ error: 'Assign this faculty member to the selected subject, class, section and session first.' });
    const { data: existing, error: existingError } = await supabaseAdmin.from('timetables').select('id, starts_at, ends_at, teacher_id, room_id, class_id, section_id').eq('session_id', sessionId).eq('weekday', day);
    if (existingError) throw existingError;
    const overlaps = (existing ?? []).filter((entry) => entry.starts_at < endsAt && entry.ends_at > startsAt);
    const conflict = overlaps.find((entry) => entry.teacher_id === teacherId || entry.room_id === roomId || (entry.class_id === classId && entry.section_id === sectionId));
    if (conflict) return res.status(409).json({ error: 'This time conflicts with an existing faculty, room, or class-section timetable entry.' });
    const { data, error } = await supabaseAdmin.from('timetables').insert({ session_id: sessionId, weekday: day, starts_at: startsAt, ends_at: endsAt, class_id: classId, section_id: sectionId, subject_id: subjectId, teacher_id: teacherId, room_id: roomId }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'created', entity_type: 'timetable', entity_id: data.id, new_value: data });
    res.status(201).json({ entry: data, message: 'Timetable entry created.' });
  } catch (error) { next(error); }
});
app.get('/api/finance', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [sessions, classes, students, teachers, fees, invoices, lines, payments] = await Promise.all([
      supabaseAdmin.from('academic_sessions').select('id, name').order('starts_on', { ascending: false }),
      supabaseAdmin.from('classes').select('id, name').order('name'),
      supabaseAdmin.from('students').select('id, admission_no, profiles(full_name)').order('admission_no'),
      supabaseAdmin.from('teachers').select('id, employee_no, salary, profiles(full_name)').order('employee_no'),
      supabaseAdmin.from('fee_structures').select('*').order('name'),
      supabaseAdmin.from('student_invoices').select('*').order('due_on', { ascending: false }),
      supabaseAdmin.from('invoice_lines').select('*'),
      supabaseAdmin.from('payments').select('*').order('paid_on', { ascending: false })
    ]);
    for (const result of [sessions, classes, students, teachers, fees, invoices, lines, payments]) if (result.error) throw result.error;
    const totals = (invoices.data ?? []).map((invoice) => {
      const amount = (lines.data ?? []).filter((line) => line.invoice_id === invoice.id).reduce((sum, line) => sum + Number(line.amount), 0);
      const paid = (payments.data ?? []).filter((payment) => payment.invoice_id === invoice.id).reduce((sum, payment) => sum + Number(payment.amount), 0);
      return { ...invoice, amount, paid, outstanding: Math.max(0, amount - paid) };
    });
    res.json({ sessions: sessions.data, classes: classes.data, students: students.data, teachers: teachers.data, fees: fees.data, invoices: totals, payments: payments.data });
  } catch (error) { next(error); }
});
app.post('/api/finance/fee-structures', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const { sessionId, classId, name, amount } = req.body;
    const value = Number(amount);
    if (![sessionId, classId, String(name ?? '').trim()].every(Boolean) || !Number.isFinite(value) || value < 0) return res.status(422).json({ error: 'Session, class, fee name and a valid amount are required.' });
    const { data, error } = await supabaseAdmin.from('fee_structures').insert({ session_id: sessionId, class_id: classId, name: String(name).trim(), amount: value }).select().single();
    if (error) throw error;
    res.status(201).json({ fee: data, message: 'Fee structure created.' });
  } catch (error) { next(error); }
});
app.post('/api/finance/invoices', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const { studentId, sessionId, dueOn, description, amount, feeStructureId } = req.body;
    const value = Number(amount);
    if (![studentId, sessionId, dueOn, String(description ?? '').trim()].every(Boolean) || !Number.isFinite(value) || value <= 0) return res.status(422).json({ error: 'Student, session, due date, description and a positive amount are required.' });
    const { data: invoice, error: invoiceError } = await supabaseAdmin.from('student_invoices').insert({ student_id: studentId, session_id: sessionId, due_on: dueOn, status: 'open' }).select().single();
    if (invoiceError) throw invoiceError;
    const { error: lineError } = await supabaseAdmin.from('invoice_lines').insert({ invoice_id: invoice.id, fee_structure_id: feeStructureId || null, description: String(description).trim(), amount: value });
    if (lineError) throw lineError;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'created', entity_type: 'invoice', entity_id: invoice.id, new_value: { studentId, sessionId, dueOn, description, amount: value } });
    res.status(201).json({ invoice, message: 'Invoice issued.' });
  } catch (error) { next(error); }
});
app.post('/api/finance/payments', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const { invoiceId, amount, method, reference } = req.body;
    const value = Number(amount);
    if (!invoiceId || !Number.isFinite(value) || value <= 0 || !String(method ?? '').trim() || !String(reference ?? '').trim()) return res.status(422).json({ error: 'Invoice, positive amount, payment method and unique reference are required.' });
    const [lines, payments] = await Promise.all([supabaseAdmin.from('invoice_lines').select('amount').eq('invoice_id', invoiceId), supabaseAdmin.from('payments').select('amount').eq('invoice_id', invoiceId)]);
    if (lines.error) throw lines.error; if (payments.error) throw payments.error;
    const outstanding = (lines.data ?? []).reduce((sum, line) => sum + Number(line.amount), 0) - (payments.data ?? []).reduce((sum, payment) => sum + Number(payment.amount), 0);
    if (value > outstanding) return res.status(422).json({ error: `Payment cannot exceed outstanding balance of ₹${outstanding.toFixed(2)}.` });
    const { data, error } = await supabaseAdmin.from('payments').insert({ invoice_id: invoiceId, amount: value, method: String(method).trim(), reference: String(reference).trim() }).select().single();
    if (error) throw error;
    if (value === outstanding) { const { error: statusError } = await supabaseAdmin.from('student_invoices').update({ status: 'paid' }).eq('id', invoiceId); if (statusError) throw statusError; }
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'recorded', entity_type: 'payment', entity_id: data.id, new_value: data });
    res.status(201).json({ payment: data, message: 'Payment recorded.' });
  } catch (error) { next(error); }
});
app.put('/api/finance/teachers/:id/salary', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const salary = Number(req.body.salary);
    if (!Number.isFinite(salary) || salary < 0) return res.status(422).json({ error: 'Enter a valid monthly salary.' });
    const { error } = await supabaseAdmin.from('teachers').update({ salary }).eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'Faculty salary updated.' });
  } catch (error) { next(error); }
});
app.get('/api/attendance', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const role = await roleForUser(user.id);
    if (!role) return res.status(403).json({ error: 'A portal role is required.' });
    const [sessions, classes, sections, subjects, assignments] = await Promise.all([
      supabaseAdmin.from('academic_sessions').select('id, name').order('starts_on', { ascending: false }),
      supabaseAdmin.from('classes').select('id, name').order('name'),
      supabaseAdmin.from('sections').select('id, class_id, name').order('name'),
      supabaseAdmin.from('subjects').select('id, name, code').order('name'),
      supabaseAdmin.from('teacher_assignments').select('*')
    ]);
    for (const result of [sessions, classes, sections, subjects, assignments]) if (result.error) throw result.error;
    let visibleAssignments = assignments.data ?? [];
    if (role === 'teacher') visibleAssignments = visibleAssignments.filter((assignment) => assignment.teacher_id === user.id);
    const assignmentIds = new Set(visibleAssignments.map((assignment) => `${assignment.session_id}:${assignment.class_id}:${assignment.section_id}:${assignment.subject_id}`));
    let query = supabaseAdmin.from('attendance_sessions').select('*').order('held_on', { ascending: false }).limit(100);
    const { data: allEntries, error: entriesError } = await query;
    if (entriesError) throw entriesError;
    let entries = allEntries ?? [];
    if (role === 'teacher') entries = entries.filter((entry) => entry.teacher_id === user.id || assignmentIds.has(`${entry.session_id}:${entry.class_id}:${entry.section_id}:${entry.subject_id}`));
    if (role === 'student') entries = entries.filter((entry) => false);
    if (role === 'parent') entries = entries.filter((entry) => false);
    const [students, records, enrollments] = await Promise.all([
      role === 'admin' || role === 'teacher' ? supabaseAdmin.from('students').select('id, admission_no, profiles(full_name)').order('admission_no') : Promise.resolve({ data: [], error: null }),
      role === 'student' ? supabaseAdmin.from('attendance_records').select('session_id, student_id, status').eq('student_id', user.id) : role === 'parent' ? supabaseAdmin.from('student_guardians').select('student_id').eq('guardian_id', (await supabaseAdmin.from('guardians').select('id').eq('user_id', user.id).maybeSingle()).data?.id ?? '') : Promise.resolve({ data: [], error: null }),
      role === 'admin' || role === 'teacher' ? supabaseAdmin.from('enrollments').select('student_id, session_id, class_id, section_id, roll_no').eq('status', 'active') : Promise.resolve({ data: [], error: null })
    ]);
    if (students.error) throw students.error; if (records.error) throw records.error; if (enrollments.error) throw enrollments.error;
    if (role === 'student' || role === 'parent') {
      const ids = role === 'student' ? [user.id] : (records.data ?? []).map((row) => row.student_id);
      const { data: personalRecords, error: personalError } = await supabaseAdmin.from('attendance_records').select('session_id, student_id, status').in('student_id', ids);
      if (personalError) throw personalError;
      const sessionIds = new Set((personalRecords ?? []).map((record) => record.session_id));
      const { data: personalSessions, error: personalSessionsError } = sessionIds.size ? await supabaseAdmin.from('attendance_sessions').select('*').in('id', [...sessionIds]).order('held_on', { ascending: false }) : { data: [], error: null };
      if (personalSessionsError) throw personalSessionsError;
      return res.json({ role, sessions: sessions.data, classes: classes.data, sections: sections.data, subjects: subjects.data, assignments: visibleAssignments, students: [], entries: personalSessions ?? [], records: personalRecords ?? [] });
    }
    res.json({ role, sessions: sessions.data, classes: classes.data, sections: sections.data, subjects: subjects.data, assignments: visibleAssignments, students: students.data ?? [], enrollments: enrollments.data ?? [], entries, records: [] });
  } catch (error) { next(error); }
});
app.post('/api/attendance/sessions', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const role = await roleForUser(user.id);
    if (!['admin', 'teacher'].includes(role ?? '')) return res.status(403).json({ error: 'Only faculty or an administrator can record attendance.' });
    const { sessionId, classId, sectionId, subjectId, teacherId, heldOn, topic, records } = req.body;
    if (![sessionId, classId, sectionId, subjectId, teacherId, heldOn].every(Boolean) || !Array.isArray(records) || !records.length) return res.status(422).json({ error: 'Class, subject, teacher, date, and at least one student attendance record are required.' });
    if (role === 'teacher' && teacherId !== user.id) return res.status(403).json({ error: 'Faculty can only submit their own attendance sessions.' });
    const { data: assignment, error: assignmentError } = await supabaseAdmin.from('teacher_assignments').select('id').match({ teacher_id: teacherId, session_id: sessionId, class_id: classId, section_id: sectionId, subject_id: subjectId }).maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignment) return res.status(422).json({ error: 'This faculty member is not assigned to the selected session, class, section, and subject.' });
    const validStatuses = new Set(['present', 'absent', 'late', 'excused', 'no_class']);
    if (records.some((record) => !record.studentId || !validStatuses.has(record.status))) return res.status(422).json({ error: 'Each student needs a valid attendance status.' });
    const studentIds = records.map((record) => record.studentId);
    if (new Set(studentIds).size !== studentIds.length) return res.status(422).json({ error: 'A student may only be recorded once per attendance session.' });
    const { data: enrolled, error: enrollmentError } = await supabaseAdmin.from('enrollments').select('student_id').match({ session_id: sessionId, class_id: classId, section_id: sectionId, status: 'active' }).in('student_id', studentIds);
    if (enrollmentError) throw enrollmentError;
    if ((enrolled ?? []).length !== studentIds.length) return res.status(422).json({ error: 'Attendance can only be recorded for active students enrolled in this class section.' });
    const { data: created, error: createError } = await supabaseAdmin.from('attendance_sessions').insert({ session_id: sessionId, class_id: classId, section_id: sectionId, subject_id: subjectId, teacher_id: teacherId, held_on: heldOn, topic: String(topic ?? '').trim() || null }).select().single();
    if (createError) throw createError;
    const { error: recordsError } = await supabaseAdmin.from('attendance_records').insert(records.map((record) => ({ session_id: created.id, student_id: record.studentId, status: record.status })));
    if (recordsError) throw recordsError;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: user.id, action: 'created', entity_type: 'attendance_session', entity_id: created.id, new_value: { ...created, record_count: records.length } });
    res.status(201).json({ message: 'Attendance submitted successfully.' });
  } catch (error) { next(error); }
});
app.get('/api/notices', async (req, res, next) => {
  try {
    await requireUser(req);
    const { data, error } = await supabaseAdmin.from('notices').select('id, title, body, published_at, allow_replies, created_by').not('published_at', 'is', null).order('published_at', { ascending: false }).limit(100);
    if (error) throw error;
    res.json(data ?? []);
  } catch (error) { next(error); }
});
app.get('/api/notifications', async (req, res, next) => {
  try { const user = await requireUser(req); const { data, error } = await supabaseAdmin.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(100); if (error) throw error; res.json(data ?? []); } catch (error) { next(error); }
});
app.patch('/api/notifications/:id/read', async (req, res, next) => {
  try { const user = await requireUser(req); const { data, error } = await supabaseAdmin.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', req.params.id).eq('user_id', user.id).select().single(); if (error) throw error; res.json({ notification: data, message: 'Notification marked as read.' }); } catch (error) { next(error); }
});
app.post('/api/notices', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const title = String(req.body.title ?? '').trim();
    const body = String(req.body.body ?? '').trim();
    const allowReplies = Boolean(req.body.allowReplies);
    if (!title || !body) return res.status(422).json({ error: 'Notice title and message are required.' });
    const { data, error } = await supabaseAdmin.from('notices').insert({ title, body, allow_replies: allowReplies, published_at: new Date().toISOString(), created_by: actor.id }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'published', entity_type: 'notice', entity_id: data.id, new_value: { title, allowReplies } });
    res.status(201).json({ notice: data, message: 'Notice published.' });
  } catch (error) { next(error); }
});
app.get('/api/examinations', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const role = await roleForUser(user.id);
    const [sessions, classes, sections, subjects, exams, examSubjects, students, assignments, enrollments] = await Promise.all([
      supabaseAdmin.from('academic_sessions').select('id, name').order('starts_on', { ascending: false }),
      supabaseAdmin.from('classes').select('id, name').order('name'),
      supabaseAdmin.from('sections').select('id, class_id, name').order('name'),
      supabaseAdmin.from('subjects').select('id, name, code').order('name'),
      supabaseAdmin.from('examinations').select('*').order('name'),
      supabaseAdmin.from('exam_subjects').select('*'),
      supabaseAdmin.from('students').select('id, admission_no, profiles(full_name)').order('admission_no'),
      supabaseAdmin.from('teacher_assignments').select('*'),
      supabaseAdmin.from('enrollments').select('student_id, session_id, class_id, section_id, roll_no').eq('status', 'active')
    ]);
    for (const result of [sessions, classes, sections, subjects, exams, examSubjects, students, assignments, enrollments]) if (result.error) throw result.error;
    let visibleResults = [];
    if (role === 'student') {
      const response = await supabaseAdmin.from('results').select('*').eq('student_id', user.id); if (response.error) throw response.error; visibleResults = response.data ?? [];
    } else if (role === 'parent') {
      const guardian = await supabaseAdmin.from('guardians').select('id').eq('user_id', user.id).maybeSingle(); if (guardian.error) throw guardian.error;
      const linked = guardian.data ? await supabaseAdmin.from('student_guardians').select('student_id').eq('guardian_id', guardian.data.id) : { data: [], error: null }; if (linked.error) throw linked.error;
      const ids = (linked.data ?? []).map((item) => item.student_id); const response = ids.length ? await supabaseAdmin.from('results').select('*').in('student_id', ids) : { data: [], error: null }; if (response.error) throw response.error; visibleResults = response.data ?? [];
    } else {
      const response = await supabaseAdmin.from('results').select('*'); if (response.error) throw response.error; visibleResults = response.data ?? [];
    }
    let visibleExamSubjects = examSubjects.data ?? [];
    let visibleStudents = students.data ?? [];
    if (role === 'teacher') {
      const mine = (assignments.data ?? []).filter((assignment) => assignment.teacher_id === user.id);
      const allowed = new Set(mine.map((assignment) => `${assignment.class_id}:${assignment.section_id}:${assignment.subject_id}`));
      visibleExamSubjects = visibleExamSubjects.filter((paper) => allowed.has(`${paper.class_id}:${paper.section_id}:${paper.subject_id}`));
      const combinations = new Set(visibleExamSubjects.map((paper) => `${paper.class_id}:${paper.section_id}`));
      const studentIds = new Set((enrollments.data ?? []).filter((row) => combinations.has(`${row.class_id}:${row.section_id}`)).map((row) => row.student_id));
      visibleStudents = visibleStudents.filter((student) => studentIds.has(student.id));
    }
    res.json({ role, sessions: sessions.data, classes: classes.data, sections: sections.data, subjects: subjects.data, exams: exams.data, examSubjects: visibleExamSubjects, students: visibleStudents, enrollments: enrollments.data, results: visibleResults });
  } catch (error) { next(error); }
});
app.post('/api/examinations', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const sessionId = String(req.body.sessionId ?? ''); const name = String(req.body.name ?? '').trim();
    if (!sessionId || !name) return res.status(422).json({ error: 'Academic session and examination name are required.' });
    const { data, error } = await supabaseAdmin.from('examinations').insert({ session_id: sessionId, name }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'created', entity_type: 'examination', entity_id: data.id, new_value: data });
    res.status(201).json({ examination: data, message: 'Examination created.' });
  } catch (error) { next(error); }
});
app.post('/api/examinations/papers', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req);
    const { examId, classId, sectionId, subjectId, maximumMarks, passingMarks } = req.body;
    const maximum = Number(maximumMarks), passing = Number(passingMarks);
    if (![examId, classId, sectionId, subjectId].every(Boolean) || !Number.isFinite(maximum) || !Number.isFinite(passing) || maximum <= 0 || passing < 0 || passing > maximum) return res.status(422).json({ error: 'Valid exam, class, section, subject, maximum and passing marks are required.' });
    const { data, error } = await supabaseAdmin.from('exam_subjects').insert({ exam_id: examId, class_id: classId, section_id: sectionId, subject_id: subjectId, maximum_marks: maximum, passing_marks: passing }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: 'created', entity_type: 'exam_subject', entity_id: data.id, new_value: data });
    res.status(201).json({ paper: data, message: 'Exam paper created.' });
  } catch (error) { next(error); }
});
app.post('/api/examinations/results', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    if (!['admin', 'teacher'].includes(role ?? '')) return res.status(403).json({ error: 'Only faculty or an administrator can enter marks.' });
    const { examSubjectId, studentId, marks, grade, status } = req.body;
    const score = Number(marks);
    if (!examSubjectId || !studentId || !Number.isFinite(score) || score < 0) return res.status(422).json({ error: 'Exam paper, student and non-negative marks are required.' });
    const { data: paper, error: paperError } = await supabaseAdmin.from('exam_subjects').select('id, class_id, section_id, subject_id, maximum_marks, examinations(session_id)').eq('id', examSubjectId).single();
    if (paperError) throw paperError;
    if (score > Number(paper.maximum_marks)) return res.status(422).json({ error: `Marks cannot exceed the maximum of ${paper.maximum_marks}.` });
    if (role === 'teacher') { const assignment = await supabaseAdmin.from('teacher_assignments').select('id').match({ teacher_id: user.id, session_id: paper.examinations.session_id, class_id: paper.class_id, section_id: paper.section_id, subject_id: paper.subject_id }).maybeSingle(); if (assignment.error) throw assignment.error; if (!assignment.data) return res.status(403).json({ error: 'You are not assigned to this exam paper.' }); }
    const enrollment = await supabaseAdmin.from('enrollments').select('id').match({ student_id: studentId, session_id: paper.examinations.session_id, class_id: paper.class_id, section_id: paper.section_id, status: 'active' }).maybeSingle();
    if (enrollment.error) throw enrollment.error; if (!enrollment.data) return res.status(422).json({ error: 'Student is not actively enrolled for this exam paper.' });
    const resultStatus = ['draft', 'published'].includes(String(status)) ? String(status) : 'draft';
    const { data, error } = await supabaseAdmin.from('results').upsert({ exam_subject_id: examSubjectId, student_id: studentId, marks: score, grade: String(grade ?? '').trim() || null, status: resultStatus }, { onConflict: 'exam_subject_id,student_id' }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: user.id, action: 'upserted', entity_type: 'result', entity_id: data.id, new_value: data });
    res.json({ result: data, message: 'Result saved.' });
  } catch (error) { next(error); }
});
app.get('/api/leaves', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    let query = supabaseAdmin.from('leave_requests').select('*').order('starts_on', { ascending: false });
    if (role !== 'admin') query = query.eq('requester_id', user.id);
    const { data, error } = await query;
    if (error) throw error;
    res.json(data ?? []);
  } catch (error) { next(error); }
});
app.post('/api/leaves', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    const startsOn = String(req.body.startsOn ?? ''); const endsOn = String(req.body.endsOn ?? ''); const reason = String(req.body.reason ?? '').trim();
    if (!startsOn || !endsOn || !reason || endsOn < startsOn) return res.status(422).json({ error: 'Start date, end date and reason are required.' });
    const { data, error } = await supabaseAdmin.from('leave_requests').insert({ requester_id: user.id, starts_on: startsOn, ends_on: endsOn, reason, status: 'pending' }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: user.id, action: 'created', entity_type: 'leave_request', entity_id: data.id, new_value: data });
    res.status(201).json({ leave: data, message: 'Leave request submitted.' });
  } catch (error) { next(error); }
});
app.patch('/api/leaves/:id', async (req, res, next) => {
  try {
    const actor = await requireAdministrator(req); const status = String(req.body.status ?? '');
    if (!['approved', 'rejected', 'cancelled'].includes(status)) return res.status(422).json({ error: 'Choose approved, rejected, or cancelled.' });
    const { data, error } = await supabaseAdmin.from('leave_requests').update({ status }).eq('id', req.params.id).eq('status', 'pending').select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: actor.id, action: status, entity_type: 'leave_request', entity_id: data.id, new_value: { status } });
    res.json({ leave: data, message: `Leave request ${status}.` });
  } catch (error) { next(error); }
});
app.get('/api/audit-logs', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const { data, error } = await supabaseAdmin.from('audit_logs').select('id, action, entity_type, entity_id, old_value, new_value, created_at, profiles(full_name, email)').order('created_at', { ascending: false }).limit(250);
    if (error) throw error;
    res.json(data ?? []);
  } catch (error) { next(error); }
});
app.get('/api/reports/overview', async (req, res, next) => {
  try {
    await requireAdministrator(req);
    const [students, teachers, enrollments, attendance, present, invoices, lines, payments, exams, results] = await Promise.all([
      supabaseAdmin.from('students').select('*', { count: 'exact', head: true }), supabaseAdmin.from('teachers').select('*', { count: 'exact', head: true }), supabaseAdmin.from('enrollments').select('*', { count: 'exact', head: true }).eq('status', 'active'), supabaseAdmin.from('attendance_records').select('status'), supabaseAdmin.from('attendance_records').select('*', { count: 'exact', head: true }).in('status', ['present','late']), supabaseAdmin.from('student_invoices').select('id'), supabaseAdmin.from('invoice_lines').select('invoice_id,amount'), supabaseAdmin.from('payments').select('invoice_id,amount'), supabaseAdmin.from('examinations').select('*', { count: 'exact', head: true }), supabaseAdmin.from('results').select('marks,status')
    ]);
    for (const result of [students, teachers, enrollments, attendance, present, invoices, lines, payments, exams, results]) if (result.error) throw result.error;
    const invoiceIds = new Set((invoices.data ?? []).map((item) => item.id)); const billed = (lines.data ?? []).filter((line) => invoiceIds.has(line.invoice_id)).reduce((sum, line) => sum + Number(line.amount), 0); const collected = (payments.data ?? []).filter((payment) => invoiceIds.has(payment.invoice_id)).reduce((sum, payment) => sum + Number(payment.amount), 0); const published = (results.data ?? []).filter((item) => item.status === 'published'); const averageMark = published.length ? published.reduce((sum, item) => sum + Number(item.marks), 0) / published.length : null;
    res.json({ students: students.count ?? 0, teachers: teachers.count ?? 0, activeEnrollments: enrollments.count ?? 0, attendancePercent: attendance.data?.length ? Math.round((present.count ?? 0) * 100 / attendance.data.length) : null, billed, collected, outstanding: Math.max(0, billed - collected), examinations: exams.count ?? 0, publishedResults: published.length, averageMark });
  } catch (error) { next(error); }
});
app.get('/api/teacher/subjects', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    if (await roleForUser(user.id) !== 'teacher') return res.status(403).json({ error: 'Faculty access required.' });
    const [teacher, assignments, sessions, classes, sections, subjects] = await Promise.all([
      supabaseAdmin.from('teachers').select('employee_no, department, salary').eq('id', user.id).single(),
      supabaseAdmin.from('teacher_assignments').select('*').eq('teacher_id', user.id),
      supabaseAdmin.from('academic_sessions').select('id, name'), supabaseAdmin.from('classes').select('id, name'), supabaseAdmin.from('sections').select('id, name, class_id'), supabaseAdmin.from('subjects').select('id, name, code')
    ]);
    for (const result of [teacher, assignments, sessions, classes, sections, subjects]) if (result.error) throw result.error;
    res.json({ teacher: teacher.data, assignments: assignments.data ?? [], sessions: sessions.data ?? [], classes: classes.data ?? [], sections: sections.data ?? [], subjects: subjects.data ?? [] });
  } catch (error) { next(error); }
});
app.get('/api/teacher/students', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    if (await roleForUser(user.id) !== 'teacher') return res.status(403).json({ error: 'Faculty access required.' });
    const [assignments, enrollments, students, guardians, links, classes, sections] = await Promise.all([
      supabaseAdmin.from('teacher_assignments').select('session_id,class_id,section_id').eq('teacher_id', user.id),
      supabaseAdmin.from('enrollments').select('student_id,session_id,class_id,section_id,roll_no').eq('status', 'active'),
      supabaseAdmin.from('students').select('id,admission_no,profiles(full_name,avatar_path,status)'),
      supabaseAdmin.from('guardians').select('id,name,phone'),
      supabaseAdmin.from('student_guardians').select('student_id,guardian_id,is_primary'),
      supabaseAdmin.from('classes').select('id,name'), supabaseAdmin.from('sections').select('id,name')
    ]);
    for (const result of [assignments, enrollments, students, guardians, links, classes, sections]) if (result.error) throw result.error;
    const allowed = new Set((assignments.data ?? []).map((row) => `${row.session_id}:${row.class_id}:${row.section_id}`));
    const roster = await Promise.all((enrollments.data ?? []).filter((row) => allowed.has(`${row.session_id}:${row.class_id}:${row.section_id}`)).map(async (enrollment) => {
      const student = (students.data ?? []).find((item) => item.id === enrollment.student_id);
      const guardianLink = (links.data ?? []).find((item) => item.student_id === enrollment.student_id && item.is_primary) ?? (links.data ?? []).find((item) => item.student_id === enrollment.student_id);
      const guardian = guardianLink ? (guardians.data ?? []).find((item) => item.id === guardianLink.guardian_id) : null;
      let avatarUrl = null;
      if (student?.profiles?.avatar_path) { const signed = await supabaseAdmin.storage.from('profile-images').createSignedUrl(student.profiles.avatar_path, 3600); if (signed.error) throw signed.error; avatarUrl = signed.data.signedUrl; }
      return { id: enrollment.student_id, name: student?.profiles?.full_name ?? 'Student', avatarUrl, admissionNo: student?.admission_no ?? '—', rollNo: enrollment.roll_no, className: (classes.data ?? []).find((item) => item.id === enrollment.class_id)?.name ?? '—', sectionName: (sections.data ?? []).find((item) => item.id === enrollment.section_id)?.name ?? '—', parentName: guardian?.name ?? 'Not linked', parentPhone: guardian?.phone ?? 'Not set' };
    }));
    res.json(roster.sort((a, b) => a.className.localeCompare(b.className) || a.sectionName.localeCompare(b.sectionName) || a.rollNo.localeCompare(b.rollNo)));
  } catch (error) { next(error); }
});
app.get('/api/student/fees', async (req, res, next) => {
  try {
    const user = await requireUser(req);
    if (await roleForUser(user.id) !== 'student') return res.status(403).json({ error: 'Student access required.' });
    const [invoices, lines, payments, sessions] = await Promise.all([
      supabaseAdmin.from('student_invoices').select('*').eq('student_id', user.id).order('due_on', { ascending: false }),
      supabaseAdmin.from('invoice_lines').select('*'), supabaseAdmin.from('payments').select('*'), supabaseAdmin.from('academic_sessions').select('id, name')
    ]);
    for (const result of [invoices, lines, payments, sessions]) if (result.error) throw result.error;
    const rows = (invoices.data ?? []).map((invoice) => { const amount=(lines.data??[]).filter(line=>line.invoice_id===invoice.id).reduce((sum,line)=>sum+Number(line.amount),0);const paid=(payments.data??[]).filter(payment=>payment.invoice_id===invoice.id).reduce((sum,payment)=>sum+Number(payment.amount),0);return {...invoice,amount,paid,outstanding:Math.max(0,amount-paid),lines:(lines.data??[]).filter(line=>line.invoice_id===invoice.id)}; });
    res.json({ invoices: rows, sessions: sessions.data ?? [], totalOutstanding: rows.reduce((sum,row)=>sum+row.outstanding,0), totalPaid: rows.reduce((sum,row)=>sum+row.paid,0) });
  } catch (error) { next(error); }
});
app.get('/api/quizzes', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    const [quizzes, assignments, questions, options] = await Promise.all([supabaseAdmin.from('quizzes').select('*').order('opens_at', { ascending: false }), supabaseAdmin.from('teacher_assignments').select('*'), supabaseAdmin.from('quiz_questions').select('*').order('position'), supabaseAdmin.from('quiz_options').select('*')]);
    for (const result of [quizzes, assignments, questions, options]) if (result.error) throw result.error;
    let visible = quizzes.data ?? [];
    if (role === 'teacher') visible = visible.filter((quiz) => (assignments.data ?? []).some((assignment) => assignment.id === quiz.assignment_id && assignment.teacher_id === user.id));
    if (role === 'student') { const enrollment = await supabaseAdmin.from('enrollments').select('session_id,class_id,section_id').eq('student_id', user.id).eq('status', 'active'); if (enrollment.error) throw enrollment.error; const allowed = new Set((enrollment.data ?? []).map((row) => `${row.session_id}:${row.class_id}:${row.section_id}`)); visible = visible.filter((quiz) => { const assignment = (assignments.data ?? []).find((item) => item.id === quiz.assignment_id); return assignment && allowed.has(`${assignment.session_id}:${assignment.class_id}:${assignment.section_id}`); }); }
    if (role === 'parent') visible = [];
    const attempts = role === 'student' ? await supabaseAdmin.from('quiz_attempts').select('*').eq('student_id', user.id) : role === 'teacher' || role === 'admin' ? await supabaseAdmin.from('quiz_attempts').select('*') : { data: [], error: null }; if (attempts.error) throw attempts.error;
    const answers = role === 'student' && (attempts.data ?? []).length ? await supabaseAdmin.from('quiz_answers').select('attempt_id,question_id,option_id').in('attempt_id', (attempts.data ?? []).map((attempt) => attempt.id)) : { data: [], error: null }; if (answers.error) throw answers.error;
    const attemptStudents = role === 'teacher' || role === 'admin' ? await supabaseAdmin.from('students').select('id,admission_no,profiles(full_name)').in('id', (attempts.data ?? []).map((attempt) => attempt.student_id)) : { data: [], error: null }; if (attemptStudents.error) throw attemptStudents.error;
    res.json({ role, quizzes: visible.map((quiz) => { const attempt = (attempts.data ?? []).find((item) => item.quiz_id === quiz.id); return { ...quiz, questions: (questions.data ?? []).filter((question) => question.quiz_id === quiz.id).map((question) => ({ ...question, selectedOptionId: attempt ? (answers.data ?? []).find((answer) => answer.attempt_id === attempt.id && answer.question_id === question.id)?.option_id ?? null : null, options: (options.data ?? []).filter((option) => option.question_id === question.id).map((option) => role === 'student' && !attempt ? { id: option.id, question_id: option.question_id, option_text: option.option_text } : option) })), attempt, attempts: (attempts.data ?? []).filter((item) => item.quiz_id === quiz.id).map((item) => ({ ...item, student: (attemptStudents.data ?? []).find((student) => student.id === item.student_id) })) }; }), assignments: role === 'teacher' || role === 'admin' ? assignments.data ?? [] : [] });
  } catch (error) { next(error); }
});
app.get('/api/syllabi', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id); const assignments = await supabaseAdmin.from('teacher_assignments').select('*'); if (assignments.error) throw assignments.error;
    let allowed = assignments.data ?? [];
    if (role === 'teacher') allowed = allowed.filter((assignment) => assignment.teacher_id === user.id);
    if (role === 'student') { const enrollments = await supabaseAdmin.from('enrollments').select('session_id,class_id,section_id').eq('student_id', user.id).eq('status','active'); if (enrollments.error) throw enrollments.error; const keys = new Set((enrollments.data ?? []).map((row) => `${row.session_id}:${row.class_id}:${row.section_id}`)); allowed = allowed.filter((assignment) => keys.has(`${assignment.session_id}:${assignment.class_id}:${assignment.section_id}`)); }
    if (role === 'parent') allowed = [];
    const syllabi = await supabaseAdmin.from('syllabi').select('*').in('teacher_assignment_id', allowed.map((assignment) => assignment.id)); if (syllabi.error) throw syllabi.error;
    res.json({ role, assignments: allowed, syllabi: syllabi.data ?? [] });
  } catch (error) { next(error); }
});
app.put('/api/syllabi/:assignmentId', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id); if (!['teacher','admin'].includes(role ?? '')) return res.status(403).json({ error: 'Only faculty or an administrator can publish a syllabus.' }); const outline = String(req.body.outline ?? '').trim(); if (outline.length < 10 || outline.length > 20000) return res.status(422).json({ error: 'Syllabus content must be between 10 and 20,000 characters.' });
    const assignment = await supabaseAdmin.from('teacher_assignments').select('teacher_id').eq('id', req.params.assignmentId).single(); if (assignment.error) throw assignment.error; if (role === 'teacher' && assignment.data.teacher_id !== user.id) return res.status(403).json({ error: 'Faculty can only update their own class syllabus.' }); const saved = await supabaseAdmin.from('syllabi').upsert({ teacher_assignment_id: req.params.assignmentId, outline, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: 'teacher_assignment_id' }).select().single(); if (saved.error) throw saved.error; await supabaseAdmin.from('audit_logs').insert({ actor_id:user.id, action:'published', entity_type:'syllabus', entity_id:saved.data.id }); res.json({ syllabus:saved.data, message:'Syllabus published.' });
  } catch (error) { next(error); }
});
app.post('/api/quizzes', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id); if (!['admin', 'teacher'].includes(role ?? '')) return res.status(403).json({ error: 'Only faculty or an administrator can publish quizzes.' });
    const { assignmentId, topic, opensAt, closesAt, questions } = req.body; if (!assignmentId || !String(topic ?? '').trim() || !opensAt || !closesAt || new Date(closesAt) <= new Date(opensAt) || !Array.isArray(questions) || !questions.length) return res.status(422).json({ error: 'Assignment, topic, opening and closing times, and at least one question are required.' });
    const teaching = await supabaseAdmin.from('teacher_assignments').select('teacher_id').eq('id', assignmentId).single(); if (teaching.error) throw teaching.error; if (role === 'teacher' && teaching.data.teacher_id !== user.id) return res.status(403).json({ error: 'Faculty can only publish quizzes for their own assignments.' });
    if (questions.some((question) => !String(question.question ?? '').trim() || !Array.isArray(question.options) || question.options.length < 2 || !Number.isInteger(question.correctIndex) || question.correctIndex < 0 || question.correctIndex >= question.options.length)) return res.status(422).json({ error: 'Each question needs text, at least two options, and one correct option.' });
    const total = questions.reduce((sum, question) => sum + (Number(question.marks) > 0 ? Number(question.marks) : 1), 0); const created = await supabaseAdmin.from('quizzes').insert({ assignment_id: assignmentId, topic: String(topic).trim(), opens_at: opensAt, closes_at: closesAt, total_marks: total }).select().single(); if (created.error) throw created.error;
    for (let index = 0; index < questions.length; index += 1) { const question = questions[index]; const saved = await supabaseAdmin.from('quiz_questions').insert({ quiz_id: created.data.id, question: String(question.question).trim(), marks: Number(question.marks) > 0 ? Number(question.marks) : 1, position: index + 1 }).select().single(); if (saved.error) throw saved.error; const optionsResult = await supabaseAdmin.from('quiz_options').insert(question.options.map((option, optionIndex) => ({ question_id: saved.data.id, option_text: String(option).trim(), is_correct: optionIndex === question.correctIndex }))); if (optionsResult.error) throw optionsResult.error; }
    await supabaseAdmin.from('audit_logs').insert({ actor_id: user.id, action: 'published', entity_type: 'quiz', entity_id: created.data.id, new_value: { topic: created.data.topic, total_marks: total } }); res.status(201).json({ quiz: created.data, message: 'Quiz published for students.' });
  } catch (error) { next(error); }
});
app.post('/api/quizzes/:id/submit', async (req, res, next) => {
  try {
    const user = await requireUser(req); if (await roleForUser(user.id) !== 'student') return res.status(403).json({ error: 'Only students can submit quizzes.' });
    const quiz = await supabaseAdmin.from('quizzes').select('*').eq('id', req.params.id).single(); if (quiz.error) throw quiz.error;
    if (new Date(quiz.data.opens_at) > new Date() || new Date(quiz.data.closes_at) < new Date()) return res.status(422).json({ error: 'This quiz is not currently open.' });
    const assignment = await supabaseAdmin.from('teacher_assignments').select('session_id,class_id,section_id').eq('id', quiz.data.assignment_id).single(); if (assignment.error) throw assignment.error;
    const enrolled = await supabaseAdmin.from('enrollments').select('id').match({ student_id: user.id, session_id: assignment.data.session_id, class_id: assignment.data.class_id, section_id: assignment.data.section_id, status: 'active' }).maybeSingle(); if (enrolled.error) throw enrolled.error; if (!enrolled.data) return res.status(403).json({ error: 'This quiz is not assigned to your class.' });
    const existing = await supabaseAdmin.from('quiz_attempts').select('id').match({ quiz_id: quiz.data.id, student_id: user.id }).maybeSingle(); if (existing.error) throw existing.error; if (existing.data) return res.status(409).json({ error: 'You have already submitted this quiz.' });
    const questions = await supabaseAdmin.from('quiz_questions').select('id,marks').eq('quiz_id', quiz.data.id); if (questions.error) throw questions.error; const questionIds = (questions.data ?? []).map((question) => question.id);
    const options = questionIds.length ? await supabaseAdmin.from('quiz_options').select('id,question_id,is_correct').in('question_id', questionIds) : { data: [], error: null }; if (options.error) throw options.error;
    const answers = Array.isArray(req.body.answers) ? req.body.answers : []; const answerByQuestion = new Map(answers.map((answer) => [String(answer.questionId), String(answer.optionId)])); let score = 0;
    for (const question of questions.data ?? []) { const selected = answerByQuestion.get(question.id); if (selected && (options.data ?? []).some((option) => option.id === selected && option.question_id === question.id && option.is_correct)) score += Number(question.marks); }
    const saved = await supabaseAdmin.from('quiz_attempts').insert({ quiz_id: quiz.data.id, student_id: user.id, submitted_at: new Date().toISOString(), score }).select().single(); if (saved.error) throw saved.error;
    const answerRows = (questions.data ?? []).map((question) => ({ question_id: question.id, option_id: answerByQuestion.get(question.id) ?? null }));
    const savedAnswers = await supabaseAdmin.from('quiz_answers').insert(answerRows.map((answer) => ({ attempt_id: saved.data.id, ...answer }))); if (savedAnswers.error) throw savedAnswers.error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: user.id, action: 'submitted', entity_type: 'quiz_attempt', entity_id: saved.data.id, new_value: { quiz_id: quiz.data.id, score } }); res.json({ attempt: saved.data, score, total: quiz.data.total_marks, message: 'Quiz submitted successfully.' });
  } catch (error) { next(error); }
});
app.get('/api/assignments', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    const { data: allAssignments, error: assignmentError } = await supabaseAdmin.from('assignments').select('*').order('due_at', { ascending: true });
    if (assignmentError) throw assignmentError;
    const { data: teacherAssignments, error: teacherAssignmentError } = await supabaseAdmin.from('teacher_assignments').select('*');
    if (teacherAssignmentError) throw teacherAssignmentError;
    let assignments = allAssignments ?? [];
    let submissions = [];
    if (role === 'teacher') assignments = assignments.filter((item) => teacherAssignments.some((assignment) => assignment.id === item.teacher_assignment_id && assignment.teacher_id === user.id));
    if (role === 'student') {
      const { data: enrollments, error: enrollmentError } = await supabaseAdmin.from('enrollments').select('session_id, class_id, section_id').eq('student_id', user.id).eq('status', 'active');
      if (enrollmentError) throw enrollmentError;
      const allowed = new Set((enrollments ?? []).map((row) => `${row.session_id}:${row.class_id}:${row.section_id}`));
      assignments = assignments.filter((item) => { const assignment = teacherAssignments.find((value) => value.id === item.teacher_assignment_id); return assignment && allowed.has(`${assignment.session_id}:${assignment.class_id}:${assignment.section_id}`); });
      const results = await supabaseAdmin.from('assignment_submissions').select('*').eq('student_id', user.id); if (results.error) throw results.error; submissions = results.data ?? [];
    }
    if (role === 'parent') assignments = [];
    res.json({ role, assignments, teacherAssignments: role === 'teacher' || role === 'admin' ? teacherAssignments : [], submissions });
  } catch (error) { next(error); }
});
app.post('/api/assignments', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    if (!['admin', 'teacher'].includes(role ?? '')) return res.status(403).json({ error: 'Only faculty or an administrator can create assignments.' });
    const teacherAssignmentId = String(req.body.teacherAssignmentId ?? ''); const title = String(req.body.title ?? '').trim(); const instructions = String(req.body.instructions ?? '').trim(); const dueAt = String(req.body.dueAt ?? '');
    if (!teacherAssignmentId || !title || !dueAt) return res.status(422).json({ error: 'Teaching assignment, title and deadline are required.' });
    const { data: teachingAssignment, error: teachingError } = await supabaseAdmin.from('teacher_assignments').select('teacher_id').eq('id', teacherAssignmentId).single();
    if (teachingError) throw teachingError;
    if (role === 'teacher' && teachingAssignment.teacher_id !== user.id) return res.status(403).json({ error: 'Faculty can only create work for their own teaching assignment.' });
    const { data, error } = await supabaseAdmin.from('assignments').insert({ teacher_assignment_id: teacherAssignmentId, title, instructions: instructions || null, due_at: dueAt, published_at: new Date().toISOString() }).select().single();
    if (error) throw error;
    await supabaseAdmin.from('audit_logs').insert({ actor_id: user.id, action: 'published', entity_type: 'assignment', entity_id: data.id, new_value: data });
    res.status(201).json({ assignment: data, message: 'Assignment published.' });
  } catch (error) { next(error); }
});
app.post('/api/assignments/:id/submit', async (req, res, next) => {
  try {
    const user = await requireUser(req); const role = await roleForUser(user.id);
    if (role !== 'student') return res.status(403).json({ error: 'Only students can submit assignments.' });
    const { data: assignment, error: assignmentError } = await supabaseAdmin.from('assignments').select('id, due_at').eq('id', req.params.id).single();
    if (assignmentError) throw assignmentError;
    if (assignment.due_at && new Date(assignment.due_at) < new Date()) return res.status(422).json({ error: 'This assignment deadline has passed.' });
    const { data, error } = await supabaseAdmin.from('assignment_submissions').upsert({ assignment_id: assignment.id, student_id: user.id, submitted_at: new Date().toISOString() }, { onConflict: 'assignment_id,student_id' }).select().single();
    if (error) throw error;
    res.json({ submission: data, message: 'Assignment marked as submitted.' });
  } catch (error) { next(error); }
});
app.use((err,_req,res,_next) => { console.error(err); res.status(err.status || 500).json({ error:err.message || 'Unexpected error' }); });
app.listen(process.env.PORT || 4000, () => console.log('ERP API listening'));
