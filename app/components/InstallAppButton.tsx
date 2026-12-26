"use client";

import { useRef } from "react";
import { usePWAInstall } from "./PWAInstallProvider";
import { APP_NAME } from "../../lib/app-brand";

export default function InstallAppButton() {
  const { installPrompt, isInstalled, platform, promptInstall } = usePWAInstall();
  const dialogRef = useRef<HTMLDialogElement>(null);

  async function installApp() {
    if (!installPrompt) {
      dialogRef.current?.showModal();
      return;
    }

    try {
      await promptInstall();
    } catch {
      dialogRef.current?.showModal();
    }
  }

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        className="install-app-button install-app-button-menu"
        onClick={() => void installApp()}
        role="menuitem"
        aria-haspopup={installPrompt ? undefined : "dialog"}
        aria-controls="install-help-dialog"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 19h14" />
        </svg>
        Install app
      </button>
      <dialog
        ref={dialogRef}
        id="install-help-dialog"
        className="install-help-dialog"
        aria-labelledby="install-help-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="install-help-content">
          <button type="button" className="install-help-close" onClick={() => dialogRef.current?.close()} aria-label="Close installation help">×</button>
          <h2 id="install-help-title">Install {APP_NAME}</h2>
          <p>Add the system to your device for quick, app-like access.</p>
          {platform === "ios" ? (
            <ol>
              <li>Open this site in Safari, then tap the Share button.</li>
              <li>Choose <strong>Add to Home Screen</strong>.</li>
              <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
            </ol>
          ) : platform === "android" ? (
            <ol>
              <li>Open this site in Chrome or another supported browser.</li>
              <li>Open the browser menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
              <li>Follow the prompt to finish installing.</li>
            </ol>
          ) : (
            <ol>
              <li>Open this site in Chrome or Microsoft Edge.</li>
              <li>Select the install icon in the address bar, or choose <strong>Install app</strong> from the browser menu.</li>
              <li>Follow the prompt to finish installing.</li>
            </ol>
          )}
          <p className="install-help-note">Attendance records still require an internet connection.</p>
        </div>
      </dialog>
    </>
  );
}
