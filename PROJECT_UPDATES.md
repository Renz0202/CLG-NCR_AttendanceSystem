# CLG - NCR Attendance System — Project Updates

Last updated: December 26, 2026

This document gathers the requested module changes, product decisions, and current system behavior in one place.

## Superadmin Account Management

- Only the verified permanent Superadmin can create another Superadmin through Create User. The new account requires email activation.
- `clgncrattendance.2026@gmail.com` is the permanent protected account. Its profile cannot be edited or deleted through Manage Users. Only the permanent Superadmin can edit or delete other Superadmins.
- Superadmin cannot be assigned by Excel or CSV import. Only the permanent Superadmin can resend verification to pending Superadmins.
- System Settings and spreadsheet links remain restricted to the permanent account.

## Larger User Imports

- Excel and CSV accept up to 2,000 user rows per file, with a 2 MB file-size limit. The Excel template provides dropdowns through row 2,001.
- The browser checks duplicates across the entire file and against existing records in groups of 200. Imports run automatically in batches of up to 50 church members or 5 sign-in accounts, with progress shown in the page.
- Keep the page open during import. If a batch cannot be confirmed, re-upload the file to check duplicates before retrying. Pending accounts can receive another verification email from Manage Users.

## System Name and Manual

- The system name is **CLG - NCR Attendance System**. The sidebar, mobile header, browser title, account screens, installation manifest, and account emails use the shared name in `lib/app-brand.ts`.
- The Word and PDF user manuals in `output` include the current workflows and system name.
- Existing installations may need to accept a name update from the browser. If the old name remains, reinstalling from the updated site applies the new name.

## Manage Users Upload and Duplicate Review

- The import control is labeled **Upload Excel or CSV** and uses a blue button with an upload icon. The download buttons retain their existing style.
- The three buttons sit together when space permits and wrap for smaller screens. File validation shows a checking message, a green review summary for valid rows, an amber summary when rows need review, and an error message for invalid files.
- The possible duplicate filter button has been replaced with an alert that appears only when matching names or emails are found. It shows the number of affected user records and opens a preview of the matches.
- The preview works in light and dark modes and on smaller screens. Existing records are never deleted automatically, and server duplicate blocking remains in place.
- The native file input stays hidden while a file is being checked or imported. This prevents the browser's file picker text from overlapping the Upload button in dark mode. Keyboard focus remains available on the control.
- The Excel template opens on User Information and lists Church Member first in Role. Dropdowns cover Role, Local Area, Department, Adult Group, Cell Group Role, Cell Leader Name, Ministry, First Timer Attendee, and Invited By. Local areas and inviters come from the available roster when the template is downloaded.

## Version History And Credits

- Version History is available from the account menu and the version link in the footer.
- The page checks the deployed server version and offers a reload when the browser has a different version. The check runs when the page opens and on demand.
- Release notes are recorded in `lib/app-releases.ts`. The footer credits Renz Emmanuel Castro.
- The 0.1.0 entry includes dated development milestones from the project log and Git history. These dates record changes and do not represent separate published releases.
- For each release, update the version in `package.json` and `package-lock.json`, preserve the previous version number in the release list, then add the new date and user-facing changes at the top of `APP_RELEASES`. Version checks use the package version, so changes require a version bump to appear as an update.

## Saved Recall — December 26, 2026

- **Version decision:** Keep the current version at **0.2.0**. The owner will declare **1.0.0** after the system has been used in actual operations. Do not promote the version automatically.
- **Version history:** The account menu and footer open Version History. The page shows the loaded version, checks the server version, offers a reload when versions differ, and lists recorded milestones from the project log and Git history.
- **Credits:** The application footer links to the version history and credits Renz Emmanuel Castro.
- **Duplicate users:** Excel and CSV previews block duplicate emails and matching first and last names found in existing records or earlier rows in the file. Create User and changes to an existing user's name also reject duplicates on the server. There is no import override. Existing records are not deleted.
- **Manage Users:** Possible duplicates are marked in the list. The current alert shows the affected user count and lets users preview matches. Existing records are never deleted automatically.
- **Strict duplicate blocking:** Removed the Import anyway option and name confirmation bypass. Import skips matching rows, and the server rejects duplicate names and emails before saving. Name matching ignores case and extra spaces in the first and last names. Editing an unchanged name remains possible.

