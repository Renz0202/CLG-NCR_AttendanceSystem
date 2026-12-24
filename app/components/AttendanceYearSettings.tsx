"use client";

import { useState, type FormEvent } from "react";

export type AttendanceYearView = {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  spreadsheetId?: string;
};

export type AttendanceYearState = { years: AttendanceYearView[]; activeYearId: string | null };

function initialDraft() {
  const year = new Date().getFullYear();
  return { label: String(year), startDate: `${year}-01-01`, endDate: `${year}-12-31`, spreadsheet: "", createSpreadsheet: false };
}

export default function AttendanceYearSettings({ state, loadError, onChange, onRetry }: {
  state: AttendanceYearState | null;
  loadError: string;
  onChange: (state: AttendanceYearState) => void;
  onRetry: () => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function reset() {
    setEditingId(null);
    setDraft(initialDraft());
  }

  async function request(method: "POST" | "PUT" | "PATCH", body: object) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/attendance-years", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json() as AttendanceYearState & { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not save the attendance year.");
      onChange(result);
      setMessage(method === "PUT" ? "Attendance year activated." : "Attendance year saved.");
      if (method !== "PUT") reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the attendance year.");
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void request(editingId ? "PATCH" : "POST", editingId ? { id: editingId, label: draft.label, startDate: draft.startDate, endDate: draft.endDate } : draft);
  }

  return <section className="attendance-year-settings" aria-labelledby="attendance-year-title">
    <h3 id="attendance-year-title">Attendance years</h3>
    <p>Set the church attendance period and link a separate Google spreadsheet for each year. The first year becomes active automatically. Activate a year before recording within its dates. Existing logs stay in their original spreadsheet.</p>
    {loadError && <div className="login-error" role="alert">{loadError} <button type="button" className="text-button" onClick={onRetry}>Retry</button></div>}
    {!state && !loadError && <p>Loading attendance years…</p>}
    {state && <>
      <div className="attendance-year-list">{state.years.map((year) => <div className="attendance-year-item" key={year.id}>
        <div><strong>{year.label}</strong><span>{year.startDate} – {year.endDate}</span>{year.spreadsheetId && <a href={`https://docs.google.com/spreadsheets/d/${year.spreadsheetId}/edit`} target="_blank" rel="noreferrer">Open spreadsheet</a>}</div>
        <div className="attendance-year-actions">{state.activeYearId === year.id ? <span className="protected-user-badge">Active</span> : <button type="button" className="button secondary" disabled={busy} onClick={() => void request("PUT", { id: year.id })}>Activate</button>}
          <button type="button" className="text-button" disabled={busy} onClick={() => { setEditingId(year.id); setDraft((current) => ({ ...current, label: year.label, startDate: year.startDate, endDate: year.endDate })); setError(""); setMessage(""); }}>Edit</button></div>
      </div>)}</div>
      <form className="attendance-year-form" onSubmit={submit}>
        <strong>{editingId ? "Edit attendance year" : "Add attendance year"}</strong>
        <label>Year name<input required maxLength={80} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} placeholder="e.g. 2027" /></label>
        <div className="attendance-year-dates"><label>Start date<input required type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} /></label>
          <label>End date<input required type="date" min={draft.startDate} value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} /></label></div>
        {!editingId && <>
          <label>Spreadsheet setup<select value={draft.createSpreadsheet ? "create" : "link"} onChange={(event) => setDraft({ ...draft, createSpreadsheet: event.target.value === "create", spreadsheet: "" })}><option value="link">Link existing spreadsheet</option><option value="create">Create Google spreadsheet</option></select></label>
          {!draft.createSpreadsheet && <label>Google spreadsheet link or ID<input required value={draft.spreadsheet} onChange={(event) => setDraft({ ...draft, spreadsheet: event.target.value })} placeholder="Paste the spreadsheet link" /></label>}
          <p>Share an existing spreadsheet with the service account as Editor. Google may require an existing spreadsheet if automatic creation is unavailable.</p>
        </>}
        <div className="attendance-year-actions">{editingId && <button type="button" className="button secondary" onClick={reset}>Cancel edit</button>}<button type="submit" className="button primary" disabled={busy}>{busy ? "Saving…" : editingId ? "Save year" : "Add year"}</button></div>
      </form>
    </>}
    {message && <p role="status">{message}</p>}{error && <div className="login-error" role="alert">{error}</div>}
  </section>;
}
