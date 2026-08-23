// Production: verify the bearer token with Supabase Auth and load effective role/permissions.
export function auth(req,res,next) {
  const demoRole = req.header('x-demo-role');
  if (!demoRole && !req.header('authorization')) return res.status(401).json({ error:'Authentication required' });
  req.user = { id:'demo-user', role:demoRole || 'student', permissions: demoRole === 'teacher' ? ['MARK_ATTENDANCE'] : demoRole === 'admin' ? ['*'] : [] };
  next();
}
