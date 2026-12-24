"use client";

import { useState, type FormEvent } from "react";

export type AttendanceYearView = {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  spreadsheetId?: string;
};

export type AttendanceYearState = { years: AttendanceYearView[]; activeYearId: string | null; mainSpreadsheetId?: string; attendanceSheetTitle?: string };

function initialDraft(years: AttendanceYearView[] = []) {
  const latest = [...years].sort((first, second) => second.endDate.localeCompare(first.endDate))[0];
  if (latest) {
    const start = new Date(`${latest.endDate}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() + 1);
    const end = new Date(start);
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    end.setUTCDate(end.getUTCDate() - 1);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);
    const label = startDate.slice(0, 4) === endDate.slice(0, 4) ? startDate.slice(0, 4) : `${startDate.slice(0, 4)}–${endDate.slice(0, 4)}`;
    return { label, startDate, endDate, spreadsheet: "", mode: "create" as "main" | "link" | "create" };
  }
  const year = new Date().getFullYear();
  return { label: String(year), startDate: `${year}-01-01`, endDate: `${year}-12-31`, spreadsheet: "", mode: "main" as "main" | "link" | "create" };
}

export default function AttendanceYearSettings({ state, loadError, onChange, onRetry }: {
  state: AttendanceYearState | null;
  loadError: string;
  onChange: (state: AttendanceYearState) => void;
  onRetry: () => void;
}) {
  const [draft, setDraft] = useState(() => initialDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function reset(years = state?.years || []) {
    setEditingId(null);
    setAdding(false);
    setDraft(initialDraft(years));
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
      if (method !== "PUT") reset(result.years);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the attendance year.");
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void request(editingId ? "PATCH" : "POST", editingId ? { id: editingId, label: draft.label, startDate: draft.startDate, endDate: draft.endDate } : {
      label: draft.label, startDate: draft.startDate, endDate: draft.endDate,
      spreadsheet: draft.mode === "link" ? draft.spreadsheet : "", createSpreadsheet: draft.mode === "create", useMainSpreadsheet: draft.mode === "main"
    });
  }

  return <section className="attendance-year-settings" aria-labelledby="attendance-year-title">
    <h3 id="attendance-year-title">Attendance years</h3>
    <p>Choose the attendance period and the spreadsheet that receives its logs. The first year becomes active automatically. Existing logs stay in their original spreadsheet.</p>
    {loadError && <div className="login-error" role="alert">{loadError} <button type="button" className="text-button" onClick={onRetry}>Retry</button></div>}
    {!state && !loadError && <p>Loading attendance years…</p>}
    {state && <>
      <div className="attendance-year-list">{state.years.map((year) => <div className="attendance-year-item" key={year.id}>
        <div><strong>{year.label}</strong><span>{year.startDate} – {year.endDate}</span>{year.spreadsheetId && <a href={`https://docs.google.com/spreadsheets/d/${year.spreadsheetId}/edit`} target="_blank" rel="noreferrer">Open spreadsheet</a>}</div>
        <div className="attendance-year-actions">{state.activeYearId === year.id ? <span className="protected-user-badge">Active</span> : <button type="button" className="button secondary" disabled={busy} onClick={() => void request("PUT", { id: year.id })}>Activate</button>}
          <button type="button" className="text-button" disabled={busy} onClick={() => { setEditingId(year.id); setAdding(false); setDraft((current) => ({ ...current, label: year.label, startDate: year.startDate, endDate: year.endDate })); setError(""); setMessage(""); }}>Edit</button></div>
      </div>)}</div>
      {state.years.length > 0 && !adding && !editingId && <div className="attendance-year-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => { setDraft(initialDraft(state.years)); setAdding(true); setError(""); setMessage(""); }}>Add attendance year</button></div>}
      {(state.years.length === 0 || adding || editingId) && <form className="attendance-year-form" onSubmit={submit}>
        <strong>{editingId ? "Edit attendance year" : "Add attendance year"}</strong>
        <label>Year name<input required maxLength={80} value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} placeholder="e.g. 2027" /></label>
        <div className="attendance-year-dates"><label>Start date<input required type="date" value={draft.startDate} onChange={(event) => setDraft({ ...draft, startDate: event.target.value })} /></label>
          <label>End date<input required type="date" min={draft.startDate} value={draft.endDate} onChange={(event) => setDraft({ ...draft, endDate: event.target.value })} /></label></div>
        {!editingId && <>
          <label>Spreadsheet setup<select value={draft.mode} onChange={(event) => setDraft({ ...draft, mode: event.target.value as typeof draft.mode, spreadsheet: "" })}>
            <option value="main" disabled={state.years.some((year) => year.spreadsheetId === state.mainSpreadsheetId)}>Use main spreadsheet</option>
            <option value="create">Create Google spreadsheet</option><option value="link">Link existing spreadsheet</option>
          </select></label>
          {draft.mode === "link" && <label>Google spreadsheet link or ID<input required value={draft.spreadsheet} onChange={(event) => setDraft({ ...draft, spreadsheet: event.target.value })} placeholder="Paste the spreadsheet link" /></label>}
          <p>{draft.mode === "main" ? "Uses the spreadsheet already configured on the server. No link is needed." : draft.mode === "create" ? "Google will create a spreadsheet when you add the year. If creation is unavailable, link a spreadsheet shared with the service account as Editor." : "Share this spreadsheet with the service account as Editor."}</p>
        </>}
        <div className="attendance-year-actions">{(editingId || adding) && <button type="button" className="button secondary" onClick={() => reset()}>Cancel</button>}<button type="submit" className="button primary" disabled={busy}>{busy ? "Saving…" : editingId ? "Save year" : "Add year"}</button></div>
      </form>}
    </>}
    {message && <p role="status">{message}</p>}{error && <div className="login-error" role="alert">{error}</div>}
  </section>;
}
