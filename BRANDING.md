# Authentication screen branding

Use the same left-side branding on the login, password recovery, and password setup screens:

- Church name: **CHURCH OF THE LIVING GOD - NCR**
- System name: **CLG - NCR Attendance System**
- Scripture: “If I am delayed, you will know how people ought to conduct themselves in God’s household, which is the CHURCH OF THE LIVING GOD, the pillar and foundation of the truth.” — **1 Timothy 3:15**
- Keep the removed attendance activity description off the left-side panel.
- Login greeting follows the device’s local time: **Good morning** from 5:00–11:59 and 00:00–04:59, **Good afternoon** from 12:00–16:59, and **Good evening** from 17:00–23:59. Refresh it while the page is open.
- Keep **User Guide** and **Install app** in the profile dropdown. The guide is a replayable Driver.js tour.

`lib/app-brand.ts` defines the system name used across the app. `app/components/AuthBranding.tsx` shares the authentication screen layout.
