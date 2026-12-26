export const userImportHeaders = ["Role", "First Name", "Last Name", "Middle Initial", "Email", "Age", "Address", "Local Area", "Department", "Adult Group", "Cell Group Role", "Cell Leader Name", "Ministry", "Contact Number", "First Timer Attendee", "Invited By"];
export const userImportHeaderAliases: Record<string, string[]> = {
  "Cell Group Role": ["Cellgroup Status"],
  "Cell Leader Name": ["Cell Group Leader", "Cell Group Name", "Cell Group"]
};

const xmlEscape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&apos;");
const normalizeHeader = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

function columnName(column: number) {
  let value = column + 1;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function inlineCell(reference: string, value: string, style = 0) {
  const styleAttribute = style ? ` s="${style}"` : "";
  return `<c r="${reference}" t="inlineStr"${styleAttribute}><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

function createInstructionsSheet(instructions: string[]) {
  const rows = instructions.map((instruction, index) => {
    const rowNumber = index + 1;
    const style = index === 0 ? 1 : index === 1 ? 2 : 3;
    return `<row r="${rowNumber}" ht="${index < 2 ? 30 : 36}" customHeight="1">${inlineCell(`A${rowNumber}`, instruction, style)}</row>`;
  }).join("");
  const mergeCells = instructions.map((_, index) => `<mergeCell ref="A${index + 1}:F${index + 1}"/>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:F${instructions.length}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="24"/><cols><col min="1" max="6" width="23" customWidth="1"/></cols><sheetData>${rows}</sheetData><mergeCells count="${instructions.length}">${mergeCells}</mergeCells><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`;
}

function createUserInformationSheet() {
  const headerCells = userImportHeaders.map((header, index) => inlineCell(`${columnName(index)}1`, header, 4)).join("");
  const widths = [21, 18, 18, 16, 30, 10, 34, 22, 20, 18, 22, 28, 26, 22, 22, 28];
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("");
  const validations = [
    ["A2:A2001", "RoleOptions", "Select A User Role."],
    ["H2:H2001", "LocalAreaOptions", "Select A Saved Local Area Or Type A New One."],
    ["I2:I2001", "DepartmentOptions", "Select A Department."],
    ["J2:J2001", "AdultGroupOptions", "Select Mens Or Womens When The Department Is Adult."],
    ["K2:K2001", "CellgroupStatusOptions", "Select A Cell Group Role; Leave Blank For N/A."],
    ["L2:L2001", "CellgroupLeaderOptions", "For Members, Select A Saved Leader; Leave Blank To Assign Later."],
    ["M2:M2001", "MinistryOptions", "Select An Existing Ministry Or Type A New One."],
    ["O2:O2001", "FirstTimerOptions", "Choose Yes For A First-Time Attendee; Invited By Is Then Required."],
    ["P2:P2001", "InviterOptions", "Choose A Saved Inviter Or Type The Name." ]
  ].map(([range, name, prompt]) => `<dataValidation type="list" allowBlank="1" showDropDown="0" showInputMessage="1" showErrorMessage="0" promptTitle="Choose A Value" prompt="${xmlEscape(prompt)}" sqref="${range}"><formula1>${name}</formula1></dataValidation>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:P2001"/><sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="22"/><cols>${columns}</cols><sheetData><row r="1" ht="30" customHeight="1">${headerCells}</row></sheetData><autoFilter ref="A1:P2001"/><dataValidations count="9">${validations}</dataValidations><pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.2" footer="0.2"/></worksheet>`;
}

function createListsSheet(lists: string[][]) {
  const maxRows = Math.max(...lists.map((list) => list.length));
  const rows = Array.from({ length: maxRows }, (_, rowIndex) => {
    const cells = lists.map((list, columnIndex) => list[rowIndex] ? inlineCell(`${columnName(columnIndex)}${rowIndex + 1}`, list[rowIndex]) : "").join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${columnName(lists.length - 1)}${maxRows}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetData>${rows}</sheetData></worksheet>`;
}

function createStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Aptos"/></font><font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Aptos Display"/></font><font><b/><sz val="13"/><color rgb="FF26364A"/><name val="Aptos"/></font><font><b/><color rgb="FFFFFFFF"/><name val="Aptos"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B2940"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF0FA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD4DDEA"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files: Array<{ name: string; content: string }>) {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const checksum = crc32(data);
    const localHeader = new Uint8Array(30 + name.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localHeader.set(name, 30);
    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + name.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, localOffset, true);
    centralHeader.set(name, 46);
    centralParts.push(centralHeader);
    localOffset += localHeader.length + data.length;
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  return new Blob([...localParts, ...centralParts, end], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function createUserImportWorkbook(options: { roles: string[]; departments: string[]; adultGroups: string[]; cellGroupStatuses: string[]; cellGroupLeaders: string[]; ministries: string[]; localAreas: string[]; inviters: string[] }) {
  const ministryOptions = [...new Set([...options.ministries, "Ushering Ministry", "Other"].filter(Boolean))];
  const cellGroupLeaderOptions = [...new Set([...options.cellGroupLeaders, "N/A"])];
  const firstTimerOptions = ["No", "Yes"];
  const lists = [options.roles, options.departments, options.adultGroups, options.cellGroupStatuses, ministryOptions, cellGroupLeaderOptions, firstTimerOptions, options.localAreas, options.inviters];
  const instructions = [
    "CLG-NCR User Import Template",
    "Instructions",
    "1. Fill In The User Information Tab. Keep Its Header Row Unchanged And Enter One User Per Row.",
    "2. Required: First Name And Last Name.",
    "3. Optional: Middle Initial, Contact Number, Age, Address, Local Area, Department, Adult Group, Cell Group Role, Ministry, And First Timer Attendee.",
    `4. Role Dropdown Options: ${options.roles.join("; ")}. Church Member Does Not Require A Login Email.`,
    "Superadmin Cannot Be Assigned By Import. Only The Permanent Superadmin Can Create Another Superadmin In Manage Users.",
    "5. Email Is Optional For Church Members. Usherette, Ushering Assistant Head, And Ushering Head Need An Email For Login.",
    `6. Department Options: ${options.departments.join("; ")}. Adult Group Is Optional; Choose Mens Or Womens If Known.`,
    `7. Cell Group Role Is Optional And Defaults To N/A. Options: ${options.cellGroupStatuses.join("; ")}.`,
    `8. Cell Leader Name Is Generated Automatically For Cellgroup Leaders; Leave It Blank For Leaders. For Members, Choose Or Enter A Saved Leader Name. Leave Blank If The Leader Is Not Registered Yet. Use N/A Only If There Is No Group. Available Leaders: ${options.cellGroupLeaders.join("; ") || "None Saved Yet"}.`,
    `9. Ministry Is Optional. Ushering Head, Ushering Assistant Head, And Usherette Are Set To Ushering Ministry Automatically. Choose Other To Type A New Ministry Name.`,
    "10. Choose Yes For First Timer Attendee And Select Or Type Invited By. Local Area Also Accepts A New Value. Contact Number Is Optional For All Users.",
    "11. Save This Workbook As .xlsx. Import Up To 2,000 Users Per File. Rows Are Processed In Batches; Invalid Rows Are Skipped And Reported.",
    "12. Dropdowns Are Available In Role, Local Area, Department, Adult Group, Cell Group Role, Cell Leader Name, Ministry, First Timer Attendee, And Invited By."
  ];
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="1"/></bookViews><sheets><sheet name="Instructions" sheetId="1" r:id="rId1"/><sheet name="User Information" sheetId="2" r:id="rId2"/><sheet name="Lists" sheetId="3" state="hidden" r:id="rId3"/></sheets><definedNames><definedName name="RoleOptions">'Lists'!$A$1:$A$${Math.max(1, options.roles.length)}</definedName><definedName name="DepartmentOptions">'Lists'!$B$1:$B$${Math.max(1, options.departments.length)}</definedName><definedName name="AdultGroupOptions">'Lists'!$C$1:$C$${Math.max(1, options.adultGroups.length)}</definedName><definedName name="CellgroupStatusOptions">'Lists'!$D$1:$D$${Math.max(1, options.cellGroupStatuses.length)}</definedName><definedName name="MinistryOptions">'Lists'!$E$1:$E$${Math.max(1, ministryOptions.length)}</definedName><definedName name="CellgroupLeaderOptions">'Lists'!$F$1:$F$${Math.max(1, cellGroupLeaderOptions.length)}</definedName><definedName name="FirstTimerOptions">'Lists'!$G$1:$G$${firstTimerOptions.length}</definedName><definedName name="LocalAreaOptions">'Lists'!$H$1:$H$${Math.max(1, options.localAreas.length)}</definedName><definedName name="InviterOptions">'Lists'!$I$1:$I$${Math.max(1, options.inviters.length)}</definedName></definedNames><calcPr calcId="191029"/></workbook>`;
  const files = [
    { name: "[Content_Types].xml", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: "_rels/.rels", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", content: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: "xl/styles.xml", content: createStylesXml() },
    { name: "xl/worksheets/sheet1.xml", content: createInstructionsSheet(instructions) },
    { name: "xl/worksheets/sheet2.xml", content: createUserInformationSheet() },
    { name: "xl/worksheets/sheet3.xml", content: createListsSheet(lists) }
  ];
  return createStoredZip(files);
}

function zipEntryMap(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let endOffset = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65557); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      endOffset = index;
      break;
    }
  }
  if (endOffset < 0) throw new Error("This Excel file is not a valid .xlsx workbook.");

  const entryCount = view.getUint16(endOffset + 10, true);
  let directoryOffset = view.getUint32(endOffset + 16, true);
  const files = new Map<string, { method: number; compressedSize: number; localOffset: number }>();
  const decoder = new TextDecoder();
  for (let entry = 0; entry < entryCount; entry += 1) {
    if (view.getUint32(directoryOffset, true) !== 0x02014b50) throw new Error("The Excel workbook directory is invalid.");
    const method = view.getUint16(directoryOffset + 10, true);
    const compressedSize = view.getUint32(directoryOffset + 20, true);
    const nameLength = view.getUint16(directoryOffset + 28, true);
    const extraLength = view.getUint16(directoryOffset + 30, true);
    const commentLength = view.getUint16(directoryOffset + 32, true);
    const localOffset = view.getUint32(directoryOffset + 42, true);
    const name = decoder.decode(bytes.slice(directoryOffset + 46, directoryOffset + 46 + nameLength));
    files.set(name, { method, compressedSize, localOffset });
    directoryOffset += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

async function readZipFile(bytes: Uint8Array, entry: { method: number; compressedSize: number; localOffset: number }) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const nameLength = view.getUint16(entry.localOffset + 26, true);
  const extraLength = view.getUint16(entry.localOffset + 28, true);
  const start = entry.localOffset + 30 + nameLength + extraLength;
  const compressed = bytes.slice(start, start + entry.compressedSize);
  if (entry.method === 0) return compressed;
  if (entry.method !== 8 || typeof DecompressionStream === "undefined") throw new Error("This Excel compression format is not supported by this browser.");
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function parseWorksheetRows(xml: string, sharedStrings: string[]) {
  const documentXml = new DOMParser().parseFromString(xml, "application/xml");
  if (documentXml.getElementsByTagName("parsererror").length) throw new Error("A worksheet in the Excel file is malformed.");
  const rowElements = Array.from(documentXml.getElementsByTagNameNS("*", "row"));
  return rowElements.map((rowElement, rowIndex) => {
    const rowNumber = Number(rowElement.getAttribute("r") || rowIndex + 1);
    const values: string[] = [];
    for (const cell of Array.from(rowElement.getElementsByTagNameNS("*", "c"))) {
      const reference = /^([A-Z]+)/i.exec(cell.getAttribute("r") || "")?.[1]?.toUpperCase();
      if (!reference) continue;
      const columnIndex = Array.from(reference).reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      const type = cell.getAttribute("t");
      const valueElement = cell.getElementsByTagNameNS("*", "v")[0];
      let value = valueElement?.textContent || "";
      if (type === "s") value = sharedStrings[Number(value)] || "";
      else if (type === "inlineStr") value = Array.from(cell.getElementsByTagNameNS("*", "t")).map((text) => text.textContent || "").join("");
      values[columnIndex] = value;
    }
    return { row: values.map((value) => value || ""), rowNumber };
  });
}

export async function parseUserImportWorkbook(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = zipEntryMap(bytes);
  const decoder = new TextDecoder();
  const sharedEntry = entries.get("xl/sharedStrings.xml");
  const sharedStrings = sharedEntry
    ? Array.from(new DOMParser().parseFromString(decoder.decode(await readZipFile(bytes, sharedEntry)), "application/xml").getElementsByTagNameNS("*", "si"))
      .map((item) => Array.from(item.getElementsByTagNameNS("*", "t")).map((text) => text.textContent || "").join(""))
    : [];
  const worksheetEntries = Array.from(entries.entries())
    .filter(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort(([first], [second]) => Number(/sheet(\d+)/.exec(first)?.[1]) - Number(/sheet(\d+)/.exec(second)?.[1]));

  for (const [, entry] of worksheetEntries) {
    const rows = parseWorksheetRows(decoder.decode(await readZipFile(bytes, entry)), sharedStrings);
    const hasHeader = rows.some(({ row }) => {
      const headers = new Set(row.map(normalizeHeader));
      const baseHeaders = userImportHeaders.slice(0, 11).every((header) => [header, ...(userImportHeaderAliases[header] || [])].some((alias) => headers.has(normalizeHeader(alias))));
      const hasCellGroupColumn = ["cell leader name", "cell group name", "cell group leader", "cell group"].some((header) => headers.has(header));
      return baseHeaders && hasCellGroupColumn;
    });
    if (hasHeader) return rows;
  }
  throw new Error("Could not find the User Information table in the workbook. Use the provided Excel template.");
}
