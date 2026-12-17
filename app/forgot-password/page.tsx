"use client";

import Image from "next/image";
import { useState } from "react";
import clgLogo from "../../asset/img/CLG LOGO NCR.jpg";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  async function requestLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/auth/request-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "The request could not be completed.");
      setMessage(result.message || "Check your inbox for the next step.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The request could not be completed.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-visual"><div className="login-visual-content"><div className="login-logo-frame"><Image src={clgLogo} alt="CLG logo" width={112} height={112} priority /></div><div className="eyebrow light">CLG-NCR</div><h1>Attendance made clear.</h1><p>Monitor daily attendance activity with a simple, organized workspace for CLG-NCR.</p></div><div className="login-visual-footer">Christ the Living God-NCR</div></section>
      <section className="login-panel"><div className="login-card"><div className="eyebrow">Account security</div><h2>Forgot your password?</h2><p className="login-intro">Enter your account email. We’ll send a one-time verification or password reset link if the account is eligible.</p>
        <form onSubmit={requestLink}><label>Email address<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label>{error && <div className="login-error" role="alert">{error}</div>}{message && <div className="login-success" role="status">{message}</div>}<button className="login-submit" type="submit" disabled={sending}>{sending ? "Sending…" : "Email me a secure link"}</button></form>
        <a className="official-link" href="/login">Back to sign in</a></div><div className="login-copyright">© 2026 CLG-NCR attendance system</div></section>
    </main>
  );
}