## Dashboard

- Overview and monitoring only; attendance and event records are not created, edited, or deleted from this module.
- Shows attendance counts, recent activity, and read-only attendee monitoring, with an event filter.
- Uses five equal-size metric cards, including **First Timers Today**. The count follows the selected event filter and the dashboard does not show inviter details.
- Shows a separate roster breakdown for Church Member, Usherette, Ushering Assistant Head, and Ushering Head. It counts only records present in the Google Sheet; matching auth records supply the current role when available. Superadmin is excluded from this dashboard summary.
- Uses an **Overview** tab for summary cards and charts and an **Attendee Monitoring** tab for the searchable attendee table, keeping the table out of the long overview scroll. Attendee Monitoring paginates results with 10, 25, or 50 rows per page and resets to the first page when filters change.
- The greeting, date, and clock use the current device time. The greeting changes between morning, afternoon, and evening.
- The weekly attendance chart was removed because attendance is recorded for Sunday services and scheduled activities, not every week day.
- Empty datasets show a clear empty state instead of sample attendance or fabricated user records.

## Attendance Entry

- The page is centered and lets the user select an event or service and search for an attendee.
- The app records the current local date and time automatically; the user does not enter a check-in time.
- Weekly-service check-ins are accepted only when the recorded date matches the service's configured weekday. The page blocks the entry and the attendance API rejects mismatches before writing to Google Sheets; no row is added on a wrong day.
- Extra-activity check-ins are accepted only on the activity's assigned calendar date. The page blocks other dates, and the attendance API rejects them before writing to Google Sheets.
- Status is based on the selected event's configured start time: check-in on or before it is **Present**, and check-in after it is **Late**.
- An event without a saved start time currently records check-ins as **Present**. Set the time in Manage Events to enable late detection.

## Reports

- Shows attendance log records and supports filters for date range, event, attendee name, status, first-timer status, and inviter.
- Shows totals for entries, First Timers, Present, Late, and Absent; report preview and CSV export include First Timer Attendee and Invited By, and reports can be printed or saved as PDF.
- **Not marked** means a roster member has no attendance entry. It is an overview state, not a status stored in the attendance log.
- Empty results show a message instead of a blank or misleading table.

## Manage Users

- Combines the church-member roster and system sign-in accounts in a user table.
- Supports add through a modal, edit/delete for eligible users, refresh, and pagination with 10, 25, or 50 rows per page.
- The **Ushering Assistant Head** role has Dashboard view, Attendance Entry, Manage Users add/edit without delete, and Reports view without report generation or export. It has no Manage Events access. Only Superadmin and Ushering Head can assign this role.
- Create/edit forms share dynamic User Information fields. First Name and Last Name are required. Local Area, Middle Initial, Age, Address, Department, Adult Group, Cell Group Role, and Ministry are optional.
- Contact Number is optional for every user. The **First Timer Attendee** toggle is available in create/edit; when enabled, **Invited By** is required. The user table shows Contact Number, First Timer, and Invited By.
- Email is optional for Church Members. Ushering Head, Ushering Assistant Head, and Usherette require email for sign-in and receive an activation link.
- Department choices are Adult, Young People, Young Professional, and Children. Existing Youth, Young Pro, and Kids records display with the updated labels. Adult Group is optional and appears only when Adult is selected; if entered, it must be Mens or Womens.
- Cell Group Role choices are Cellgroup Leader, Cellgroup Member, and N/A. A Cellgroup Leader's name is generated from their personal name and appears as an option when assigning a Cellgroup Member. The form does not show a redundant Cell Leader Name field for leaders. Members select a saved leader or leave the leader blank until it is registered. One **Cell Leader Name** sheet column stores the leader's own name for leaders and the selected leader for members; there is no separate Cell Group Leader column.
- Ushering Head, Ushering Assistant Head, and Usherette are automatically assigned to Ushering Ministry in the form, import parser, and server API. Other users select from saved ministries; **Other** allows entry of a new ministry name.
- The Excel and CSV import flows accept up to 2,000 users per file, preview/validate rows, and report invalid rows. Contact Number is optional; setting First Timer Attendee to Yes requires Invited By. The user table has an explicit empty state when there are no users.

