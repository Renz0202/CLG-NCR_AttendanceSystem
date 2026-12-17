# Authentication screen branding

Use the same left-side branding on the login and password recovery screens:

- Church name: **CHURCH OF THE LIVING GOD - NCR**
- System title: **Attendance System**
- Scripture: “If I am delayed, you will know how people ought to conduct themselves in God’s household, which is the CHURCH OF THE LIVING GOD, the pillar and foundation of the truth.” — **1 Timothy 3:15**
- Keep the removed attendance activity description off the left-side panel.

`app/components/AuthBranding.tsx` is the shared source of truth. Reuse it on authentication pages so future branding updates stay consistent.
