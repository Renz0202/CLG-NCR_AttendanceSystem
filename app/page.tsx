"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import clgLogo from "../asset/img/CLG LOGO NCR copy.png";
import RecentEventAttendance from "./components/RecentEventAttendance";
import InstallAppButton from "./components/InstallAppButton";
import AttendanceYearSettings, { type AttendanceYearState } from "./components/AttendanceYearSettings";
import VersionHistory from "./components/VersionHistory";
import UserInformationFields, {
  type UserInformationAdultGroup as AdultGroup,
  type UserInformationCellGroupRole as CellGroupRole,
  type UserInformationDepartment as Department,
  type UserInformationDraft as PersonalInformation,
  type UserInformationRole as AccountRole
} from "./components/UserInformationFields";
import { parseAttendanceRows, type AttendanceRecord } from "../lib/attendance-records";
import { canResendVerification } from "../lib/account-permissions";
import { DEPARTMENT_OPTIONS, normalizeDepartment } from "../lib/departments";
import { createUserImportWorkbook, parseUserImportWorkbook, userImportHeaderAliases, userImportHeaders } from "../lib/user-import-workbook";
import { findImportDuplicateMatches, getUserNameKey, type ImportDuplicateMatch } from "../lib/user-import-duplicates";
import { APP_BRAND, APP_TYPE, APP_NAME } from "../lib/app-brand";
import { APP_CREDIT_NAME, APP_VERSION } from "../lib/app-releases";
import { useRouter } from "next/navigation";

async function notifySuccess(message: string) {
  const { default: alertify } = await import("alertifyjs");
  alertify.success(message);
}

type AttendanceStatus = "Present" | "Late" | "Absent" | "Not marked";
type ReportStatusFilter = "All statuses" | "Present" | "Late" | "Absent";
type GeneratedAttendanceReport = {
  rows: ReportAttendanceRecord[];
  generatedAt: string;
  yearLabel: string;
  dateFrom: string;
  dateTo: string;
  service: string;
  attendee: string;
  status: ReportStatusFilter;
  firstTimer: string;
  invitedBy: string;
};
type ReportAttendanceRecord = AttendanceRecord & { isFirstTimer: boolean; invitedBy: string };
type ServiceType = string;

function getAccessibleViews(role: AccountRole): string[] {
  if (role === "Usherette") return ["Attendance Entry", "Version History"];
  const views = ["Dashboard", "Attendance Entry", "Reports"];
  if (role === "Ushering Assistant Head") return [...views, "Manage Users", "Version History"];
  return role === "Superadmin" || role === "Ushering Head"
    ? [...views, "Manage Users", "Manage Events", "Version History"]
    : [...views, "Version History"];
}

const previewRoles = ["Ushering Head", "Ushering Assistant Head", "Usherette"] as const;
type PreviewRole = (typeof previewRoles)[number];

function getLastModuleStorageKey(email: string) {
  return `clg-ncr-last-module:${email.trim().toLowerCase()}`;
}
type Attendee = {
  id: string;
  name: string;
  role: AccountRole | "";
  lastName: string;
  firstName: string;
  middleInitial: string;
  email: string;
  contactNumber: string;
  isFirstTimer: boolean;
  invitedBy: string;
  age: string;
  address: string;
  localArea: string;
  department: string;
  adultGroup: AdultGroup;
  cellGroup: string;
  cellGroupRole: CellGroupRole | "";
  ministry: string;
  service: ServiceType;
  status: AttendanceStatus;
  date: string;
  time: string;
};

type SystemUser = {
  isProtected?: boolean;
  id: string;
  rowNumber: number | null;
  hasAccount: boolean;
  name: string;
  email: string;
  role: AccountRole;
  status: "Active" | "Inactive" | "No access" | "No app account" | "Pending verification";
  lastName: string;
  firstName: string;
  middleInitial: string;
  contactNumber: string;
  isFirstTimer: boolean;
  invitedBy: string;
  age: string;
  address: string;
  localArea: string;
  department: string;
  adultGroup: AdultGroup;
  cellGroup: string;
  cellGroupRole: CellGroupRole | "";
  ministry: string;
};

type UserListFilters = { search: string; role: string; status: string; department: string; localArea: string };
const emptyUserListFilters: UserListFilters = { search: "", role: "", status: "", department: "", localArea: "" };

function normalizeUserSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

type DashboardMemberRole = Exclude<AccountRole, "Superadmin">;
const dashboardRoleOrder: DashboardMemberRole[] = ["Church Member", "Usherette", "Ushering Assistant Head", "Ushering Head"];

type UserImportRow = {
  rowNumber: number;
  user: PersonalInformation;
  errors: string[];
};

function isImportRowReady(row: UserImportRow) {
  return row.errors.length === 0;
}

type UserImportResult = {
  imported: number;
  failures: string[];
};

type ChurchEvent = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  eventType: "weekly" | "activity";
  recurrenceDay: string | null;
  activityDate: string | null;
  startTime: string | null;
  isDefault: boolean;
};

const initialAttendees: Attendee[] = [];
const accountRoleOptions: AccountRole[] = ["Superadmin", "Ushering Head", "Ushering Assistant Head", "Usherette", "Church Member"];
const importableAccountRoleOptions: AccountRole[] = ["Ushering Head", "Ushering Assistant Head", "Usherette", "Church Member"];
const headAssignableRoleOptions: AccountRole[] = ["Ushering Assistant Head", "Usherette", "Church Member"];
function getAssignableAccountRoles(role: AccountRole | null): AccountRole[] {
  if (role === "Superadmin") return importableAccountRoleOptions;
  if (role === "Ushering Head") return headAssignableRoleOptions;
  return role === "Ushering Assistant Head" ? ["Church Member"] : [];
}
const emptyPersonalInformation: PersonalInformation = { role: "Church Member", lastName: "", firstName: "", middleInitial: "", email: "", contactNumber: "", isFirstTimer: false, invitedBy: "", age: "", address: "", localArea: "", department: "", adultGroup: "", cellGroup: "", cellGroupRole: "N/A", ministry: "" };
const departmentOptions: Department[] = [...DEPARTMENT_OPTIONS];
const adultGroupOptions: Exclude<AdultGroup, "">[] = ["Mens", "Womens"];
const usheringMinistry = "Ushering Ministry";
const isUsheringRole = (role: AccountRole) => role === "Ushering Head" || role === "Ushering Assistant Head" || role === "Usherette";
const cellGroupRoleOptions: CellGroupRole[] = ["Cellgroup Leader", "Cellgroup Member", "N/A"];
const weekdayOptions = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const statusOptions: Array<AttendanceStatus | "All statuses"> = ["All statuses", "Present", "Late", "Absent", "Not marked"];
const reportStatusOptions: ReportStatusFilter[] = ["All statuses", "Present", "Late", "Absent"];

function getManagedUserCellGroupLabel(user: SystemUser) {
  if (user.cellGroupRole === "N/A") return "N/A";
  if (user.cellGroupRole === "Cellgroup Leader") return user.cellGroup || user.name || "—";
  return user.cellGroup || "No leader assigned yet";
}
function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(cell);
      cell = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }

  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => window.clearTimeout(timer));
}

function getTodayLabel() {
  return new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date());
}

function getGreeting(value: Date) {
  const hour = value.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function currentTime(value = new Date()) {
  return new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(value);
}

function weekdayForDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(value);
}

function getAttendanceStatus(recordedAt: Date, startTime: string | null | undefined): "Present" | "Late" {
  if (!startTime) return "Present";
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const scheduledMinutes = startHour * 60 + startMinute;
  const recordedMinutes = recordedAt.getHours() * 60 + recordedAt.getMinutes() + recordedAt.getSeconds() / 60;
  return recordedMinutes > scheduledMinutes ? "Late" : "Present";
}

function todayDateInput(value = new Date()) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function formatEventDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
}

function reportDateKey(value: string) {
  const normalized = value.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(normalized);
  if (slash) return `${slash[3]}-${slash[1].padStart(2, "0")}-${slash[2].padStart(2, "0")}`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? "" : todayDateInput(parsed);
}

