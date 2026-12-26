import { google } from "googleapis";
import { isAccountRole, type AccountRole } from "./auth";

const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID || "1ZDDqEzNLGRKEB-BdfzmpD8DoP75Dd2eTtPlJ7ZMiDII";
const defaultSpreadsheetId = spreadsheetId;
export function getMainSpreadsheetId() { return defaultSpreadsheetId; }
const attendeeHeaders = ["Role", "Last Name", "First Name", "Middle Initial", "Email", "Age", "Address", "Local Area", "Department", "Cell Leader Name", "Ministry", "Cell Group Role", "Adult Group", "Contact Number", "First Timer Attendee", "Invited By"];
const attendanceHeaders = ["Date", "Event", "Attendee", "Time In", "Status"];

function getSheetsClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!email || !privateKey) {
    throw new Error("Google service-account credentials are missing. Add GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY to .env.local.");
  }

  const auth = new google.auth.JWT({
    email,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });

  return google.sheets({ version: "v4", auth, timeout: 12000 });
}

export async function readAttendanceSheet(requestedSpreadsheetId?: string, readOnly = false) {
  const sheets = getSheetsClient();
  const range = normalizeSheetRange(process.env.GOOGLE_SHEETS_ATTENDANCE_RANGE, "'Attendance logs'!A1:E10000");
  const activeSpreadsheetId = requestedSpreadsheetId || spreadsheetId;
  if (!requestedSpreadsheetId && !readOnly) await ensureAttendanceLogHeaders(sheets);
  const result = await sheets.spreadsheets.values.get({ spreadsheetId: activeSpreadsheetId, range });
  return { spreadsheetId: activeSpreadsheetId, range, rows: result.data.values || [] };
}

function quoteSheetTitle(title: string) {
  return `'${title.replace(/'/g, "''")}'`;
}

function normalizeSheetRange(configuredRange: string | undefined, fallbackRange: string) {
  const value = (configuredRange || fallbackRange).trim().replace(/\\+$/, "");
  const separatorIndex = value.lastIndexOf("!");
  if (separatorIndex < 0) return fallbackRange;

  const rawTitle = value.slice(0, separatorIndex).trim();
  const title = rawTitle.replace(/^['\"]+|['\"]+$/g, "").trim();
  const configuredCells = value.slice(separatorIndex + 1).trim();
  const fullColumnRange = /^(\$?[A-Z]+):(\$?[A-Z]+)$/i.exec(configuredCells);
  const cells = fullColumnRange
    ? `${fullColumnRange[1]}1:${fullColumnRange[2]}10000`
    : configuredCells;
  if (!title || !/^\$?[A-Z]+\$?\d*(?::\$?[A-Z]+\$?\d*)?$/i.test(cells)) return fallbackRange;
  return `${quoteSheetTitle(title)}!${cells}`;
}

function attendanceSheetTitle() {
  const range = normalizeSheetRange(process.env.GOOGLE_SHEETS_ATTENDANCE_RANGE, "'Attendance logs'!A:E");
  return range.slice(0, range.indexOf("!")).replace(/^'/, "").replace(/'$/, "").replace(/''/g, "'");
}

export function getAttendanceSheetTitle() { return attendanceSheetTitle(); }

async function ensureAttendanceLogHeaders(sheets: ReturnType<typeof google.sheets>, targetSpreadsheetId: string = defaultSpreadsheetId) {
  const spreadsheetId = targetSpreadsheetId;
  const title = attendanceSheetTitle();
  let metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets(properties(sheetId,title,gridProperties(rowCount)))" });
  let sheet = metadata.data.sheets?.find((item) => item.properties?.title === title);
  let sheetId = sheet?.properties?.sheetId;

  if (sheetId === undefined) {
    try {
      const created = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: [{ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }] }
      });
      sheetId = created.data.replies?.[0]?.addSheet?.properties?.sheetId;
    } catch {
      metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets(properties(sheetId,title,gridProperties(rowCount)))" });
      sheet = metadata.data.sheets?.find((item) => item.properties?.title === title);
      sheetId = sheet?.properties?.sheetId;
      if (sheetId === undefined) throw new Error(`Could not create the ${title} attendance sheet.`);
    }
  }

  const headerRange = `${quoteSheetTitle(title)}!A1:E1`;
  const firstRowResult = await sheets.spreadsheets.values.get({ spreadsheetId, range: headerRange });
  const firstRow = firstRowResult.data.values?.[0] || [];
  const normalizedHeaders = firstRow.map((cell) => String(cell).trim().toLowerCase().replace(/\s+/g, " "));
  const isAttendanceHeader = normalizedHeaders.includes("date") && normalizedHeaders.some((cell) => ["event", "service", "event / service"].includes(cell));

  if (!isAttendanceHeader) {
    if (firstRow.some((cell) => String(cell).trim())) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: [{ insertDimension: { range: { sheetId, dimension: "ROWS", startIndex: 0, endIndex: 1 }, inheritFromBefore: false } }] }
      });
    }
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: headerRange,
      valueInputOption: "RAW",
      requestBody: { values: [attendanceHeaders] }
    });
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: "gridProperties.frozenRowCount" } },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: attendanceHeaders.length },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.1, green: 0.16, blue: 0.26 }, horizontalAlignment: "LEFT", verticalAlignment: "MIDDLE", textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true } } },
            fields: "userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)"
          }
        },
        {
          setBasicFilter: {
            filter: { range: { sheetId, startRowIndex: 0, endRowIndex: sheet?.properties?.gridProperties?.rowCount || 1000, startColumnIndex: 0, endColumnIndex: attendanceHeaders.length } }
          }
        }
      ]
    }
  });
}

