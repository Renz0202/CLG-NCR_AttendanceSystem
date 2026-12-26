# Vercel deployment setup

The app stores member and attendance records in the Google Sheet. Authentication data (password hashes, verification tokens, and rate limits) uses Turso in Vercel and local SQLite during development.

## 1. Connect Turso

Create a Turso database, or add its Vercel Marketplace integration. Add these values to the Vercel project environment variables:

- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`

The app creates its auth tables on first use. Do not copy `data/auth.sqlite` to Vercel. The permanent Superadmin account is initialized by requesting a verification link for `clgncrattendance.2026@gmail.com` after SMTP is configured.

## 2. Add application secrets

Copy the required values from the local `.env.local` into Vercel Project Settings → Environment Variables. Add:

- `CLG_AUTH_SECRET`
- `APP_BASE_URL` (the production Vercel URL, such as `https://your-project.vercel.app`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `SMTP_FROM_NAME`
- `GOOGLE_SHEETS_SPREADSHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_PRIVATE_KEY`

Set the Sheet ranges if they differ from the defaults. Store secrets only in Vercel environment variables; do not commit `.env.local` or paste secrets into source files.

## 3. Grant Sheet access

Share the spreadsheet with `GOOGLE_SERVICE_ACCOUNT_EMAIL` as an Editor. Restrict spreadsheet sharing to the system owner and service account; the app accesses it from server routes. The `User Information` tab stores names, emails, and roles. The `Attendance logs` tab stores attendance entries.

## 4. Deploy and initialize Superadmin

Import the project from its Git repository into Vercel, add the variables above, then deploy. Once the production URL is live, open `/forgot-password`, request a link for `clgncrattendance.2026@gmail.com`, and use the link to set the production password. Local SQLite accounts are not copied to Turso.

Redeploy after changing Vercel environment variables.