### Superadmin Protection

- The permanent account `clgncrattendance.2026@gmail.com` cannot be edited or deleted in Manage Users. Only this account can create, edit, or delete other Superadmins.
- Superadmin cannot be assigned through import. A signed-in Superadmin cannot edit or delete their own account through Manage Users.
- Superadmin can change roles on any eligible non-protected record. Ushering Head can assign Church Member, Usherette, or Ushering Assistant Head; changing a roster-only record to a sign-in role requires a valid email and sends an activation link.
- Ushering Assistant Head can add Church Member records and edit Church Member or Usherette information, but cannot assign roles.

## Manage Events

- Keeps weekly services and extra activities in a dynamic event list.
- Divine Service is the default Sunday service. Superadmin can add, edit, and delete weekly services and extra activities; service name, recurring day, and start time can be configured.
- Weekly services use a recurring weekday. Each extra activity uses one scheduled calendar date and a start time; its weekday is displayed automatically from that date, and it is not treated as a weekly recurring service.
- Attendance can be entered any time on the scheduled local calendar day (12:00 AM–11:59 PM). The configured start time only determines whether an entry is marked Late; it does not close attendance entry.
- Attendance history remains in reports after an event is removed from the active event list.
- Events without a configured start time cannot determine Late status; set the time when creating or editing the event.

## Shared Interface, Branding, and Account Controls

- Authentication pages show **CHURCH OF THE LIVING GOD - NCR**, **Attendance System**, the supplied CLG-NCR logo, and the requested 1 Timothy 3:15 verse. The login greeting changes with the current time of day.
- The system uses the supplied CLG-NCR branding. The loading and sidebar logo displays are circular. During loading, the logo remains still while a ring spins around it; reduced-motion preferences disable the animation.
- A burger control collapses or opens the sidebar on desktop and opens the navigation drawer on smaller screens. The profile/account control is placed after the module links in the sidebar.
- The account dropdown contains My Profile, User Guide, Install App, Superadmin-only System Settings, and Sign Out. User Guide launches the guided in-app tour, which describes the dashboard tabs; Install App provides browser/device installation instructions.
- The notification bell is clickable and opens a notification panel; its current empty state says there are no new notifications.
- The theme control switches between light and dark mode across all modules, forms, tables, cards, and dialogs. Light mode uses a white sidebar and dark mode uses a charcoal sidebar, following the supplied UI references. Password inputs include a visibility toggle.
- Sidebar profile text is constrained to the available width so long account emails wrap instead of being clipped.
- The last module visited is saved per signed-in account in local storage and restored after reload, when the account has access to that module.
- App startup checks the sign-in session with a timeout and retries once after a network failure, then exits the loading screen and returns to sign-in if the session still cannot be loaded.
- Visible interface copy and template headings use Title Case styling; user-entered names and email addresses retain their original casing.
- Page spacing was increased and the top bar reduced to give the modules more usable space.
- The app and authentication page footers use the single credit **© 2026 CLG-NCR Attendance System | Renz Emmanuel Castro**.

## Import Templates

- The Excel workbook has a separate **Instructions** tab, a clean **User Information** data tab, and a hidden **Lists** tab that supplies dropdowns. Cell Leader Name accepts a saved-leader dropdown for members and may stay blank for leader rows, whose names are generated from their personal information.
- Excel dropdowns cover allowed roles, departments, Adult Group, Cell Group Role, saved Cell Group Leaders, ministries, and First Timer Attendee Yes/No. The existing protected Superadmin role is excluded. Usher roles are assigned Ushering Ministry automatically. Cell Leader Name is generated from the user's personal name for leader records.
- The CSV template begins with a short guide followed by the data header row. The guide lists required and optional fields, email rules, and saved Cellgroup Leader names; CSV itself does not provide dropdown controls.
- Both templates use **Cell Group Role** and one **Cell Leader Name** column. Import accepts legacy **Cellgroup Status**, **Cell Group Leader**, **Cell Group Name**, and **Cell Group** headers for compatibility. Uploaded files are parsed in the browser and are not stored; confirmed records are written to the existing Google Sheet, while system-role auth data is saved in the auth database.
- Template headings and instructions use Title Case. Keep the data headers unchanged and enter one user per row.

