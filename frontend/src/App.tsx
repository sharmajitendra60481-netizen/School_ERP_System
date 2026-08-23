import { FormEvent, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import "./admin.css";
import "./themes.css";
import "./academics.css";
import "./timetable.css";
import "./finance.css";
import "./attendance.css";
import "./notices.css";
import "./examinations.css";
import "./leaves.css";
import "./assignments.css";
import "./role-records.css";

type Role = "admin" | "teacher" | "parent" | "student";
declare global { interface Window { hcaptcha?: { render:(element:HTMLElement, options:{sitekey:string;callback:(token:string)=>void;"expired-callback":()=>void})=>void; reset:()=>void }; } }
type Profile = {
  full_name: string;
  email: string;
  phone: string | null;
  avatarUrl?: string | null;
  role: Role | null;
};
const menu: Record<Role, string[]> = {
  admin: [
    "Dashboard",
    "Profile",
    "People",
    "Academics",
    "Promotions",
    "Timetable",
    "Finance",
    "Attendance",
    "Leaves",
    "Examinations",
    "Notices",
    "Notifications",
    "Reports",
    "Audit logs",
    "Settings",
  ],
  teacher: [
    "Dashboard",
    "Profile",
    "My subjects",
    "My students",
    "Syllabus",
    "Attendance",
    "Results & quiz",
    "Assignments",
    "Leaves",
    "Notices",
    "Notifications",
  ],
  parent: [
    "Dashboard",
    "Profile",
    "My children",
    "Attendance",
    "Results",
    "Schedule",
    "Fees",
    "Assignments",
    "Leaves",
    "Notices",
    "Notifications",
  ],
  student: [
    "Dashboard",
    "Profile",
    "Schedule",
    "Attendance",
    "Results",
    "Quiz",
    "Syllabus",
    "Assignments",
    "Fees",
    "Notices",
    "Notifications",
    "Leave application",
  ],
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [active, setActive] = useState("Dashboard");
  const [loading, setLoading] = useState(true);
  const [profileChecked, setProfileChecked] = useState(false);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, next) => setSession(next),
    );
    return () => subscription.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session || !supabase) {
      setProfile(null);
      setNeedsInitialSetup(false);
      setProfileChecked(true);
      return;
    }
    (async () => {
      setProfileChecked(false);
      try {
        const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
        const [profileResponse, roleResponse] = await Promise.all([
          fetch(`${api}/profile`, { headers: { Authorization: `Bearer ${session.access_token}` } }),
          fetch(`${api}/auth/role`, { headers: { Authorization: `Bearer ${session.access_token}` } }),
        ]);
        const roleBody = roleResponse.ok ? (await roleResponse.json()) as { role: Role | null } : { role: null };
        const data = profileResponse.ok ? (await profileResponse.json()) as Omit<Profile, "role"> : null;
        const fallback = !data ? await supabase.from("profiles").select("full_name, email, phone").eq("id", session.user.id).maybeSingle() : { data: null };
        const userProfile = data ?? fallback.data;
        if (userProfile || roleBody.role) {
          setProfile({
            full_name: userProfile?.full_name || String(session.user.user_metadata?.full_name || session.user.email || "School member"),
            email: userProfile?.email || session.user.email || "",
            phone: userProfile?.phone ?? null,
            avatarUrl: data?.avatarUrl ?? null,
            role: roleBody.role,
          });
          setNeedsInitialSetup(false);
        } else {
          setProfile(null);
          setNeedsInitialSetup(true);
        }
      } catch {
        setProfile({ full_name: String(session.user.user_metadata?.full_name || session.user.email || "School member"), email: session.user.email || "", phone: null, role: null });
        setNeedsInitialSetup(false);
      } finally {
        setProfileChecked(true);
      }
    })();
  }, [session]);

  if (loading) return <Loading />;
  if (!isSupabaseConfigured) return <Configuration />;
  if (!session) return <SignIn onSession={setSession} />;
  if (!profileChecked) return <Loading />;
  if (needsInitialSetup) return <InitialAdmin onDone={() => window.location.reload()} />;
  if (!profile) return <AccessPending />;
  if (!profile.role) return <AccessPending />;
  return (
    <Portal
      profile={profile}
      active={active}
      setActive={setActive}
      onSignOut={() => supabase?.auth.signOut()}
    />
  );
}

function Configuration() {
  return (
    <AuthShell title="Connect your school workspace">
      <p>
        Add the Supabase project URL and publishable key to your local{" "}
        <code>.env</code>, then restart the app. No secret key belongs in this
        browser.
      </p>
    </AuthShell>
  );
}
function Loading() {
  return (
    <AuthShell title="Opening your workspace">
      <p>Checking your secure session…</p>
    </AuthShell>
  );
}
function AuthShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="mark">◈</div>
        <p className="eyebrow">SCHOOL ERP</p>
        <h1>{title}</h1>
        {children}
      </section>
    </div>
  );
}

function Captcha({ onToken }: { onToken: (token: string) => void }) {
  const siteKey = import.meta.env.VITE_HCAPTCHA_SITE_KEY as string | undefined;
  useEffect(() => {
    if (!siteKey) return;
    const id = "hcaptcha-script";
    const render = () => { const element = document.getElementById("hcaptcha-box"); if (element && window.hcaptcha && !element.hasChildNodes()) window.hcaptcha.render(element, { sitekey: siteKey, callback: onToken, "expired-callback": () => onToken("") }); };
    const script = document.getElementById(id) as HTMLScriptElement | null;
    if (script) { script.addEventListener("load", render); render(); return () => script.removeEventListener("load", render); }
    const next = document.createElement("script"); next.id = id; next.src = "https://js.hcaptcha.com/1/api.js?render=explicit"; next.async = true; next.onload = render; document.head.appendChild(next);
  }, [onToken, siteKey]);
  if (!siteKey) return <p className="captcha-note">CAPTCHA activates after `VITE_HCAPTCHA_SITE_KEY` is configured.</p>;
  return <div id="hcaptcha-box" className="captcha-box" />;
}

function SignIn({
  onSession,
}: {
  onSession: (session: Session | null) => void;
}) {
  const [mode, setMode] = useState<"login" | "create">("login");
  const [loginMethod, setLoginMethod] = useState<"password" | "otp">("password");
  const [otpSent, setOtpSent] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [message, setMessage] = useState("");
  const captchaEnabled = Boolean(import.meta.env.VITE_HCAPTCHA_SITE_KEY);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (captchaEnabled && !captchaToken) { setMessage("Complete the security check before continuing."); return; }
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email"));
    const password = String(fd.get("password"));
    try {
      const result = mode === "login" && loginMethod === "otp"
        ? otpSent
          ? await supabase!.auth.verifyOtp({ email, token: password, type: "email" })
          : await supabase!.auth.signInWithOtp({ email, options: { shouldCreateUser: false, ...(captchaToken ? { captchaToken } : {}) } })
        : mode === "login"
          ? await supabase!.auth.signInWithPassword({ email, password, options: captchaToken ? { captchaToken } : undefined })
          : await supabase!.auth.signUp({ email, password, options: captchaToken ? { captchaToken } : undefined });
      if (result.error) setMessage(result.error.message);
      else if (result.data.session) onSession(result.data.session);
      else if (mode === "login" && loginMethod === "otp") { setOtpSent(true); setMessage("A secure sign-in code was sent to your email. Enter it below."); }
      else setMessage("Check your email to confirm the account, then sign in.");
    } catch {
      setMessage("Unable to contact the sign-in service. Check your internet connection, then refresh and try again.");
    }
  }
  return (
    <AuthShell
      title={mode === "login" ? "Sign in" : "Create the initial admin"}
    >
      <div className="auth-switch">
        <button
          className={mode === "login" ? "selected" : ""}
          onClick={() => {
            setMode("login");
            setMessage("");
          }}
        >
          Sign in
        </button>
        <button
          className={mode === "create" ? "selected" : ""}
          onClick={() => {
            setMode("create");
            setMessage("");
          }}
        >
          Create initial admin
        </button>
      </div>
      <p className="intro">
        {mode === "login"
          ? "Use an account created by your school administrator."
          : "This works only once. The first confirmed account becomes the administrator."}
      </p>
      {mode === "login" && <div className="login-method"><button type="button" className={loginMethod === "password" ? "selected" : ""} onClick={() => { setLoginMethod("password"); setOtpSent(false); setMessage(""); }}>Password</button><button type="button" className={loginMethod === "otp" ? "selected" : ""} onClick={() => { setLoginMethod("otp"); setOtpSent(false); setMessage(""); }}>Email verification code</button></div>}
      <form onSubmit={submit}>
        <label>
          Email
          <input
            required
            name="email"
            type="email"
            placeholder="admin@school.com"
          />
        </label>
        <label>
          {mode === "login" && loginMethod === "otp" ? (otpSent ? "Verification code" : "Email verification") : "Password"}
          <input
            required={mode !== "login" || loginMethod !== "otp" || otpSent}
            name="password"
            type={mode === "login" && loginMethod === "otp" ? "text" : "password"}
            minLength={mode === "login" && loginMethod === "otp" ? undefined : 8}
            disabled={mode === "login" && loginMethod === "otp" && !otpSent}
            placeholder={mode === "login" && loginMethod === "otp" ? (otpSent ? "Enter the code from your email" : "Code will be sent after you continue") : "At least 8 characters"}
          />
        </label>
        <button className="primary" disabled={captchaEnabled && !captchaToken}>
          {mode === "login" ? loginMethod === "otp" ? (otpSent ? "Verify and sign in" : "Send verification code") : "Sign in securely" : "Create admin account"}
        </button>
      </form>
      <Captcha onToken={setCaptchaToken} />
      {mode === "login" && <button type="button" className="link auth-link" onClick={async () => { const email = window.prompt("Enter your account email to receive a password-reset link."); if (!email) return; const result = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin }); setMessage(result.error?.message ?? "If this email has an account, a password-reset link has been sent."); setRecovery(true); }}>{recovery ? "Reset link requested" : "Forgot password?"}</button>}
      {message && <p className="form-message">{message}</p>}
    </AuthShell>
  );
}

function InitialAdmin({ onDone }: { onDone: () => void }) {
  const [message, setMessage] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const { error } = await supabase!.rpc("bootstrap_first_admin", {
      p_full_name: String(fd.get("name")),
      p_phone: String(fd.get("phone") || ""),
    });
    if (error) setMessage(error.message);
    else onDone();
  }
  return (
    <AuthShell title="Finish administrator setup">
      <p className="intro">
        You are already signed in. If this is your account, activate it as the
        first administrator. Otherwise, sign out and use a different account.
      </p>
      <form onSubmit={submit}>
        <label>
          Your full name
          <input required name="name" autoComplete="name" />
        </label>
        <label>
          Mobile number <small>(optional)</small>
          <input name="phone" type="tel" />
        </label>
        <button className="primary">Activate administrator account</button>
      </form>
      {message && <p className="form-message">{message}</p>}
      <button className="link" onClick={() => supabase?.auth.signOut()}>
        Sign out and go to Sign in
      </button>
    </AuthShell>
  );
}
function AccessPending() {
  return (
    <AuthShell title="Account awaiting access">
      <p>
        Your account exists but has not been assigned a portal role. Ask the
        administrator to create or activate your school profile.
      </p>
      <button className="link" onClick={() => supabase?.auth.signOut()}>
        Sign out
      </button>
    </AuthShell>
  );
}

function Portal({
  profile,
  active,
  setActive,
  onSignOut,
}: {
  profile: Profile;
  active: string;
  setActive: (page: string) => void;
  onSignOut: () => void;
}) {
  const pages = menu[profile.role!];
  const [schoolName, setSchoolName] = useState("Your school");
  const [schoolLogo, setSchoolLogo] = useState<string | null>(null);
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  useEffect(() => {
    (async () => {
      const {
        data: { session },
      } = await supabase!.auth.getSession();
      if (!session) return;
      const r = await fetch(`${api}/settings/school`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (r.ok) {
        const d = (await r.json()) as {
          school_name: string;
          logoUrl?: string | null;
        };
        if (d.school_name) setSchoolName(d.school_name);
        setSchoolLogo(d.logoUrl ?? null);
      }
    })();
  }, [api]);
  return (
    <main className={`app-shell role-${profile.role}`}>
      <aside>
        <div className="brand">
          <span className="mark">
            {schoolLogo ? <img src={schoolLogo} alt="School logo" /> : "◈"}
          </span>
          <div>
            <b>{schoolName}</b>
            <small>School ERP</small>
          </div>
        </div>
        <nav>
          {pages.map((page) => (
            <button
              key={page}
              className={page === active ? "active" : ""}
              onClick={() => setActive(page)}
            >
              <span>{symbol(page)}</span>
              {page}
            </button>
          ))}
        </nav>
        <button className="signout" onClick={onSignOut}>
          ⇥ Sign out
        </button>
      </aside>
      <section className="workspace">
        <header>
          <div>
            <p className="crumb">
              {profile.role} portal · {active}
            </p>
            <h1>{active}</h1>
          </div>
          <PeopleSearch />
          <div className="user">
            <span>
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" />
              ) : (
                initials(profile.full_name)
              )}
            </span>
            <div>
              <b>{profile.full_name}</b>
              <small>
                {profile.role === "teacher"
                  ? "Faculty"
                  : profile.role === "parent"
                    ? "Parent / Guardian"
                    : profile.role === "student"
                      ? "Student"
                      : "Administrator"}
              </small>
            </div>
          </div>
        </header>
        <Page
          page={active}
          role={profile.role!}
          profile={profile}
          go={setActive}
          onSchoolName={setSchoolName}
          onSchoolLogo={setSchoolLogo}
        />
      </section>
    </main>
  );
}

