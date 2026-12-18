# CLG-NCR Attendance Monitoring — Project Updates

Last updated: December 18, 2026

This document gathers the requested module changes, product decisions, and current system behavior in one place.

## Dashboard

- Overview and monitoring only; attendance and event records are not created, edited, or deleted from this module.
- Shows attendance counts, recent activity, and read-only attendee monitoring, with an event filter.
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

- Shows attendance log records and supports filters for date range, event, attendee name, and status.
- Shows totals for entries, Present, Late, and Absent; supports filtered CSV export, a report preview, and printing or saving as PDF.
- **Not marked** means a roster member has no attendance entry. It is an overview state, not a status stored in the attendance log.
- Empty results show a message instead of a blank or misleading table.

## Manage Users

- Combines the church-member roster and system sign-in accounts in a user table.
- Supports add through a modal, edit/delete for eligible users, refresh, and pagination with 10, 25, or 50 rows per page.
- Create/edit forms share dynamic User Information fields. First Name, Last Name, and Local Area are required. Middle Initial, Age, Address, Department, Adult Group, Cell Group Role, and Ministry are optional.
- Email is optional for Church Members. Ushering Head and Usherette require email for sign-in and receive an activation link.
- Department choices are Adult, Youth, Young Professional, and Kids. Adult Group is optional and appears only when Adult is selected; if entered, it must be Mens or Womens.
- Cell Group Role choices are Cellgroup Leader, Cellgroup Member, and N/A. Cellgroup Members select a saved Cellgroup Leader from a dropdown, or choose N/A when there is no group. The form no longer asks for a Cell Group Name; the existing Google Sheet Cell Group column is retained for compatibility and stores the selected leader for member records.
- Ushering Head and Usherette are automatically assigned to Ushering Ministry in the form, import parser, and server API. Other users select from saved ministries; **Other** allows entry of a new ministry name.
- The Excel and CSV import flows accept up to 200 users at a time, preview/validate rows, and report invalid rows. The user table has an explicit empty state when there are no users.

### Superadmin Protection

- There is one protected Superadmin account. Superadmin is not an assignable role for a new account or import, and API routes reject attempts to create another one.
- The existing Superadmin record is shown in Manage Users but cannot be edited or deleted there.

## Manage Events

- Keeps weekly services and extra activities in a dynamic event list.
- Divine Service is the default Sunday service. Superadmin can add, edit, and delete weekly services and extra activities; service name, recurring day, and start time can be configured.
- Weekly services use a recurring weekday. Each extra activity uses one scheduled calendar date and a start time; its weekday is displayed automatically from that date, and it is not treated as a weekly recurring service.
- Attendance can be entered any time on the scheduled local calendar day (12:00 AM–11:59 PM). The configured start time only determines whether an entry is marked Late; it does not close attendance entry.
- Attendance history remains in reports after an event is removed from the active event list.
- Events without a configured start time cannot determine Late status; set the time when creating or editing the event.

## Shared Interface, Branding, and Account Controls

- Authentication pages show **CHURCH OF THE LIVING GOD - NCR**, **Attendance System**, the supplied CLG-NCR logo, and the requested 1 Timothy 3:15 verse. The login greeting changes with the current time of day.
- The system uses the supplied CLG-NCR branding. The loading and sidebar logo displays are circular.
- A burger control collapses or opens the sidebar on desktop and opens the navigation drawer on smaller screens. The profile/account control is placed after the module links in the sidebar.
- The account dropdown contains My Profile, User Guide, Install App, Superadmin-only System Settings, and Sign Out. User Guide launches the guided in-app tour; Install App provides browser/device installation instructions.
- The notification bell is clickable and opens a notification panel; its current empty state says there are no new notifications.
- The theme control switches between light and dark mode. Dark mode uses a white sidebar for contrast. Password inputs include a visibility toggle.
- The last module visited is saved per signed-in account in local storage and restored after reload, when the account has access to that module.
- App startup checks the sign-in session with a timeout and retries once after a network failure, then exits the loading screen and returns to sign-in if the session still cannot be loaded.
- Visible interface copy and template headings use Title Case styling; user-entered names and email addresses retain their original casing.
- Page spacing was increased and the top bar reduced to give the modules more usable space.
- The app footer credits **© Renz Emmanuel Castro**.

## Import Templates

- The Excel workbook has a separate **Instructions** tab, a clean **User Information** data tab, and a hidden **Lists** tab that supplies dropdowns.
- Excel dropdowns cover allowed roles, departments, Adult Group, Cell Group Role, saved Cell Group Leaders, and ministries. The existing protected Superadmin role is excluded. Usher roles are assigned Ushering Ministry automatically.
- The CSV template begins with a short guide followed by the data header row. The guide lists required and optional fields, email rules, and saved Cellgroup Leader names; CSV itself does not provide dropdown controls.
- Both templates use **Cell Group Role** and **Cell Group Leader** columns and do not ask for a cell group name. Import accepts legacy **Cellgroup Status**, **Cell Group Name**, and **Cell Group** headers for compatibility.
- Template headings and instructions use Title Case. Keep the data headers unchanged and enter one user per row.

## Google Sheets And Data Layout

- User records use the **User Information** tab with columns Role, Last Name, First Name, Middle Initial, Email, Age, Address, Local Area, Department, Cell Group, Ministry, Cell Group Role, and Adult Group. Adult Group is stored separately in column M.
- Attendance records use **Attendance logs** with columns Date, Event, Attendee, Time In, and Status.
- The consolidated Attendance logs tab is the source of truth. The current app also creates per-event tabs as filtered views of that log; those tabs are generated for viewing and should not be maintained as separate data sources.
- User-sheet operations resolve the actual User Information tab title from spreadsheet metadata and use bounded A1 ranges. Full-column ranges such as `'User Information'!A:Z` are normalized to bounded ranges. User reads, header setup, appends, edits, and deletes share this tab-resolution behavior to avoid the recurring range-parse error.
- Share the spreadsheet with the configured Google service-account email as an **Editor**. Keep the service-account email and private key in the server environment file, not in the browser or source control.

## Current Setup And Deployment Notes

- The pre-existing Divine Service has no assumed start time. Set its actual start time in Manage Events before relying on Late detection.
- Existing extra activities created before activity dates were added have no scheduled date. Edit each one in Manage Events and assign its date before recording attendance for it.
- The local updated development server was previously available at `http://localhost:3001` when another process occupied port 3000.
- Refer to [DEPLOYMENT.md](DEPLOYMENT.md) for deployment setup. Production environment variables and Google Sheets permissions must be configured for the deployed app.