## Google Sheets And Data Layout

- User records use the **User Information** tab with 16 columns A–P: Role, Last Name, First Name, Middle Initial, Email, Age, Address, Local Area, Department, Cell Leader Name, Ministry, Cell Group Role, Adult Group, Contact Number, First Timer Attendee, and Invited By. Cell Leader Name is the single leader field for both leader and member rows. Contact numbers are stored as text to preserve leading zeroes. The sheet filter range covers columns A–P.
- All application and authentication footers use **© 2026 CLG-NCR Attendance System | Renz Emmanuel Castro**.
- Attendance records use **Attendance logs** with columns Date, Event, Attendee, Time In, and Status.
- The consolidated Attendance logs tab is the source of truth. The current app also creates per-event tabs as filtered views of that log; those tabs are generated for viewing and should not be maintained as separate data sources.
- User-sheet operations resolve the actual User Information tab title from spreadsheet metadata and use bounded A1 ranges. Full-column ranges such as `'User Information'!A:Z` are normalized to bounded ranges. User reads, header setup, appends, edits, and deletes share this tab-resolution behavior to avoid the recurring range-parse error.
- Share the spreadsheet with the configured Google service-account email as an **Editor**. Keep the service-account email and private key in the server environment file, not in the browser or source control.

## Current Setup And Deployment Notes