function attendanceEventTabTitle(eventName: string) {
  const normalized = eventName.trim().toLocaleLowerCase();
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) hash = Math.imul(hash ^ normalized.charCodeAt(index), 16777619);
  const slug = eventName.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\\/:*?\[\]\u0000-\u001f]/g, " ").trim().replace(/\s+/g, "-").slice(0, 62) || "Activity";
  return `Attendance - ${slug} - ${(hash >>> 0).toString(36)}`;
}

export async function ensureAttendanceEventTabs(eventNames: string[], targetSpreadsheetId: string = defaultSpreadsheetId) {
  const spreadsheetId = targetSpreadsheetId;
  const uniqueNames = [...new Set(eventNames.map((name) => name.trim()).filter(Boolean))];
  if (uniqueNames.length === 0) return;
  const sheets = getSheetsClient();
  await ensureAttendanceLogHeaders(sheets, spreadsheetId);
  const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: "sheets(properties(sheetId,title))" });
  const existingTitles = new Set(metadata.data.sheets?.map((sheet) => sheet.properties?.title || "") || []);
  const missingNames = uniqueNames.filter((name) => !existingTitles.has(attendanceEventTabTitle(name)));
  if (missingNames.length === 0) return;

  const titles = missingNames.map(attendanceEventTabTitle);
  const created = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: titles.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }))
    }
  });
  const sheetIds = created.data.replies?.map((reply) => reply.addSheet?.properties?.sheetId);
  const sourceTitle = attendanceSheetTitle();
  const source = `${quoteSheetTitle(sourceTitle)}!A2:E`;
  const eventColumn = `${quoteSheetTitle(sourceTitle)}!B2:B`;
  const values = missingNames.map((eventName, index) => {
    const formulaEventName = eventName.replace(/"/g, '""');
    return {
      range: `${quoteSheetTitle(titles[index])}!A1:E2`,
      values: [
        attendanceHeaders,
        [`=IFERROR(FILTER(${source},${eventColumn}="${formulaEventName}"),"")`]
      ]
    };
  });
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "USER_ENTERED", data: values }
  });
  const formattingRequests = (sheetIds || []).flatMap((sheetId) => sheetId === undefined ? [] : [{
    repeatCell: {
      range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 5 },
      cell: { userEnteredFormat: { backgroundColor: { red: 0.1, green: 0.16, blue: 0.26 }, horizontalAlignment: "LEFT", verticalAlignment: "MIDDLE", textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true } } },
      fields: "userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)"
    }
  }]);
  if (formattingRequests.length) await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: formattingRequests } });
}

export async function appendAttendance(values: string[], targetSpreadsheetId: string = defaultSpreadsheetId) {
  const spreadsheetId = targetSpreadsheetId;
  const sheets = getSheetsClient();
  if (values[1]) await ensureAttendanceEventTabs([values[1]], spreadsheetId);
  const range = normalizeSheetRange(process.env.GOOGLE_SHEETS_ATTENDANCE_RANGE, "'Attendance logs'!A1:E10000");
  return sheets.spreadsheets.values.append({
    spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [values] }
  });
}

