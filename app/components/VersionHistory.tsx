"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { APP_RELEASES, APP_VERSION, compareAppVersions } from "../../lib/app-releases";
import { APP_NAME } from "../../lib/app-brand";

type UpdateStatus = "checking" | "current" | "available" | "different" | "error";

function formatReleaseDate(date: string | null) {
  if (!date) return "Release date not recorded";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z"));
}

export default function VersionHistory() {
  const [status, setStatus] = useState<UpdateStatus>("checking");
  const [serverVersion, setServerVersion] = useState("");
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const request = useRef<AbortController | null>(null);
  const current = APP_RELEASES[0];

  const checkForUpdates = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus("checking");
    try {
      const response = await fetch("/api/app-version", { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Version check failed");
      const data = await response.json() as { version?: string };
      const comparison = data.version ? compareAppVersions(data.version, APP_VERSION) : null;
      if (comparison === null || !data.version) throw new Error("Invalid version");
      if (controller.signal.aborted) return;
      setServerVersion(data.version);
      setCheckedAt(new Date());
      setStatus(comparison > 0 ? "available" : comparison < 0 ? "different" : "current");
    } catch {
      if (!controller.signal.aborted) {
        setCheckedAt(new Date());
        setStatus("error");
      }
    }
  }, []);

  useEffect(() => {
    void checkForUpdates();
    return () => request.current?.abort();
  }, [checkForUpdates]);

  const statusText = status === "checking" ? "Checking for updates…"
    : status === "current" ? "This app is up to date."
      : status === "available" ? "Version " + serverVersion + " is available. Reload to use it."
        : status === "different" ? "The server is running version " + serverVersion + ". Reload to use it."
          : "Could not check for updates. Please try again.";

  return <>
    <div className="page-heading"><div><div className="eyebrow">System information</div><h1>Version history</h1><p>View the current version and changes to the attendance system.</p></div></div>
    <div className="version-overview">
      <section className="version-card version-current-card" aria-labelledby="version-current-title">
        <div className="version-brand"><Image src="/clg-logo-ncr-icon.png" alt="" width={58} height={58} /><div><div className="version-kicker">{APP_NAME}</div><h2 id="version-current-title">Version {APP_VERSION}</h2><p>Version loaded in this browser</p></div></div>
        <div className="version-status" role="status" aria-live="polite"><strong>Update status</strong><span>{statusText}</span>{checkedAt && <small>Last checked at {checkedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small>}</div>
        <div className="version-actions"><button type="button" className="button primary" disabled={status === "checking"} onClick={() => void checkForUpdates()}>Check for updates</button>
          {(status === "available" || status === "different") && <button type="button" className="button secondary" onClick={() => window.location.reload()}>Reload app</button>}
        </div>
      </section>
      <section className="version-card" aria-labelledby="version-release-title"><div className="version-card-heading"><div><div className="version-kicker">Current release</div><h2 id="version-release-title">Version {current.version}</h2></div><span>{formatReleaseDate(current.date)}</span></div>
        <ul className="version-changes">{current.changes.map((change) => <li key={change}>{change}</li>)}</ul>
      </section>
    </div>
    <section className="version-card version-history-card" aria-labelledby="version-history-title"><div className="version-card-heading"><div><div className="version-kicker">Release history</div><h2 id="version-history-title">Previous updates</h2></div><span>Changes for users</span></div>
      <div className="version-releases">{APP_RELEASES.map((release, index) => <details key={release.version} open={index === 0}>
        <summary><span><strong>Version {release.version}</strong>{index === 0 && <em>Current</em>}<small>{formatReleaseDate(release.date)}</small></span><span className="version-change-count">{release.changes.length + (release.milestones || []).reduce((count, milestone) => count + milestone.changes.length, 0)} updates</span></summary>
        <ul className="version-changes">{release.changes.map((change) => <li key={change}>{change}</li>)}</ul>
        {release.milestones?.map((milestone) => <div className="version-milestone" key={milestone.date}>
          <h3>{formatReleaseDate(milestone.date)}</h3>
          <ul className="version-changes">{milestone.changes.map((change) => <li key={change}>{change}</li>)}</ul>
        </div>)}
      </details>)}</div>
    </section>
  </>;
}
