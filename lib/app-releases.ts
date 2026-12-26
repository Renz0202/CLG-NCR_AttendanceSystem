import packageInfo from "../package.json";

export const APP_VERSION = packageInfo.version;
export const APP_CREDIT_NAME = "Renz Emmanuel Castro";

export type AppRelease = {
  version: string;
  date: string | null;
  changes: string[];
  milestones?: { date: string; changes: string[] }[];
};

// When releasing, bump package.json and package-lock.json, add a release here,
// and replace APP_VERSION on the previous entry with its recorded version.
export const APP_RELEASES: AppRelease[] = [
  {
    version: APP_VERSION,
    date: "2026-12-26",
    changes: [
      "Excel and CSV imports support up to 2,000 rows per file with automatic batch processing and duplicate checks.",
      "Only the permanent Superadmin can create, edit, or delete additional Superadmin accounts. The permanent account remains protected.",
      "Unified the system name as CLG - NCR Attendance System across the app and installation screens.",
      "Excel and CSV imports block duplicate emails and matching first and last names before saving.",
      "Manage Users shows an alert and a preview when records have matching names or emails.",
      "Creating or editing a user blocks matching names and duplicate email addresses.",
      "The duplicate alert shows the number of affected users and works in light and dark modes.",
      "The import control uses a blue Upload button with file review status and a responsive layout.",
      "Fixed the Upload button so browser file picker text stays hidden during validation and import.",
      "Expanded Excel template dropdowns and made Church Member the first role option.",
      "Added version history, update checks, and project credits."
    ]
  },
  {
    version: "0.1.0",
    date: null,
    changes: [
      "Attendance entry, reports, and dashboard monitoring are available.",
      "Manage Users and Manage Events support roster and event administration.",
      "The app includes account controls and light and dark themes."
    ],
    milestones: [
      {
        date: "2026-12-24",
        changes: [
          "Dashboard gained Overview and Attendee Monitoring tabs, filters, pagination, and member role totals.",
          "Manage Users gained search, role and status filters, department and local area filters, and responsive pagination.",
          "Attendance years can be managed in System Settings using separate spreadsheets for each year.",
          "System Settings and spreadsheet links were restricted to the configured Superadmin.",
          "Pending accounts gained verification resend for Superadmin, and role previews became available in the profile menu.",
          "Light and dark themes, sidebar profiles, and module layouts were refined for smaller screens."
        ]
      },
      {
        date: "2026-12-19",
        changes: ["The circular church logo was applied across the app and install icons."]
      },
      {
        date: "2026-12-18",
        changes: [
          "User forms gained contact numbers, first timer and inviter fields, and optional local areas.",
          "Excel and CSV templates gained updated fields, instructions, and support for cell group leaders.",
          "The Ushering Assistant Head role gained access to attendance, user editing, and report viewing.",
          "Authentication branding, password screens, and time based greetings were updated.",
          "The app gained a guided user tour, theme improvements, and a developer footer credit."
        ]
      }
    ]
  }
];

export function compareAppVersions(first: string, second: string) {
  const parse = (value: string) => /^\d+\.\d+\.\d+$/.test(value) ? value.split(".").map(Number) : null;
  const a = parse(first);
  const b = parse(second);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index++) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}