export async function prepareAttendanceYearSpreadsheet(label: string, existingId?: string) {
  const sheets = getSheetsClient();
  let targetId = existingId;
  if (!targetId) {
    try {
      const created = await sheets.spreadsheets.create({
        requestBody: { properties: { title: `CLG-NCR Attendance - ${label}` }, sheets: [{ properties: { title: attendanceSheetTitle(), gridProperties: { frozenRowCount: 1 } } }] },
        fields: "spreadsheetId"
      });
      targetId = created.data.spreadsheetId || undefined;
    } catch {
      throw new Error("Google could not create a spreadsheet. Create one in Google Sheets, share it with the service account as Editor, and enter its link here.");
    }
  }
  if (!targetId) throw new Error("Google did not return a spreadsheet ID.");
  const title = attendanceSheetTitle();
  const metadata = await sheets.spreadsheets.get({ spreadsheetId: targetId, fields: "sheets(properties(title))" });
  if (metadata.data.sheets?.some((sheet) => sheet.properties?.title === title)) {
    const result = await sheets.spreadsheets.values.get({ spreadsheetId: targetId, range: `${quoteSheetTitle(title)}!A1:E1` });
    const headers = (result.data.values?.[0] || []).map((value) => String(value).trim().toLowerCase());
    if (headers.some(Boolean) && !attendanceHeaders.every((header, index) => headers[index] === header.toLowerCase())) {
      throw new Error(`The ${title} tab must be empty or have the headers Date, Event, Attendee, Time In, Status. Existing data was left unchanged.`);
    }
  }
  await ensureAttendanceLogHeaders(sheets, targetId);
  return targetId;
}

export async function appendAttendee(values: string[]) {
  return appendAttendees([values]);
}

export async function appendAttendees(values: string[][]) {
  const sheets = getSheetsClient();
  const userInformationTitle = await ensureAttendeeHeaders(sheets);
  const range = `${quoteSheetTitle(userInformationTitle)}!A1:P10000`;
  const rows = values.map((values) => {
    const row = [...values];
    if (row[13]?.trim()) row[13] = `'${row[13].trim()}`;
    return row;
  });
  return sheets.spreadsheets.values.append({
    spreadsheetId,
    range,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: rows }
  });
}

async function getUserInformationSheet(sheets: ReturnType<typeof google.sheets>) {
  const metadata = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets(properties(sheetId,title,gridProperties(rowCount)))"
  });
  const sheet = metadata.data.sheets?.find((item) => item.properties?.title?.trim().toLowerCase() === "user information");
  if (!sheet?.properties?.title) throw new Error('Google Sheet tab "User Information" was not found. Check the tab name and reload the list.');
  return sheet;
}

export async function readAttendeesSheet(readOnly = false) {
  const sheets = getSheetsClient();
  const userInformationSheet = await getUserInformationSheet(sheets);
  const userInformationTitle = userInformationSheet.properties!.title!;
  if (!readOnly) await ensureAttendeeHeaders(sheets);
  const range = `${quoteSheetTitle(userInformationTitle)}!A1:P10000`;
  const result = await sheets.spreadsheets.values.get({ spreadsheetId, range });
  const rows = result.data.values || [];
  if (rows.length === 0 || !rows[0].some((cell) => cell.trim())) {
    if (!readOnly) await ensureAttendeeHeaders(sheets);
    return { spreadsheetId, range, rows: [attendeeHeaders] };
  }
  return { spreadsheetId, range, rows };
}

export type UserAccountRecord = {
  email: string;
  name: string;
  role: AccountRole;
};

export type UserInformationRecord = {
  rowNumber: number;
  role: AccountRole;
  lastName: string;
  firstName: string;
  middleInitial: string;
  email: string;
  age: string;
  address: string;
  localArea: string;
  department: string;
  cellGroup: string;
  ministry: string;
  cellGroupRole: string;
  adultGroup: string;
  contactNumber: string;
  isFirstTimer: boolean;
  invitedBy: string;
};

