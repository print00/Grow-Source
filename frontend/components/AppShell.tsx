"use client";

import { Building2, Loader2, LockKeyhole, UserPlus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { backend, workspace, entries, upload, type Restaurant } from "../lib/api";
import { report, type Row } from "../lib/books";
import { RestaurantDashboard } from "./RestaurantDashboard";

export function AppShell() {
  const [user,setUser] = useState("");
  const [restaurant,setRestaurant] = useState<Restaurant|null>(null);
  const [rows,setRows] = useState<Row[]>([]);
  const [month,setMonth] = useState("");
  const [loading,setLoading] = useState(true);
  const [problem,setProblem] = useState("");

  async function load() {
    const {data:{session}} = await backend().auth.getSession();
    if (!session) return;
    // Keep the sign-in form busy until we know whether setup is needed.
    const ownerName = session.user.name || session.user.email || "Owner";
    const place = await workspace();
    if (!place) {
      setUser(ownerName);
      return;
    }
    const saved = await entries(place.owner_id);
    setRows(saved);
    setMonth(saved[0]?.posted.slice(0,7) || new Date().toISOString().slice(0,7));
    setRestaurant(place);
    setUser(ownerName);
  }

  useEffect(()=>{
    load().catch(()=>setProblem("Unable to open the workspace. Please reload.")).finally(()=>setLoading(false));
  },[]);

  async function logout() {
    const {error} = await backend().auth.signOut();
    if (error) { setProblem("Sign out failed. Please retry."); return; }
    window.location.reload();
  }

  if (loading) return <main className="authLoading"><Loader2 className="spin" /></main>;
  if (problem) return <main className="authLoading">{problem}<button onClick={logout}>Sign out</button></main>;
  if (!user) return <AuthScreen onAuthenticated={load} />;
  if (!restaurant) return <main className="authPage">
    <section className="authHero"><h1>Welcome, {user}.</h1><p>Set up your restaurant to start importing statements.</p></section>
    <section className="authCard"><form onSubmit={async event=>{
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const {error} = await backend().from("restaurants").insert({name:String(values.get("name")).trim(),kind:String(values.get("kind")).trim()});
      if (error) return setProblem("Could not create the restaurant. Check your details and reload.");
      await load().catch(()=>setProblem("Please reload to open your workspace."));
    }}>
      <h2>New restaurant</h2>
      <label>Restaurant name<input name="name" maxLength={120} required /></label>
      <label>Restaurant type<input name="kind" maxLength={80} placeholder="Casual dining" required /></label>
      <button className="primaryButton authSubmit">Create workspace</button>
      <button type="button" onClick={logout}>Sign out</button>
    </form></section>
  </main>;

  const owner = restaurant.owner_id;
  const months = Array.from(new Set([month,...rows.map(r=>r.posted.slice(0,7))])).sort().reverse();
  return <RestaurantDashboard data={report(restaurant, rows, month)} userName={user}
    months={months} onMonth={setMonth} onLogout={logout}
    onImportCsv={async input=>{
      const latest = await upload(owner,input);
      setRows(await entries(owner));
      setMonth(latest);
    }}
    onCategory={async (id,category)=>{
      const {error,data} = await backend().from("entries").update({category,confidence:"high"}).eq("id",id).select("id").single();
      if (error || !data) throw Error("Could not save the category.");
      setRows(list=>list.map(r=>r.id===id?{...r,category,confidence:"high"}:r));
    }} />;
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: () => Promise<void> }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const title = useMemo(
    () => (mode === "login" ? "Sign in to your restaurant P&L" : "Create your restaurant workspace"),
    [mode]
  );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const auth = backend().auth;
      if (mode === "register") {
        const {data,error} = await auth.signUp.email({email:email.trim(),password,name:ownerName.trim(),callbackURL:window.location.origin});
        if (error) throw Error("Could not register. Check your email and password or try signing in.");
        if (!data?.session) {
          setMode("login");
          setPassword("");
          setNotice("Check your email for a verification link, then sign in.");
          return;
        }
      } else {
        const {error} = await auth.signIn.email({email:email.trim(),password});
        if (error?.code === "EMAIL_NOT_VERIFIED") {
          setNotice("Verify your email before signing in. Check your inbox for a verification link.");
          return;
        }
        if (error) throw Error("Check your email and password and try again.");
      }
      await onAuthenticated();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="authPage">
      <section className="authHero">
        <div className="brand authBrand">
          <span>TP</span>
          <div>
            <strong>TableProof</strong>
            <small>P&L for restaurants</small>
          </div>
        </div>
        <h1>Know what your restaurant actually kept.</h1>
        <p>
          Secure owner workspaces, restaurant-level access, deterministic P&L math, and plain-English
          insights for every location.
        </p>
      </section>

      <section className="authCard">
        <div className="authSwitch">
          <button className={mode === "login" ? "active" : ""} disabled={busy} onClick={() => {setMode("login"); setError(""); setNotice("");}} type="button">
            <LockKeyhole size={17} />
            Sign in
          </button>
          <button className={mode === "register" ? "active" : ""} disabled={busy} onClick={() => {setMode("register"); setError(""); setNotice("");}} type="button">
            <UserPlus size={17} />
            New restaurant
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="formTitle">
            <Building2 size={24} />
            <h2>{title}</h2>
          </div>

          {mode === "register" ? (
            <>
              <label>
                Owner name
                <input value={ownerName} onChange={(event) => setOwnerName(event.target.value)} required />
              </label>
            </>
          ) : null}

          <label>
            Email
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>

          {notice && <p className="demoHint" role="status">{notice}</p>}
          {error ? <p className="formError" role="alert">{error}</p> : null}

          <button className="primaryButton authSubmit" type="submit" disabled={busy}>
            {busy ? <Loader2 className="spin" size={18} /> : null}
            {mode === "login" ? "Sign in" : "Register"}
          </button>
        </form>
      </section>
    </main>
  );
}
