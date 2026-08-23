import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env') });

const emailArg = process.argv.find((value) => value.startsWith('--email='));
const email = emailArg?.slice('--email='.length)?.trim().toLowerCase();
if (!email) throw new Error('Use: npm run promote-admin -- --email=admin@example.com');
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in the root .env file.');

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const { data: users, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (usersError) throw usersError;
const user = users.users.find((entry) => entry.email?.toLowerCase() === email);
if (!user) throw new Error(`No Supabase Auth account exists for ${email}. Create it from the website first.`);

const { data: adminRole, error: roleError } = await admin.from('roles').select('id').eq('code', 'admin').single();
if (roleError || !adminRole) throw roleError ?? new Error('Admin role missing. Run database/bootstrap.sql first.');

const fullName = user.user_metadata?.full_name || email.split('@')[0];
const { error: profileError } = await admin.from('profiles').upsert({ id: user.id, full_name: fullName, email }, { onConflict: 'id' });
if (profileError) throw profileError;
const { error: adminError } = await admin.from('admins').upsert({ id: user.id, employee_no: `ADMIN-${user.id.slice(0, 8).toUpperCase()}` }, { onConflict: 'id' });
if (adminError) throw adminError;
const { error: assignmentError } = await admin.from('user_roles').upsert({ user_id: user.id, role_id: adminRole.id }, { onConflict: 'user_id,role_id' });
if (assignmentError) throw assignmentError;

console.log(`Administrator access is active for ${email}.`);
