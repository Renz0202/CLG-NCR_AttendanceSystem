"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import AuthBranding from "../components/AuthBranding";
import PasswordInput from "../components/PasswordInput";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(searchParams.get("error") === "setup" ? "Sign-in is not configured. Ask the system owner to finish the local security setup." : "");
  const [sending, setSending] = useState(false);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Sign-in failed.");
      router.replace("/");
      router.refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Sign-in failed. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return <main className="login-shell"><AuthBranding /><section className="login-panel"><div className="login-card"><div className="eyebrow">Welcome back</div><h2>Sign in to your account</h2><p className="login-intro">Use your CLG-NCR attendance email and password to continue.</p><form onSubmit={signIn}><label>Email address<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" /></label><label>Password<PasswordInput required value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>{error && <div className="login-error" role="alert">{error}</div>}<button className="login-submit" type="submit" disabled={sending}>{sending ? "Signing in…" : "Sign in"}</button></form><div className="login-recovery"><span>Can’t access your account?</span><a href="/forgot-password">Verify or reset password</a></div><a className="official-link" href="https://www.facebook.com/clgncrofficial" target="_blank" rel="noreferrer">Visit the official CLG-NCR page ↗</a></div><div className="login-copyright">© 2026 CLG-NCR attendance system</div></section></main>;
}

export default function LoginPage() {
  return <Suspense fallback={<main className="loading-screen">Loading sign in…</main>}><LoginForm /></Suspense>;
}