function PeopleSearch(){const [query,setQuery]=useState('');const [results,setResults]=useState<{id:string;full_name:string;role:string;avatarUrl?:string|null}[]>([]);const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{const search=async()=>{if(query.trim().length<2){setResults([]);return;}const {data:{session}}=await supabase!.auth.getSession();if(!session)return;try{const r=await fetch(`${api}/directory/search?q=${encodeURIComponent(query)}`,{headers:{Authorization:`Bearer ${session.access_token}`}});if(r.ok)setResults(await r.json());}catch{setResults([])}};const timer=window.setTimeout(search,250);return()=>window.clearTimeout(timer)},[query,api]);return <div className="global-search"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search people" aria-label="Search people"/>{query.length>=2&&<div className="search-results">{results.length?results.map(person=><div key={person.id}><span>{person.avatarUrl?<img src={person.avatarUrl} alt=""/>:initials(person.full_name)}</span><p><b>{person.full_name}</b><small>{person.role}</small></p></div>):<p className="no-results">No active people found</p>}</div>}</div>}

function Page({
  page,
  role,
  profile,
  go,
  onSchoolName,
  onSchoolLogo,
}: {
  page: string;
  role: Role;
  profile: Profile;
  go: (page: string) => void;
  onSchoolName: (name: string) => void;
  onSchoolLogo: (url: string | null) => void;
}) {
  if (page === "Settings")
    return <Settings onSaved={onSchoolName} onLogoSaved={onSchoolLogo} />;
  if (page === "People") return <People />;
  if (page === "Academics") return <Academics />;
  if (page === "Promotions") return <Promotions />;
  if (page === "Timetable") return <Timetable />;
  if (page === "Finance") return <Finance />;
  if (page === "Attendance") return <Attendance role={role} />;
  if (page === "Notices") return <Notices role={role} />;
  if (page === "Notifications") return <Notifications />;
  if (page === "Results & quiz") return <QuizWorkspace role={role} />;
  if (page === "Examinations" || page === "Results")
    return <Examinations role={role} />;
  if (page === "Leaves" || page === "Leave application")
    return <Leaves role={role} />;
  if (page === "Assignments") return <Assignments role={role} />;
  if (page === "Quiz") return <QuizWorkspace role={role} />;
  if (page === "My subjects") return <TeacherSubjects />;
  if (page === "My students") return <TeacherStudents />;
  if (page === "Syllabus") return <Syllabus role={role} />;
  if (page === "Fees") return role === "student" ? <StudentFees /> : role === "parent" ? <ParentChildren feesOnly /> : <Finance />;
  if (page === "My children") return <ParentChildren />;
  if (page === "Schedule") return <MySchedule role={role} />;
  if (page === "Audit logs") return <AuditLogs />;
  if (page === "Reports") return <Reports />;
  if (page === "Profile") return <ProfilePage profile={profile} role={role} />;
  if (page === "Dashboard") return <Dashboard role={role} go={go} />;
  const descriptions: Record<string, string> = {
    Attendance:
      "Attendance appears here after faculty record individual class sessions.",
    Examinations: "Create examinations and publish results here.",
    Finance: "Set fee structures, issue invoices and record payments here.",
    Notices:
      "Write and target a notice after you have people or classes to receive it.",
    Reports:
      "Reports become available once academic records have been created.",
    "Audit logs": "Sensitive school changes will appear here once work begins.",
  };
  return (
    <section className="module">
      <div className="module-icon">{symbol(page)}</div>
      <h2>{page}</h2>
      <p>
        {descriptions[page] ??
          "This area will show records created for your school. There is no sample data."}
      </p>
      <div className="empty">
        <span>○</span>
        <h3>No records yet</h3>
        <p>Create your first real record to begin.</p>
      </div>
    </section>
  );
}
function Dashboard({ role, go }: { role: Role; go: (page: string) => void }) {
  return <RoleDashboard role={role} go={go} />;
  const [counts, setCounts] = useState({
    students: 0,
    teachers: 0,
    classes: 0,
    attendanceSessions: 0,
  });
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  useEffect(() => {
    if (role !== "admin") return;
    (async () => {
      const {
        data: { session },
      } = await supabase!.auth.getSession();
      if (!session) return;
      const r = await fetch(`${api}/dashboard/admin`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (r.ok) setCounts(await r.json());
    })();
  }, [api, role]);
  if (role !== "admin")
    return (
      <section className="welcome">
        <p className="eyebrow">{role.toUpperCase()} PORTAL</p>
        <h2>Welcome to your {role} portal</h2>
        <p>
          Your dashboard is specific to your role. Real assignments, schedules,
          results and attendance will appear once an administrator creates them.
        </p>
      </section>
    );
  return (
    <section className="admin-home">
      <div className="stats-row">
        {[
          ["♙", "Students", String(counts.students)],
          ["♟", "Faculty", String(counts.teachers)],
          ["▦", "Classes", String(counts.classes)],
          ["♥", "Attendance", counts.attendanceSessions ? "Recorded" : "—"],
        ].map((x) => (
          <article key={x[1]}>
            <span>{x[0]}</span>
            <small>{x[1]}</small>
            <b>{x[2]}</b>
            <em>
              {x[1] === "Attendance"
                ? "Live school data"
                : `Total ${x[1].toLowerCase()}`}
            </em>
          </article>
        ))}
      </div>
      <div className="admin-grid">
        <Panel title="Fee overview">
          <div className="money">
            <p>
              Collected <b>₹ 0</b>
            </p>
            <p>
              Outstanding <b className="danger">₹ 0</b>
            </p>
          </div>
          <button className="outline" onClick={() => go("Finance")}>
            Open Finance
          </button>
        </Panel>
        <Panel title="Today’s overview">
          <ul className="overview">
            <li>
              Today’s classes <b>0</b>
            </li>
            <li>
              Pending leaves <b>0</b>
            </li>
            <li>
              Upcoming exams <b>0</b>
            </li>
            <li>
              New admissions <b>0</b>
            </li>
          </ul>
        </Panel>
        <Panel title="Recent activities">
          <div className="empty-mini">
            No activity yet
            <br />
            <small>Actions taken by school staff appear here.</small>
          </div>
        </Panel>
      </div>
      <Panel title="Quick actions">
        <div className="quick-actions">
          <button onClick={() => go("People")}>
            ♙<span>Add student</span>
          </button>
          <button onClick={() => go("People")}>
            ♟<span>Add faculty</span>
          </button>
          <button onClick={() => go("Notices")}>
            ♧<span>Create notice</span>
          </button>
          <button onClick={() => go("Examinations")}>
            ◉<span>Create exam</span>
          </button>
          <button onClick={() => go("Reports")}>
            ▧<span>Generate report</span>
          </button>
          <button onClick={() => go("Settings")}>
            ⚙<span>School settings</span>
          </button>
        </div>
      </Panel>
    </section>
  );
}
type RoleDashboardData = {
  role: Role;
  stats: Record<string, number | null>;
  notices: { id: string; title: string; body: string; published_at: string }[];
  activities?: { action: string; entity_type: string; created_at: string }[];
  assignments?: unknown[];
  timetable?: unknown[];
  children?: { student_id: string }[];
};
function RoleDashboard({
  role,
  go,
}: {
  role: Role;
  go: (page: string) => void;
}) {
  const [data, setData] = useState<RoleDashboardData | null>(null);
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  useEffect(() => {
    (async () => {
      const {
        data: { session },
      } = await supabase!.auth.getSession();
      if (!session) return;
      const r = await fetch(`${api}/dashboard/role`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (r.ok) setData(await r.json());
    })();
  }, [api, role]);
  const stats = data?.stats ?? {};
  const stat = (key: string) => stats[key] ?? 0;
  const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;
  if (!data)
    return (
      <section className="role-dashboard">
        <p className="eyebrow">{role.toUpperCase()} PORTAL</p>
        <h2>Loading your real school dashboard…</h2>
      </section>
    );
  if (role === "admin")
    return (
      <section className="role-dashboard admin-role-dashboard">
        <div className="stats-row">
          {[
            ["Students", stat("students"), "Total students"],
            ["Faculty", stat("teachers"), "Total faculty"],
            ["Classes", stat("classes"), "Academic structure"],
            ["Attendance", stat("attendanceSessions"), "Sessions recorded"],
          ].map(([label, value, caption]) => (
            <article key={String(label)}>
              <small>{label}</small>
              <b>{value}</b>
              <em>{caption}</em>
            </article>
          ))}
        </div>
        <div className="admin-grid">
          <Panel title="Fee overview">
            <div className="money">
              <p>
                Collected <b>{money(Number(stat("paid")))}</b>
              </p>
              <p>
                Outstanding{" "}
                <b className="danger">{money(Number(stat("outstanding")))}</b>
              </p>
            </div>
            <button className="outline" onClick={() => go("Finance")}>
              Open Finance
            </button>
          </Panel>
          <Panel title="Today’s overview">
            <ul className="overview">
              <li>
                Attendance sessions <b>{stat("attendanceSessions")}</b>
              </li>
              <li>
                Pending leaves <b>{stat("pendingLeaves")}</b>
              </li>
              <li>
                School classes <b>{stat("classes")}</b>
              </li>
            </ul>
          </Panel>
          <Panel title="Recent activity">
            {data.activities?.length ? (
              <ul className="overview">
                {data.activities.map((item, index) => (
                  <li key={`${item.created_at}-${index}`}>
                    {item.action} {item.entity_type}
                    <b>{new Date(item.created_at).toLocaleDateString()}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-mini">No activity yet</div>
            )}
          </Panel>
        </div>
        <Panel title="Quick actions">
          <div className="quick-actions">
            <button onClick={() => go("People")}>
              ♙<span>Add student</span>
            </button>
            <button onClick={() => go("People")}>
              ♟<span>Add faculty</span>
            </button>
            <button onClick={() => go("Notices")}>
              ♧<span>Create notice</span>
            </button>
            <button onClick={() => go("Examinations")}>
              ◉<span>Create exam</span>
            </button>
            <button onClick={() => go("Settings")}>
              ⚙<span>School settings</span>
            </button>
          </div>
        </Panel>
      </section>
    );
  if (role === "teacher")
    return (
      <section className="role-dashboard teacher-dashboard">
        <div className="role-welcome">
          <p className="eyebrow">FACULTY PORTAL</p>
          <h2>Teaching overview</h2>
          <p>
            Your classes, tasks and notices appear from your real teaching
            assignments.
          </p>
        </div>
        <div className="stats-row">
          {[
            ["My subjects", stat("subjects")],
            ["Class sections", stat("classes")],
            ["Scheduled lessons", stat("sessions")],
            ["Pending leaves", stat("pendingLeaves")],
          ].map(([label, value]) => (
            <article key={String(label)}>
              <small>{label}</small>
              <b>{value}</b>
              <em>Live school data</em>
            </article>
          ))}
        </div>
        <div className="two-panel">
          <Panel title="Today’s classes">
            <p className="empty-mini">
              {stat("sessions")
                ? "Your timetable entries are ready in My subjects."
                : "No timetable entries assigned yet."}
            </p>
            <button className="outline" onClick={() => go("My subjects")}>
              View subjects
            </button>
          </Panel>
          <Panel title="School notices">
            <DashboardNotices notices={data.notices} />
          </Panel>
        </div>
      </section>
    );
  if (role === "parent")
    return (
      <section className="role-dashboard parent-dashboard">
        <div className="role-welcome">
          <p className="eyebrow">PARENT PORTAL</p>
          <h2>Your children’s school overview</h2>
          <p>
            Select a child to see their class information, fees, attendance,
            results and assignments.
          </p>
        </div>
        <div className="stats-row">
          <article>
            <small>Linked children</small>
            <b>{stat("children")}</b>
            <em>Configured by school</em>
          </article>
          <article>
            <small>Notices</small>
            <b>{data.notices.length}</b>
            <em>School announcements</em>
          </article>
        </div>
        <div className="two-panel">
          <Panel title="Your children">
            {data.children?.length ? (
              <ul className="overview">
                {data.children.map((child, index) => (
                  <li key={child.student_id}>
                    Child {index + 1}
                    <b>View details</b>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="empty-mini">
                No children are linked yet. Ask the administrator to link
                student and guardian records.
              </div>
            )}
          </Panel>
          <Panel title="Recent notices">
            <DashboardNotices notices={data.notices} />
          </Panel>
        </div>
      </section>
    );
  return (
    <section className="role-dashboard student-dashboard">
      <div className="role-welcome">
        <p className="eyebrow">STUDENT PORTAL</p>
        <h2>My learning dashboard</h2>
        <p>
          Schedule, attendance, fees, quizzes and assignments update from your
          actual school records.
        </p>
      </div>
      <div className="stats-row">
        <article>
          <small>Active enrollment</small>
          <b>{stat("enrollments")}</b>
          <em>Current class placement</em>
        </article>
        <article>
          <small>Attendance</small>
          <b>{stats.attendance === null ? "—" : `${stat("attendance")}%`}</b>
          <em>Recorded sessions</em>
        </article>
        <article>
          <small>Outstanding fees</small>
          <b>{money(Number(stat("outstanding")))}</b>
          <em>Open invoices</em>
        </article>
        <article>
          <small>Notices</small>
          <b>{data.notices.length}</b>
          <em>School announcements</em>
        </article>
      </div>
      <div className="two-panel">
        <Panel title="Latest notices">
          <DashboardNotices notices={data.notices} />
        </Panel>
        <Panel title="Quick links">
          <div className="quick-actions">
            <button onClick={() => go("Schedule")}>
              ◷<span>Schedule</span>
            </button>
            <button onClick={() => go("Assignments")}>
              ▧<span>Assignments</span>
            </button>
            <button onClick={() => go("Fees")}>
              ₹<span>Fees</span>
            </button>
            <button onClick={() => go("Results")}>
              ◉<span>Results</span>
            </button>
          </div>
        </Panel>
      </div>
    </section>
  );
}
function DashboardNotices({
  notices,
}: {
  notices: RoleDashboardData["notices"];
}) {
  return notices.length ? (
    <ul className="overview">
      {notices.map((notice) => (
        <li key={notice.id}>
          {notice.title}
          <b>{new Date(notice.published_at).toLocaleDateString()}</b>
        </li>
      ))}
    </ul>
  ) : (
    <div className="empty-mini">No notices published yet.</div>
  );
}
function Panel({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <article className="dash-panel">
      <h2>{title}</h2>
      {children}
    </article>
  );
}
function ProfilePage({ profile, role }: { profile: Profile; role: Role }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [password, setPassword] = useState("");
  const [avatar, setAvatar] = useState<string | null>(
    profile.avatarUrl ?? null,
  );
  const [message, setMessage] = useState("");
  useEffect(() => setAvatar(profile.avatarUrl ?? null), [profile.avatarUrl]);
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  const roleLabel =
    role === "teacher"
      ? "Faculty"
      : role === "parent"
        ? "Parent / Guardian"
        : role === "student"
          ? "Student"
          : "Administrator";
  const roleDetails: Record<Role, [string, string][]> = {
    student: [
      ["Student ID", "Created by school"],
      ["Class & section", "Not assigned yet"],
      ["Roll number", "Not assigned yet"],
      ["Academic status", "Active"],
    ],
    parent: [
      ["Guardian role", "Parent / Guardian"],
      ["Linked children", "Managed by school"],
      ["Parent access", "Active"],
      ["Contact status", "Verified account"],
    ],
    teacher: [
      ["Employee ID", "Created by school"],
      ["Department", "Not assigned yet"],
      ["Teaching assignments", "See My subjects"],
      ["Employment status", "Active"],
    ],
    admin: [
      ["Role", "Administrator"],
      ["Access level", "Full access"],
      ["Administrative account", "Enabled"],
      ["School permissions", "Full access"],
    ],
  };
  async function upload(file: File) {
    if (file.size > 500 * 1024) {
      setMessage("Profile image must be 500 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const {
        data: { session },
      } = await supabase!.auth.getSession();
      const r = await fetch(`${api}/profile/avatar`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ dataUrl: reader.result }),
      });
      const body = (await r.json()) as { avatarUrl?: string; error?: string };
      if (r.ok) {
        setAvatar(body.avatarUrl ?? null);
        setMessage("Profile photo saved.");
      } else setMessage(body.error ?? "Could not upload photo.");
    };
    reader.readAsDataURL(file);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    const r = await fetch(`${api}/profile`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fullName: name, phone }),
    });
    const body = (await r.json()) as { error?: string };
    if (!r.ok) {
      setMessage(body.error ?? "Could not save profile.");
      return;
    }
    if (password) {
      const result = await supabase!.auth.updateUser({ password });
      if (result.error) {
        setMessage(result.error.message);
        return;
      }
    }
    setMessage("Profile saved. Refreshing…");
    setTimeout(() => window.location.reload(), 700);
  }
  return (
    <section className={`admin-profile profile-${role}`}>
      <div className="profile-banner">
        <div className="profile-avatar">
          {avatar ? (
            <img src={avatar} alt="Profile" />
          ) : (
            initials(profile.full_name)
          )}
        </div>
        <div>
          <h2>{profile.full_name}</h2>
          <p>{roleLabel}</p>
          <span className="status">Active</span>
        </div>
        <button className="outline" onClick={() => setEditing(!editing)}>
          {editing ? "Cancel" : "Edit profile"}
        </button>
      </div>
      {editing && (
        <form className="profile-edit" onSubmit={save}>
          <label>
            Full name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label>
            Mobile number
            <input value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label>
            Profile photo
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
          </label>
          <label>
            New password <small>(optional)</small>
            <input
              type="password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </label>
          <button className="primary">Save changes</button>
          {message && <p className="form-message">{message}</p>}
        </form>
      )}
      <div className="profile-grid">
        <Info
          title="Personal details"
          rows={[
            ["Full name", profile.full_name],
            ["Email", profile.email || "Not set"],
            ["Mobile number", profile.phone || "Not set"],
            ["Account status", "Active"],
          ]}
        />
        <Info title={`${roleLabel} details`} rows={roleDetails[role]} />
        <Info
          title="Account security"
          rows={[
            ["Password", "Change from Edit profile"],
            ["Recovery email", profile.email || "Not set"],
            ["Two-factor authentication", "Not configured"],
            ["Active session", "Current session"],
          ]}
        />
      </div>
    </section>
  );
}
function Info({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <article className="info-card">
      <h3>{title}</h3>
      {rows.map(([label, value]) => (
        <p key={label}>
          <span>{label}</span>
          <b>{value}</b>
        </p>
      ))}
    </article>
  );
}
type AcademicData = {
  sessions: { id: string; name: string; starts_on: string; ends_on: string }[];
  classes: { id: string; name: string }[];
  sections: { id: string; class_id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  teachers: {
    id: string;
    employee_no: string;
    profiles: { full_name: string } | null;
  }[];
  students: {
    id: string;
    admission_no: string;
    profiles: { full_name: string } | null;
  }[];
};
function Academics() {
  const empty: AcademicData = {
    sessions: [],
    classes: [],
    sections: [],
    subjects: [],
    teachers: [],
    students: [],
  };
  const [data, setData] = useState<AcademicData>(empty);
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/academics");
    if (r.ok) setData(await r.json());
  }
  useEffect(() => {
    load();
  }, []);
  async function create(e: FormEvent<HTMLFormElement>, type: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request("/academics", {
      method: "POST",
      body: JSON.stringify({ type, ...Object.fromEntries(fd.entries()) }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not save academic record.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  async function submit(
    e: FormEvent<HTMLFormElement>,
    path: string,
    success: string,
  ) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request(path, {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(fd.entries())),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? success);
    if (r.ok) e.currentTarget.reset();
  }
  async function archiveRecord(type: string, id: string, label: string) {
    if (!confirm(`Archive ${label}? It will be removed from new academic work, while historical records stay intact.`)) return;
    const r = await request(`/academics/${type}/${id}/archive`, { method: "POST" }); const b = await r.json() as { message?: string; error?: string }; setMessage(b.message ?? b.error ?? "Could not archive record."); if (r.ok) load();
  }
  return (
    <section className="academics">
      <div>
        <p className="eyebrow">ACADEMIC MANAGEMENT</p>
        <h2>Sessions, classes, subjects and enrollment</h2>
        <p>
          Create the real academic structure before timetable and attendance
          setup.
        </p>
      </div>
      {message && <p className="form-message">{message}</p>}
      <div className="academic-grid">
        <article>
          <h3>Academic sessions</h3>
          <form onSubmit={(e) => create(e, "session")}>
            <input name="name" placeholder="2026–2027" required />
            <input name="startsOn" type="date" required />
            <input name="endsOn" type="date" required />
            <button className="primary">Add session</button>
          </form>
          <List
            values={data.sessions.map(
              (x) => `${x.name} · ${x.starts_on} to ${x.ends_on}`,
            )}
          />
        </article>
        <article>
          <h3>Classes & sections</h3>
          <form onSubmit={(e) => create(e, "class")}>
            <input name="name" placeholder="Class 8" required />
            <button className="primary">Add class</button>
          </form>
          <form onSubmit={(e) => create(e, "section")}>
            <select name="classId" required defaultValue="">
              <option value="" disabled>
                Select class
              </option>
              {data.classes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <input name="name" placeholder="Section A" required />
            <button className="primary">Add section</button>
          </form>
          <ul className="records">{data.classes.length ? data.classes.map((c) => <li key={c.id}><span>{c.name} · {data.sections.filter((s) => s.class_id === c.id).map((s) => s.name).join(", ") || "No sections"}</span><button className="danger-button" onClick={() => archiveRecord("class", c.id, c.name)}>Archive</button></li>) : <li className="muted">No records yet</li>}</ul>
        </article>
        <article>
          <h3>Subjects</h3>
          <form onSubmit={(e) => create(e, "subject")}>
            <input name="name" placeholder="Mathematics" required />
            <input name="code" placeholder="MATH-08" required />
            <button className="primary">Add subject</button>
          </form>
          <List values={data.subjects.map((x) => `${x.name} · ${x.code}`)} />
        </article>
      </div>
      <article className="assignment-card">
        <h3>Assign faculty to a subject and class</h3>
        <form
          onSubmit={(e) =>
            submit(e, "/academics/teacher-assignments", "Faculty assigned.")
          }
        >
          <select name="teacherId" required defaultValue="">
            <option value="" disabled>
              Select faculty
            </option>
            {data.teachers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.profiles?.full_name ?? x.employee_no}
              </option>
            ))}
          </select>
          <select name="sessionId" required defaultValue="">
            <option value="" disabled>
              Select session
            </option>
            {data.sessions.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select name="classId" required defaultValue="">
            <option value="" disabled>
              Select class
            </option>
            {data.classes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select name="sectionId" required defaultValue="">
            <option value="" disabled>
              Select section
            </option>
            {data.sections.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select name="subjectId" required defaultValue="">
            <option value="" disabled>
              Select subject
            </option>
            {data.subjects.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <button className="primary">Assign faculty</button>
        </form>
      </article>
      <article className="assignment-card">
        <h3>Enroll student in a class</h3>
        <form
          onSubmit={(e) =>
            submit(e, "/academics/enrollments", "Student enrolled.")
          }
        >
          <select name="studentId" required defaultValue="">
            <option value="" disabled>
              Select student
            </option>
            {data.students.map((x) => (
              <option key={x.id} value={x.id}>
                {x.profiles?.full_name ?? x.admission_no}
              </option>
            ))}
          </select>
          <select name="sessionId" required defaultValue="">
            <option value="" disabled>
              Select session
            </option>
            {data.sessions.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select name="classId" required defaultValue="">
            <option value="" disabled>
              Select class
            </option>
            {data.classes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <select name="sectionId" required defaultValue="">
            <option value="" disabled>
              Select section
            </option>
            {data.sections.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <input name="rollNo" placeholder="Roll number" required />
          <button className="primary">Enroll student</button>
        </form>
      </article>
    </section>
  );
}
type ExamData = {
  sessions: { id: string; name: string }[];
  classes: { id: string; name: string }[];
  sections: { id: string; class_id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  exams: { id: string; session_id: string; name: string }[];
  examSubjects: {
    id: string;
    exam_id: string;
    class_id: string;
    section_id: string;
    subject_id: string;
    maximum_marks: number;
    passing_marks: number;
  }[];
  students: {
    id: string;
    admission_no: string;
    profiles: { full_name: string } | null;
  }[];
  enrollments: {
    student_id: string;
    session_id: string;
    class_id: string;
    section_id: string;
    roll_no: string;
  }[];
  results: {
    id: string;
    exam_subject_id: string;
    student_id: string;
    marks: number;
    grade: string | null;
    status: string;
  }[];
};
function Examinations({ role }: { role: Role }) {
  const empty: ExamData = {
    sessions: [],
    classes: [],
    sections: [],
    subjects: [],
    exams: [],
    examSubjects: [],
    students: [],
    enrollments: [],
    results: [],
  };
  const [data, setData] = useState<ExamData>(empty);
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/examinations");
    const b = await r.json();
    if (r.ok) setData(b);
    else setMessage(b.error ?? "Could not load examinations.");
  }
  useEffect(() => {
    load();
  }, []);
  async function submit(
    e: FormEvent<HTMLFormElement>,
    path: string,
    success: string,
  ) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request(path, {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(fd.entries())),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? success);
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  const name = (items: { id: string; name: string }[], id: string) =>
    items.find((x) => x.id === id)?.name ?? "—";
  const student = (id: string) =>
    data.students.find((x) => x.id === id)?.profiles?.full_name ?? "Student";
  if (role === "student" || role === "parent")
    return (
      <section className="examinations">
        <div>
          <p className="eyebrow">RESULTS</p>
          <h2>{role === "parent" ? "Children’s results" : "My results"}</h2>
          <p>Only results published by your school are shown.</p>
        </div>
        <div className="result-list">
          {data.results.filter((x) => x.status === "published").length ? (
            data.results
              .filter((x) => x.status === "published")
              .map((result) => {
                const paper = data.examSubjects.find(
                  (x) => x.id === result.exam_subject_id,
                );
                const exam = data.exams.find((x) => x.id === paper?.exam_id);
                return (
                  <article key={result.id}>
                    <div>
                      <small>
                        {exam?.name ?? "Examination"} ·{" "}
                        {name(data.subjects, paper?.subject_id ?? "")}
                      </small>
                      <h3>
                        {result.marks}/{paper?.maximum_marks ?? "—"}
                      </h3>
                      <p>Grade: {result.grade ?? "Not assigned"}</p>
                    </div>
                    <span>Published</span>
                  </article>
                );
              })
          ) : (
            <div className="empty">
              <span>◉</span>
              <h3>No published results yet</h3>
              <p>Your school will publish results when they are ready.</p>
            </div>
          )}
        </div>
      </section>
    );
  return (
    <section className="examinations">
      <div>
        <p className="eyebrow">EXAMINATION MANAGEMENT</p>
        <h2>Exams, subject papers and marks</h2>
        <p>
          Marks are validated against the paper maximum and the student’s active
          enrollment.
        </p>
      </div>
      {message && <p className="form-message">{message}</p>}
      {role === "admin" && (
        <div className="exam-forms">
          <article>
            <h3>Create examination</h3>
            <form
              onSubmit={(e) =>
                submit(e, "/examinations", "Examination created.")
              }
            >
              <select name="sessionId" required defaultValue="">
                <option value="" disabled>
                  Academic session
                </option>
                {data.sessions.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <input name="name" placeholder="Unit Test 1" required />
              <button className="primary">Create exam</button>
            </form>
          </article>
          <article>
            <h3>Add exam paper</h3>
            <form
              onSubmit={(e) =>
                submit(e, "/examinations/papers", "Exam paper created.")
              }
            >
              <select name="examId" required defaultValue="">
                <option value="" disabled>
                  Examination
                </option>
                {data.exams.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <select name="classId" required defaultValue="">
                <option value="" disabled>
                  Class
                </option>
                {data.classes.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <select name="sectionId" required defaultValue="">
                <option value="" disabled>
                  Section
                </option>
                {data.sections.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <select name="subjectId" required defaultValue="">
                <option value="" disabled>
                  Subject
                </option>
                {data.subjects.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <input
                name="maximumMarks"
                type="number"
                min="1"
                placeholder="Maximum marks"
                required
              />
              <input
                name="passingMarks"
                type="number"
                min="0"
                placeholder="Passing marks"
                required
              />
              <button className="primary">Add paper</button>
            </form>
          </article>
        </div>
      )}
      <article className="marks-form">
        <h3>Enter or update marks</h3>
        <form
          onSubmit={(e) => submit(e, "/examinations/results", "Result saved.")}
        >
          <select name="examSubjectId" required defaultValue="">
            <option value="" disabled>
              Exam paper
            </option>
            {data.examSubjects.map((x) => (
              <option key={x.id} value={x.id}>
                {data.exams.find((exam) => exam.id === x.exam_id)?.name ??
                  "Exam"}{" "}
                · {name(data.classes, x.class_id)}{" "}
                {name(data.sections, x.section_id)} ·{" "}
                {name(data.subjects, x.subject_id)} ({x.maximum_marks})
              </option>
            ))}
          </select>
          <select name="studentId" required defaultValue="">
            <option value="" disabled>
              Student
            </option>
            {data.students.map((x) => (
              <option key={x.id} value={x.id}>
                {x.profiles?.full_name ?? x.admission_no}
              </option>
            ))}
          </select>
          <input
            name="marks"
            type="number"
            min="0"
            step="0.01"
            placeholder="Marks"
            required
          />
          <input name="grade" placeholder="Grade, e.g. A" />
          <select name="status" defaultValue="draft">
            <option value="draft">Draft</option>
            <option value="published">Publish result</option>
          </select>
          <button className="primary">Save result</button>
        </form>
      </article>
      <article className="result-table">
        <h3>Saved results</h3>
        {data.results.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Exam paper</th>
                  <th>Marks</th>
                  <th>Grade</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((result) => {
                  const paper = data.examSubjects.find(
                    (x) => x.id === result.exam_subject_id,
                  );
                  return (
                    <tr key={result.id}>
                      <td>{student(result.student_id)}</td>
                      <td>
                        {data.exams.find((exam) => exam.id === paper?.exam_id)
                          ?.name ?? "Exam"}{" "}
                        · {name(data.subjects, paper?.subject_id ?? "")}
                      </td>
                      <td>
                        {result.marks}/{paper?.maximum_marks ?? "—"}
                      </td>
                      <td>{result.grade ?? "—"}</td>
                      <td>{result.status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <span>◉</span>
            <h3>No marks entered</h3>
            <p>Create an exam paper, then enter student results.</p>
          </div>
        )}
      </article>
    </section>
  );
}
type Assignment = {
  id: string;
  teacher_assignment_id: string;
  title: string;
  instructions: string | null;
  due_at: string | null;
  published_at: string | null;
};
type AssignmentData = {
  assignments: Assignment[];
  teacherAssignments: {
    id: string;
    teacher_id: string;
    session_id: string;
    class_id: string;
    section_id: string;
    subject_id: string;
  }[];
  submissions: { assignment_id: string; submitted_at: string | null }[];
};
function Assignments({ role }: { role: Role }) {
  const [data, setData] = useState<AssignmentData>({
    assignments: [],
    teacherAssignments: [],
    submissions: [],
  });
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/assignments");
    const b = await r.json();
    if (r.ok) setData(b);
    else setMessage(b.error ?? "Could not load assignments.");
  }
  useEffect(() => {
    load();
  }, []);
  async function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request("/assignments", {
      method: "POST",
      body: JSON.stringify({
        teacherAssignmentId: fd.get("teacherAssignmentId"),
        title: fd.get("title"),
        instructions: fd.get("instructions"),
        dueAt: fd.get("dueAt"),
      }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not publish assignment.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  async function submit(id: string) {
    const r = await request(`/assignments/${id}/submit`, { method: "POST" });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not submit assignment.");
    if (r.ok) load();
  }
  const isSubmitted = (id: string) =>
    data.submissions.some((x) => x.assignment_id === id);
  return (
    <section className="assignments">
      <div>
        <p className="eyebrow">ASSIGNMENTS</p>
        <h2>
          {role === "teacher" || role === "admin"
            ? "Publish class work"
            : "My class work"}
        </h2>
        <p>
          {role === "teacher" || role === "admin"
            ? "Publish assignments only against an established teaching assignment."
            : "Assignments appear when your teacher publishes work for your class."}
        </p>
      </div>
      {(role === "teacher" || role === "admin") && (
        <form className="assignment-form" onSubmit={publish}>
          <select name="teacherAssignmentId" defaultValue="" required>
            <option value="" disabled>
              Teaching assignment
            </option>
            {data.teacherAssignments.map((x) => (
              <option key={x.id} value={x.id}>
                Class {x.class_id.slice(0, 8)} · Section{" "}
                {x.section_id.slice(0, 8)} · Subject {x.subject_id.slice(0, 8)}
              </option>
            ))}
          </select>
          <input name="title" placeholder="Assignment title" required />
          <input name="dueAt" type="datetime-local" required />
          <textarea
            name="instructions"
            rows={3}
            placeholder="Instructions (optional)"
          />
          <button className="primary">Publish assignment</button>
        </form>
      )}
      {message && <p className="form-message">{message}</p>}
      <div className="assignment-list">
        {data.assignments.length ? (
          data.assignments.map((item) => (
            <article key={item.id}>
              <div>
                <small>
                  Due{" "}
                  {item.due_at ? new Date(item.due_at).toLocaleString() : "—"}
                </small>
                <h3>{item.title}</h3>
                {item.instructions && <p>{item.instructions}</p>}
              </div>
              {role === "student" &&
                (isSubmitted(item.id) ? (
                  <span className="submitted">Submitted</span>
                ) : (
                  <button className="primary" onClick={() => submit(item.id)}>
                    Mark submitted
                  </button>
                ))}
            </article>
          ))
        ) : (
          <div className="empty">
            <span>▧</span>
            <h3>No assignments yet</h3>
            <p>
              {role === "parent"
                ? "Assignments for linked children will appear here in the next update."
                : "No assignments are currently published for you."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
type Leave = {
  id: string;
  requester_id: string;
  starts_on: string;
  ends_on: string;
  reason: string;
  status: string;
};
function Leaves({ role }: { role: Role }) {
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/leaves");
    const b = await r.json();
    if (r.ok) setLeaves(b);
    else setMessage(b.error ?? "Could not load leave requests.");
  }
  useEffect(() => {
    load();
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request("/leaves", {
      method: "POST",
      body: JSON.stringify({
        startsOn: fd.get("startsOn"),
        endsOn: fd.get("endsOn"),
        reason: fd.get("reason"),
      }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not submit leave request.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  async function decide(id: string, status: "approved" | "rejected") {
    const r = await request(`/leaves/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not update leave request.");
    if (r.ok) load();
  }
  return (
    <section className="leaves">
      <div>
        <p className="eyebrow">LEAVE MANAGEMENT</p>
        <h2>
          {role === "admin" ? "Review leave requests" : "Apply for leave"}
        </h2>
        <p>
          {role === "admin"
            ? "Approve or reject pending school leave requests."
            : "Submit leave dates and a reason. Your request remains pending until reviewed."}
        </p>
      </div>
      {role !== "admin" && (
        <form className="leave-form" onSubmit={submit}>
          <input name="startsOn" type="date" required />
          <input name="endsOn" type="date" required />
          <textarea
            name="reason"
            rows={3}
            placeholder="Reason for leave"
            required
          />
          <button className="primary">Submit leave request</button>
        </form>
      )}
      {message && <p className="form-message">{message}</p>}
      <div className="leave-list">
        {leaves.length ? (
          leaves.map((leave) => (
            <article key={leave.id}>
              <div>
                <small>
                  {leave.starts_on} to {leave.ends_on}
                </small>
                <h3>{leave.reason}</h3>
                <span className={`leave-${leave.status}`}>{leave.status}</span>
              </div>
              {role === "admin" && leave.status === "pending" && (
                <div className="leave-actions">
                  <button
                    className="primary"
                    onClick={() => decide(leave.id, "approved")}
                  >
                    Approve
                  </button>
                  <button
                    className="danger-button"
                    onClick={() => decide(leave.id, "rejected")}
                  >
                    Reject
                  </button>
                </div>
              )}
            </article>
          ))
        ) : (
          <div className="empty">
            <span>✓</span>
            <h3>No leave requests</h3>
            <p>
              {role === "admin"
                ? "No school leave requests require review."
                : "You have not submitted a leave request."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
type Notice = {
  id: string;
  title: string;
  body: string;
  published_at: string;
  allow_replies: boolean;
};
function Notices({ role }: { role: Role }) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/notices");
    const b = await r.json();
    if (r.ok) setNotices(b);
    else setMessage(b.error ?? "Could not load notices.");
  }
  useEffect(() => {
    load();
  }, []);
  async function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request("/notices", {
      method: "POST",
      body: JSON.stringify({
        title: fd.get("title"),
        body: fd.get("body"),
        allowReplies: fd.get("allowReplies") === "on",
      }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not publish notice.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  return (
    <section className="notices">
      <div>
        <p className="eyebrow">SCHOOL NOTICES</p>
        <h2>
          {role === "admin"
            ? "Publish and manage notices"
            : "Notices for your school"}
        </h2>
        <p>
          {role === "admin"
            ? "Published notices are visible to the school community."
            : "View official notices published by your school."}
        </p>
      </div>
      {role === "admin" && (
        <form className="notice-compose" onSubmit={publish}>
          <input name="title" placeholder="Notice title" required />
          <textarea
            name="body"
            placeholder="Write the notice message"
            required
            rows={4}
          />
          <label>
            <input name="allowReplies" type="checkbox" /> Allow replies
          </label>
          <button className="primary">Publish notice</button>
        </form>
      )}
      {message && <p className="form-message">{message}</p>}
      <div className="notice-list">
        {notices.length ? (
          notices.map((notice) => (
            <article key={notice.id}>
              <div>
                <small>{new Date(notice.published_at).toLocaleString()}</small>
                <h3>{notice.title}</h3>
                <p>{notice.body}</p>
              </div>
              {notice.allow_replies && <span>Replies enabled</span>}
            </article>
          ))
        ) : (
          <div className="empty">
            <span>♧</span>
            <h3>No notices yet</h3>
            <p>
              {role === "admin"
                ? "Publish your first school notice."
                : "Your school has not published any notices yet."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
type AttendanceData = {
  role: Role;
  sessions: { id: string; name: string }[];
  classes: { id: string; name: string }[];
  sections: { id: string; class_id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  assignments: {
    teacher_id: string;
    session_id: string;
    class_id: string;
    section_id: string;
    subject_id: string;
  }[];
  students: {
    id: string;
    admission_no: string;
    profiles: { full_name: string } | null;
  }[];
  enrollments?: {
    student_id: string;
    session_id: string;
    class_id: string;
    section_id: string;
    roll_no: string;
  }[];
  entries: {
    id: string;
    session_id: string;
    class_id: string;
    section_id: string;
    subject_id: string;
    teacher_id: string;
    held_on: string;
    topic: string | null;
  }[];
  records: { session_id: string; student_id: string; status: string }[];
};
function Attendance({ role }: { role: Role }) {
  const empty: AttendanceData = {
    role,
    sessions: [],
    classes: [],
    sections: [],
    subjects: [],
    assignments: [],
    students: [],
    enrollments: [],
    entries: [],
    records: [],
  };
  const [data, setData] = useState<AttendanceData>(empty);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState({
    sessionId: "",
    classId: "",
    sectionId: "",
    subjectId: "",
    teacherId: "",
  });
  const [statuses, setStatuses] = useState<Record<string, string>>({});
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/attendance");
    const b = await r.json();
    if (r.ok) setData({ ...empty, ...b });
    else setMessage(b.error ?? "Could not load attendance.");
  }
  useEffect(() => {
    load();
  }, []);
  const enrolled = data.students.filter((student) =>
    (data.enrollments ?? []).some(
      (row) =>
        row.student_id === student.id &&
        row.session_id === selected.sessionId &&
        row.class_id === selected.classId &&
        row.section_id === selected.sectionId,
    ),
  );
  useEffect(() => {
    setStatuses(Object.fromEntries(enrolled.map((x) => [x.id, "present"])));
  }, [
    selected.sessionId,
    selected.classId,
    selected.sectionId,
    data.students.length,
  ]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enrolled.length) {
      setMessage(
        "There are no active students enrolled in this class section.",
      );
      return;
    }
    const fd = new FormData(e.currentTarget);
    const r = await request("/attendance/sessions", {
      method: "POST",
      body: JSON.stringify({
        sessionId: selected.sessionId,
        classId: selected.classId,
        sectionId: selected.sectionId,
        subjectId: selected.subjectId,
        teacherId: selected.teacherId,
        heldOn: fd.get("heldOn"),
        topic: fd.get("topic"),
        records: enrolled.map((student) => ({
          studentId: student.id,
          status: statuses[student.id] ?? "present",
        })),
      }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not submit attendance.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  const label = (items: { id: string; name: string }[], id: string) =>
    items.find((x) => x.id === id)?.name ?? "—";
  if (role === "student" || role === "parent") {
    const total = data.records.length;
    const present = data.records.filter((x) =>
      ["present", "late"].includes(x.status),
    ).length;
    return (
      <section className="attendance">
        <div>
          <p className="eyebrow">ATTENDANCE</p>
          <h2>
            {role === "parent" ? "Children’s attendance" : "My attendance"}
          </h2>
          <p>Only recorded attendance sessions are shown here.</p>
        </div>
        <div className="attendance-summary">
          <article>
            <small>Recorded classes</small>
            <b>{total}</b>
          </article>
          <article>
            <small>Present / late</small>
            <b>{present}</b>
          </article>
          <article>
            <small>Attendance rate</small>
            <b>{total ? `${Math.round((present * 100) / total)}%` : "—"}</b>
          </article>
        </div>
        <article className="attendance-history">
          <h3>Attendance history</h3>
          {data.records.length ? (
            <List
              values={data.records.map((record) => {
                const entry = data.entries.find(
                  (x) => x.id === record.session_id,
                );
                return `${entry?.held_on ?? "—"} · ${label(data.subjects, entry?.subject_id ?? "")} · ${record.status}`;
              })}
            />
          ) : (
            <div className="empty">
              <span>✓</span>
              <h3>No attendance has been recorded yet</h3>
              <p>
                Your teacher will record attendance after class sessions begin.
              </p>
            </div>
          )}
        </article>
      </section>
    );
  }
  return (
    <section className="attendance">
      <div>
        <p className="eyebrow">ATTENDANCE MANAGEMENT</p>
        <h2>Record attendance for assigned classes</h2>
        <p>
          Only active students in the selected academic class section can be
          submitted.
        </p>
      </div>
      {message && <p className="form-message">{message}</p>}
      <form className="attendance-controls" onSubmit={submit}>
        <select
          required
          value={selected.sessionId}
          onChange={(e) =>
            setSelected({ ...selected, sessionId: e.target.value })
          }
        >
          <option value="">Academic session</option>
          {data.sessions.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          required
          value={selected.classId}
          onChange={(e) =>
            setSelected({ ...selected, classId: e.target.value })
          }
        >
          <option value="">Class</option>
          {data.classes.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          required
          value={selected.sectionId}
          onChange={(e) =>
            setSelected({ ...selected, sectionId: e.target.value })
          }
        >
          <option value="">Section</option>
          {data.sections
            .filter((x) => !selected.classId || x.class_id === selected.classId)
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </select>
        <select
          required
          value={selected.subjectId}
          onChange={(e) =>
            setSelected({ ...selected, subjectId: e.target.value })
          }
        >
          <option value="">Subject</option>
          {data.subjects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          required
          value={selected.teacherId}
          onChange={(e) =>
            setSelected({ ...selected, teacherId: e.target.value })
          }
        >
          <option value="">Faculty</option>
          {[
            ...new Set(
              data.assignments
                .filter(
                  (x) =>
                    (!selected.sessionId ||
                      x.session_id === selected.sessionId) &&
                    (!selected.classId || x.class_id === selected.classId) &&
                    (!selected.sectionId ||
                      x.section_id === selected.sectionId) &&
                    (!selected.subjectId ||
                      x.subject_id === selected.subjectId),
                )
                .map((x) => x.teacher_id),
            ),
          ].map((id) => (
            <option key={id} value={id}>
              {id === selected.teacherId
                ? "Selected faculty"
                : `Faculty ${id.slice(0, 8)}`}
            </option>
          ))}
        </select>
        <input name="heldOn" type="date" required />
        <input name="topic" placeholder="Topic (optional)" />
        <div className="attendance-students">
          {enrolled.length ? (
            enrolled.map((student) => (
              <label key={student.id}>
                <span>
                  {student.profiles?.full_name ?? student.admission_no}
                </span>
                <select
                  value={statuses[student.id] ?? "present"}
                  onChange={(e) =>
                    setStatuses({ ...statuses, [student.id]: e.target.value })
                  }
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late</option>
                  <option value="excused">Excused</option>
                  <option value="no_class">No class</option>
                </select>
              </label>
            ))
          ) : (
            <p className="muted">
              Choose a session, class and section with enrolled students.
            </p>
          )}
        </div>
        <button className="primary">Submit attendance</button>
      </form>
      <article className="attendance-history">
        <h3>Recent sessions</h3>
        <List
          values={data.entries.map(
            (x) =>
              `${x.held_on} · ${label(data.classes, x.class_id)} ${label(data.sections, x.section_id)} · ${label(data.subjects, x.subject_id)}${x.topic ? ` · ${x.topic}` : ""}`,
          )}
        />
      </article>
    </section>
  );
}
type FinanceData = {
  sessions: { id: string; name: string }[];
  classes: { id: string; name: string }[];
  students: {
    id: string;
    admission_no: string;
    profiles: { full_name: string } | null;
  }[];
  teachers: {
    id: string;
    employee_no: string;
    salary: number | null;
    profiles: { full_name: string } | null;
  }[];
  fees: {
    id: string;
    session_id: string;
    class_id: string;
    name: string;
    amount: number;
  }[];
  invoices: {
    id: string;
    student_id: string;
    session_id: string;
    due_on: string;
    status: string;
    amount: number;
    paid: number;
    outstanding: number;
  }[];
  payments: {
    id: string;
    invoice_id: string;
    amount: number;
    method: string;
    reference: string;
    paid_on: string;
  }[];
};
function Finance() {
  const empty: FinanceData = {
    sessions: [],
    classes: [],
    students: [],
    teachers: [],
    fees: [],
    invoices: [],
    payments: [],
  };
  const [data, setData] = useState<FinanceData>(empty);
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/finance");
    const b = await r.json();
    if (r.ok) setData(b);
    else setMessage(b.error ?? "Could not load finance data.");
  }
  useEffect(() => {
    load();
  }, []);
  async function submit(
    e: FormEvent<HTMLFormElement>,
    path: string,
    success: string,
  ) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request(path, {
      method: "POST",
      body: JSON.stringify(Object.fromEntries(fd.entries())),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? success);
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  async function saveSalary(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const teacherId = String(fd.get("teacherId"));
    const r = await request(`/finance/teachers/${teacherId}/salary`, {
      method: "PUT",
      body: JSON.stringify({ salary: fd.get("salary") }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not update salary.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  const student = (id: string) =>
    data.students.find((x) => x.id === id)?.profiles?.full_name ?? "Student";
  const session = (id: string) =>
    data.sessions.find((x) => x.id === id)?.name ?? "—";
  const money = (value: number) =>
    `₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
  return (
    <section className="finance">
      <div>
        <p className="eyebrow">FINANCE MANAGEMENT</p>
        <h2>Fees, invoices, payments and faculty salary</h2>
        <p>
          All amounts below are your school’s real Supabase records. Payments
          are prevented from exceeding the outstanding invoice balance.
        </p>
      </div>
      {message && <p className="form-message">{message}</p>}
      <div className="finance-forms">
        <article>
          <h3>Set class fee</h3>
          <form
            onSubmit={(e) =>
              submit(e, "/finance/fee-structures", "Fee structure created.")
            }
          >
            <select name="sessionId" defaultValue="" required>
              <option value="" disabled>
                Academic session
              </option>
              {data.sessions.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select name="classId" defaultValue="" required>
              <option value="" disabled>
                Class
              </option>
              {data.classes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <input name="name" placeholder="Tuition fee" required />
            <input
              name="amount"
              type="number"
              min="0"
              step="0.01"
              placeholder="Amount"
              required
            />
            <button className="primary">Save fee</button>
          </form>
        </article>
        <article>
          <h3>Issue student invoice</h3>
          <form
            onSubmit={(e) => submit(e, "/finance/invoices", "Invoice issued.")}
          >
            <select name="studentId" defaultValue="" required>
              <option value="" disabled>
                Student
              </option>
              {data.students.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.profiles?.full_name ?? x.admission_no}
                </option>
              ))}
            </select>
            <select name="sessionId" defaultValue="" required>
              <option value="" disabled>
                Academic session
              </option>
              {data.sessions.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <input name="dueOn" type="date" required />
            <input
              name="description"
              placeholder="Invoice description"
              required
            />
            <input
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="Amount"
              required
            />
            <select name="feeStructureId" defaultValue="">
              <option value="">No linked fee structure</option>
              {data.fees.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {money(x.amount)}
                </option>
              ))}
            </select>
            <button className="primary">Issue invoice</button>
          </form>
        </article>
        <article>
          <h3>Record a payment</h3>
          <form
            onSubmit={(e) =>
              submit(e, "/finance/payments", "Payment recorded.")
            }
          >
            <select name="invoiceId" defaultValue="" required>
              <option value="" disabled>
                Open invoice
              </option>
              {data.invoices
                .filter((x) => x.outstanding > 0)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {student(x.student_id)} · {money(x.outstanding)} due
                  </option>
                ))}
            </select>
            <input
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="Amount paid"
              required
            />
            <select name="method" defaultValue="cash" required>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="card">Card</option>
            </select>
            <input
              name="reference"
              placeholder="Receipt/reference number"
              required
            />
            <button className="primary">Record payment</button>
          </form>
        </article>
        <article>
          <h3>Set current faculty salary</h3>
          <form onSubmit={saveSalary}>
            <select name="teacherId" defaultValue="" required>
              <option value="" disabled>
                Faculty
              </option>
              {data.teachers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.profiles?.full_name ?? x.employee_no} ·{" "}
                  {money(Number(x.salary ?? 0))}
                </option>
              ))}
            </select>
            <input
              name="salary"
              type="number"
              min="0"
              step="0.01"
              placeholder="Monthly salary"
              required
            />
            <button className="primary">Save salary</button>
          </form>
        </article>
      </div>
      <article className="invoice-list">
        <h3>Invoices</h3>
        {data.invoices.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Session</th>
                  <th>Due date</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>Outstanding</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((x) => (
                  <tr key={x.id}>
                    <td>{student(x.student_id)}</td>
                    <td>{session(x.session_id)}</td>
                    <td>{x.due_on || "—"}</td>
                    <td>{money(x.amount)}</td>
                    <td>{money(x.paid)}</td>
                    <td>{money(x.outstanding)}</td>
                    <td>
                      <span className={x.outstanding ? "unpaid" : "paid"}>
                        {x.outstanding ? "Unpaid" : "Paid"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <span>₹</span>
            <h3>No invoices yet</h3>
            <p>Create a fee structure and issue the first invoice.</p>
          </div>
        )}
      </article>
    </section>
  );
}
type TimetableData = {
  rooms: { id: string; name: string }[];
  sessions: { id: string; name: string }[];
  classes: { id: string; name: string }[];
  sections: { id: string; class_id: string; name: string }[];
  subjects: { id: string; name: string; code: string }[];
  teachers: {
    id: string;
    employee_no: string;
    profiles: { full_name: string } | null;
  }[];
  entries: {
    id: string;
    session_id: string;
    weekday: number;
    starts_at: string;
    ends_at: string;
    class_id: string;
    section_id: string;
    subject_id: string;
    teacher_id: string;
    room_id: string;
  }[];
};
function Timetable() {
  const empty: TimetableData = {
    rooms: [],
    sessions: [],
    classes: [],
    sections: [],
    subjects: [],
    teachers: [],
    entries: [],
  };
  const [data, setData] = useState<TimetableData>(empty);
  const [message, setMessage] = useState("");
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/timetable");
    const body = await r.json();
    if (r.ok) setData(body);
    else setMessage(body.error ?? "Could not load timetable.");
  }
  useEffect(() => {
    load();
  }, []);
  async function createRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request("/timetable/rooms", {
      method: "POST",
      body: JSON.stringify({ name: fd.get("name") }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not create room.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  async function createEntry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await request("/timetable", {
      method: "POST",
      body: JSON.stringify({
        sessionId: fd.get("sessionId"),
        weekday: fd.get("weekday"),
        startsAt: fd.get("startsAt"),
        endsAt: fd.get("endsAt"),
        classId: fd.get("classId"),
        sectionId: fd.get("sectionId"),
        subjectId: fd.get("subjectId"),
        teacherId: fd.get("teacherId"),
        roomId: fd.get("roomId"),
      }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not create timetable entry.");
    if (r.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  const name = (items: { id: string; name: string }[], id: string) =>
    items.find((x) => x.id === id)?.name ?? "—";
  const faculty = (id: string) => {
    const teacher = data.teachers.find((x) => x.id === id);
    return teacher?.profiles?.full_name ?? teacher?.employee_no ?? "—";
  };
  const day = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  return (
    <section className="timetable">
      <div>
        <p className="eyebrow">TIMETABLE MANAGEMENT</p>
        <h2>Rooms and conflict-safe class schedules</h2>
        <p>
          Faculty must be assigned to the selected subject before you can
          timetable that lesson. Conflicting rooms, faculty and class sections
          are blocked.
        </p>
      </div>
      {message && <p className="form-message">{message}</p>}
      <div className="timetable-grid">
        <article>
          <h3>Add a room</h3>
          <form onSubmit={createRoom}>
            <input name="name" placeholder="Room 201 or Science Lab" required />
            <button className="primary">Add room</button>
          </form>
          <List values={data.rooms.map((room) => room.name)} />
        </article>
        <article className="schedule-form">
          <h3>Create timetable entry</h3>
          <form onSubmit={createEntry}>
            <select name="sessionId" required defaultValue="">
              <option value="" disabled>
                Academic session
              </option>
              {data.sessions.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select name="weekday" required defaultValue="">
              <option value="" disabled>
                Day
              </option>
              {day.map((x, index) => (
                <option key={x} value={index}>
                  {x}
                </option>
              ))}
            </select>
            <input name="startsAt" type="time" required />
            <input name="endsAt" type="time" required />
            <select name="classId" required defaultValue="">
              <option value="" disabled>
                Class
              </option>
              {data.classes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select name="sectionId" required defaultValue="">
              <option value="" disabled>
                Section
              </option>
              {data.sections.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <select name="subjectId" required defaultValue="">
              <option value="" disabled>
                Subject
              </option>
              {data.subjects.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({x.code})
                </option>
              ))}
            </select>
            <select name="teacherId" required defaultValue="">
              <option value="" disabled>
                Faculty
              </option>
              {data.teachers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.profiles?.full_name ?? x.employee_no}
                </option>
              ))}
            </select>
            <select name="roomId" required defaultValue="">
              <option value="" disabled>
                Room
              </option>
              {data.rooms.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
            <button className="primary">Save schedule</button>
          </form>
        </article>
      </div>
      <article className="schedule-list">
        <h3>Saved timetable entries</h3>
        {data.entries.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Time</th>
                  <th>Class</th>
                  <th>Subject</th>
                  <th>Faculty</th>
                  <th>Room</th>
                </tr>
              </thead>
              <tbody>
                {data.entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{day[entry.weekday]}</td>
                    <td>
                      {entry.starts_at.slice(0, 5)}–{entry.ends_at.slice(0, 5)}
                    </td>
                    <td>
                      {name(data.classes, entry.class_id)} ·{" "}
                      {name(data.sections, entry.section_id)}
                    </td>
                    <td>{name(data.subjects, entry.subject_id)}</td>
                    <td>{faculty(entry.teacher_id)}</td>
                    <td>{name(data.rooms, entry.room_id)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <span>◷</span>
            <h3>No timetable entries yet</h3>
            <p>
              Create rooms and a faculty assignment first, then schedule the
              lesson.
            </p>
          </div>
        )}
      </article>
    </section>
  );
}
function List({ values }: { values: string[] }) {
  return (
    <ul className="records">
      {values.length ? (
        values.map((v) => <li key={v}>{v}</li>)
      ) : (
        <li className="muted">No records yet</li>
      )}
    </ul>
  );
}
function Settings({
  onSaved,
  onLogoSaved,
}: {
  onSaved: (name: string) => void;
  onLogoSaved: (url: string | null) => void;
}) {
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [saved, setSaved] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  useEffect(() => {
    (async () => {
      const {
        data: { session },
      } = await supabase!.auth.getSession();
      if (!session) return;
      const response = await fetch(`${api}/settings/school`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (response.ok) {
        const data = (await response.json()) as {
          school_name: string;
          timezone: string;
          logoUrl?: string | null;
        };
        setName(data.school_name);
        setTimezone(data.timezone);
        setLogo(data.logoUrl ?? null);
      }
    })();
  }, [api]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaved("Saving…");
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    const response = await fetch(`${api}/settings/school`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ schoolName: name, timezone }),
    });
    const body = (await response.json()) as { error?: string };
    if (response.ok) {
      onSaved(name);
      setSaved("School details saved.");
    } else setSaved(body.error ?? "Could not save school details.");
  }
  async function uploadLogo(file: File) {
    if (file.size > 1024 * 1024) {
      setSaved("School logo must be 1 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const {
        data: { session },
      } = await supabase!.auth.getSession();
      const response = await fetch(`${api}/settings/school-logo`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session?.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ dataUrl: reader.result }),
      });
      const body = (await response.json()) as {
        logoUrl?: string;
        message?: string;
        error?: string;
      };
      if (response.ok) {
        setLogo(body.logoUrl ?? null);
        onLogoSaved(body.logoUrl ?? null);
        setSaved(body.message ?? "School logo saved.");
      } else setSaved(body.error ?? "Could not save school logo.");
    };
    reader.readAsDataURL(file);
  }
  return (
    <section className="settings">
      <div>
        <p className="eyebrow">ADMINISTRATION</p>
        <h2>School details</h2>
        <p>Update the name and logo shown in your portal sidebar.</p>
      </div>
      <form onSubmit={save}>
        <label>
          School name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Enter your school name"
            required
          />
        </label>
        <label>
          Timezone
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          >
            <option>Asia/Kolkata</option>
          </select>
        </label>
        <label>
          School logo <small>(PNG, JPEG or WebP, up to 1 MB)</small>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) =>
              e.target.files?.[0] && uploadLogo(e.target.files[0])
            }
          />
        </label>
        {logo && (
          <img
            className="school-logo-preview"
            src={logo}
            alt="Current school logo"
          />
        )}
        <button className="primary">Save school details</button>
        {saved && <p className="form-message">{saved}</p>}
      </form>
    </section>
  );
}
type Person = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatarUrl?: string | null;
  status: string;
  role: Role | "unassigned";
};
function People() {
  const [message, setMessage] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [editing, setEditing] = useState<Person | null>(null);
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<{
    profile: Person & { avatarUrl?: string | null };
    role: string;
    student?: { admission_no?: string } | null;
    teacher?: { employee_no?: string; department?: string | null; salary?: number | null } | null;
    guardian?: { name?: string } | null;
    admin?: { employee_no?: string } | null;
    enrollments: unknown[];
    teachingAssignments: unknown[];
    finance: { charged: number; paid: number; outstanding: number; invoices: number };
  } | null>(null);
  const api = import.meta.env.VITE_API_URL || "http://localhost:4000/api";
  async function request(path: string, options: RequestInit = {}) {
    const {
      data: { session },
    } = await supabase!.auth.getSession();
    return fetch(`${api}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${session?.access_token}`,
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  }
  async function load() {
    const r = await request("/people");
    if (r.ok) setPeople(await r.json());
  }
  useEffect(() => {
    load();
  }, []);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("Creating account…");
    const fd = new FormData(e.currentTarget);
    const response = await request("/people", {
      method: "POST",
      body: JSON.stringify({
        fullName: fd.get("fullName"),
        email: fd.get("email"),
        phone: fd.get("phone"),
        password: fd.get("password"),
        role: fd.get("role"),
      }),
    });
    const body = (await response.json()) as {
      message?: string;
      error?: string;
    };
    setMessage(body.message ?? body.error ?? "Could not create account.");
    if (response.ok) {
      e.currentTarget.reset();
      load();
    }
  }
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    const fd = new FormData(e.currentTarget);
    const r = await request(`/people/${editing.id}`, {
      method: "PUT",
      body: JSON.stringify({
        fullName: fd.get("fullName"),
        phone: fd.get("phone"),
        role: fd.get("role"),
      }),
    });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not update account.");
    if (r.ok) {
      setEditing(null);
      load();
    }
  }
  async function archive(id: string) {
    if (
      !confirm(
        "Archive this account? Their historical school records will be retained.",
      )
    )
      return;
    const r = await request(`/people/${id}/archive`, { method: "POST" });
    const b = (await r.json()) as { message?: string; error?: string };
    setMessage(b.message ?? b.error ?? "Could not archive account.");
    if (r.ok) load();
  }
  async function view(person: Person) {
    const r = await request(`/people/${person.id}/details`);
    const body = await r.json();
    if (r.ok) setViewing(body);
    else setMessage(body.error ?? "Could not load person details.");
  }
  const filtered = people.filter((person) => `${person.full_name} ${person.email} ${person.phone ?? ""} ${person.role}`.toLowerCase().includes(query.toLowerCase()));
  const groups: { role: Role; label: string }[] = [{ role: "student", label: "Students" }, { role: "teacher", label: "Faculty" }, { role: "parent", label: "Parents & guardians" }, { role: "admin", label: "Administrators" }];
  return (
    <section className="people">
      <div>
        <p className="eyebrow">PEOPLE MANAGEMENT</p>
        <h2>Create and manage school accounts</h2>
        <p>All records below are real data from your school workspace.</p>
      </div>
      <form onSubmit={create}>
        <label>
          Full name
          <input name="fullName" required />
        </label>
        <label>
          Email
          <input name="email" type="email" required />
        </label>
        <label>
          Mobile number
          <input name="phone" type="tel" />
        </label>
        <label>
          Account role
          <select name="role" defaultValue="student">
            <option value="student">Student</option>
            <option value="parent">Parent / Guardian</option>
            <option value="teacher">Faculty</option>
            <option value="admin">Administrator</option>
          </select>
        </label>
        <label>
          Temporary password
          <input name="password" type="password" minLength={8} required />
        </label>
        <button className="primary">Create account</button>
      </form>
      {message && <p className="form-message">{message}</p>}
      <div className="directory-toolbar"><label>Search people<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, phone or role" /></label><b>{filtered.length} result{filtered.length === 1 ? "" : "s"}</b></div>
      <div className="people-groups">{groups.map((group) => { const records = filtered.filter((person) => person.role === group.role); return <section className="people-list" key={group.role}><h3>{group.label} <span>({records.length})</span></h3>{records.length ? records.map((person) => <article key={person.id}><button className="person-summary" onClick={() => view(person)}><span className="directory-avatar">{person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : initials(person.full_name)}</span><span><b>{person.full_name}</b><small>{person.email}</small><em>{person.phone || "No phone"} · {person.status}</em></span></button><button className="outline" onClick={() => setEditing(person)}>Edit</button><button className="danger-button" onClick={() => archive(person.id)}>Archive</button></article>) : <p className="muted">No {group.label.toLowerCase()} found.</p>}</section>; })}</div>
      <FamilyLinks />
      {editing && (
        <div className="edit-sheet">
          <form onSubmit={update}>
            <h3>Edit {editing.full_name}</h3>
            <label>
              Full name
              <input
                name="fullName"
                defaultValue={editing.full_name}
                required
              />
            </label>
            <label>
              Mobile number
              <input name="phone" defaultValue={editing.phone ?? ""} />
            </label>
            <label>
              Role
              <select name="role" defaultValue={editing.role}>
                <option value="student">Student</option>
                <option value="parent">Parent / Guardian</option>
                <option value="teacher">Faculty</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
            <button className="primary">Save person</button>
            <button
              type="button"
              className="link"
              onClick={() => setEditing(null)}
            >
              Cancel
            </button>
          </form>
        </div>
      )}
      {viewing && <div className="edit-sheet"><section className="person-detail"><button className="detail-close" onClick={() => setViewing(null)}>×</button><div className="detail-hero"><span className="detail-avatar">{viewing.profile.avatarUrl ? <img src={viewing.profile.avatarUrl} alt="" /> : initials(viewing.profile.full_name)}</span><div><h2>{viewing.profile.full_name}</h2><p>{viewing.role} · {viewing.profile.status}</p><small>{viewing.profile.email} · {viewing.profile.phone || "No phone"}</small></div></div><div className="detail-grid"><Info title="Account" rows={[["Role", viewing.role], ["Email", viewing.profile.email], ["Mobile", viewing.profile.phone || "Not set"], ["Status", viewing.profile.status]]}/><Info title={viewing.role === "teacher" ? "Employment & salary" : viewing.role === "student" ? "Student & fees" : "School details"} rows={viewing.role === "teacher" ? [["Employee ID", viewing.teacher?.employee_no || "Not set"], ["Department", viewing.teacher?.department || "Not set"], ["Current salary", `₹${Number(viewing.teacher?.salary || 0).toLocaleString("en-IN")}`], ["Teaching assignments", String(viewing.teachingAssignments.length)]] : viewing.role === "student" ? [["Admission no.", viewing.student?.admission_no || "Not set"], ["Enrollments", String(viewing.enrollments.length)], ["Invoices", String(viewing.finance.invoices)], ["Outstanding fees", `₹${viewing.finance.outstanding.toLocaleString("en-IN")}`]] : [["School role", viewing.role], ["Account ID", viewing.admin?.employee_no || "Not set"], ["Paid fees", `₹${viewing.finance.paid.toLocaleString("en-IN")}`], ["Outstanding fees", `₹${viewing.finance.outstanding.toLocaleString("en-IN")}`]]}/><Info title="Finance" rows={[["Total billed", `₹${viewing.finance.charged.toLocaleString("en-IN")}`], ["Total paid", `₹${viewing.finance.paid.toLocaleString("en-IN")}`], ["Outstanding", `₹${viewing.finance.outstanding.toLocaleString("en-IN")}`], ["Invoices", String(viewing.finance.invoices)]]}/></div></section></div>}
    </section>
  );
}
function RoleRecords({title,subtitle,children}:{title:string;subtitle:string;children:React.ReactNode}){return <section className="role-records"><div><p className="eyebrow">MY SCHOOL RECORDS</p><h2>{title}</h2><p>{subtitle}</p></div>{children}</section>}
function TeacherSubjects(){const [data,setData]=useState<{teacher:{employee_no:string;department:string|null;salary:number|null};assignments:{id:string;session_id:string;class_id:string;section_id:string;subject_id:string}[];sessions:{id:string;name:string}[];classes:{id:string;name:string}[];sections:{id:string;name:string}[];subjects:{id:string;name:string;code:string}[]} | null>(null);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/teacher/subjects`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setData(body);else setError(body.error??'Could not load faculty subjects.')} )()},[api]);const name=(items:{id:string;name:string}[],id:string)=>items.find(x=>x.id===id)?.name??'—';return <RoleRecords title="My subjects & employment" subtitle="These subjects and salary are controlled by your school administrator.">{error&&<p className="form-message">{error}</p>}{data?<><div className="record-stats"><article><small>Employee ID</small><b>{data.teacher.employee_no}</b></article><article><small>Department</small><b>{data.teacher.department||'Not set'}</b></article><article><small>Current monthly salary</small><b>₹{Number(data.teacher.salary||0).toLocaleString('en-IN')}</b></article></div><div className="record-list">{data.assignments.length?data.assignments.map(assignment=><article key={assignment.id}><span>▤</span><div><h3>{name(data.subjects,assignment.subject_id)}</h3><p>{name(data.classes,assignment.class_id)} · {name(data.sections,assignment.section_id)} · {name(data.sessions,assignment.session_id)}</p></div></article>):<div className="empty"><span>▤</span><h3>No teaching assignments</h3><p>Ask the administrator to assign your subject, class and section in Academics.</p></div>}</div></>:<div className="empty"><span>○</span><h3>Loading records</h3></div>}</RoleRecords>}
function StudentFees(){const [data,setData]=useState<{invoices:{id:string;due_on:string;status:string;amount:number;paid:number;outstanding:number;lines:{description:string;amount:number}[]}[];totalOutstanding:number;totalPaid:number}|null>(null);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/student/fees`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setData(body);else setError(body.error??'Could not load fee records.')} )()},[api]);const money=(n:number)=>`₹${n.toLocaleString('en-IN',{minimumFractionDigits:2})}`;return <RoleRecords title="My fees" subtitle="Your invoice and payment history is shown here. Contact your school office for payment arrangements.">{error&&<p className="form-message">{error}</p>}{data?<><div className="record-stats"><article><small>Total paid</small><b className="paid-text">{money(data.totalPaid)}</b></article><article><small>Outstanding balance</small><b className="unpaid-text">{money(data.totalOutstanding)}</b></article></div><div className="record-list">{data.invoices.length?data.invoices.map(invoice=><article key={invoice.id}><span>₹</span><div><h3>{money(invoice.amount)} · {invoice.outstanding?`Due ${money(invoice.outstanding)}`:'Paid in full'}</h3><p>Due: {invoice.due_on||'Not set'} · Paid: {money(invoice.paid)}</p>{invoice.lines.map(line=><small key={line.description}>{line.description}: {money(Number(line.amount))}</small>)}</div><em className={invoice.outstanding?'unpaid':'paid'}>{invoice.outstanding?'Unpaid':'Paid'}</em></article>):<div className="empty"><span>₹</span><h3>No fee invoices</h3><p>Your school has not issued a fee invoice yet.</p></div>}</div></>:<div className="empty"><span>○</span><h3>Loading fees</h3></div>}</RoleRecords>}
function AuditLogs(){const [logs,setLogs]=useState<{id:number;action:string;entity_type:string;created_at:string;profiles?:{full_name:string}|null}[]>([]);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/audit-logs`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setLogs(body);else setError(body.error??'Could not load audit logs.')} )()},[api]);return <RoleRecords title="Audit logs" subtitle="A protected record of sensitive school changes.">{error&&<p className="form-message">{error}</p>}<div className="record-list">{logs.length?logs.map(log=><article key={log.id}><span>◷</span><div><h3>{log.action} {log.entity_type}</h3><p>{log.profiles?.full_name||'System'} · {new Date(log.created_at).toLocaleString()}</p></div></article>):<div className="empty"><span>◷</span><h3>No logged actions yet</h3></div>}</div></RoleRecords>}
function FamilyLinks(){const [data,setData]=useState<{students:any[];guardians:any[];links:any[]}>({students:[],guardians:[],links:[]});const [message,setMessage]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';async function request(path:string,options:RequestInit={}){const {data:{session}}=await supabase!.auth.getSession();return fetch(`${api}${path}`,{...options,headers:{Authorization:`Bearer ${session?.access_token}`,'Content-Type':'application/json',...(options.headers||{})}})}async function load(){const r=await request('/people/family-links');const body=await r.json();if(r.ok)setData(body);else setMessage(body.error??'Could not load family links.')}useEffect(()=>{load()},[]);async function add(e:FormEvent<HTMLFormElement>){e.preventDefault();const fd=new FormData(e.currentTarget);const r=await request('/people/family-links',{method:'POST',body:JSON.stringify({studentId:fd.get('studentId'),guardianId:fd.get('guardianId'),relationship:fd.get('relationship'),isPrimary:fd.get('isPrimary')==='on'})});const body=await r.json();setMessage(body.message??body.error??'Could not save link.');if(r.ok){e.currentTarget.reset();load()}}async function remove(link:any){if(!confirm('Remove this parent-child connection?'))return;const r=await request(`/people/family-links/${link.student_id}/${link.guardian_id}`,{method:'DELETE'});const body=await r.json();setMessage(body.message??body.error??'Could not remove link.');if(r.ok)load()}const studentName=(id:string)=>{const student=data.students.find(x=>x.id===id);return student?`${student.profiles?.full_name??'Student'} · ${student.admission_no}`:'Student'};const guardianName=(id:string)=>data.guardians.find(x=>x.id===id)?.name??'Parent / guardian';return <section className="family-links"><div><p className="eyebrow">PARENT CONNECTIONS</p><h2>Link students to parent accounts</h2><p>Parents see only the children explicitly linked here.</p></div><form onSubmit={add}><label>Student<select name="studentId" required defaultValue=""><option value="" disabled>Select student</option>{data.students.filter(s=>s.profiles?.status==='active').map(s=><option key={s.id} value={s.id}>{s.profiles?.full_name} · {s.admission_no}</option>)}</select></label><label>Parent / guardian<select name="guardianId" required defaultValue=""><option value="" disabled>Select parent account</option>{data.guardians.filter(g=>g.profiles?.status==='active').map(g=><option key={g.id} value={g.id}>{g.name} · {g.email}</option>)}</select></label><label>Relationship<input name="relationship" required placeholder="Mother, father, guardian…"/></label><label className="check-label"><input type="checkbox" name="isPrimary"/> Primary contact</label><button className="primary">Link parent and student</button></form>{message&&<p className="form-message">{message}</p>}<div className="family-link-list">{data.links.length?data.links.map(link=><article key={`${link.student_id}-${link.guardian_id}`}><span>⇄</span><div><b>{studentName(link.student_id)}</b><p>{guardianName(link.guardian_id)} · {link.relationship}{link.is_primary?' · Primary contact':''}</p></div><button className="danger-button" onClick={()=>remove(link)}>Unlink</button></article>):<p className="muted">No parent-child accounts are linked yet.</p>}</div></section>}
function MySchedule({role}:{role:Role}){const [entries,setEntries]=useState<{id:string;weekday:number;starts_at:string;ends_at:string}[]>([]);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/my/schedule`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setEntries(body.entries??[]);else setError(body.error??'Could not load your schedule.');})()},[api]);const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];return <RoleRecords title={role==='parent'?"Child's schedule":"My schedule"} subtitle="Only lessons relevant to this portal are shown.">{error&&<p className="form-message">{error}</p>}<div className="record-list">{entries.length?entries.map(entry=><article key={entry.id}><span>◷</span><div><h3>{days[entry.weekday]} · {entry.starts_at.slice(0,5)} – {entry.ends_at.slice(0,5)}</h3><p>Subject and room information are managed in the school timetable.</p></div></article>):<div className="empty"><span>◷</span><h3>No scheduled classes yet</h3><p>The administrator must create the academic enrollment and timetable first.</p></div>}</div></RoleRecords>}
function ParentChildren({feesOnly=false}:{feesOnly?:boolean}){const [children,setChildren]=useState<{id:string;full_name:string;admission_no:string;avatarUrl?:string|null;fee:{paid:number;outstanding:number};attendance:{percent:number|null};results:{published:number;average:number|null}}[]>([]);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/parent/children`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setChildren(body.children??[]);else setError(body.error??'Could not load child records.');})()},[api]);const money=(n:number)=>`₹${Number(n).toLocaleString('en-IN',{minimumFractionDigits:2})}`;return <RoleRecords title={feesOnly?"Child fee overview":"My children"} subtitle="Child details are available after the administrator links the guardian and student accounts.">{error&&<p className="form-message">{error}</p>}<div className="record-list">{children.length?children.map(child=><article key={child.id}><span>{child.avatarUrl?<img src={child.avatarUrl} alt=""/>:initials(child.full_name)}</span><div><h3>{child.full_name} · {child.admission_no}</h3><p>{feesOnly?`Paid ${money(child.fee.paid)} · Outstanding ${money(child.fee.outstanding)}`:`Attendance: ${child.attendance.percent===null?'Not recorded':`${child.attendance.percent}%`} · Results: ${child.results.average===null?'Not published':`${child.results.average.toFixed(1)} average`} · Fee balance: ${money(child.fee.outstanding)}`}</p></div><em className={child.fee.outstanding?'unpaid':'paid'}>{child.fee.outstanding?'Payment due':'Paid'}</em></article>):<div className="empty"><span>♙</span><h3>No linked children</h3><p>Ask the administrator to link the child in the academic records.</p></div>}</div></RoleRecords>}
function TeacherStudents(){const [students,setStudents]=useState<{id:string;name:string;avatarUrl?:string|null;admissionNo:string;rollNo:string;className:string;sectionName:string;parentName:string;parentPhone:string}[]>([]);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/teacher/students`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setStudents(body);else setError(body.error??'Could not load your class lists.');})()},[api]);return <RoleRecords title="My students" subtitle="Only active students in your assigned classes and sections are shown.">{error&&<p className="form-message">{error}</p>}<div className="record-list">{students.length?students.map(student=><article key={student.id}><span>{student.avatarUrl?<img src={student.avatarUrl} alt=""/>:initials(student.name)}</span><div><h3>{student.name} · Roll {student.rollNo}</h3><p>{student.className} · {student.sectionName} · Admission {student.admissionNo}</p><small>Parent: {student.parentName} · {student.parentPhone}</small></div></article>):<div className="empty"><span>♙</span><h3>No students assigned yet</h3><p>Ask the administrator to create active enrollments for your assigned classes.</p></div>}</div></RoleRecords>}
function Quizzes({role}:{role:Role}){const [data,setData]=useState<{quizzes:any[];assignments:any[]}>({quizzes:[],assignments:[]});const [message,setMessage]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';const load=async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/quizzes`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setData(body);else setMessage(body.error??'Could not load quizzes.')};useEffect(()=>{load()},[]);async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const options=[f.get('a'),f.get('b'),f.get('c'),f.get('d')].filter(Boolean);const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/quizzes`,{method:'POST',headers:{Authorization:`Bearer ${session?.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({assignmentId:f.get('assignmentId'),topic:f.get('topic'),opensAt:f.get('opensAt'),closesAt:f.get('closesAt'),questions:[{question:f.get('question'),marks:1,options,correctIndex:Number(f.get('correct'))}]})});const body=await r.json();setMessage(body.message??body.error??'Could not publish quiz.');if(r.ok){e.currentTarget.reset();load()}}return <RoleRecords title="Online quizzes" subtitle={role==='teacher'?'Create a timed multiple-choice quiz for one of your assigned classes.':'Quizzes published for your active class appear here.'}>{message&&<p className="form-message">{message}</p>}{role==='teacher'&&<form className="assignment-form" onSubmit={create}><select name="assignmentId" required defaultValue=""><option value="" disabled>Select teaching assignment</option>{data.assignments.map(a=><option key={a.id} value={a.id}>Assigned class · {a.class_id.slice(0,8)}</option>)}</select><input name="topic" required placeholder="Quiz topic"/><input name="opensAt" type="datetime-local" required/><input name="closesAt" type="datetime-local" required/><textarea name="question" required placeholder="Question"/><input name="a" required placeholder="Option A"/><input name="b" required placeholder="Option B"/><input name="c" placeholder="Option C"/><input name="d" placeholder="Option D"/><select name="correct" defaultValue="0"><option value="0">Correct: option A</option><option value="1">Correct: option B</option><option value="2">Correct: option C</option><option value="3">Correct: option D</option></select><button className="primary">Publish quiz</button></form>}<div className="record-list">{data.quizzes.length?data.quizzes.map(q=><article key={q.id}><span>?</span><div><h3>{q.topic} · {q.total_marks} marks</h3><p>Opens {new Date(q.opens_at).toLocaleString()} · Closes {new Date(q.closes_at).toLocaleString()}</p><small>{q.questions.length} question{q.questions.length===1?'':'s'}</small></div></article>):<div className="empty"><span>?</span><h3>No quizzes yet</h3><p>{role==='teacher'?'Publish the first quiz for your class.':'Your faculty has not published a quiz yet.'}</p></div>}</div></RoleRecords>}
function Promotions(){const [data,setData]=useState<any>({sessions:[],classes:[],sections:[],enrollments:[],students:[]});const [message,setMessage]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';const load=async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/promotions`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const b=await r.json();if(r.ok)setData(b);else setMessage(b.error??'Could not load promotions.')};useEffect(()=>{load()},[]);async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);if(!confirm('Promote this student? Their current enrollment will be preserved as academic history.'))return;const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/promotions`,{method:'POST',headers:{Authorization:`Bearer ${session?.access_token}`,'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(f.entries()))});const b=await r.json();setMessage(b.message??b.error??'Could not promote student.');if(r.ok){e.currentTarget.reset();load()}}const student=(id:string)=>data.students.find((item:any)=>item.id===id);return <RoleRecords title="Student promotions" subtitle="Create a new active enrollment for the next session while keeping the old academic record unchanged.">{message&&<p className="form-message">{message}</p>}<form className="assignment-form" onSubmit={submit}><select name="enrollmentId" required defaultValue=""><option value="" disabled>Select active student enrollment</option>{data.enrollments.map((row:any)=><option value={row.id} key={row.id}>{student(row.student_id)?.profiles?.full_name??'Student'} · {student(row.student_id)?.admission_no??'—'} · Roll {row.roll_no}</option>)}</select><select name="targetSessionId" required defaultValue=""><option value="" disabled>Target session</option>{data.sessions.map((row:any)=><option value={row.id} key={row.id}>{row.name}</option>)}</select><select name="targetClassId" required defaultValue=""><option value="" disabled>Target class</option>{data.classes.map((row:any)=><option value={row.id} key={row.id}>{row.name}</option>)}</select><select name="targetSectionId" required defaultValue=""><option value="" disabled>Target section</option>{data.sections.map((row:any)=><option value={row.id} key={row.id}>{row.name}</option>)}</select><input name="rollNo" required placeholder="New roll number"/><button className="primary">Promote student</button></form><div className="empty"><span>↗</span><h3>Promotion preserves history</h3><p>Attendance, results and fees stay linked to the original academic session.</p></div></RoleRecords>}
function Reports(){const [data,setData]=useState<any>(null);const [error,setError]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';useEffect(()=>{(async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/reports/overview`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok)setData(body);else setError(body.error??'Could not load school reports.')})()},[api]);const money=(value:number)=>`₹${Number(value||0).toLocaleString('en-IN',{minimumFractionDigits:2})}`;return <RoleRecords title="School reports" subtitle="Live operational totals calculated from your school records.">{error&&<p className="form-message">{error}</p>}{data?<><div className="record-stats"><article><small>Students</small><b>{data.students}</b></article><article><small>Faculty</small><b>{data.teachers}</b></article><article><small>Active enrollments</small><b>{data.activeEnrollments}</b></article><article><small>Attendance</small><b>{data.attendancePercent===null?'—':`${data.attendancePercent}%`}</b></article><article><small>Collected fees</small><b className="paid-text">{money(data.collected)}</b></article><article><small>Outstanding fees</small><b className="unpaid-text">{money(data.outstanding)}</b></article></div><div className="record-list"><article><span>◉</span><div><h3>Examination results</h3><p>{data.examinations} examinations · {data.publishedResults} published results · Average mark {data.averageMark===null?'—':Number(data.averageMark).toFixed(1)}</p></div></article><article><span>₹</span><div><h3>Fee position</h3><p>Billed {money(data.billed)} · Collected {money(data.collected)} · Outstanding {money(data.outstanding)}</p></div></article></div></>:<div className="empty"><span>○</span><h3>Loading reports</h3></div>}</RoleRecords>}
function Notifications(){const [items,setItems]=useState<any[]>([]);const [message,setMessage]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';const load=async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/notifications`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const b=await r.json();if(r.ok)setItems(b);else setMessage(b.error??'Could not load notifications.')};useEffect(()=>{load();const tick=window.setInterval(load,15000);return()=>window.clearInterval(tick)},[]);async function read(id:string){const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/notifications/${id}/read`,{method:'PATCH',headers:{Authorization:`Bearer ${session?.access_token}`}});if(r.ok)load()}return <RoleRecords title="Notifications" subtitle="Updates for your school account refresh automatically.">{message&&<p className="form-message">{message}</p>}<div className="record-list">{items.length?items.map(item=><article key={item.id}><span>●</span><div><h3>{item.title}</h3><p>{item.body}</p><small>{new Date(item.created_at).toLocaleString()}</small></div>{!item.read_at&&<button className="outline" onClick={()=>read(item.id)}>Mark read</button>}</article>):<div className="empty"><span>○</span><h3>No notifications</h3><p>New school updates will appear here.</p></div>}</div></RoleRecords>}
function Syllabus({role}:{role:Role}){const [data,setData]=useState<{assignments:any[];syllabi:any[]}>({assignments:[],syllabi:[]});const [selected,setSelected]=useState('');const [outline,setOutline]=useState('');const [message,setMessage]=useState('');const api=import.meta.env.VITE_API_URL||'http://localhost:4000/api';const load=async()=>{const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/syllabi`,{headers:{Authorization:`Bearer ${session?.access_token}`}});const body=await r.json();if(r.ok){setData(body);if(!selected&&body.assignments[0])setSelected(body.assignments[0].id)}else setMessage(body.error??'Could not load syllabi.')};useEffect(()=>{load()},[]);useEffect(()=>{const current=data.syllabi.find(s=>s.teacher_assignment_id===selected);setOutline(current?.outline??'')},[selected,data.syllabi]);async function save(e:FormEvent){e.preventDefault();const {data:{session}}=await supabase!.auth.getSession();const r=await fetch(`${api}/syllabi/${selected}`,{method:'PUT',headers:{Authorization:`Bearer ${session?.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({outline})});const body=await r.json();setMessage(body.message??body.error??'Could not publish syllabus.');if(r.ok)load()}return <RoleRecords title="Subject syllabus" subtitle={role==='teacher'?'Publish the learning plan for each assigned class.':'Your class learning plans, published by faculty.'}>{message&&<p className="form-message">{message}</p>}{role==='teacher'&&<form className="assignment-form" onSubmit={save}><select value={selected} onChange={e=>setSelected(e.target.value)} required><option value="" disabled>Select assigned class</option>{data.assignments.map(a=><option value={a.id} key={a.id}>Class assignment · {a.class_id.slice(0,8)}</option>)}</select><textarea required minLength={10} rows={12} value={outline} onChange={e=>setOutline(e.target.value)} placeholder="Add topics, chapters, learning goals and resources. Students will see this exactly as published."/><button className="primary" disabled={!selected}>Publish syllabus</button></form>}<div className="record-list">{role!=='teacher'&&data.syllabi.length?data.syllabi.map(s=><article key={s.id}><span>▤</span><div><h3>Class syllabus</h3><p style={{whiteSpace:'pre-wrap'}}>{s.outline}</p><small>Updated {new Date(s.updated_at).toLocaleString()}</small></div></article>):role!=='teacher'&&<div className="empty"><span>▤</span><h3>No syllabus published</h3><p>Your faculty will publish the subject plan here.</p></div>}</div></RoleRecords>}
type QuizQuestionDraft = { question: string; options: string[]; correctIndex: number };
function QuizWorkspace({role}:{role:Role}) {
  const blankQuestion = (): QuizQuestionDraft => ({ question: '', options: ['', '', '', ''], correctIndex: 0 });
  const [data, setData] = useState<{ quizzes: any[]; assignments: any[] }>({ quizzes: [], assignments: [] });
  const [questions, setQuestions] = useState<QuizQuestionDraft[]>([blankQuestion()]);
  const [message, setMessage] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const api = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
  const load = async () => { const { data: { session } } = await supabase!.auth.getSession(); const r = await fetch(`${api}/quizzes`, { headers: { Authorization: `Bearer ${session?.access_token}` } }); const body = await r.json(); if (r.ok) setData(body); else setMessage(body.error ?? 'Could not load quizzes.'); };
  useEffect(() => { load(); const refresh = window.setInterval(load, 15000); return () => window.clearInterval(refresh); }, []);
  const changeQuestion = (index: number, key: 'question' | 'correctIndex', value: string | number) => setQuestions((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item));
  const changeOption = (questionIndex: number, optionIndex: number, value: string) => setQuestions((current) => current.map((item, itemIndex) => itemIndex === questionIndex ? { ...item, options: item.options.map((option, index) => index === optionIndex ? value : option) } : item));
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const { data: { session } } = await supabase!.auth.getSession();
    const response = await fetch(`${api}/quizzes`, { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ assignmentId: form.get('assignmentId'), topic: form.get('topic'), opensAt: form.get('opensAt'), closesAt: form.get('closesAt'), questions }) });
    const body = await response.json(); setMessage(body.message ?? body.error ?? 'Could not publish quiz.'); if (response.ok) { event.currentTarget.reset(); setQuestions([blankQuestion()]); load(); }
  }
  async function submit(quiz: any) { const unanswered = quiz.questions.some((question: any) => !answers[question.id]); if (unanswered) { setMessage('Please answer every question before submitting.'); return; } if (!confirm('Submit this quiz? You cannot change answers afterwards.')) return; setSubmitting(quiz.id); const { data: { session } } = await supabase!.auth.getSession(); const response = await fetch(`${api}/quizzes/${quiz.id}/submit`, { method: 'POST', headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ answers: quiz.questions.map((question: any) => ({ questionId: question.id, optionId: answers[question.id] })) }) }); const body = await response.json(); setSubmitting(null); setMessage(body.message ?? body.error ?? 'Could not submit quiz.'); if (response.ok) { setAnswers({}); load(); } }
  const now = Date.now(); const live = (quiz: any) => new Date(quiz.opens_at).getTime() <= now && new Date(quiz.closes_at).getTime() >= now;
  return <RoleRecords title="Online quizzes" subtitle={role === 'teacher' ? 'Build a timed quiz with as many questions as you need.' : 'Quizzes published for your active class appear here.'}>
    {message && <p className="form-message">{message}</p>}
    {role === 'teacher' && <form className="assignment-form" onSubmit={create}>
      <select name="assignmentId" required defaultValue=""><option value="" disabled>Select teaching assignment</option>{data.assignments.map((assignment) => <option key={assignment.id} value={assignment.id}>Assigned class · {assignment.class_id.slice(0, 8)}</option>)}</select>
      <input name="topic" required placeholder="Quiz topic" /><input name="opensAt" type="datetime-local" required /><input name="closesAt" type="datetime-local" required />
      {questions.map((question, questionIndex) => <fieldset className="quiz-question" key={questionIndex}><legend>Question {questionIndex + 1}</legend><textarea required value={question.question} onChange={(event) => changeQuestion(questionIndex, 'question', event.target.value)} placeholder="Write the question" />{question.options.map((option, optionIndex) => <label key={optionIndex}><input required value={option} onChange={(event) => changeOption(questionIndex, optionIndex, event.target.value)} placeholder={`Option ${String.fromCharCode(65 + optionIndex)}`} /><input type="radio" name={`correct-${questionIndex}`} checked={question.correctIndex === optionIndex} onChange={() => changeQuestion(questionIndex, 'correctIndex', optionIndex)} /> Correct</label>)}{questions.length > 1 && <button type="button" className="link" onClick={() => setQuestions((current) => current.filter((_, index) => index !== questionIndex))}>Remove question</button>}</fieldset>)}
      <button type="button" className="outline" onClick={() => setQuestions((current) => [...current, blankQuestion()])}>+ Add another question</button><button className="primary">Publish quiz ({questions.length} question{questions.length === 1 ? '' : 's'})</button>
    </form>}
    <div className="quiz-list">{data.quizzes.length ? data.quizzes.map((quiz) => <article className="quiz-card" key={quiz.id}><div className="quiz-card-head"><span>?</span><div><h3>{quiz.topic}</h3><p>{quiz.questions.length} questions · {quiz.total_marks} marks</p></div><b className={quiz.attempt ? 'quiz-status done' : live(quiz) ? 'quiz-status live' : 'quiz-status'}>{quiz.attempt ? `Scored ${quiz.attempt.score}/${quiz.total_marks}` : live(quiz) ? 'Live now' : new Date(quiz.opens_at).getTime() > now ? 'Upcoming' : 'Closed'}</b></div><p className="quiz-time">Open: {new Date(quiz.opens_at).toLocaleString()} · Deadline: {new Date(quiz.closes_at).toLocaleString()}</p>{role === 'student' && !quiz.attempt && live(quiz) && (activeQuizId === quiz.id ? <div className="quiz-attempt"><div className="quiz-attempt-top"><b>Answer all questions</b><button className="link" onClick={() => setActiveQuizId(null)}>Save and exit</button></div>{quiz.questions.map((question: any, questionIndex: number) => <fieldset key={question.id}><legend>{questionIndex + 1}. {question.question}</legend>{question.options.map((option: any) => <label key={option.id} className={answers[question.id] === option.id ? 'selected' : ''}><input type="radio" name={question.id} checked={answers[question.id] === option.id} onChange={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))} />{option.option_text}</label>)}</fieldset>)}<button className="primary" disabled={submitting === quiz.id} onClick={() => submit(quiz)}>{submitting === quiz.id ? 'Submitting…' : 'Submit quiz'}</button></div> : <button className="primary quiz-start" onClick={() => setActiveQuizId(quiz.id)}>Start quiz</button>)}{role === 'student' && quiz.attempt && <details className="quiz-review"><summary>View answers and review</summary>{quiz.questions.map((question: any, index: number) => <div key={question.id}><b>{index + 1}. {question.question}</b>{question.options.map((option: any) => <p className={option.id === question.selectedOptionId ? option.is_correct ? 'answer correct' : 'answer incorrect' : option.is_correct ? 'answer correct' : 'answer'} key={option.id}>{option.option_text}{option.id === question.selectedOptionId ? ' · Your answer' : ''}{option.is_correct ? ' · Correct answer' : ''}</p>)}</div>)}</details>}{(role === 'teacher' || role === 'admin') && <details className="quiz-review"><summary>View student attempts ({quiz.attempts?.length ?? 0})</summary>{quiz.attempts?.length ? <div className="quiz-results">{quiz.attempts.map((attempt: any) => <p key={attempt.id}><b>{attempt.student?.profiles?.full_name ?? 'Student'}</b><span>{attempt.student?.admission_no ?? '—'}</span><em>{attempt.score}/{quiz.total_marks}</em><small>{new Date(attempt.submitted_at).toLocaleString()}</small></p>)}</div> : <p className="muted">No student has submitted yet.</p>}</details>}{role === 'student' && !quiz.attempt && !live(quiz) && <small className="muted">{new Date(quiz.opens_at).getTime() > now ? 'This quiz will open at the scheduled time. This page updates automatically.' : 'The deadline has passed.'}</small>}</article>) : <div className="empty"><span>?</span><h3>No quizzes yet</h3><p>{role === 'teacher' ? 'Publish the first quiz for your class.' : 'Your faculty has not published a quiz yet.'}</p></div>}</div>
  </RoleRecords>;
}
function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
function symbol(page: string) {
  return (
    (
      {
        Dashboard: "⌂",
        People: "♙",
        Academics: "▤",
        Timetable: "◷",
        Attendance: "✓",
        Examinations: "◉",
        Finance: "₹",
        Notices: "♧",
        Reports: "▧",
        Settings: "⚙",
      } as Record<string, string>
    )[page] ?? "○"
  );
}