export async function listUserInformationRecords(readOnly = false) {
  const { rows } = await readAttendeesSheet(readOnly);
  const headers = (rows[0] || []).map((value) => value.trim().toLowerCase().replace(/\s+/g, " "));
  const column = (...names: string[]) => names.map((name) => headers.indexOf(name)).find((index) => index >= 0) ?? -1;
  const roleColumn = column("role");
  const lastNameColumn = column("last name", "lastname");
  const firstNameColumn = column("first name", "firstname");
  const middleInitialColumn = column("middle initial", "middleinitial");
  const emailColumn = column("email");
  const ageColumn = column("age");
  const addressColumn = column("address");
  const localAreaColumn = column("local area", "localarea");
  const departmentColumn = column("department");
  const cellGroupColumn = column("cell leader name", "cell group name", "cell group", "cellgroup");
  const ministryColumn = column("ministry");
  const cellGroupRoleColumn = column("cell group role", "cellgrouprole");
  const adultGroupColumn = column("adult group", "adultgroup");
  const contactNumberColumn = column("contact number", "phone number", "phone");
  const firstTimerColumn = column("first timer attendee", "1st timer attendee", "first timer", "1st timer");
  const invitedByColumn = column("invited by", "inviter");
  const valueAt = (row: string[], index: number) => index >= 0 ? row[index]?.trim() || "" : "";

  return rows.slice(1).flatMap((row, index) => {
    const firstName = valueAt(row, firstNameColumn);
    const lastName = valueAt(row, lastNameColumn);
    if (!firstName && !lastName) return [];
    const rawRole = valueAt(row, roleColumn);
    const role = isAccountRole(rawRole) ? rawRole : "Church Member";
    return [{
      rowNumber: index + 2,
      role,
      lastName,
      firstName,
      middleInitial: valueAt(row, middleInitialColumn),
      email: valueAt(row, emailColumn).toLowerCase(),
      age: valueAt(row, ageColumn),
      address: valueAt(row, addressColumn),
      localArea: valueAt(row, localAreaColumn),
      department: valueAt(row, departmentColumn),
      cellGroup: valueAt(row, cellGroupColumn),
      ministry: valueAt(row, ministryColumn),
      cellGroupRole: valueAt(row, cellGroupRoleColumn) || (valueAt(row, cellGroupColumn) ? "Cellgroup Member" : "N/A"),
      adultGroup: valueAt(row, adultGroupColumn),
      contactNumber: valueAt(row, contactNumberColumn),
      isFirstTimer: ["yes", "true", "1", "y"].includes(valueAt(row, firstTimerColumn).toLowerCase()),
      invitedBy: valueAt(row, invitedByColumn)
    } satisfies UserInformationRecord];
  });
}

export async function updateUserInformationRecord(rowNumber: number, values: string[], leaderNameChange?: { from: string; to: string }) {
  if (!Number.isInteger(rowNumber) || rowNumber < 2) throw new Error("Invalid user row.");
  const sheets = getSheetsClient();
  const userInformationSheet = await getUserInformationSheet(sheets);
  await ensureAttendeeHeaders(sheets);
  const row = [...values];
  if (row[13]?.trim()) row[13] = `'${row[13].trim()}`;
  const title = quoteSheetTitle(userInformationSheet.properties!.title!);
  const data = [{ range: `${title}!A${rowNumber}:P${rowNumber}`, values: [row] }];
  if (leaderNameChange?.from.trim() && leaderNameChange.to.trim()
    && leaderNameChange.from.trim().toLowerCase() !== leaderNameChange.to.trim().toLowerCase()) {
    const { rows } = await readAttendeesSheet();
    const headers = (rows[0] || []).map((value) => value.trim().toLowerCase().replace(/\s+/g, " "));
    const roleColumn = headers.indexOf("cell group role");
    const leaderColumn = headers.indexOf("cell leader name");
    rows.slice(1).forEach((member, index) => {
      if (index + 2 === rowNumber || roleColumn < 0 || leaderColumn < 0) return;
      if (member[roleColumn]?.trim() === "Cellgroup Member"
        && member[leaderColumn]?.trim().toLowerCase() === leaderNameChange.from.trim().toLowerCase()) {
        data.push({ range: `${title}!J${index + 2}`, values: [[leaderNameChange.to.trim()]] });
      }
    });
  }
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: { valueInputOption: "USER_ENTERED", data }
  });
}

export async function deleteUserInformationRecord(rowNumber: number) {
  if (!Number.isInteger(rowNumber) || rowNumber < 2) throw new Error("Invalid user row.");
  const sheets = getSheetsClient();
  const userInformationSheet = await getUserInformationSheet(sheets);
  const sheetId = userInformationSheet.properties?.sheetId;
  if (sheetId === undefined) throw new Error("User Information sheet was not found.");
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: rowNumber - 1, endIndex: rowNumber } } }]
    }
  });
}

