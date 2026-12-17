"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import clgLogo from "../../asset/img/CLG LOGO NCR.jpg";
import PasswordInput from "../components/PasswordInput";

function SetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const purpose = searchParams.get("purpose");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function setAccountPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password })
      });
      const result = await response.json() as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "The password could not be saved.");
      setMessage(result.message || "Password saved. You can now sign in.");
      setPassword("");
      setConfirmation("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "The password could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return <main className="login-shell"><section className="login-visual"><div className="login-visual-content"><div className="login-logo-frame"><Image src={clgLogo} alt="CLG logo" width={112} height={112} priority /></div><div className="eyebrow light">CLG-NCR</div><h1>Attendance made clear.</h1><p>Monitor daily attendance activity with a simple, organized workspace for CLG-NCR.</p></div><div className="login-visual-footer">Christ the Living God-NCR</div></section><section className="login-panel"><div className="login-card"><div className="eyebrow">Account security</div><h2>{purpose === "activate" ? "Verify email and set password" : "Choose a new password"}</h2><p className="login-intro">Use at least 12 characters. This secure link can only be used once and expires after 30 minutes.</p>{!token ? <div className="login-error" role="alert">This link is missing or invalid. Request a new email from the forgot password page.</div> : <form onSubmit={setAccountPassword}><label>New password<PasswordInput required minLength={12} maxLength={256} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" /></label><label>Confirm new password<PasswordInput required minLength={12} maxLength={256} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" /></label>{error && <div className="login-error" role="alert">{error}</div>}{message && <div className="login-success" role="status">{message} <a href="/login">Sign in</a></div>}<button className="login-submit" type="submit" disabled={saving}>{saving ? "Saving…" : purpose === "activate" ? "Verify email and set password" : "Save new password"}</button></form>}<a className="official-link" href="/forgot-password">Request a new link</a></div><div className="login-copyright">© 2026 CLG-NCR attendance system</div></section></main>;
}

export default function SetPasswordPage() {
  return <Suspense fallback={<main className="loading-screen">Loading secure link…</main>}><SetPasswordForm /></Suspense>;
}