- The pre-existing Divine Service has no assumed start time. Set its actual start time in Manage Events before relying on Late detection.
- Existing extra activities created before activity dates were added have no scheduled date. Edit each one in Manage Events and assign its date before recording attendance for it.
- The current local preview is at `http://localhost:3000`. The latest `npm run build` passed after the role summary, app-wide light/dark theme, sidebar, and profile layout updates.
- A local 500 occurred because the production build replaced a chunk in `.next` while the development server was running. The dev server was restarted and regenerated its development bundle; `/login` now returns HTTP 200. Avoid running `npm run build` concurrently with `npm run dev` in this workspace.
- The Dashboard tabs were added locally. Production compilation and type checking passed, but page-data collection reported a missing `/api/events/[id]` module while the development server was listening on port 3000. Restarted `next dev`; local `/` and `/login` now return HTTP 200. Avoid running a production build while the development server is active.
- Commit `5e5170e` was pushed to `main` with the latest sidebar, profile layout, and dashboard role summary changes. Vercel deployment status was not checked after this push.
- Vercel production must have `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; the auth store intentionally rejects SQLite fallback on Vercel. It also needs the app/auth secret, production `APP_BASE_URL`, SMTP settings, Google Sheets credentials, and service-account Editor access. See [DEPLOYMENT.md](DEPLOYMENT.md).
- No test attendee or test user was created. Existing user and attendance records were not cleared.

## Saved Recall — December 18, 2026

- **First Timer Attendee:** Available on user create/edit. When enabled, Invited By is required. Dashboard shows First Timers Today and does not display inviter details. Reports can filter by first-timer status and inviter; exports include both fields.
- **Contact Number:** Optional for all user types and included in forms, user management, sheet data, and import templates.
- **Local Area:** Optional on user create/edit forms and in Excel/CSV imports. Blank values are accepted by user APIs and saved as empty cells in the Google Sheet.
- **Cell Group:** There is one Cell Leader Name sheet/import column. The Manage Users form hides that redundant field for Cellgroup Leaders and derives the leader name from their personal name. Members may choose a saved leader or leave it blank until the leader is registered. Excel includes a saved-leader dropdown; CSV instructions explain the same rule.
- **Google Sheet:** The live User Information tab was updated and verified as 16 columns A:P. The duplicate Q column was removed, the single Cell Leader Name column is used for leader/member association, and the filter covers A:P through row 1002. The existing member-to-leader value and cell note were preserved. Attendance logs remain on the Attendance logs tab.
- **Import behavior:** Downloaded Excel/CSV templates include the current columns, including Contact Number, First Timer Attendee, Invited By, Cell Group Role, and Cell Leader Name. Excel includes dropdowns and an Instructions tab; CSV has a guide and no dropdowns. The browser reads and previews the selected file; after confirmation, valid records are posted individually. The original file is not uploaded or stored in Google Drive/server storage. User records go to the Google Sheet; only login-enabled account/auth data goes to the auth database.
- **Auth database:** Local development uses SQLite; Vercel production uses Turso. It stores sign-in account records, password hashes, verification/reset tokens, and rate-limit state. Ordinary Church Member roster records and attendance remain in Google Sheets. The app has no fixed account-count cap; actual production usage is limited by the configured Turso plan and storage/usage quotas.
- **Ushering Assistant Head:** Dashboard view, Attendance Entry, Manage Users add/edit without delete, Reports view without generation/export, and no Manage Events. Superadmin or Ushering Head can assign this role. Ushering Head can assign Church Member, Usherette, or Ushering Assistant Head. Superadmin is protected.
- **Other saved UI updates:** Single app/footer credit is `© 2026 CLG-NCR Attendance System | Renz Emmanuel Castro`. Loading keeps the logo still and animates a circular ring around it; reduced-motion settings disable the animation. Dashboard cards use equal sizing.

## Saved Recall — December 24, 2026

- **Dashboard member roles:** The dashboard shows counts for Church Member, Usherette, Ushering Assistant Head, and Ushering Head. It uses only rows in the Google Sheet and matches those rows to auth records by email to resolve updated roles. Auth-only accounts are not added; Superadmin is not shown or counted in this dashboard summary.
- **Light and dark mode:** Theme styling now applies across all modules, including Dashboard, Attendance Entry, Reports, Manage Users, Manage Events, settings, forms, tables, and dialogs. Light mode uses white surfaces and a white sidebar; dark mode uses charcoal surfaces and a charcoal sidebar, based on the provided references.
- **Sidebar profile:** The role label truncates when needed and long account emails wrap within the profile area instead of overflowing the sidebar.
- **Dashboard tabs:** Dashboard has Overview and Attendee Monitoring views. The summary cards and charts stay under Overview; the searchable, event-filtered table is in Attendee Monitoring.
- **Local attendee pagination:** Attendee Monitoring now shows 10, 25, or 50 rows per page, with Previous/Next controls and a filtered result range. Search, status, and event filter changes return to page one.
- **Previous code update:** Commit `5e5170e` (`Match sidebar theme and tidy profile layout`) was pushed to `main`. The production build passed before the push; check Vercel for deployment readiness.

# Consolidated Update Recap — 2026-12-24

This section records the cumulative CLG-NCR Attendance System updates discussed in this work session. Treat the items below as the implementation/review checklist for this local working copy; deploy only after the Git diff and build are reviewed.

## UI, account, and navigation

- Use CLG-NCR Attendance Monitoring branding, the Church of the Living God - NCR name, the supplied church logo, and the developer credit `© Renz Emmanuel Castro` in the footer.
- Keep the login, password setup, and forgot-password pages visually consistent. The password creation flow should follow the login design.
- Show a live, time-based greeting.
- Provide an in-app User Guide and update its CSV import instructions.
- Keep the install-app action in the profile dropdown and restore the last-opened module after a reload.
- Improve light/dark theme contrast across all modules, including the charcoal sidebar in dark mode, and prevent mobile drawer/modal overlap.

## User data and dashboard

- Use the dynamic User Information fields: required last name and first name; optional local area, middle initial, age, address, department, ministry, and email (email required for usher roles).
- For cell-group members, offer a leader dropdown and use N/A when they have no group. Remove the separate cell-group-name field.
- Base the dashboard member-role breakdown only on people from the Google Sheet; exclude the system Superadmin account.
- Keep Dashboard Overview and Attendee Monitoring as dashboard tabs, and paginate Attendee Monitoring results with selectable page sizes and working filters.

## Responsive layout

- Make all modules reflow across desktop, tablet, phone, and installed-app view. Keep cards and controls within the viewport, wrap action rows, and allow wide tables to scroll on small screens.
- Correct the Manage Users import panel so its instructions remain readable and its template buttons stay compact with consistent spacing.
- Follow-up fix: the import panel now uses a responsive grid. The previous flex basis was interpreted as a height when the layout switched to a column, leaving a large gap below the instructions.
- Dashboard cards now wrap when the sidebar leaves too little room. The attendance donut stays circular, its legend stays inside the card, and the four role cards use two columns in narrow layouts.
- Only Superadmin can create, edit, or activate **Attendance years** in System Settings. The server checks this permission. Each year has a name, start and end dates, and a separate Google spreadsheet. Years cannot overlap. The first year becomes active automatically.
- Attendance is written to the active year's spreadsheet only when the date falls within its period. Reports can open previous years or legacy attendance. Existing records are never moved when a year is added or edited.
- Link an existing spreadsheet shared with the service account as Editor, or use the creation option when Google permits it. If creation is unavailable, create and share the spreadsheet manually. Keep the original User Information roster in the original spreadsheet.
- System Settings separates Attendance years and Google Sheets into tabs. Adding a year suggests the period after the latest registered year and defaults to creating a spreadsheet. The first year can use the server's main spreadsheet without entering its ID again.

## Attendance Year Setup

- System Settings opens on the Attendance years tab. The year list shows the active period and links to each registered spreadsheet. Add attendance year opens the form with the next suggested dates and name.
- Choose **Use main spreadsheet** to register the existing server spreadsheet for a year without copying its ID. A spreadsheet can be linked to one year. For another year, choose **Create Google spreadsheet** or **Link existing spreadsheet**.
- Creating a spreadsheet requires Google to permit the service account to create files. If it cannot, create a spreadsheet in Google Sheets, share it with the service account as Editor, and link it in the form.
- The original spreadsheet contains the User Information roster and may contain the existing Attendance logs and event tabs. Registering a year does not move old records. New attendance goes to the active year's spreadsheet within its date range.

## Settings access and spreadsheet privacy

- System Settings and spreadsheet links are available only to the verified Superadmin `clgncrattendance.2026@gmail.com`. The server checks this identity for attendance-year changes and connection tests. Other signed-in roles receive year labels and dates without spreadsheet IDs.
- The Google Sheets tab displays the server's main connection as read-only. Configure the spreadsheet ID, attendance range, and service-account credentials in the server environment or Vercel environment variables.
- Google Drive sharing applies to the entire spreadsheet, including User Information and Attendance logs tabs. Set General access to Restricted and share with the authorized Gmail and the service account as Editor. Review and remove other existing shares in Google Drive. The app does not change Google sharing permissions.
- Existing role-based access to user management and attendance within the app remains in place.

## Resend verification

- Manage Users offers Resend verification for pending sign-in accounts only. Church Member records and verified accounts do not show the action.
- Only Superadmin can resend for pending sign-in accounts, including Superadmins. The server checks the requesting role, target role, and account status.
- Resending uses the existing activation email flow and the shared limit of three email requests per hour. A new link replaces the previous activation link and expires after 30 minutes.
- The action appears beside Edit for eligible pending accounts. Delivery errors and rate limits are shown to the administrator. No verification email is sent until the action is selected.
- TypeScript, Superadmin-only permission checks, and the production build passed for this revision.

## Role preview

- Superadmin can open Preview as role from the profile menu and select an ushering role. Use the sidebar for modules and the dashboard tabs for dashboard sections. Choose Preview and Exit Preview are available in the profile menu during preview. The topbar has no duplicate preview controls.
- Preview uses the existing interface with view-only controls. Record changes, exports, and email actions are blocked in the preview. The signed-in account and its permissions remain unchanged.
- Exit preview restores the previous module and dashboard section. Preview navigation is not saved as the account's last module.
- Preview sheet reads skip automatic header preparation. Actual role authorization still requires signing in with that role.
- The duplicate topbar preview controls were removed. Role changes and exit are available through the profile dropdown.

## Manage Users search and filters

- Search the user list by name, email, role, department, local area, cellgroup, ministry, or contact number. Search supports case and accent differences.
- Filter by role, account status, department, and local area. Clear filters resets the list and pagination.
- Pagination counts the filtered results. Search, filters, and pagination also work in view-only role preview.
- The filter controls wrap on smaller screens. Phones use a full-width search field and two filter columns, with one column on very narrow screens.
- The production build and TypeScript checks passed for this update.

## Release notes

- Dashboard tabs, Attendee Monitoring pagination, responsive layouts, and the Attendance Year features were committed and pushed to `main`.
- The production build and TypeScript checks passed for the settings access and spreadsheet privacy revision, pushed as `aba8bcf`.
- Vercel deployment readiness has not been confirmed here.