export async function readUserAccounts() {
  const { spreadsheetId: activeSpreadsheetId, range, rows } = await readAttendeesSheet();
  if (!rows.length) return { spreadsheetId: activeSpreadsheetId, range, users: [] as UserAccountRecord[] };

  const headers = rows[0].map((value) => value.trim().toLowerCase());
  const roleIndex = headers.indexOf("role");
  const lastNameIndex = headers.indexOf("last name");
  const firstNameIndex = headers.indexOf("first name");
  const emailIndex = headers.indexOf("email");
  if (roleIndex < 0 || emailIndex < 0) return { spreadsheetId: activeSpreadsheetId, range, users: [] as UserAccountRecord[] };

  const users = rows.slice(1).flatMap((row) => {
    const role = row[roleIndex]?.trim() || "";
    const email = row[emailIndex]?.trim().toLowerCase() || "";
    if (!email || !isAccountRole(role)) return [];
    const name = [row[firstNameIndex ?? -1] || "", row[lastNameIndex ?? -1] || ""].filter(Boolean).join(" ");
    return [{ email, name, role }];
  });
  return { spreadsheetId: activeSpreadsheetId, range, users };
}

export async function findUserAccountByEmail(email: string) {
  const { users } = await readUserAccounts();
  const normalizedEmail = email.trim().toLowerCase();
  return users.find((user) => user.email === normalizedEmail) || null;
}

async function ensureAttendeeHeaders(sheets: ReturnType<typeof google.sheets>) {
  const userInformationSheet = await getUserInformationSheet(sheets);
  const userInformationTitle = userInformationSheet.properties!.title!;
  const headerRange = `${quoteSheetTitle(userInformationTitle)}!A1:P1`;
  const current = await sheets.spreadsheets.values.get({ spreadsheetId, range: headerRange });
  const currentHeaders = current.data.values?.[0] || [];
  if (currentHeaders.some((cell) => cell.trim())) {
    if (["cell group", "cell group name"].includes(currentHeaders[9]?.trim().toLowerCase() || "")) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${quoteSheetTitle(userInformationTitle)}!J1`,
        valueInputOption: "RAW",
        requestBody: { values: [["Cell Leader Name"]] }
      });
    }
    if (!currentHeaders.some((cell) => cell.trim().toLowerCase() === "cell group role")) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${quoteSheetTitle(userInformationTitle)}!L1`,
        valueInputOption: "RAW",
        requestBody: { values: [["Cell Group Role"]] }
      });
    }
    if (!currentHeaders.some((cell) => cell.trim().toLowerCase() === "adult group")) {
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${quoteSheetTitle(userInformationTitle)}!M1`,
        valueInputOption: "RAW",
        requestBody: { values: [["Adult Group"]] }
      });
    }
    const addedHeaders = [
      ["contact number", "N1", "Contact Number"],
      ["first timer attendee", "O1", "First Timer Attendee"],
      ["invited by", "P1", "Invited By"]
    ] as const;
    for (const [normalizedHeader, cell, displayHeader] of addedHeaders) {
      if (!currentHeaders.some((header) => header.trim().toLowerCase() === normalizedHeader)) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: `${quoteSheetTitle(userInformationTitle)}!${cell}`,
          valueInputOption: "RAW",
          requestBody: { values: [[displayHeader]] }
        });
      }
    }
    const sheetId = userInformationSheet.properties?.sheetId;
    if (sheetId !== undefined) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [{
            setBasicFilter: {
              filter: {
                range: {
                  sheetId,
                  startRowIndex: 0,
                  endRowIndex: Math.min(userInformationSheet.properties?.gridProperties?.rowCount || 1002, 1002),
                  startColumnIndex: 0,
                  endColumnIndex: attendeeHeaders.length
                }
              }
            }
          }]
        }
      });
    }
    return userInformationTitle;
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: headerRange,
    valueInputOption: "RAW",
    requestBody: { values: [attendeeHeaders] }
  });

  const sheetId = userInformationSheet.properties?.sheetId;
  if (sheetId === undefined) return userInformationTitle;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          updateSheetProperties: {
            properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
            fields: "gridProperties.frozenRowCount"
          }
        },
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: attendeeHeaders.length },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.1, green: 0.16, blue: 0.26 },
                horizontalAlignment: "LEFT",
                verticalAlignment: "MIDDLE",
                textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true }
              }
            },
            fields: "userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)"
          }
        },
        {
          setBasicFilter: {
            filter: {
              range: {
                sheetId,
                startRowIndex: 0,
                endRowIndex: Math.min(userInformationSheet.properties?.gridProperties?.rowCount || 1002, 1002),
                startColumnIndex: 0,
                endColumnIndex: attendeeHeaders.length
              }
            }
          }
        }
      ]
    }
  });
  return userInformationTitle;
}