function initials(name: string) {
  return name.split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

export default function Home() {
  const router = useRouter();
  const [isReady, setIsReady] = useState(false);
  const [signedInRole, setAccountRole] = useState<AccountRole | null>(null);
  const [previewRole, setPreviewRole] = useState<PreviewRole | null>(null);
  const [showRolePreview, setShowRolePreview] = useState(false);
  const [previewRoleDraft, setPreviewRoleDraft] = useState<PreviewRole>("Ushering Head");
  const previewReturn = useRef<{ view: string; tab: "Overview" | "Attendee Monitoring" } | null>(null);
  const accountRole = previewRole || signedInRole;
  const [accountEmail, setAccountEmail] = useState("");
  const [canManageSettings, setCanManageSettings] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [attendees, setAttendees] = useState<Attendee[]>(initialAttendees);
  const [memberRoleCounts, setMemberRoleCounts] = useState<Record<DashboardMemberRole, number> | null>(null);
  const [memberRoleSummaryLoadState, setMemberRoleSummaryLoadState] = useState<"loading" | "loaded" | "unavailable">("loading");
  const [attendanceRefreshVersion, setAttendanceRefreshVersion] = useState(0);
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [eventsLoadState, setEventsLoadState] = useState<"loading" | "loaded" | "unavailable">("loading");
  const [eventsError, setEventsError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<AttendanceStatus | "All statuses">("All statuses");
  const [attendeePage, setAttendeePage] = useState(1);
  const [attendeePageSize, setAttendeePageSize] = useState(10);
  const [serviceFilter, setServiceFilter] = useState("");
  const [activeView, setActiveView] = useState("Dashboard");
  const [dashboardTab, setDashboardTab] = useState<"Overview" | "Attendee Monitoring">("Overview");
  const [eventNameDraft, setEventNameDraft] = useState("");
  const [eventDateDraft, setEventDateDraft] = useState("");
  const [eventStartTimeDraft, setEventStartTimeDraft] = useState("");
  const [weeklyEventNameDraft, setWeeklyEventNameDraft] = useState("");
  const [weeklyEventDayDraft, setWeeklyEventDayDraft] = useState("Sunday");
  const [weeklyEventStartTimeDraft, setWeeklyEventStartTimeDraft] = useState("");
  const [editingEventId, setEditingEventId] = useState("");
  const [editingEventName, setEditingEventName] = useState("");
  const [editingEventDay, setEditingEventDay] = useState("Sunday");
  const [editingEventDate, setEditingEventDate] = useState("");
  const [editingEventStartTime, setEditingEventStartTime] = useState("");
  const [pendingDeleteEvent, setPendingDeleteEvent] = useState<ChurchEvent | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<"years" | "sheets">("years");
  const [showProfile, setShowProfile] = useState(false);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [newPersonalInformation, setNewPersonalInformation] = useState<PersonalInformation>(emptyPersonalInformation);
  const [newMinistryCustom, setNewMinistryCustom] = useState(false);
  const [entryAttendeeId, setEntryAttendeeId] = useState("");
  const [entrySearch, setEntrySearch] = useState("");
  const [entryService, setEntryService] = useState("");
  const [clockNow, setClockNow] = useState(() => new Date());
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [loadedSystemUsers, setSystemUsers] = useState<SystemUser[]>([]);
  const systemUsers = useMemo(() => {
    if (!previewRole) return loadedSystemUsers;
    const roles: AccountRole[] = previewRole === "Ushering Head"
      ? ["Church Member", "Usherette", "Ushering Assistant Head"]
      : previewRole === "Ushering Assistant Head" ? ["Church Member", "Usherette"] : [];
    return loadedSystemUsers.filter((user) => roles.includes(user.role));
  }, [loadedSystemUsers, previewRole]);
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(10);
  const [userListFilters, setUserListFilters] = useState<UserListFilters>(emptyUserListFilters);
  const [showAddUser, setShowAddUser] = useState(false);
  const [usersLoadState, setUsersLoadState] = useState<"loading" | "loaded" | "unavailable">("loading");
  const [usersError, setUsersError] = useState("");
  const [savingUser, setSavingUser] = useState(false);
  const [resendingVerificationId, setResendingVerificationId] = useState("");
  const [userImportRows, setUserImportRows] = useState<UserImportRow[]>([]);
  const [userImportFileName, setUserImportFileName] = useState("");
  const [userImportError, setUserImportError] = useState("");
  const [validatingImportFile, setValidatingImportFile] = useState(false);
  const [userImportResult, setUserImportResult] = useState<UserImportResult | null>(null);
  const [importingUsers, setImportingUsers] = useState(false);
  const [userImportProgress, setUserImportProgress] = useState<{ current: number; total: number } | null>(null);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [editingUserDraft, setEditingUserDraft] = useState<PersonalInformation>(emptyPersonalInformation);
  const [editingMinistryCustom, setEditingMinistryCustom] = useState(false);
  const [pendingDeleteUser, setPendingDeleteUser] = useState<SystemUser | null>(null);
  const [attendanceYears, setAttendanceYears] = useState<AttendanceYearState | null>(null);
  const [attendanceYearsError, setAttendanceYearsError] = useState("");
  const [reportYearId, setReportYearId] = useState("");
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [reportsLoadState, setReportsLoadState] = useState<"idle" | "loading" | "loaded" | "unavailable">("idle");
  const [reportSearch, setReportSearch] = useState("");
  const [reportStatus, setReportStatus] = useState<ReportStatusFilter>("All statuses");
  const [reportService, setReportService] = useState("");
  const [reportDateFrom, setReportDateFrom] = useState("");
  const [reportDateTo, setReportDateTo] = useState("");
  const [reportFirstTimer, setReportFirstTimer] = useState("all");
  const [reportInvitedBy, setReportInvitedBy] = useState("");
  const [generatedReport, setGeneratedReport] = useState<GeneratedAttendanceReport | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadSession = async () => {
      try {
        let response: Response;
        try {
          response = await fetchWithTimeout("/api/auth/session", undefined, 10000);
        } catch {
          if (cancelled) return;
          response = await fetchWithTimeout("/api/auth/session", undefined, 10000);
        }
        if (!response.ok) throw new Error("Your session has expired.");
        const session = await response.json() as { email: string; role: AccountRole; canManageSettings: boolean };
        if (cancelled) return;
        setAccountRole(session.role);
        setAccountEmail(session.email);
        setCanManageSettings(session.canManageSettings === true);
        const allowedViews = getAccessibleViews(session.role);
        const savedView = window.localStorage.getItem(getLastModuleStorageKey(session.email));
        setActiveView(savedView && allowedViews.includes(savedView) ? savedView : allowedViews[0]);
      } catch {
        if (!cancelled) router.replace("/login");
      } finally {
        if (!cancelled) setIsReady(true);
      }
    };
    void loadSession();
    return () => { cancelled = true; };
  }, [router]);

  useEffect(() => {
    if (previewRole || !accountEmail || !accountRole || !getAccessibleViews(accountRole).includes(activeView)) return;
    window.localStorage.setItem(getLastModuleStorageKey(accountEmail), activeView);
  }, [activeView, accountEmail, accountRole, previewRole]);

  async function loadAttendanceYears() {
    setAttendanceYearsError("");
    try {
      const response = await fetch("/api/attendance-years", { cache: "no-store" });
      const result = await response.json() as AttendanceYearState & { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load attendance years.");
      setAttendanceYears(result);
    } catch (error) {
      setAttendanceYearsError(error instanceof Error ? error.message : "Could not load attendance years.");
    }
  }

  useEffect(() => {
    if (accountEmail) void loadAttendanceYears();
  }, [accountEmail]);

  function applyAttendanceYears(state: AttendanceYearState) {
    setAttendanceYears(state);
    setReportYearId("");
    setAttendanceRefreshVersion((version) => version + 1);
  }

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("clg-ncr-theme");
    const nextTheme = savedTheme === "dark" ? "dark" : "light";
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
  }, []);

  useEffect(() => {
    void refreshEvents();
  }, []);

  useEffect(() => {
    if (events.length > 0) {
      setEntryService((current) => events.some((event) => event.name === current) ? current : events[0].name);
      setServiceFilter((current) => current && !events.some((event) => event.name === current) ? "" : current);
      setReportService((current) => current && !events.some((event) => event.name === current) && !attendanceRecords.some((record) => record.service === current) ? "" : current);
    } else {
      setEntryService("");
      setServiceFilter("");
      setReportService((current) => current && attendanceRecords.some((record) => record.service === current) ? current : "");
    }
  }, [events, attendanceRecords]);

  useEffect(() => {
    if (activeView !== "Manage Users") return;
    void refreshManagedUsers();
  }, [activeView, previewRole]);

  useEffect(() => {
    let active = true;
    if (previewRole === "Usherette") {
      setAttendanceRecords([]);
      setReportsLoadState("loaded");
      return;
    }
    setReportsLoadState("loading");
    const params = new URLSearchParams();
    if (activeView === "Reports" && reportYearId) params.set("yearId", reportYearId);
    if (previewRole) params.set("readOnly", "1");
    fetch(`/api/google-sheets/attendance${params.size ? `?${params}` : ""}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { rows?: string[][]; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load attendance reports.");
        return parseAttendanceRows(result.rows || []);
      })
      .then((records) => {
        if (!active) return;
        setAttendanceRecords(records);
        setReportsLoadState("loaded");
      })
      .catch(() => {
        if (!active) return;
        setAttendanceRecords([]);
        setReportsLoadState("unavailable");
      });
    return () => { active = false; };
  }, [attendanceRefreshVersion, activeView, reportYearId, previewRole]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const syncSidebarForViewport = () => setSidebarCollapsed(window.matchMedia("(max-width: 720px)").matches);
    syncSidebarForViewport();
    window.addEventListener("resize", syncSidebarForViewport);
    return () => window.removeEventListener("resize", syncSidebarForViewport);
  }, []);

  useEffect(() => {
    void refreshAttendeeRoster();
  }, []);

  useEffect(() => {
    if (attendanceRecords.length === 0) return;
    const latestByName = new Map<string, AttendanceRecord>();
    attendanceRecords.forEach((record) => latestByName.set(record.name.trim().toLowerCase(), record));
    setAttendees((current) => {
      let changed = false;
      const updated = current.map((person) => {
        const record = latestByName.get(person.name.trim().toLowerCase());
        if (!record || (person.service === record.service && person.status === record.status && person.date === record.date && person.time === record.time)) return person;
        changed = true;
        return { ...person, service: record.service, status: record.status, date: record.date, time: record.time };
      });
      return changed ? updated : current;
    });
  }, [attendanceRecords, attendees]);

  const serviceAttendees = useMemo(() => attendees.filter((person) => !serviceFilter || person.service === serviceFilter), [attendees, serviceFilter]);
  const attendeeByName = useMemo(() => new Map(attendees.map((person) => [person.name.trim().toLowerCase(), person])), [attendees]);
  const counts = useMemo(() => {
    const todaysAttendance = new Map<string, AttendanceRecord>();
    attendanceRecords.forEach((record) => {
      if (reportDateKey(record.date) !== todayDateInput() || (serviceFilter && record.service !== serviceFilter) || record.status === "Not marked") return;
      todaysAttendance.set(`${record.service}|${record.name.trim().toLowerCase()}`, record);
    });
    const rows = Array.from(todaysAttendance.values());
    const present = rows.filter((record) => record.status === "Present").length;
    const late = rows.filter((record) => record.status === "Late").length;
    const absent = rows.filter((record) => record.status === "Absent").length;
    return { present, late, absent, total: present + late + absent };
  }, [attendanceRecords, serviceFilter]);
  const memberRoleTotal = memberRoleCounts ? Object.values(memberRoleCounts).reduce((sum, count) => sum + count, 0) : 0;
  const firstTimersToday = useMemo(() => {
    const rows = new Map<string, ReportAttendanceRecord>();
    attendanceRecords.forEach((record) => {
      if (reportDateKey(record.date) !== todayDateInput() || (serviceFilter && record.service !== serviceFilter) || !["Present", "Late"].includes(record.status)) return;
      const person = attendeeByName.get(record.name.trim().toLowerCase());
      if (!person?.isFirstTimer) return;
      rows.set(`${record.service}|${record.name.trim().toLowerCase()}`, { ...record, isFirstTimer: true, invitedBy: person.invitedBy });
    });
    return Array.from(rows.values());
  }, [attendanceRecords, serviceFilter, attendeeByName]);

  const filteredAttendees = useMemo(() => serviceAttendees.filter((person) => {
    const matchesQuery = person.name.toLowerCase().includes(query.toLowerCase());
    const matchesStatus = statusFilter === "All statuses" || person.status === statusFilter;
    return matchesQuery && matchesStatus;
  }), [serviceAttendees, query, statusFilter]);
  const attendeePageCount = Math.max(1, Math.ceil(filteredAttendees.length / attendeePageSize));
  const attendeePageOffset = (attendeePage - 1) * attendeePageSize;
  const paginatedAttendees = useMemo(() => filteredAttendees.slice(attendeePageOffset, attendeePageOffset + attendeePageSize), [filteredAttendees, attendeePageOffset, attendeePageSize]);

  const ministryOptions = useMemo(() => [...new Set([usheringMinistry, ...attendees.map((person) => person.ministry), ...systemUsers.map((user) => user.ministry)].map((value) => value.trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second)), [attendees, systemUsers]);

  const entryCandidates = useMemo(() => attendees.filter((person) => person.name.toLowerCase().includes(entrySearch.toLowerCase())), [attendees, entrySearch]);
  const reportRows = useMemo(() => attendanceRecords.flatMap((record) => {
    const person = attendeeByName.get(record.name.trim().toLowerCase());
    const isFirstTimer = Boolean(person?.isFirstTimer);
    const invitedBy = person?.invitedBy || "";
    const matchesName = record.name.toLowerCase().includes(reportSearch.toLowerCase());
    const matchesStatus = reportStatus === "All statuses" || record.status === reportStatus;
    const matchesService = !reportService || record.service === reportService;
    const recordDate = reportDateKey(record.date);
    const matchesDateFrom = !reportDateFrom || Boolean(recordDate && recordDate >= reportDateFrom);
    const matchesDateTo = !reportDateTo || Boolean(recordDate && recordDate <= reportDateTo);
    const matchesFirstTimer = reportFirstTimer === "all" || (reportFirstTimer === "first" ? isFirstTimer : !isFirstTimer);
    const matchesInviter = !reportInvitedBy || invitedBy === reportInvitedBy;
    return matchesName && matchesStatus && matchesService && matchesDateFrom && matchesDateTo && matchesFirstTimer && matchesInviter
      ? [{ ...record, isFirstTimer, invitedBy }]
      : [];
  }), [attendanceRecords, attendeeByName, reportSearch, reportStatus, reportService, reportDateFrom, reportDateTo, reportFirstTimer, reportInvitedBy]);
  const reportInviterOptions = useMemo(() => [...new Set(attendees.filter((person) => person.isFirstTimer).map((person) => person.invitedBy.trim()).filter(Boolean))].sort((first, second) => first.localeCompare(second)), [attendees]);
  const reportEventOptions = useMemo(() => [...new Set([...events.map((event) => event.name), ...attendanceRecords.map((record) => record.service)])].sort((first, second) => first.localeCompare(second)), [events, attendanceRecords]);
  const weeklyEvents = useMemo(() => events.filter((event) => event.eventType === "weekly"), [events]);
  const additionalEvents = useMemo(() => events.filter((event) => event.eventType === "activity"), [events]);
  const selectedEntryEvent = events.find((event) => event.name === entryService);
  const selectedWeeklyEventDayMismatch = Boolean(selectedEntryEvent?.eventType === "weekly" && (!selectedEntryEvent.recurrenceDay || selectedEntryEvent.recurrenceDay !== weekdayForDate(clockNow)));
  const selectedActivityDateMismatch = Boolean(selectedEntryEvent?.eventType === "activity" && selectedEntryEvent.activityDate !== todayDateInput(clockNow));
  const duplicateUserGroups = useMemo(() => {
    const matches = new Map<string, { reason: string; users: SystemUser[] }>();
    for (const user of systemUsers) {
      const keys = [
        { key: getUserNameKey(user), reason: "Matching name" },
        { key: user.email.trim().toLowerCase(), reason: "Matching email" }
      ];
      for (const { key, reason } of keys) {
        if (!key) continue;
        const matchKey = JSON.stringify([reason, key]);
        const group: { reason: string; users: SystemUser[] } = matches.get(matchKey) || { reason, users: [] };
        group.users.push(user);
        matches.set(matchKey, group);
      }
    }
    const groups = new Map<string, { reasons: string[]; users: SystemUser[] }>();
    for (const group of matches.values()) {
      if (group.users.length < 2) continue;
      const key = JSON.stringify(group.users.map((user) => user.id).sort());
      const existing = groups.get(key);
      if (existing) existing.reasons.push(group.reason);
      else groups.set(key, { reasons: [group.reason], users: group.users });
    }
    return [...groups.entries()].map(([id, group]) => ({ id, ...group }));
  }, [systemUsers]);
  const duplicateUserIds = useMemo(() => new Set(duplicateUserGroups.flatMap((group) => group.users.map((user) => user.id))), [duplicateUserGroups]);
  const filteredSystemUsers = useMemo(() => {
    const terms = normalizeUserSearch(userListFilters.search).split(" ").filter(Boolean);
    return systemUsers.filter((user) => {
      if (userListFilters.role && user.role !== userListFilters.role) return false;
      if (userListFilters.status && user.status !== userListFilters.status) return false;
      if (userListFilters.department && user.department !== userListFilters.department) return false;
      if (userListFilters.localArea && user.localArea !== userListFilters.localArea) return false;
      const searchable = normalizeUserSearch([user.name, user.firstName, user.middleInitial, user.lastName, user.email, user.role, user.department, user.adultGroup, user.localArea, user.cellGroup, user.ministry, user.contactNumber].join(" "));
      return terms.every((term) => searchable.includes(term));
    });
  }, [systemUsers, userListFilters]);
  const userFilterOptions = useMemo(() => {
    const values = (key: "role" | "status" | "department" | "localArea") => [...new Set(systemUsers.map((user) => user[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return { role: values("role"), status: values("status"), department: values("department"), localArea: values("localArea") };
  }, [systemUsers]);
  const hasUserListFilters = Object.values(userListFilters).some((value) => Boolean(value.trim()));
  const usersPageCount = Math.max(1, Math.ceil(filteredSystemUsers.length / usersPageSize));
  const usersPageOffset = (usersPage - 1) * usersPageSize;
  const paginatedUsers = useMemo(() => filteredSystemUsers.slice(usersPageOffset, usersPageOffset + usersPageSize), [filteredSystemUsers, usersPageOffset, usersPageSize]);

  useEffect(() => {
    if (usersPage > usersPageCount) setUsersPage(usersPageCount);
  }, [usersPage, usersPageCount]);

  useEffect(() => {
    setAttendeePage(1);
  }, [query, statusFilter, serviceFilter]);

  useEffect(() => {
    if (attendeePage > attendeePageCount) setAttendeePage(attendeePageCount);
  }, [attendeePage, attendeePageCount]);

  useEffect(() => {
    if (!showAddUser) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingUser) closeAddUserModal();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showAddUser, savingUser]);

  if (!isReady) return <div className="loading-screen"><div className="loading-content"><div className="loading-logo"><Image src={clgLogo} alt="CLG-NCR logo" width={88} height={88} priority /></div><p>Loading {APP_NAME}...</p></div></div>;

  async function syncTimeInToSheet(person: Attendee, service: ServiceType, date: string, time: string, status: "Present" | "Late") {
    const response = await fetch("/api/google-sheets/attendance", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, service, name: person.name, time, status }) });
    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(result.error || "Time in could not be synced to Google Sheets.");
    }
    setAttendanceRefreshVersion((current) => current + 1);
  }

  function generateReportPreview() {
    if (accountRole === "Ushering Assistant Head") return;
    setGeneratedReport({
      rows: [...reportRows],
      generatedAt: new Date().toISOString(),
      yearLabel: reportYearId === "legacy" ? "Legacy attendance" : attendanceYears?.years.find((year) => year.id === (reportYearId || attendanceYears?.activeYearId))?.label || "All attendance",
      dateFrom: reportDateFrom,
      dateTo: reportDateTo,
      service: reportService,
      attendee: reportSearch.trim(),
      status: reportStatus,
      firstTimer: reportFirstTimer,
      invitedBy: reportInvitedBy
    });
  }

  function exportCsv(rows = reportRows) {
    if (accountRole === "Ushering Assistant Head") return;
    const headers = ["Date", "Event", "Attendee", "Time In", "Status", "First Timer Attendee", "Invited By"];
    const csvRows = rows.map((record) => [record.date, record.service, record.name, record.time, record.status, record.isFirstTimer ? "Yes" : "No", record.invitedBy]);
    const csv = [headers, ...csvRows].map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `clg-ncr-attendance-report-${todayDateInput()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    void notifySuccess("Attendance report exported.");
  }

  async function testGoogleSheetsConnection() {
    try {
      const response = await fetch("/api/google-sheets/test", { cache: "no-store" });
      const result = await response.json() as { ok?: boolean; rowCount?: number; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error || "Google Sheets connection failed.");
      void notifySuccess(`Google Sheets connected. ${result.rowCount || 0} attendance rows found.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Google Sheets connection failed.";
      const { default: alertify } = await import("alertifyjs");
      alertify.error(message);
    }
  }

  async function refreshEvents() {
    setEventsLoadState("loading");
    try {
      const response = await fetch("/api/events");
      const result = await response.json() as { events?: ChurchEvent[]; error?: string; warning?: string };
      if (!response.ok) throw new Error(result.error || "Could not load events.");
      setEvents(result.events || []);
      setEventsError(result.warning || "");
      setEventsLoadState("loaded");
    } catch (error) {
      setEvents([]);
      setEventsError(error instanceof Error ? error.message : "Could not load events.");
      setEventsLoadState("unavailable");
    }
  }

  async function addEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingEvent(true);
    setEventsError("");
    try {
      const response = await fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: eventNameDraft, eventType: "activity", activityDate: eventDateDraft, startTime: eventStartTimeDraft }) });
      const result = await response.json() as { event?: ChurchEvent; error?: string };
      if (!response.ok || !result.event) throw new Error(result.error || "Could not add this event.");
      setEventNameDraft("");
      setEventDateDraft("");
      setEventStartTimeDraft("");
      await refreshEvents();
      void notifySuccess("Event added.");
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : "Could not add this event.");
    } finally {
      setSavingEvent(false);
    }
  }

  async function addWeeklyEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingEvent(true);
    setEventsError("");
    try {
      const response = await fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: weeklyEventNameDraft, eventType: "weekly", recurrenceDay: weeklyEventDayDraft, startTime: weeklyEventStartTimeDraft }) });
      const result = await response.json() as { event?: ChurchEvent; error?: string };
      if (!response.ok || !result.event) throw new Error(result.error || "Could not add this weekly service.");
      setWeeklyEventNameDraft("");
      setWeeklyEventDayDraft("Sunday");
      setWeeklyEventStartTimeDraft("");
      await refreshEvents();
      void notifySuccess("Weekly service added.");
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : "Could not add this weekly service.");
    } finally {
      setSavingEvent(false);
    }
  }

  async function saveEventEdit(eventId: string) {
    setSavingEvent(true);
    setEventsError("");
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(eventId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: editingEventName, recurrenceDay: editingEventDay, activityDate: editingEventDate, startTime: editingEventStartTime }) });
      const result = await response.json() as { event?: ChurchEvent; error?: string };
      if (!response.ok || !result.event) throw new Error(result.error || "Could not update this event.");
      setEditingEventId("");
      setEditingEventName("");
      setEditingEventDay("Sunday");
      setEditingEventDate("");
      setEditingEventStartTime("");
      await refreshEvents();
      void notifySuccess("Event updated.");
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : "Could not update this event.");
    } finally {
      setSavingEvent(false);
    }
  }

  async function deletePendingEvent() {
    if (!pendingDeleteEvent) return;
    setSavingEvent(true);
    setEventsError("");
    try {
      const response = await fetch(`/api/events/${encodeURIComponent(pendingDeleteEvent.id)}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not delete this event.");
      setPendingDeleteEvent(null);
      await refreshEvents();
      void notifySuccess("Event removed from the active event list. Attendance history is kept.");
    } catch (error) {
      setEventsError(error instanceof Error ? error.message : "Could not delete this event.");
      setPendingDeleteEvent(null);
    } finally {
      setSavingEvent(false);
    }
  }

  async function recordAttendance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const person = attendees.find((candidate) => candidate.id === entryAttendeeId);
    if (!person || !entryService || savingAttendance) return;
    const recordedAt = new Date();
    const date = todayDateInput(recordedAt);
    if (selectedEntryEvent?.eventType === "weekly" && (!selectedEntryEvent.recurrenceDay || selectedEntryEvent.recurrenceDay !== weekdayForDate(recordedAt))) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(selectedEntryEvent.recurrenceDay
        ? `This service is scheduled for ${selectedEntryEvent.recurrenceDay}. No attendance log was saved.`
        : "This weekly service has no scheduled day. No attendance log was saved.");
      return;
    }
    if (selectedEntryEvent?.eventType === "activity" && selectedEntryEvent.activityDate !== date) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(selectedEntryEvent.activityDate
        ? `This activity is scheduled for ${formatEventDate(selectedEntryEvent.activityDate)}. No attendance log was saved.`
        : "This activity has no scheduled date. Set one in Manage Events before recording attendance.");
      return;
    }
    const time = currentTime(recordedAt);
    const status = getAttendanceStatus(recordedAt, selectedEntryEvent?.startTime);
    const updatedPerson = { ...person, service: entryService, status, date, time };
    setSavingAttendance(true);
    try {
      await syncTimeInToSheet(updatedPerson, entryService, date, time, status);
      setAttendees((current) => current.map((entry) => entry.id === entryAttendeeId ? updatedPerson : entry));
      setEntrySearch("");
      setEntryAttendeeId("");
      void notifySuccess(`Attendance recorded for ${person.name} at ${time}. Status: ${status}.`);
    } catch (error) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(error instanceof Error ? error.message : "Google Sheets sync failed.");
    } finally {
      setSavingAttendance(false);
    }
  }

  async function refreshManagedUsers() {
    setUsersLoadState("loading");
    setUsersError("");
    try {
      const response = await fetchWithTimeout(`/api/google-sheets/accounts${previewRole ? "?readOnly=1" : ""}`);
      const result = await response.json() as { users?: SystemUser[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load users.");
      setSystemUsers(result.users || []);
      setUsersLoadState("loaded");
    } catch (error) {
      setUsersError(error instanceof Error && error.name === "AbortError"
        ? "Loading users timed out. Check the Google Sheets connection and service-account access, then refresh the list."
        : error instanceof Error ? error.message : "Could not load users.");
      setUsersLoadState("unavailable");
    }
  }

  async function refreshMemberRoleSummary() {
    setMemberRoleSummaryLoadState("loading");
    try {
      const response = await fetchWithTimeout("/api/google-sheets/member-role-summary");
      const result = await response.json() as { counts?: Record<DashboardMemberRole, number>; error?: string };
      if (!response.ok || !result.counts) throw new Error(result.error || "Could not load member role totals.");
      setMemberRoleCounts(result.counts);
      setMemberRoleSummaryLoadState("loaded");
    } catch {
      setMemberRoleCounts(null);
      setMemberRoleSummaryLoadState("unavailable");
    }
  }

  function downloadUserImportTemplate() {
    const availableRoles = getAssignableAccountRoles(accountRole);
    const blob = createUserImportWorkbook({
      roles: ["Church Member", ...availableRoles.filter((role) => role !== "Church Member")],
      departments: departmentOptions,
      adultGroups: adultGroupOptions,
      cellGroupStatuses: cellGroupRoleOptions,
      cellGroupLeaders: [...new Set([...systemUsers.filter((user) => user.cellGroupRole === "Cellgroup Leader").map((user) => user.name), "N/A"])],
      ministries: ministryOptions,
      localAreas: [...new Set([...systemUsers.map((user) => user.localArea), ...attendees.map((person) => person.localArea)].map((value) => value.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
      inviters: [...new Set(systemUsers.map((user) => user.name.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "CLG-NCR-User-Import-Template.xlsx";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadUserImportCsvTemplate() {
    const leaders = [...new Set(systemUsers.filter((user) => user.cellGroupRole === "Cellgroup Leader").map((user) => user.name))];
    const guide = [
      ["CLG-NCR User Information CSV Guide"],
      ["Required: First Name and Last Name."],
      ["Optional: Middle Initial, Contact Number, Age, Address, Local Area, Department, Adult Group, Cell Group Role, Ministry, and First Timer Attendee."],
      [`Department choices: ${departmentOptions.join("; ")}.`],
      ["Adult Group is optional and applies only to Adult; choose Mens or Womens."],
      ["If First Timer Attendee is Yes, enter the inviter in Invited By."],
      ["Email is optional for Church Members; Usherette, Ushering Assistant Head, and Ushering Head need an email for login."],
      ["Cell Leader Name is automatic for Cellgroup Leaders. For Cellgroup Members, select or enter their leader name. Leave blank if that leader is not registered yet; use N/A only if there is no group."],
      [`Available leaders: ${leaders.join("; ") || "none saved yet"}.`],
      []
    ];
    const rows = [...guide, userImportHeaders];
    const csv = `${rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n")}\r\n`;
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "CLG-NCR-User-Import-Template.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function loadUserImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    setUserImportRows([]);
    setUserImportResult(null);
    setUserImportError("");
    setUserImportFileName("");
    if (!file) return;
    const isExcel = file.name.toLowerCase().endsWith(".xlsx");
    const isCsv = file.name.toLowerCase().endsWith(".csv");
    if (!isExcel && !isCsv) {
      setUserImportError("Upload an Excel (.xlsx) or CSV file. Download the provided template if needed.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUserImportError("The file must be 2 MB or smaller.");
      return;
    }

    setValidatingImportFile(true);
    try {
      const normalizeHeader = (header: string) => header.trim().toLowerCase().replace(/\s+/g, " ");
      const records = isExcel
        ? await parseUserImportWorkbook(file)
        : parseCsv(await file.text()).map((row, index) => ({ row, rowNumber: index + 1 }));
      const headerRowIndex = records.findIndex((row) => {
        const rowHeaders = new Set(row.row.map(normalizeHeader));
        const baseHeaders = userImportHeaders.slice(0, 11).every((header) => [header, ...(userImportHeaderAliases[header] || [])].some((alias) => rowHeaders.has(normalizeHeader(alias))));
        const hasCellGroupColumn = ["cell leader name", "cell group name", "cell group leader", "cell group"].some((header) => rowHeaders.has(header));
        return baseHeaders && hasCellGroupColumn;
      });
      if (headerRowIndex < 0) {
        setUserImportError("Could not find the template column headers. Keep the User Information header row unchanged.");
        return;
      }
      const headerIndexes = new Map<string, number>();
      (records[headerRowIndex]?.row || []).forEach((header, index) => headerIndexes.set(normalizeHeader(header), index));
      if (!headerIndexes.has("cell group role") && headerIndexes.has("cellgroup status")) headerIndexes.set("cell group role", headerIndexes.get("cellgroup status")!);
      const dataRows = records.slice(headerRowIndex + 1).filter(({ row }) => row.some((cell) => cell.trim()));
      if (!dataRows.length) {
        setUserImportError("The file has no user rows yet. Add users below the header row in User Information and upload it again.");
        return;
      }
      if (dataRows.length > 2000) {
        setUserImportError("Import up to 2,000 users per file. Split larger files into separate uploads.");
        return;
      }

      const read = (row: string[], header: string) => row[headerIndexes.get(normalizeHeader(header)) ?? -1]?.trim() || "";
      const parsedRows = dataRows.map(({ row, rowNumber }): UserImportRow => {
        const errors: string[] = [];
        const rawRole = read(row, "Role");
        const role = accountRoleOptions.find((option) => option.toLowerCase() === rawRole.toLowerCase()) || "Church Member";
        if (rawRole.toLowerCase() === "superadmin") errors.push("Superadmin cannot be assigned by import. Use Create User instead.");
        else if (!getAssignableAccountRoles(accountRole).some((option) => option.toLowerCase() === rawRole.toLowerCase())) errors.push("Role must be " + getAssignableAccountRoles(accountRole).join(", ") + ".");

        const firstName = read(row, "First name");
        const lastName = read(row, "Last name");
        const email = read(row, "Email");
        const age = read(row, "Age");
        const address = read(row, "Address");
        const contactNumber = read(row, "Contact Number");
        const rawFirstTimer = read(row, "First Timer Attendee");
        const isFirstTimer = ["yes", "true", "1", "y"].includes(rawFirstTimer.toLowerCase());
        const invitedBy = read(row, "Invited By");
        const localArea = read(row, "Local area");
        const rawDepartment = read(row, "Department");
        const department = normalizeDepartment(rawDepartment);
        const rawAdultGroup = read(row, "Adult Group");
        const adultGroup = adultGroupOptions.find((option) => option.toLowerCase() === rawAdultGroup.toLowerCase()) || "";
        const rawCellGroupRole = read(row, "Cell Group Role");
        const selectedCellGroupRole = cellGroupRoleOptions.find((option) => option.toLowerCase() === rawCellGroupRole.toLowerCase());
        let cellGroupRole = selectedCellGroupRole || "N/A";
        const hasCellLeaderNameColumn = headerIndexes.has("cell leader name");
        const hasLegacyCellGroupNameColumn = headerIndexes.has("cell group name");
        const hasLegacyCellGroupLeaderColumn = headerIndexes.has("cell group leader");
        const hasLegacyCellGroupColumn = headerIndexes.has("cell group");
        let cellGroup = hasCellLeaderNameColumn
          ? read(row, "Cell Leader Name")
          : cellGroupRole === "Cellgroup Member" && hasLegacyCellGroupLeaderColumn
            ? read(row, "Cell Group Leader")
            : hasLegacyCellGroupNameColumn
              ? read(row, "Cell Group Name")
              : hasLegacyCellGroupColumn
                ? read(row, "Cell Group")
                : "";
        if (cellGroupRole === "Cellgroup Leader") cellGroup = [firstName, read(row, "Middle initial").replace(/\.$/, ""), lastName].filter(Boolean).join(" ");
        const enteredMinistry = read(row, "Ministry");
        const ministry = isUsheringRole(role) ? usheringMinistry : enteredMinistry;

        if (!firstName) errors.push("First name is required.");
        if (!lastName) errors.push("Last name is required.");
        const numericAge = Number(age);
        if (age && (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120)) errors.push("Age must be between 1 and 120 when provided.");
        if (contactNumber.length > 32) errors.push("Contact Number can be up to 32 characters.");
        if (rawFirstTimer && !["yes", "no", "true", "false", "1", "0", "y", "n"].includes(rawFirstTimer.toLowerCase())) errors.push("First Timer Attendee must be Yes or No.");
        if (isFirstTimer && !invitedBy) errors.push("Invited By is required for first-time attendees.");
        if (rawDepartment && !department) errors.push("Department must match one of the template options when provided.");
        if (rawAdultGroup && !adultGroup) errors.push("Adult Group must be Mens or Womens when provided.");
        if (adultGroup && department !== "Adult") errors.push("Adult Group can only be set when Department is Adult.");
        if (rawCellGroupRole && !selectedCellGroupRole) errors.push("Cell Group Role must be Cellgroup Leader, Cellgroup Member, or N/A.");
        if (cellGroupRole === "Cellgroup Member" && cellGroup.toLowerCase() === "n/a") {
          cellGroupRole = "N/A";
          cellGroup = "";
        }
        if (cellGroupRole === "N/A") cellGroup = "";
        if (role === "Church Member") {
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email address is invalid.");
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errors.push("A valid email is required for a system account.");
        }

        return {
          rowNumber,
          errors,
          user: {
            role,
            firstName,
            lastName,
            middleInitial: read(row, "Middle initial").replace(/\.$/, ""),
            email,
            contactNumber,
            isFirstTimer,
            invitedBy: isFirstTimer ? invitedBy : "",
            age,
            address,
            localArea,
            department: department as Department | "",
            adultGroup: adultGroup as AdultGroup,
            cellGroup,
            cellGroupRole: (cellGroupRole || "N/A") as CellGroupRole,
            ministry
          }
        };
      });

      const validRows = parsedRows.filter((row) => row.errors.length === 0);
      if (validRows.length) {
        const identities = validRows.map(({ user }) => ({ firstName: user.firstName, lastName: user.lastName, email: user.email }));
        const fileMatches = findImportDuplicateMatches(identities, []);
        fileMatches.forEach((match, index) => {
          if (match.email || match.name) validRows[index].errors.push("Name or email is repeated in this file.");
        });
        const toCheck = validRows.filter((row) => row.errors.length === 0);
        for (let start = 0; start < toCheck.length; start += 200) {
          const batch = toCheck.slice(start, start + 200);
          const response = await fetchWithTimeout("/api/google-sheets/accounts/import-check", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ users: batch.map(({ user }) => ({ firstName: user.firstName, lastName: user.lastName, email: user.email })) })
          });
          const result = await response.json() as { matches?: ImportDuplicateMatch[]; error?: string };
          if (!response.ok || !result.matches || result.matches.length !== batch.length) throw new Error(result.error || "Could not check for duplicate users. Please try again.");
          result.matches.forEach((match, index) => {
          const row = batch[index];
          if (match.email) row.errors.push(match.email === "existing" ? "Email already exists in user records." : "Email is repeated in this file.");
          else if (match.name) row.errors.push(match.name === "existing" ? "Duplicate name already exists. This row will be skipped." : "Name is repeated in this file. This row will be skipped.");
          });
          if (start + 200 < toCheck.length) await new Promise((resolve) => window.setTimeout(resolve, 2000));
        }
      }
      setUserImportFileName(file.name);
      setUserImportRows(parsedRows);
    } catch (error) {
      setUserImportError(error instanceof Error ? error.message : "The file could not be read. Use the provided Excel template or a comma-separated CSV file.");
    } finally {
      setValidatingImportFile(false);
    }
  }

  async function importUsersFromCsv() {
    const validRows = userImportRows.filter(isImportRowReady);
    if (!validRows.length) return;
    setImportingUsers(true);
    setUserImportProgress({ current: 0, total: validRows.length });
    setUserImportError("");
    const failures = userImportRows.flatMap((row) => row.errors.map((error) => `Row ${row.rowNumber}: ${error}`));
    let imported = 0;

    try {
      for (let index = 0; index < validRows.length;) {
        const batch = [validRows[index]];
        const batchLimit = validRows[index].user.role === "Church Member" ? 50 : 5;
        while (batch.length < batchLimit && index + batch.length < validRows.length && (validRows[index + batch.length].user.role === "Church Member") === (batchLimit === 50)) {
          batch.push(validRows[index + batch.length]);
        }
        try {
          const response = await fetchWithTimeout("/api/google-sheets/accounts/import-batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ users: batch.map((row) => row.user) })
          }, 75000);
          const result = await response.json() as { outcomes?: { imported: boolean; error?: string }[]; error?: string };
          if (!response.ok || !result.outcomes || result.outcomes.length !== batch.length) {
            failures.push(`Import stopped near row ${batch[0].rowNumber}: ${result.error || "Batch could not be confirmed."} Re-upload to check duplicates before retrying.`);
            break;
          }
          result.outcomes.forEach((outcome, offset) => {
            if (outcome.imported) imported += 1;
            if (outcome.error || !outcome.imported) failures.push(`Row ${batch[offset].rowNumber}: ${outcome.error || "User could not be imported."}`);
          });
        } catch (error) {
          failures.push(`Import stopped near row ${batch[0].rowNumber}. The batch could not be confirmed. Re-upload to check duplicates before retrying.`);
          break;
        }
        index += batch.length;
        setUserImportProgress({ current: index, total: validRows.length });
        if (index < validRows.length) await new Promise((resolve) => window.setTimeout(resolve, 5000));
      }
      setUserImportResult({ imported, failures });
      setUserImportRows([]);
      if (imported > 0) {
        await refreshAttendeeRoster();
        await refreshManagedUsers();
      }
    } finally {
      setImportingUsers(false);
      setUserImportProgress(null);
    }
  }

  function downloadImportIssues(issues: string[]) {
    const blob = new Blob([issues.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "CLG-NCR-Import-Issues.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function refreshAttendeeRoster() {
    void refreshMemberRoleSummary();
    try {
      const response = await fetch("/api/google-sheets/attendees");
      if (!response.ok) throw new Error("Attendee roster could not be loaded.");
      const result = await response.json() as { rows?: string[][] };
      const allRows = result.rows || [];
      const firstRow = allRows[0] || [];
      const headerIndexes = new Map(firstRow.map((cell, index) => [cell.trim().toLowerCase().replace(/\s+/g, " "), index]));
      const hasPersonalInfoHeader = headerIndexes.has("last name") || headerIndexes.has("lastname");
      const column = (...names: string[]) => names.map((name) => headerIndexes.get(name)).find((index) => index !== undefined);
      const roleColumn = column("role");
      const lastNameColumn = column("last name", "lastname");
      const firstNameColumn = column("first name", "firstname");
      const middleInitialColumn = column("middle initial", "middleinitial");
      const emailColumn = column("email");
      const contactNumberColumn = column("contact number", "phone number", "phone");
      const firstTimerColumn = column("first timer attendee", "1st timer attendee", "first timer", "1st timer");
      const invitedByColumn = column("invited by", "inviter");
      const ageColumn = column("age");
      const addressColumn = column("address");
      const localAreaColumn = column("local area", "localarea");
      const departmentColumn = column("department");
      const adultGroupColumn = column("adult group", "adultgroup");
      const cellGroupColumn = column("cell leader name", "cell group name", "cell group", "cellgroup");
      const cellGroupRoleColumn = column("cell group role", "cellgrouprole");
      const ministryColumn = column("ministry");
      const hasRoleColumn = roleColumn !== undefined || (!hasPersonalInfoHeader && firstRow.length >= 11);
      const lastNameIndex = lastNameColumn ?? (hasRoleColumn ? 1 : 0);
      const dataRows = hasPersonalInfoHeader
        ? allRows.slice(1).map((row, index) => ({ row, rowNumber: index + 2 }))
        : allRows.map((row, index) => ({ row, rowNumber: index + 1 }));
      const rows = dataRows.filter(({ row }) => {
        const label = (row[lastNameIndex] || "").trim().toLowerCase();
        return label && !["name", "attendee", "attendee name", "last name", "lastname"].includes(label);
      });
      if (rows.length === 0) {
        setAttendees([]);
        return;
      }
      setAttendees(rows.map(({ row, rowNumber }) => {
        const isPersonalInfoRow = hasPersonalInfoHeader || row.length >= 9;
        const read = (labelIndex: number | undefined, fallbackIndex: number) => row[labelIndex ?? fallbackIndex] || "";
        const rawRole = read(roleColumn, hasRoleColumn ? 0 : -1);
        const rowRole: AccountRole | "" = accountRoleOptions.includes(rawRole as AccountRole) ? rawRole as AccountRole : "";
        const hasEmailColumn = emailColumn !== undefined || (!hasPersonalInfoHeader && (hasRoleColumn ? row.length >= 5 : row.length >= 10));
        const cellGroup = read(cellGroupColumn, hasRoleColumn ? (hasEmailColumn ? 9 : 8) : hasEmailColumn ? 8 : 7);
        const rawCellGroupRole = read(cellGroupRoleColumn, -1);
        const cellGroupRole: CellGroupRole = cellGroupRoleOptions.includes(rawCellGroupRole as CellGroupRole) ? rawCellGroupRole as CellGroupRole : cellGroup ? "Cellgroup Member" : "N/A";
        const person: Omit<Attendee, "id" | "name" | "service" | "status" | "date" | "time"> = isPersonalInfoRow
          ? {
              role: rowRole,
              lastName: read(lastNameColumn, hasRoleColumn ? 1 : 0),
              firstName: read(firstNameColumn, hasRoleColumn ? 2 : 1),
              middleInitial: read(middleInitialColumn, hasRoleColumn ? 3 : 2),
              email: hasEmailColumn ? read(emailColumn, hasRoleColumn ? 4 : 3) : "",
              contactNumber: read(contactNumberColumn, -1),
              isFirstTimer: ["yes", "true", "1", "y"].includes(read(firstTimerColumn, -1).trim().toLowerCase()),
              invitedBy: read(invitedByColumn, -1),
              age: read(ageColumn, hasRoleColumn ? (hasEmailColumn ? 5 : 4) : hasEmailColumn ? 4 : 3),
              address: read(addressColumn, hasRoleColumn ? (hasEmailColumn ? 6 : 5) : hasEmailColumn ? 5 : 4),
              localArea: read(localAreaColumn, hasRoleColumn ? (hasEmailColumn ? 7 : 6) : hasEmailColumn ? 6 : 5),
              department: read(departmentColumn, hasRoleColumn ? (hasEmailColumn ? 8 : 7) : hasEmailColumn ? 7 : 6),
              adultGroup: read(adultGroupColumn, -1) as AdultGroup,
              cellGroup,
              cellGroupRole,
              ministry: read(ministryColumn, hasRoleColumn ? (hasEmailColumn ? 10 : 9) : hasEmailColumn ? 9 : 8)
            }
          : { role: "", lastName: "", firstName: "", middleInitial: "", email: "", contactNumber: "", isFirstTimer: false, invitedBy: "", age: "", address: "", localArea: "", department: "", adultGroup: "", cellGroup: "", cellGroupRole: "N/A", ministry: "" };
        const name = isPersonalInfoRow ? [person.firstName, person.middleInitial ? `${person.middleInitial.replace(/\.$/, "")}.` : "", person.lastName].filter(Boolean).join(" ") : row[0];
        return { id: `sheet-${rowNumber}-${name}`, name, ...person, service: "", status: "Not marked" as AttendanceStatus, date: "—", time: "—" };
      }));
    } catch {
      // Keep the local roster available when the Google Sheets connection is unavailable.
    }
  }

  async function submitUser(url: string, method: "POST" | "PATCH", draft: PersonalInformation) {
    return fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft)
    });
  }

  async function addSystemUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const info = Object.fromEntries(Object.entries(newPersonalInformation).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value])) as PersonalInformation;
    info.middleInitial = info.middleInitial.replace(/\.$/, "");
    setSavingUser(true);
    setUsersError("");
    try {
      const response = await submitUser("/api/google-sheets/accounts", "POST", info);
      const result = await response.json() as { user?: { email: string; name: string; role: AccountRole }; error?: string };
      if (!response.ok) {
        if (result.user) await refreshManagedUsers();
        throw new Error(result.error || "User could not be saved.");
      }
      setNewPersonalInformation(emptyPersonalInformation);
      setNewMinistryCustom(false);
      setShowAddUser(false);
      setUsersPage(1);
      await refreshAttendeeRoster();
      await refreshManagedUsers();
      void notifySuccess(info.role === "Church Member" ? "Church member added." : "Account added. An activation link was sent by email.");
    } catch (error) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(error instanceof Error ? error.message : "User could not be added.");
    } finally {
      setSavingUser(false);
    }
  }

  function closeAddUserModal() {
    if (savingUser) return;
    setShowAddUser(false);
    setNewPersonalInformation(emptyPersonalInformation);
    setNewMinistryCustom(false);
  }

  async function resendVerification(user: SystemUser) {
    if (resendingVerificationId) return;
    setResendingVerificationId(user.id);
    try {
      const response = await fetch(`/api/google-sheets/accounts/${encodeURIComponent(user.id)}/resend-verification`, { method: "POST" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Verification could not be resent.");
      void notifySuccess(`Verification email sent to ${user.email}.`);
    } catch (error) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(error instanceof Error ? error.message : "Verification could not be resent.");
    } finally {
      setResendingVerificationId("");
    }
  }

  function startEditingUser(user: SystemUser) {
    if (user.isProtected || (user.role === "Superadmin" && (!canManageSettings || user.email.toLowerCase() === accountEmail.toLowerCase()))) {
      setUsersError("The permanent administrator account is protected from changes and deletion.");
      return;
    }
    setEditingUser(user);
    const oldDepartment = user.department.trim().toLowerCase();
    const normalizedDepartment: Department | "" = normalizeDepartment(user.department) || (oldDepartment.startsWith("adult") ? "Adult" : "");
    const legacyAdultGroup: AdultGroup = oldDepartment.includes("adult - mens") && !oldDepartment.includes("womens") ? "Mens" : oldDepartment.includes("adult - womens") ? "Womens" : "";
    const ministry = isUsheringRole(user.role) ? usheringMinistry : user.ministry;
    const cellGroupRole = user.cellGroupRole || (user.cellGroup ? "Cellgroup Member" : "N/A");
    setEditingMinistryCustom(Boolean(ministry && !ministryOptions.includes(ministry)));
    setEditingUserDraft({
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
      middleInitial: user.middleInitial,
      email: user.email,
      contactNumber: user.contactNumber || "",
      isFirstTimer: user.isFirstTimer,
      invitedBy: user.invitedBy || "",
      age: user.age,
      address: user.address,
      localArea: user.localArea,
      department: normalizedDepartment,
      adultGroup: user.adultGroup || legacyAdultGroup,
      cellGroup: cellGroupRole === "Cellgroup Leader" ? user.cellGroup || user.name : cellGroupRole === "Cellgroup Member" ? user.cellGroup : "",
      cellGroupRole,
      ministry
    });
    setUsersError("");
  }

  async function updateManagedUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingUser) return;
    if (editingUser.isProtected || (editingUser.role === "Superadmin" && (!canManageSettings || editingUser.email.toLowerCase() === accountEmail.toLowerCase()))) {
      setEditingUser(null);
      setUsersError("The permanent administrator account is protected from changes and deletion.");
      return;
    }
    const draft = Object.fromEntries(Object.entries(editingUserDraft).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value])) as PersonalInformation;
    setSavingUser(true);
    setUsersError("");
    try {
      const response = await submitUser(`/api/google-sheets/accounts/${encodeURIComponent(editingUser.id)}`, "PATCH", draft);
      const result = await response.json() as { error?: string; warning?: string };
      if (!response.ok) throw new Error(result.error || "User could not be updated.");
      setEditingUser(null);
      await refreshAttendeeRoster();
      await refreshManagedUsers();
      if (result.warning) {
        const { default: alertify } = await import("alertifyjs");
        alertify.error(result.warning);
      } else {
        void notifySuccess("User updated.");
      }
    } catch (error) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(error instanceof Error ? error.message : "User could not be updated.");
    } finally {
      setSavingUser(false);
    }
  }

  async function deleteManagedUser() {
    if (!pendingDeleteUser) return;
    if (accountRole === "Ushering Assistant Head") {
      setPendingDeleteUser(null);
      setUsersError("Ushering Assistant Head cannot delete users.");
      return;
    }
    if (pendingDeleteUser.isProtected || (pendingDeleteUser.role === "Superadmin" && !canManageSettings) || pendingDeleteUser.email.toLowerCase() === accountEmail.toLowerCase()) {
      setPendingDeleteUser(null);
      setUsersError("This account cannot be deleted.");
      return;
    }
    setSavingUser(true);
    try {
      const response = await fetch(`/api/google-sheets/accounts/${encodeURIComponent(pendingDeleteUser.id)}`, { method: "DELETE" });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "User could not be deleted.");
      setPendingDeleteUser(null);
      await refreshAttendeeRoster();
      await refreshManagedUsers();
      void notifySuccess("User deleted. Attendance history is kept in reports.");
    } catch (error) {
      const { default: alertify } = await import("alertifyjs");
      alertify.error(error instanceof Error ? error.message : "User could not be deleted.");
    } finally {
      setSavingUser(false);
    }
  }

  function closeMobileSidebar() {
    if (window.matchMedia("(max-width: 720px)").matches) setSidebarCollapsed(true);
  }

  function signOut() {
    setShowProfileMenu(false);
    setShowSettings(false);
    setShowProfile(false);
    setShowNotifications(false);
    closeMobileSidebar();
    setShowSignOutConfirm(true);
  }

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem("clg-ncr-theme", nextTheme);
  }

  function confirmSignOut() {
    setShowSignOutConfirm(false);
    void fetch("/api/auth/logout", { method: "POST" }).finally(() => {
      router.replace("/login");
      router.refresh();
    });
  }

  function openRolePreview() {
    if (signedInRole !== "Superadmin") return;
    const role = previewRole || "Ushering Head";
    setPreviewRoleDraft(role);
    setShowProfileMenu(false);
    setShowRolePreview(true);
  }

  function enterRolePreview(role: PreviewRole, view: string) {
    if (signedInRole !== "Superadmin") return;
    const views = getAccessibleViews(role);
    if (!previewReturn.current) previewReturn.current = { view: activeView, tab: dashboardTab };
    setShowRolePreview(false);
    setShowProfileMenu(false);
    setShowNotifications(false);
    clearUserListFilters();
    setPreviewRole(role);
    navigateToView(views.includes(view) ? view : views[0]);
  }

  function exitRolePreview() {
    const previous = previewReturn.current;
    if (previous) {
      setActiveView(previous.view);
      setDashboardTab(previous.tab);
    }
    previewReturn.current = null;
    setPreviewRole(null);
    setShowProfileMenu(false);
    setShowRolePreview(false);
    clearUserListFilters();
  }

  function blockPreviewInteraction(event: React.SyntheticEvent) {
    if (event.target instanceof Element && event.target.closest(".dashboard-tab, [data-preview-navigation]")) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function updateUserListFilter(key: keyof UserListFilters, value: string) {
    setUserListFilters((current) => ({ ...current, [key]: value }));
    setUsersPage(1);
  }

  function clearUserListFilters() {
    setUserListFilters(emptyUserListFilters);
    setUsersPage(1);
  }

  function navigateToView(view: string) {
    setActiveView(view);
    if (view === "Attendance Entry") {
      setEntrySearch("");
      setEntryAttendeeId("");
    }
    if (window.matchMedia("(max-width: 720px)").matches) setSidebarCollapsed(true);
  }

  async function startUserGuide() {
    setShowProfileMenu(false);
    const isMobile = window.matchMedia("(max-width: 720px)").matches;
    const restoreCollapsedSidebar = isMobile && sidebarCollapsed;
    if (restoreCollapsedSidebar) setSidebarCollapsed(false);
    await new Promise<void>((resolve) => window.setTimeout(resolve, isMobile ? 180 : 0));

    const { driver } = await import("driver.js");
    const steps: {
      element?: string;
      popover: { title: string; description: string; side?: "top" | "right" | "bottom" | "left"; align?: "start" | "center" | "end" };
    }[] = [
      { popover: { title: "Welcome to CLG-NCR", description: "This quick tour shows where to record attendance, review reports, and manage your workspace." } },
      { element: "#tour-brand", popover: { title: "Attendance workspace", description: "This is the CLG-NCR attendance system.", side: "bottom", align: "start" } },
      { element: "#tour-nav-dashboard", popover: { title: "Dashboard", description: "Use the Overview and Attendee Monitoring tabs to switch between summaries and the attendee list.", side: "right", align: "start" } },
      { element: "#tour-nav-attendance-entry", popover: { title: "Attendance entry", description: "Find a person and record their attendance for a service.", side: "right", align: "start" } },
      { element: "#tour-nav-reports", popover: { title: "Reports", description: "Filter attendance records and review or export reports.", side: "right", align: "start" } },
      { element: "#tour-nav-manage-users", popover: { title: "Manage users", description: "Add staff accounts and manage who can access the system.", side: "right", align: "start" } },
      { element: "#tour-nav-manage-events", popover: { title: "Manage events", description: "Set up recurring services and scheduled activities.", side: "right", align: "start" } },
      { element: "#tour-profile", popover: { title: "Profile menu", description: "Open this menu for your profile, this guide, install options, settings, and sign out.", side: "top", align: "end" } }
    ];
    const visibleSteps = steps.filter((step) => !step.element || document.querySelector(step.element));

    const guide = driver({
      steps: visibleSteps,
      showProgress: true,
      smoothScroll: true,
      overlayColor: "#172235",
      overlayOpacity: 0.62,
      popoverClass: "clg-tour-popover",
      nextBtnText: "Next",
      prevBtnText: "Back",
      doneBtnText: "Finish",
      onDestroyed: () => {
        if (restoreCollapsedSidebar) setSidebarCollapsed(true);
      }
    });
    guide.drive();
  }

  function renderEventRows(eventList: ChurchEvent[], isWeekly: boolean) {
    return eventList.map((event) => <div className="event-management-row" key={event.id}>
      {editingEventId === event.id ? <div className="event-edit-controls">
        <input aria-label={`Edit ${event.name}`} maxLength={80} value={editingEventName} onChange={(change) => setEditingEventName(change.target.value)} />
        {isWeekly && <select aria-label="Repeat day" value={editingEventDay} onChange={(change) => setEditingEventDay(change.target.value)}>{weekdayOptions.map((day) => <option key={day} value={day}>{day}</option>)}</select>}
        {!isWeekly && <input type="date" aria-label={`Scheduled date for ${event.name}`} required value={editingEventDate} onChange={(change) => setEditingEventDate(change.target.value)} />}
        <input type="time" aria-label={`Start time for ${event.name}`} required value={editingEventStartTime} onChange={(change) => setEditingEventStartTime(change.target.value)} />
        <button type="button" className="button primary" disabled={savingEvent || !editingEventName.trim() || !editingEventStartTime || (!isWeekly && !editingEventDate)} onClick={() => saveEventEdit(event.id)}>Save</button>
        <button type="button" className="button secondary" disabled={savingEvent} onClick={() => { setEditingEventId(""); setEditingEventName(""); setEditingEventDay("Sunday"); setEditingEventDate(""); setEditingEventStartTime(""); }}>Cancel</button>
      </div> : <>
        <strong>{event.name}</strong>
        {isWeekly && <span>Every {event.recurrenceDay || "Sunday"}</span>}
        {!isWeekly && <span>{event.activityDate ? `Scheduled ${formatEventDate(event.activityDate)}` : "Schedule date needed"}</span>}
        <span>Starts at {event.startTime || "Not set"}</span>
        {event.isDefault && <span className="default-service-badge">Default service</span>}
        {(!isWeekly || accountRole === "Superadmin") && <div className="event-management-actions">
          <button type="button" className="text-button" onClick={() => { setEditingEventId(event.id); setEditingEventName(event.name); setEditingEventDay(event.recurrenceDay || "Sunday"); setEditingEventDate(event.activityDate || ""); setEditingEventStartTime(event.startTime || ""); setEventsError(""); }}>Edit</button>
          <button type="button" className="event-delete-button" onClick={() => setPendingDeleteEvent(event)}>Delete</button>
        </div>}
      </>}
      {pendingDeleteEvent?.id === event.id && <div className="event-delete-inline"><span>Delete this {isWeekly ? "weekly service" : "activity"}? It will be removed from the active list. Attendance history will be kept.</span><button type="button" className="button secondary" disabled={savingEvent} onClick={() => setPendingDeleteEvent(null)}>Cancel</button><button type="button" className="button primary" disabled={savingEvent} onClick={deletePendingEvent}>{savingEvent ? "Deleting…" : "Confirm delete"}</button></div>}
    </div>);
  }

  return (
    <main className={`app-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      <aside className="sidebar">
        <div className="brand" id="tour-brand"><div className="brand-mark"><Image src="/clg-logo-ncr-icon.png" alt="CLG-NCR logo" width={33} height={33} priority /></div><div><div className="brand-name">{APP_BRAND}</div><div className="brand-subtitle">{APP_TYPE}</div></div></div>
        <div className="workspace-label">Workspace</div>
        <nav className="nav-list">
          {(accountRole === "Usherette" ? ["Attendance Entry"] : ["Dashboard", "Attendance Entry", "Reports"]).map((item) => <button id={item === "Dashboard" ? "tour-nav-dashboard" : item === "Attendance Entry" ? "tour-nav-attendance-entry" : "tour-nav-reports"} className={`nav-item ${activeView === item ? "active" : ""}`} onClick={() => navigateToView(item)} key={item}><span className="nav-icon">{item === "Dashboard" ? "⌂" : item === "Attendance Entry" ? "✓" : "▥"}</span>{item === "Attendance Entry" ? "Attendance entry" : item}</button>)}
          {(accountRole === "Superadmin" || accountRole === "Ushering Head" || accountRole === "Ushering Assistant Head") && <button id="tour-nav-manage-users" className={`nav-item ${activeView === "Manage Users" ? "active" : ""}`} onClick={() => navigateToView("Manage Users")}><span className="nav-icon">♙</span>Manage users</button>}
          {(accountRole === "Superadmin" || accountRole === "Ushering Head") && <button id="tour-nav-manage-events" className={`nav-item ${activeView === "Manage Events" ? "active" : ""}`} onClick={() => navigateToView("Manage Events")}><span className="nav-icon">▣</span>Manage events</button>}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile-menu-wrap">
            <button type="button" id="tour-profile" className="profile-card" onClick={() => setShowProfileMenu((current) => !current)} aria-haspopup="menu" aria-expanded={showProfileMenu} aria-controls="account-menu">
              <div className="avatar small">{initials(accountEmail || "User")}</div>
              <div><strong>{accountRole || "Account"}</strong><span>{previewRole ? "UI preview" : accountEmail || "Account options"}</span></div>
              <span className="more">{showProfileMenu ? "⌃" : "⌄"}</span>
            </button>
            {showProfileMenu && <div className="profile-dropdown" id="account-menu" role="menu">
              {previewRole ? <>
                <button type="button" role="menuitem" onClick={openRolePreview}><span>◎</span>Choose preview</button>
                <button type="button" role="menuitem" onClick={exitRolePreview}><span>↩</span>Exit preview</button>
              </> : <>
              <button type="button" role="menuitem" onClick={() => { setShowProfileMenu(false); setShowSettings(false); closeMobileSidebar(); setShowProfile(true); }}><span>◎</span>My profile</button>
              {signedInRole === "Superadmin" && <button type="button" role="menuitem" onClick={openRolePreview}><span>◉</span>Preview as role</button>}
              {canManageSettings && <button type="button" role="menuitem" onClick={() => { setShowProfileMenu(false); setShowProfile(false); closeMobileSidebar(); setShowSettings(true); }}><span>⚙</span>System settings</button>}
              <button type="button" role="menuitem" onClick={() => { setShowProfileMenu(false); navigateToView("Version History"); }}><span>◷</span>Version history</button>
              <button type="button" role="menuitem" onClick={() => void startUserGuide()}><span>ⓘ</span>User Guide</button>
              <InstallAppButton />
              <div className="profile-menu-divider" role="separator" />
              <button type="button" role="menuitem" onClick={() => { setShowProfileMenu(false); signOut(); }}><span>↪</span>Sign out</button>
              </>}
            </div>}
          </div>
        </div>
      </aside>
      <button type="button" className="sidebar-backdrop" aria-label="Close navigation menu" onClick={() => setSidebarCollapsed(true)} />

      <section className="content">
        <header className="topbar"><div className="topbar-leading"><button type="button" className="icon-button sidebar-toggle" onClick={() => setSidebarCollapsed((current) => !current)} aria-label={sidebarCollapsed ? "Open navigation menu" : "Collapse navigation menu"} aria-expanded={!sidebarCollapsed} title={sidebarCollapsed ? "Open navigation menu" : "Collapse navigation menu"}><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><div className="mobile-brand">{APP_NAME}</div></div><div className="topbar-actions"><div className="notification-control"><button type="button" className="icon-button notification-button" onClick={() => setShowNotifications((current) => !current)} aria-label="Notifications" aria-haspopup="dialog" aria-expanded={showNotifications} aria-controls="notification-panel" title="Notifications"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg></button>{showNotifications && <div className="notification-popover" id="notification-panel" role="dialog" aria-label="Notifications"><div className="notification-popover-heading"><strong>Notifications</strong><button type="button" aria-label="Close notifications" onClick={() => setShowNotifications(false)}>×</button></div><p>No new notifications yet.</p></div>}</div><button type="button" className="icon-button theme-toggle" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} aria-pressed={theme === "dark"}>{theme === "dark" ? <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg> : <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 14.2A8.6 8.6 0 0 1 9.8 3.5 8.8 8.8 0 1 0 20.5 14.2Z"/></svg>}</button></div></header>
        <div className={`page-content ${previewRole ? "preview-content" : ""}`}
          onClickCapture={previewRole ? blockPreviewInteraction : undefined}
          onChangeCapture={previewRole ? blockPreviewInteraction : undefined}
          onSubmitCapture={previewRole ? blockPreviewInteraction : undefined}
          onKeyDownCapture={previewRole ? (event) => {
            if (event.key !== "Tab" && event.target instanceof Element && event.target.closest("button, input, select, textarea, a, [contenteditable]") ) blockPreviewInteraction(event);
          } : undefined}>
          {activeView === "Version History" && <VersionHistory />}
          {activeView === "Dashboard" && accountRole !== "Usherette" && <>
            <div className="page-heading"><div><div className="eyebrow">Dashboard</div><h1>{getGreeting(clockNow)}, {accountRole === "Superadmin" ? "Superadmin" : accountRole || "User"}</h1><p>{getTodayLabel()} <span className="separator">•</span> Here is your attendance overview.</p></div><div className="heading-actions"><select className="service-filter" value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)} aria-label="Filter by event"><option value="">All events</option>{events.map((event) => <option key={event.id} value={event.name}>{event.name}</option>)}</select></div></div>
            <div className="dashboard-tabs" role="group" aria-label="Dashboard sections"><button type="button" className="dashboard-tab" aria-pressed={dashboardTab === "Overview"} onClick={() => setDashboardTab("Overview")}>Overview</button><button type="button" className="dashboard-tab" aria-pressed={dashboardTab === "Attendee Monitoring"} onClick={() => setDashboardTab("Attendee Monitoring")}>Attendee Monitoring</button></div>
            {dashboardTab === "Overview" && <>
              <div className="metric-grid"><div className="metric-card"><div className="metric-top"><span className="metric-label">Attendees today</span><span className="metric-icon blue">♙</span></div><div className="metric-value">{counts.total}</div><div className="metric-note">{counts.total ? "Recorded today" : "No attendance recorded yet"}</div></div><div className="metric-card"><div className="metric-top"><span className="metric-label">Present today</span><span className="metric-icon green">✓</span></div><div className="metric-value">{counts.present}</div><div className="metric-note">{counts.present ? "Recorded today" : "No attendance recorded yet"}</div></div><div className="metric-card"><div className="metric-top"><span className="metric-label">Late today</span><span className="metric-icon orange">◷</span></div><div className="metric-value">{counts.late}</div><div className="metric-note warning">{counts.late ? "Needs follow-up" : "No late records"}</div></div><div className="metric-card"><div className="metric-top"><span className="metric-label">Absent today</span><span className="metric-icon red">×</span></div><div className="metric-value">{counts.absent}</div><div className="metric-note">{counts.absent ? "Recorded today" : "No absent records"}</div></div><div className="metric-card"><div className="metric-top"><span className="metric-label">First timers today</span><span className="metric-icon blue">✦</span></div><div className="metric-value">{firstTimersToday.length}</div><div className="metric-note">{firstTimersToday.length ? "First-time attendees" : "No first timers recorded yet"}</div></div></div>
              <section className="role-breakdown-section" aria-labelledby="role-breakdown-title"><div className="section-row role-breakdown-heading"><div><h2 id="role-breakdown-title">Church members by role</h2><p className="section-description">Counts include only people in the Google Sheet roster.</p></div><div className="role-breakdown-total" aria-live="polite">{memberRoleSummaryLoadState === "loaded" ? `${memberRoleTotal} total` : memberRoleSummaryLoadState === "loading" ? "Loading…" : "Roster unavailable"}</div></div><div className="role-count-grid">{dashboardRoleOrder.map((role) => <div className="role-count-card" key={role}><span>{role}</span><strong>{memberRoleCounts ? memberRoleCounts[role] ?? 0 : "—"}</strong></div>)}</div></section>
              <div className="section-row"><div><h2>Attendance overview</h2><p className="section-description">Monitor attendance activity for today.</p></div><div className="date-pill">▣ &nbsp; Today <span>⌄</span></div></div>
              <div className="overview-grid"><RecentEventAttendance eventFilter={serviceFilter} refreshVersion={attendanceRefreshVersion} readOnly={Boolean(previewRole)} /><div className="breakdown-card"><div className="card-heading"><div><h3>Today&apos;s breakdown</h3><p>Attendance status</p></div><span className="card-menu">•••</span></div><div className="donut-wrap"><div className="donut" style={{ background: counts.total ? `conic-gradient(#4f9b76 0 ${counts.present / counts.total * 100}%, #d99749 ${counts.present / counts.total * 100}% ${(counts.present + counts.late) / counts.total * 100}%, #d95b62 ${(counts.present + counts.late) / counts.total * 100}% 100%)` : "conic-gradient(#edf0f4 0 100%)" }}><div><strong>{counts.total ? `${Math.round((counts.present / counts.total) * 100)}%` : "—"}</strong><span>{counts.total ? "present" : "no records"}</span></div></div><div className="legend"><div><i className="dot present"></i><span>Present</span><strong>{counts.present}</strong></div><div><i className="dot late"></i><span>Late</span><strong>{counts.late}</strong></div><div><i className="dot absent"></i><span>Absent</span><strong>{counts.absent}</strong></div></div></div></div></div>
            </>}
            {dashboardTab === "Attendee Monitoring" && <div className="table-section dashboard-monitoring-panel" id="attendee-monitoring"><div className="section-row table-heading"><div><h2>Attendee monitoring</h2><p className="section-description">Read-only attendance overview by event.</p></div></div><div className="filters"><div className="search-box"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by attendee name..." /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AttendanceStatus | "All statuses")} aria-label="Filter by status">{statusOptions.map((option) => <option key={option}>{option}</option>)}</select></div><div className="table-wrap"><table><thead><tr><th>Attendee</th><th>Department</th><th>Local area</th><th>Cellgroup</th><th>Status</th><th>Time in</th></tr></thead><tbody>{paginatedAttendees.map((person) => <tr key={person.id}><td><div className="person-cell"><div className="avatar table-avatar">{initials(person.name)}</div><div><strong>{person.name}</strong><span>{person.cellGroupRole === "N/A" ? "Not in a cellgroup" : `${person.cellGroupRole || "Cellgroup Member"} · ${person.cellGroup || "No group name"}`}</span></div></div></td><td>{person.department || "—"}</td><td>{person.localArea || "—"}</td><td>{person.cellGroupRole === "N/A" ? "N/A" : person.cellGroup || "—"}</td><td><span className={`status ${person.status.toLowerCase().replace(" ", "-")}`}><i></i>{person.status}</span></td><td className="time-cell">{person.time}</td></tr>)}</tbody></table>{filteredAttendees.length === 0 && <div className="empty-state">No attendees match your search.</div>}</div><div className="users-pagination attendee-pagination"><span>{filteredAttendees.length === 0 ? "Showing 0 of 0 attendees" : `Showing ${attendeePageOffset + 1}–${Math.min(attendeePageOffset + attendeePageSize, filteredAttendees.length)} of ${filteredAttendees.length} attendees`}</span><label>Rows per page<select value={attendeePageSize} onChange={(event) => { setAttendeePageSize(Number(event.target.value)); setAttendeePage(1); }} aria-label="Rows per page">{[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}</select></label><div className="users-pagination-buttons"><button type="button" className="button secondary" disabled={attendeePage <= 1} onClick={() => setAttendeePage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {attendeePage} of {attendeePageCount}</span><button type="button" className="button secondary" disabled={attendeePage >= attendeePageCount} onClick={() => setAttendeePage((page) => Math.min(attendeePageCount, page + 1))}>Next</button></div></div></div>}
          </>}

          {activeView === "Attendance Entry" && <>
            <div className="page-heading attendance-entry-heading"><div><div className="eyebrow">Attendance entry</div><h1>Record attendance</h1><p>Choose the event and attendee. Date and time are recorded automatically.</p></div></div>
            <section className="module-page-card attendance-entry-page"><div className="module-card-heading"><h2>New attendance entry</h2><p>Attendance is saved with the current date and time.</p></div><form onSubmit={recordAttendance}><label>Event or service<select required value={entryService} onChange={(event) => setEntryService(event.target.value)}><option value="" disabled>{eventsLoadState === "loading" ? "Loading events…" : "Select an event"}</option>{events.map((event) => <option key={event.id} value={event.name}>{event.name}</option>)}</select></label><div className="live-clock"><span>Current local time</span><strong>{new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }).format(clockNow)}</strong></div><p className={`attendance-status-hint ${selectedEntryEvent?.startTime ? "" : "warning"}`}>{selectedEntryEvent?.startTime ? `Attendance is open all day on the scheduled date (12:00 AM–11:59 PM). Start time: ${selectedEntryEvent.startTime}; entries after it are marked late.` : "Attendance is open all day on the scheduled date (12:00 AM–11:59 PM). Without a start time, entries are marked present."}</p>{selectedWeeklyEventDayMismatch && <p className="attendance-day-error">{selectedEntryEvent?.recurrenceDay ? `This weekly service is scheduled for ${selectedEntryEvent.recurrenceDay}. Attendance is available only on that day.` : "This weekly service has no scheduled day. Update it before recording attendance."}</p>}{selectedActivityDateMismatch && <p className="attendance-day-error">{selectedEntryEvent?.activityDate ? `This activity is scheduled for ${formatEventDate(selectedEntryEvent.activityDate)}. Attendance is available only on that date.` : "This activity has no scheduled date. Update it before recording attendance."}</p>}<label>Search attendee name<input required value={entrySearch} onChange={(event) => { setEntrySearch(event.target.value); setEntryAttendeeId(""); }} placeholder="Type an attendee name..." /></label><div className="entry-results">{entryCandidates.map((person) => <button type="button" className={`entry-result ${entryAttendeeId === person.id ? "selected" : ""}`} key={person.id} onClick={() => { setEntryAttendeeId(person.id); setEntrySearch(person.name); }}><span className="avatar table-avatar">{initials(person.name)}</span><span><strong>{person.name}</strong><small>{person.department || person.localArea || "Member"}</small></span><span className="entry-check">{entryAttendeeId === person.id ? "✓" : ""}</span></button>)}{entryCandidates.length === 0 && <div className="entry-empty">No attendee name found.</div>}</div><div className="module-actions"><button type="submit" className="button primary" disabled={!entryAttendeeId || !entryService || savingAttendance || selectedWeeklyEventDayMismatch || selectedActivityDateMismatch}>{savingAttendance ? "Recording…" : "Record attendance"}</button></div></form></section>
          </>}

          {activeView === "Reports" && accountRole !== "Usherette" && <>
            <div className="page-heading"><div><div className="eyebrow">Reports</div><h1>Attendance reports</h1><p>{accountRole === "Ushering Assistant Head" ? "Filter and review attendance entries." : "Filter attendance entries, preview a report, and print or export it."}</p></div></div>
            <section className="module-page-card reports-page-card"><div className="report-filters">{attendanceYears && attendanceYears.years.length > 0 && <label>Attendance year<select value={reportYearId} onChange={(event) => { setReportYearId(event.target.value); setReportDateFrom(""); setReportDateTo(""); }}><option value="">Active year {attendanceYears.years.find((year) => year.id === attendanceYears.activeYearId)?.label}</option>{attendanceYears.years.filter((year) => year.id !== attendanceYears.activeYearId).map((year) => <option key={year.id} value={year.id}>{year.label}</option>)}<option value="legacy">Legacy attendance</option></select></label>}<label>Date from<input type="date" value={reportDateFrom} onChange={(event) => setReportDateFrom(event.target.value)} /></label><label>Date to<input type="date" value={reportDateTo} onChange={(event) => setReportDateTo(event.target.value)} /></label><label>Event<select value={reportService} onChange={(event) => setReportService(event.target.value)}><option value="">All events</option>{reportEventOptions.map((name) => <option key={name} value={name}>{name}</option>)}</select></label><label>Search attendee<input value={reportSearch} onChange={(event) => setReportSearch(event.target.value)} placeholder="Search name..." /></label><label>Status<select value={reportStatus} onChange={(event) => setReportStatus(event.target.value as ReportStatusFilter)}>{reportStatusOptions.map((option) => <option key={option}>{option}</option>)}</select></label><label>Attendee type<select value={reportFirstTimer} onChange={(event) => setReportFirstTimer(event.target.value)}><option value="all">All attendees</option><option value="first">First timers</option><option value="returning">Not first timers</option></select></label><label>Invited by<select value={reportInvitedBy} onChange={(event) => setReportInvitedBy(event.target.value)}><option value="">All inviters</option>{reportInviterOptions.map((name) => <option key={name} value={name}>{name}</option>)}</select></label></div><div className="report-results"><div className="report-results-heading"><strong>Results</strong><span>{reportsLoadState === "loading" ? "Loading…" : `${reportRows.length} record${reportRows.length === 1 ? "" : "s"}`}</span></div><div className="report-table-wrap"><table><thead><tr><th>Date</th><th>Event</th><th>Name</th><th>Time In</th><th>Status</th><th>First Timer</th><th>Invited By</th></tr></thead><tbody>{reportRows.map((record) => <tr key={record.id}><td>{record.date}</td><td>{record.service}</td><td>{record.name}</td><td>{record.time}</td><td><span className={`status ${record.status.toLowerCase().replace(" ", "-")}`}><i></i>{record.status}</span></td><td>{record.isFirstTimer ? "Yes" : "No"}</td><td>{record.invitedBy || "—"}</td></tr>)}</tbody></table>{reportsLoadState === "loading" && <div className="entry-empty">Loading attendance reports…</div>}{reportsLoadState === "unavailable" && <div className="entry-empty">Could not load attendance reports. Check the Google Sheets connection.</div>}{reportsLoadState === "loaded" && reportRows.length === 0 && <div className="entry-empty">No attendance records match the selected filters.</div>}</div></div><div className="report-summary"><div><span>Attendance entries</span><strong>{reportRows.length}</strong></div><div><span>First timers</span><strong>{reportRows.filter((row) => row.isFirstTimer).length}</strong></div><div><span>Present</span><strong>{reportRows.filter((row) => row.status === "Present").length}</strong></div><div><span>Late</span><strong>{reportRows.filter((row) => row.status === "Late").length}</strong></div><div><span>Absent</span><strong>{reportRows.filter((row) => row.status === "Absent").length}</strong></div></div>{accountRole !== "Ushering Assistant Head" && <div className="module-actions"><button type="button" className="button secondary" onClick={() => exportCsv()} disabled={reportsLoadState !== "loaded" || reportRows.length === 0}>Export CSV</button><button type="button" className="button primary" onClick={generateReportPreview} disabled={reportsLoadState !== "loaded"}>Generate report</button></div>}</section>
          </>}

          {activeView === "Manage Users" && (accountRole === "Superadmin" || accountRole === "Ushering Head" || accountRole === "Ushering Assistant Head") && <>
            <div className="page-heading"><div><div className="eyebrow">User management</div><h1>Manage users</h1><p>View and manage system users and church members.</p></div><div className="heading-actions"><button type="button" className="button primary" onClick={() => { setNewPersonalInformation(emptyPersonalInformation); setNewMinistryCustom(false); setUsersError(""); setShowAddUser(true); }}>Create user</button></div></div>
            <section className="module-page-card users-page-card">
              {usersLoadState === "unavailable" ? <div className="login-error" role="alert">{usersError || "Users could not be loaded. Check the Google Sheets connection."}</div> : usersError && <div className="login-error" role="alert">{usersError}</div>}
              <section className="user-import-panel" aria-labelledby="user-import-heading">
              <div className="user-import-heading-row"><div className="module-card-heading"><h2 id="user-import-heading">Import users</h2><p>The Excel workbook has dropdowns and an Instructions tab. The CSV starts with a guide, followed by its required header row. Adult Group is optional, and usher roles are assigned Ushering Ministry automatically.</p></div><div className="user-import-controls"><button type="button" className="button secondary" onClick={downloadUserImportTemplate}>Download Excel template</button><button type="button" className="button secondary" onClick={downloadUserImportCsvTemplate}>Download CSV template</button><label className="button user-import-file-button" aria-disabled={importingUsers || validatingImportFile}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M5 16v4h14v-4" /></svg>{validatingImportFile ? "Checking file…" : "Upload Excel or CSV"}<input type="file" aria-label="Upload Excel or CSV" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={loadUserImportFile} disabled={importingUsers || validatingImportFile} /></label></div></div>
                {userImportError && <div className="login-error" role="alert">{userImportError}</div>}
                {validatingImportFile && <p className="user-import-note" role="status">Checking the file and looking for duplicate users…</p>}
                {userImportRows.length > 0 && <div className={"user-import-preview" + (userImportRows.some((row) => !isImportRowReady(row)) ? " needs-review" : " ready-for-review")}>
                  <div className="user-import-preview-summary" role="status"><strong>{userImportFileName}</strong><span>{userImportRows.filter(isImportRowReady).length} ready · {userImportRows.filter((row) => !isImportRowReady(row)).length} blocked or invalid</span></div>
                  {userImportRows.some((row) => row.errors.length > 0) && <><ul className="user-import-errors">{userImportRows.filter((row) => row.errors.length > 0).slice(0, 50).map((row) => <li key={row.rowNumber}><strong>Row {row.rowNumber}:</strong> {row.errors.join(" ")}</li>)}</ul>{userImportRows.filter((row) => row.errors.length > 0).length > 50 && <button type="button" className="text-button" onClick={() => downloadImportIssues(userImportRows.filter((row) => row.errors.length > 0).map((row) => `Row ${row.rowNumber}: ${row.errors.join(" ")}`))}>Download all row issues</button>}</>}
                  <p className="user-import-note">Up to 2,000 users per file. Valid rows are imported automatically in batches. Keep this page open until processing finishes. Duplicate names and emails are blocked.</p>
                  <div className="module-actions"><button type="button" className="button secondary" onClick={() => { setUserImportRows([]); setUserImportFileName(""); }} disabled={importingUsers}>Cancel</button><button type="button" className="button primary" onClick={importUsersFromCsv} disabled={importingUsers || !userImportRows.some(isImportRowReady)}>{importingUsers ? "Importing " + (userImportProgress?.current || 0) + " of " + (userImportProgress?.total || 0) + "…" : "Import " + userImportRows.filter(isImportRowReady).length + " users"}</button></div>
                </div>}
                {userImportResult && <div className="user-import-result" role="status"><strong>{userImportResult.imported} user{userImportResult.imported === 1 ? "" : "s"} imported.</strong>{userImportResult.failures.length > 0 && <><ul className="user-import-errors">{userImportResult.failures.slice(0, 50).map((failure, index) => <li key={`${index}-${failure}`}>{failure}</li>)}</ul>{userImportResult.failures.length > 50 && <button type="button" className="text-button" onClick={() => downloadImportIssues(userImportResult.failures)}>Download all import issues</button>}</>}</div>}
              </section>
              {usersLoadState === "loading" && <div className="empty-list-alert" role="status">Loading users…</div>}
              {usersLoadState === "loaded" && systemUsers.length === 0 && <div className="empty-list-alert" role="status">No users found.</div>}
              {usersLoadState === "loaded" && systemUsers.length > 0 && <>
                <div className="manage-user-filters" data-preview-navigation>
                  <label className="manage-user-search">Search users<input type="search" value={userListFilters.search} onChange={(event) => updateUserListFilter("search", event.target.value)} placeholder="Name, email, role, or location" /></label>
                  {([ ["role", "Role"], ["status", "Status"], ["department", "Department"], ["localArea", "Local area"] ] as const).map(([key, label]) => <label key={key}>{label}
                    <select value={userListFilters[key]} onChange={(event) => updateUserListFilter(key, event.target.value)}>
                      <option value="">All {label.toLowerCase()}</option>
                      {userFilterOptions[key].map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>)}
                  <button type="button" className="button secondary" disabled={!hasUserListFilters} onClick={clearUserListFilters}>Clear filters</button>
                </div>
                <div className="users-toolbar">
                  <div className="users-toolbar-summary">
                    <strong>{systemUsers.length} user{systemUsers.length === 1 ? "" : "s"}</strong>

                  </div>
                  <div className="users-toolbar-actions"><span className="protected-account-note">The permanent administrator account is protected from changes and deletion.</span><button type="button" className="text-button" onClick={() => void refreshManagedUsers()}>Refresh list</button></div>
                </div>
              {duplicateUserIds.size > 0 && <details className="duplicate-notice" data-preview-navigation>
                <summary>
                  <span className="duplicate-notice-icon" aria-hidden="true">!</span>
                  <span className="duplicate-notice-text" role="status"><strong>Possible duplicates found</strong><span>{duplicateUserIds.size} user{duplicateUserIds.size === 1 ? "" : "s"} with a matching name or email. Review before making changes.</span></span>
                  <span className="duplicate-notice-action">Preview matches</span>
                </summary>
                <div className="duplicate-notice-groups">
                  {duplicateUserGroups.map((group) => <section className="duplicate-notice-group" key={group.id}>
                    <strong>{group.reasons.join(" and ")}</strong>
                    <ul>{group.users.map((user) => <li key={user.id}><span>{user.name || [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email}</span><small>{[user.role, user.email, user.localArea].filter(Boolean).join(" · ")}</small></li>)}</ul>
                  </section>)}
                </div>
              </details>}
              {filteredSystemUsers.length === 0 ? <div className="empty-list-alert" role="status">No users match your filters.</div> : <>
              <div className="table-wrap user-table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Contact Number</th><th>First Timer</th><th>Invited By</th><th>Department</th><th>Local area</th><th>Cellgroup</th><th>Ministry</th><th>Status</th><th>Actions</th></tr></thead><tbody>{paginatedUsers.map((user) => <tr key={user.id}><td><div className="person-cell"><div className="avatar table-avatar">{initials(user.name || user.email || user.role)}</div><div><strong>{user.name || user.email || user.role}</strong>{duplicateUserIds.has(user.id) && <small className="duplicate-user-badge">Possible duplicate</small>}</div></div></td><td>{user.role}</td><td>{user.email || "—"}</td><td>{user.contactNumber || "—"}</td><td>{user.isFirstTimer ? "Yes" : "No"}</td><td>{user.invitedBy || "—"}</td><td>{user.department === "Adult" && user.adultGroup ? `${user.department} - ${user.adultGroup}` : user.department || "—"}</td><td>{user.localArea || "—"}</td><td>{getManagedUserCellGroupLabel(user)}</td><td>{user.ministry || "—"}</td><td><span className="user-status">{user.status}</span></td><td>{(user.isProtected || (user.role === "Superadmin" && (!canManageSettings || user.email.toLowerCase() === accountEmail.toLowerCase()))) ? <div className="user-row-actions"><span className="protected-user-badge">{user.isProtected ? "Protected" : user.email.toLowerCase() === accountEmail.toLowerCase() ? "Your account" : "Restricted"}</span>{user.hasAccount && user.email && user.status === "Pending verification" && canResendVerification(accountRole, user.role, accountEmail) && <button type="button" className="text-button" disabled={Boolean(resendingVerificationId)} onClick={() => void resendVerification(user)}>{resendingVerificationId === user.id ? "Sending…" : "Resend verification"}</button>}</div> : <div className="user-row-actions"><button type="button" className="text-button" onClick={() => startEditingUser(user)}>Edit</button>{user.hasAccount && user.email && user.status === "Pending verification" && canResendVerification(accountRole, user.role, accountEmail) && <button type="button" className="text-button" disabled={Boolean(resendingVerificationId)} onClick={() => void resendVerification(user)}>{resendingVerificationId === user.id ? "Sending…" : "Resend verification"}</button>}{accountRole !== "Ushering Assistant Head" && !(accountRole === "Ushering Head" && user.role === "Ushering Assistant Head") && <button type="button" className="event-delete-button" disabled={user.email.toLowerCase() === accountEmail.toLowerCase()} onClick={() => setPendingDeleteUser(user)}>Delete</button>}</div>}</td></tr>)}</tbody></table></div><div className="users-pagination" data-preview-navigation><span>Showing {usersPageOffset + 1}–{Math.min(usersPageOffset + usersPageSize, filteredSystemUsers.length)} of {filteredSystemUsers.length} users</span><label>Rows per page<select value={usersPageSize} onChange={(event) => { setUsersPageSize(Number(event.target.value)); setUsersPage(1); }}>{[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}</select></label><div className="users-pagination-buttons"><button type="button" className="button secondary" disabled={usersPage <= 1} onClick={() => setUsersPage((page) => Math.max(1, page - 1))}>Previous</button><span>Page {usersPage} of {usersPageCount}</span><button type="button" className="button secondary" disabled={usersPage >= usersPageCount} onClick={() => setUsersPage((page) => Math.min(usersPageCount, page + 1))}>Next</button></div></div></>}
              </>}
              {pendingDeleteUser && <div className="inline-confirm-row"><span>Delete {pendingDeleteUser.name || pendingDeleteUser.email}? Attendance history will be kept.</span><button type="button" className="button secondary" disabled={savingUser} onClick={() => setPendingDeleteUser(null)}>Cancel</button><button type="button" className="button primary" disabled={savingUser} onClick={deleteManagedUser}>{savingUser ? "Deleting…" : "Confirm delete"}</button></div>}
              {editingUser && <section className="inline-editor-panel"><div className="module-card-heading"><h2>Edit user</h2><p>Update {editingUser.name || editingUser.email || "this user"}.</p></div><form onSubmit={updateManagedUser}><UserInformationFields value={editingUserDraft} onChange={setEditingUserDraft} roleOptions={accountRole === "Ushering Assistant Head" ? [editingUser.role] : editingUser.role === "Superadmin" && accountRole === "Superadmin" && canManageSettings ? accountRoleOptions : getAssignableAccountRoles(accountRole)} roleDisabled={accountRole === "Ushering Assistant Head"} leaders={systemUsers.filter((user) => user.cellGroupRole === "Cellgroup Leader").map(({ id, name, cellGroup }) => ({ id, name, cellGroup }))} inviterOptions={systemUsers.filter((user) => user.id !== editingUser.id && user.name.trim()).map(({ id, name }) => ({ id, name }))} ministryOptions={ministryOptions} customMinistry={editingMinistryCustom} onCustomMinistryChange={setEditingMinistryCustom} /><div className="module-actions"><button type="button" className="button secondary" onClick={() => setEditingUser(null)}>Cancel</button><button type="submit" className="button primary" disabled={savingUser}>{savingUser ? "Saving…" : "Save changes"}</button></div></form></section>}
              {showAddUser && <div className="modal-backdrop add-user-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeAddUserModal(); }}><section className="modal add-user-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title"><div className="modal-header"><div><div className="eyebrow">User management</div><h2 id="create-user-title">Create user</h2><p>All users are church members; system roles also receive sign-in access.</p></div><button type="button" className="close-button" aria-label="Close create user" onClick={closeAddUserModal}>×</button></div><form className="add-user-form" onSubmit={addSystemUser}><UserInformationFields value={newPersonalInformation} onChange={setNewPersonalInformation} roleOptions={accountRole === "Superadmin" && canManageSettings ? accountRoleOptions : getAssignableAccountRoles(accountRole)} roleDisabled={accountRole === "Ushering Assistant Head"} leaders={systemUsers.filter((user) => user.cellGroupRole === "Cellgroup Leader").map(({ id, name, cellGroup }) => ({ id, name, cellGroup }))} inviterOptions={systemUsers.filter((user) => user.name.trim()).map(({ id, name }) => ({ id, name }))} ministryOptions={ministryOptions} customMinistry={newMinistryCustom} onCustomMinistryChange={setNewMinistryCustom} /><p className="user-role-help">{newPersonalInformation.role === "Church Member" ? "Church members are roster records and do not receive sign-in access." : "A sign-in activation link will be sent to this account email."}</p><div className="module-actions"><button type="button" className="button secondary" onClick={closeAddUserModal} disabled={savingUser}>Cancel</button><button type="submit" className="button primary" disabled={savingUser}>{savingUser ? "Saving…" : "Create user"}</button></div></form></section></div>}
            </section>
          </>}

          {activeView === "Manage Events" && (accountRole === "Superadmin" || accountRole === "Ushering Head") && <>
            <div className="page-heading"><div><div className="eyebrow">Event management</div><h1>Manage events</h1><p>Manage weekly services and other activities. Attendance history stays available in reports.</p></div><div className="heading-actions"><select className="service-filter" value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)} aria-label="Filter event attendance"><option value="">All events</option>{events.map((event) => <option key={event.id} value={event.name}>{event.name}</option>)}</select></div></div>
            {eventsError && <div className="login-error" role="alert">{eventsError}</div>}
            <div className="event-manager-page">
              <section className="module-page-card">
                <div className="module-card-heading"><h2>Weekly services</h2><p>Set each service name, repeat day, and start time. Check-ins after the start time are marked late.</p></div>
                <div className="event-management-list">
                  {eventsLoadState === "loading" && <div className="entry-empty">Loading weekly services…</div>}
                  {eventsLoadState === "unavailable" && <div className="entry-empty">Weekly services could not be loaded. Check the app database connection.</div>}
                  {eventsLoadState === "loaded" && weeklyEvents.length === 0 && <div className="entry-empty">No weekly services yet. Add one below.</div>}
                  {renderEventRows(weeklyEvents, true)}
                </div>
                {accountRole === "Superadmin" ? <form className="add-event-form weekly-event-form" onSubmit={addWeeklyEvent}><label htmlFor="new-weekly-service-name">Service name<input id="new-weekly-service-name" required maxLength={80} value={weeklyEventNameDraft} onChange={(event) => setWeeklyEventNameDraft(event.target.value)} placeholder="For example, Divine Service" /></label><label htmlFor="new-weekly-service-day">Repeats every<select id="new-weekly-service-day" value={weeklyEventDayDraft} onChange={(event) => setWeeklyEventDayDraft(event.target.value)}>{weekdayOptions.map((day) => <option key={day} value={day}>{day}</option>)}</select></label><label htmlFor="new-weekly-service-time">Start time<input id="new-weekly-service-time" type="time" required value={weeklyEventStartTimeDraft} onChange={(event) => setWeeklyEventStartTimeDraft(event.target.value)} /></label><button type="submit" className="button primary" disabled={savingEvent}>{savingEvent ? "Saving…" : "Add weekly service"}</button></form> : <p className="user-import-note">Only Superadmin can add, edit, or delete weekly services.</p>}
                <div className="module-card-heading other-activities-heading"><h2>Other activities</h2><p>Add and manage extra activities with a specific date and start time.</p></div>
                <div className="event-management-list">
                  {eventsLoadState === "loading" && <div className="entry-empty">Loading activities…</div>}
                  {eventsLoadState === "unavailable" && <div className="entry-empty">Activities could not be loaded. Check the app database connection.</div>}
                  {eventsLoadState === "loaded" && additionalEvents.length === 0 && <div className="entry-empty">No extra activities yet. Add one below when needed.</div>}
                  {renderEventRows(additionalEvents, false)}
                </div>
                <form className="add-event-form activity-event-form" onSubmit={addEvent}><label htmlFor="new-event-name">Activity name<input id="new-event-name" required maxLength={80} value={eventNameDraft} onChange={(event) => setEventNameDraft(event.target.value)} placeholder="For example, Youth camp" /></label><label htmlFor="new-event-date">Activity date<input id="new-event-date" type="date" required value={eventDateDraft} onChange={(event) => setEventDateDraft(event.target.value)} /></label><label htmlFor="new-event-time">Start time<input id="new-event-time" type="time" required value={eventStartTimeDraft} onChange={(event) => setEventStartTimeDraft(event.target.value)} /></label><button type="submit" className="button primary" disabled={savingEvent || !eventDateDraft}>{savingEvent ? "Saving…" : "Add activity"}</button></form>
              </section>
              <RecentEventAttendance eventFilter={serviceFilter} refreshVersion={attendanceRefreshVersion} readOnly={Boolean(previewRole)} />
            </div>
          </>}
        </div>
        <footer className="app-footer">
          <div>© 2026 {APP_NAME} · <button type="button" className="footer-version" onClick={() => navigateToView("Version History")} aria-label={"View version " + APP_VERSION + " history"}>v{APP_VERSION}</button></div>
          <div>Made with <span className="credit-heart" aria-label="love">♥</span> by {APP_CREDIT_NAME}</div>
        </footer>
      </section>

      {!previewRole && <>
      {showProfile && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProfile(false); }}><div className="modal module-modal profile-modal"><div className="modal-header"><div><div className="eyebrow">My profile</div><h2>{accountRole || "Account"} profile</h2><p>Account information for the current user.</p></div><button className="close-button" onClick={() => setShowProfile(false)}>×</button></div><div className="profile-hero"><div className="profile-avatar">{initials(accountRole || "Account")}</div><div><strong>{accountEmail}</strong><span>{accountRole}</span></div></div><div className="profile-details"><div><span>Account status</span><strong>Active</strong></div><div><span>Access level</span><strong>{accountRole === "Superadmin" ? "Full system access" : accountRole === "Ushering Head" ? "User, event, report, and attendance access" : accountRole === "Ushering Assistant Head" ? "Dashboard, attendance entry, user add/edit without delete, and report viewing without generation" : "Attendance entry"}</strong></div><div><span>System</span><strong>{APP_NAME}</strong></div></div><div className="modal-actions"><button className="button primary" onClick={() => setShowProfile(false)}>Done</button></div></div></div>}
      {showSettings && canManageSettings && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettings(false); }}>
        <div className="modal settings-modal" role="dialog" aria-modal="true" aria-labelledby="system-settings-title">
          <div className="modal-header"><div><div className="eyebrow">System settings</div><h2 id="system-settings-title">System settings</h2><p>Manage attendance years and Google Sheets connections.</p></div><button type="button" className="close-button" aria-label="Close settings" onClick={() => setShowSettings(false)}>×</button></div>
          <div className="settings-tabs" role="group" aria-label="Settings sections">
            <button type="button" aria-pressed={settingsTab === "years"} onClick={() => setSettingsTab("years")}>Attendance years</button>
            <button type="button" aria-pressed={settingsTab === "sheets"} onClick={() => setSettingsTab("sheets")}>Google Sheets</button>
          </div>
          {settingsTab === "years" ? <AttendanceYearSettings state={attendanceYears} loadError={attendanceYearsError} onChange={applyAttendanceYears} onRetry={() => void loadAttendanceYears()} /> : <section className="settings-sheet-section">
            <h3>Google Sheets connection</h3>
            <p>View the server's main spreadsheet connection. Attendance years can use their own spreadsheets.</p>
            <div className="settings-status"><span className="status-indicator"></span><div><strong>Server configuration</strong><span>Manage credentials and the main spreadsheet in the server environment or Vercel environment variables.</span></div></div>
            <label>Google spreadsheet ID<input readOnly value={attendanceYears?.mainSpreadsheetId || ""} placeholder="Loading connection…" /></label>
            <label>Attendance sheet tab<input readOnly value={attendanceYears?.attendanceSheetTitle || ""} /></label>
            <div className="settings-help"><strong>Spreadsheet privacy</strong><p>User Information and Attendance logs can be tabs in the same Google spreadsheet. Anyone with access to that file can view its tabs. Keep General access Restricted in Google Drive and share only with the authorized Gmail and the service account as Editor. Manage other sharing permissions in Google Drive.</p></div>
            <div className="modal-actions"><button type="button" className="button secondary" onClick={testGoogleSheetsConnection}>Test connection</button><button type="button" className="button primary" onClick={() => setShowSettings(false)}>Done</button></div>
          </section>}
        </div>
      </div>}
      {showSignOutConfirm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSignOutConfirm(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="sign-out-title"><div className="modal-header"><div><div className="eyebrow">Account</div><h2 id="sign-out-title">Sign out?</h2><p>Are you sure you want to sign out?</p></div><button className="close-button" aria-label="Close sign out confirmation" onClick={() => setShowSignOutConfirm(false)}>×</button></div><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowSignOutConfirm(false)}>Cancel</button><button type="button" className="button primary" onClick={confirmSignOut}>Sign out</button></div></section></div>}
      </>}
      {showRolePreview && signedInRole === "Superadmin" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowRolePreview(false); }}>
        <section className="modal role-preview-modal" role="dialog" aria-modal="true" aria-labelledby="role-preview-title">
          <div className="modal-header"><div><div className="eyebrow">Superadmin tools</div><h2 id="role-preview-title">Preview as role</h2><p>Choose a role, then use the sidebar to open its modules. Your login stays unchanged.</p></div><button type="button" className="close-button" aria-label="Close role preview" onClick={() => setShowRolePreview(false)}>×</button></div>
          <div className="role-preview-fields">
            <label>Role<select value={previewRoleDraft} onChange={(event) => setPreviewRoleDraft(event.target.value as PreviewRole)}>
              {previewRoles.map((role) => <option key={role} value={role}>{role}</option>)}
            </select></label>
          </div>
          <div className="modal-actions"><button type="button" className="button secondary" onClick={() => setShowRolePreview(false)}>Cancel</button><button type="button" className="button primary" onClick={() => enterRolePreview(previewRoleDraft, activeView)}>Open preview</button></div>
        </section>
      </div>}
    </main>
  );
}
