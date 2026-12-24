// Builds the monthly attendance workbook from the stored company template
// (web/public/templates/attendance-template.xlsx). The template's look, formulas, drop-downs, frozen header and
// Master Sheet chart are kept exactly; only the dates, days, people and numbers change with the cycle.
// Pure functions only: no Firebase or browser APIs, so it can be tested on its own.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export type DayStatus = "" | "Present" | "Leave" | "WFH" | "Holiday" | "Weekly Off" | "Absent";

export interface DayCell {
  status: DayStatus;
  leaveType: string;
  wfh: "" | "Yes" | "No";
  checkIn: string;
  checkOut: string;
  remarks: string;
}

export interface EmployeeSheet {
  name: string;
  employeeId: string;
  department: string;
  manager: string;
  /** One entry per day of the cycle, in order. */
  days: DayCell[];
}

export interface Cycle {
  /** First day, the 26th (YYYY-MM-DD). */
  start: string;
  /** Last day, the 25th (YYYY-MM-DD). */
  end: string;
  /** Every date from start to end. */
  dates: string[];
}

export const emptyDay = (): DayCell => ({ status: "", leaveType: "", wfh: "", checkIn: "", checkOut: "", remarks: "" });

// ---------- cycle (26th to 25th) ----------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const utc = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const addDays = (s: string, n: number) => {
  const t = new Date(utc(s) + n * 86_400_000);
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
};

/** The cycle that ends on the 25th of the given month (month is 1-12). */
export function cycleEndingIn(year: number, month: number): Cycle {
  const py = month === 1 ? year - 1 : year;
  const pm = month === 1 ? 12 : month - 1;
  const start = iso(py, pm, 26);
  const end = iso(year, month, 25);
  const dates: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  return { start, end, dates };
}

/** The cycle a given date falls in: the 26th starts the next month's cycle. */
export function cycleContaining(day: string): Cycle {
  const [y, m, d] = day.split("-").map(Number);
  if (d >= 26) return m === 12 ? cycleEndingIn(y + 1, 1) : cycleEndingIn(y, m + 1);
  return cycleEndingIn(y, m);
}

const fmt = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return `${pad(d)}-${MONTHS[m - 1]}-${y}`;
};

/** "26-Nov-2026 to 25-Dec-2026" */
export const cycleLabel = (c: Cycle) => `${fmt(c.start)} to ${fmt(c.end)}`;

/** Same pattern as the company file name. */
export function cycleFileName(c: Cycle) {
  const [y1, m1] = c.start.split("-").map(Number);
  const [y2, m2] = c.end.split("-").map(Number);
  const mon = (m: number) => ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1].slice(0, 3);
  return `Master_Sheet_Employee_Attendance_${mon(m1)}_26th_${y1}_-_${mon(m2)}_25th_${y2}.xlsx`;
}

export const weekdayOf = (s: string) => new Date(utc(s)).getUTCDay();
export const isSundayISO = (s: string) => weekdayOf(s) === 0;
const serial = (s: string) => Math.round((utc(s) - Date.UTC(1899, 11, 30)) / 86_400_000);

// ---------- xml helpers ----------
const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const text = (ref: string, style: string, value: string) =>
  value === ""
    ? `<c r="${ref}" s="${style}"/>`
    : `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;

/** Turns on text wrapping for the two cell styles the check-in and check-out columns use. */
function wrapCheckTimes(styles: string) {
  return styles.replace(/(<cellXfs[^>]*>)(.*?)(<\/cellXfs>)/s, (_m, open: string, body: string, close: string) => {
    let i = -1;
    const fixed = body.replace(/<xf [^>]*?(?:\/>|>.*?<\/xf>)/gs, (xf) => {
      i++;
      return i === 10 || i === 13 ? xf.replace(/<alignment ([^>]*?)\/>/, (_a, at: string) => (at.includes("wrapText") ? _a : `<alignment ${at} wrapText="1"/>`)) : xf;
    });
    return open + fixed + close;
  });
}

/** Replaces one cell's content and keeps its style. */
function setCell(xml: string, ref: string, value: string | number) {
  const re = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>.*?</c>)`, "s");
  return xml.replace(re, (_m, attrs: string) => {
    const style = /s="(\d+)"/.exec(attrs)?.[1] ?? "0";
    return typeof value === "number" ? `<c r="${ref}" s="${style}"><v>${value}</v></c>` : text(ref, style, value);
  });
}

const stripUids = (xml: string) => xml.replace(/ xr:uid="\{[^}]*\}"/g, "");
const quoteSheet = (name: string) => `'${name.replace(/'/g, "''")}'`;

function shiftRowsFrom(xml: string, from: number, by: number) {
  if (by === 0) return xml;
  const shiftRef = (s: string) => s.replace(/\b([A-Z]{1,2})(\d+)\b/g, (m, col: string, row: string) => (Number(row) >= from ? `${col}${Number(row) + by}` : m));
  return xml
    .replace(/<row r="(\d+)"/g, (m, n: string) => (Number(n) >= from ? `<row r="${Number(n) + by}"` : m))
    .replace(/<c r="([A-Z]+)(\d+)"/g, (m, col: string, n: string) => (Number(n) >= from ? `<c r="${col}${Number(n) + by}"` : m))
    .replace(/<f>(.*?)<\/f>/gs, (_m, f: string) => `<f>${shiftRef(f)}</f>`);
}

// ---------- per-person numbers ----------
interface Stats {
  present: number;
  wfh: number;
  leave: number;
  absent: number;
  offs: number;
  filled: number;
  total: number;
}

function statsOf(days: DayCell[]): Stats {
  const count = (s: DayStatus) => days.filter((d) => d.status === s).length;
  const present = count("Present");
  const wfh = count("WFH");
  const leave = count("Leave");
  const absent = count("Absent");
  const offs = count("Holiday") + count("Weekly Off");
  return { present, wfh, leave, absent, offs, filled: days.filter((d) => d.status !== "").length, total: present + offs + wfh + leave };
}

// ---------- one employee sheet ----------
function employeeSheet(proto: string, emp: EmployeeSheet, cycle: Cycle, label: string): string {
  const N = cycle.dates.length;
  const d = N - 30; // the template has 30 day rows; everything under them moves by this much
  const last = 7 + N;
  const st = statsOf(emp.days);

  const i8 = proto.indexOf('<row r="8"');
  const iTail = proto.indexOf('<row r="38"');
  const iEnd = proto.indexOf("</sheetData>");
  let head = proto.slice(0, i8);
  const afterRows = proto.slice(iEnd);

  head = head.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:I${47 + d}"/>`);
  head = head.replace(/topLeftCell="[A-Z]+\d+"/, 'topLeftCell="A8"').replace(/activeCell="[A-Z]+\d+" sqref="[A-Z]+\d+"/, 'activeCell="A8" sqref="A8"');
  head = setCell(head, "B4", emp.name);
  head = setCell(head, "E4", emp.employeeId);
  head = setCell(head, "H4", emp.department);
  head = setCell(head, "B5", emp.manager);
  head = setCell(head, "E5", label);
  head = setCell(head, "H5", N);

  let rows = "";
  cycle.dates.forEach((date, i) => {
    const r = 8 + i;
    const c = emp.days[i] ?? emptyDay();
    const sun = isSundayISO(date);
    const a = sun ? "12" : "8";
    const mid = sun ? "13" : "9";
    const fg = sun ? "13" : "10";
    const h = sun ? "28" : "26";
    // Several sessions in one day are stacked in the cell, one per line, so the row grows to fit them.
    const lines = Math.max(c.checkIn.split("\n").length, c.checkOut.split("\n").length);
    const tall = lines > 1 ? ` ht="${lines * 15}" customHeight="1"` : "";
    rows +=
      `<row r="${r}" spans="1:9" s="11" customFormat="1"${tall} x14ac:dyDescent="0.2">` +
      `<c r="A${r}" s="${a}"><v>${serial(date)}</v></c>` +
      text(`B${r}`, mid, DAY_NAMES[weekdayOf(date)]) +
      text(`C${r}`, mid, c.status) +
      text(`D${r}`, mid, c.leaveType) +
      text(`E${r}`, mid, c.wfh) +
      text(`F${r}`, fg, c.checkIn) +
      text(`G${r}`, fg, c.checkOut) +
      text(`H${r}`, h, c.remarks) +
      `<c r="I${r}" s="${mid}"/></row>`;
  });

  let tail = shiftRowsFrom(proto.slice(iTail, iEnd), 38, d);
  // formulas: count over the real day rows, and keep the cached numbers right for viewers that don't recalculate
  const setV = (ref: string, v: number) => {
    tail = tail.replace(new RegExp(`(<c r="${ref}"[^>]*><f>[^<]*</f><v>)[^<]*(</v>)`), `$1${v}$2`);
  };
  setV(`B${42 + d}`, st.present);
  setV(`D${42 + d}`, st.wfh);
  setV(`F${42 + d}`, st.leave);
  setV(`H${42 + d}`, st.absent);
  setV(`B${43 + d}`, st.offs);
  setV(`D${43 + d}`, st.filled);
  setV(`C${44 + d}`, st.total);

  let after = afterRows
    .replace(/<autoFilter ref="A7:I37"/, `<autoFilter ref="A7:I${last}"`)
    .replace(/A46:I47/, `A${46 + d}:I${47 + d}`)
    .replace(/sqref="([CDEI])8:\1(?:37)"/g, (_m, col: string) => `sqref="${col}8:${col}${last}"`);

  return stripUids(head + rows + tail + after);
}

// ---------- master sheet ----------
function masterSheet(proto: string, names: string[], stats: Stats[], sheetNames: string[], d: number): string {
  const E = names.length;
  const e = E - 8;
  const i9 = proto.indexOf('<row r="9"');
  const i18 = proto.indexOf('<row r="18"');
  const iEnd = proto.indexOf("</sheetData>");
  let head = proto.slice(0, i9);
  head = head.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:J${20 + e}"/>`).replace(/topLeftCell="A9" /, "").replace(/activeCell="J33" sqref="J33"/, 'activeCell="A1" sqref="A1"');

  let rows = "";
  names.forEach((n, i) => {
    const r = 9 + i;
    const s = i % 2 === 0 ? "3" : "4";
    const q = quoteSheet(sheetNames[i]);
    const x = stats[i];
    const cell = (col: string, f: string, v: number) => `<c r="${col}${r}" s="${s}"><f>${f}</f><v>${v}</v></c>`;
    rows +=
      `<row r="${r}" spans="1:10" ht="15.75" customHeight="1" x14ac:dyDescent="0.2">` +
      text(`A${r}`, s, n) +
      cell("B", `${q}!B${42 + d}`, x.present) +
      cell("C", `${q}!D${42 + d}`, x.wfh) +
      cell("D", `${q}!F${42 + d}`, x.leave) +
      cell("E", `${q}!H${42 + d}`, x.absent) +
      cell("F", `${q}!B${43 + d}`, x.offs) +
      cell("G", `${q}!D${43 + d}`, x.filled) +
      cell("H", `${q}!C${44 + d}`, x.total) +
      cell("I", `MAX(0,1-D${r})`, Math.max(0, 1 - x.leave)) +
      `<c r="J${r}" s="${s}"/></row>`;
  });

  const lastRow = 8 + E;
  let tail = shiftRowsFrom(proto.slice(i18, iEnd), 17, e).replace(/\b([A-Z])9:\1(16)\b/g, (_m, c: string) => `${c}9:${c}${lastRow}`);
  const sum = (k: keyof Stats) => stats.reduce((a, x) => a + x[k], 0);
  const setV = (ref: string, v: number) => {
    tail = tail.replace(new RegExp(`(<c r="${ref}"[^>]*><f>[^<]*</f><v>)[^<]*(</v>)`), `$1${v}$2`);
  };
  setV(`A${20 + e}`, sum("total"));
  setV(`D${20 + e}`, E ? sum("total") / E : 0);
  setV(`G${20 + e}`, sum("leave"));
  setV(`I${20 + e}`, sum("absent"));

  return stripUids(head + rows + tail + proto.slice(iEnd));
}

function chartXml(proto: string, names: string[], stats: Stats[]): string {
  const E = names.length;
  const last = 8 + E;
  const cat =
    `<c:strCache><c:ptCount val="${E}"/>` + names.map((n, i) => `<c:pt idx="${i}"><c:v>${esc(n)}</c:v></c:pt>`).join("") + "</c:strCache>";
  const col = (pick: (s: Stats) => number) =>
    `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${E}"/>` +
    stats.map((s, i) => `<c:pt idx="${i}"><c:v>${pick(s)}</c:v></c:pt>`).join("") +
    "</c:numCache>";
  const pickers: Record<string, (s: Stats) => number> = { E: (s) => s.absent, G: (s) => s.filled, H: (s) => s.total };
  let out = proto.replace(/<c:cat><c:strRef><c:f>[^<]*<\/c:f><c:strCache>.*?<\/c:strCache>/gs, `<c:cat><c:strRef><c:f>'Master Sheet'!$A$9:$A$${last}</c:f>${cat}`);
  out = out.replace(/<c:val><c:numRef><c:f>'Master Sheet'!\$([A-Z])\$9:\$\1\$16<\/c:f><c:numCache>.*?<\/c:numCache>/gs, (_m, c: string) => {
    return `<c:val><c:numRef><c:f>'Master Sheet'!$${c}$9:$${c}$${last}</c:f>${col(pickers[c] ?? ((s) => s.total))}`;
  });
  return out;
}

function sheetNameFor(raw: string, used: Set<string>): string {
  let base = raw.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "").slice(0, 31).trim() || "Employee";
  if (base.toLowerCase() === "master sheet" || base.toLowerCase() === "history") base = `${base} 2`.slice(0, 31);
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) {
    const suffix = ` ${n}`;
    name = base.slice(0, 31 - suffix.length).trim() + suffix;
  }
  used.add(name.toLowerCase());
  return name;
}

/** Fills the stored template for one cycle and returns the .xlsx bytes. */
export function buildAttendanceWorkbook(template: Uint8Array, cycle: Cycle, employees: EmployeeSheet[]): Uint8Array {
  if (employees.length === 0) throw new Error("Pick at least one employee.");
  const files = unzipSync(template);
  const read = (p: string) => {
    const f = files[p];
    if (!f) throw new Error(`The attendance template is missing ${p}.`);
    return strFromU8(f);
  };

  const N = cycle.dates.length;
  const d = N - 30;
  const label = cycleLabel(cycle);
  const used = new Set<string>(["master sheet"]);
  const sheetNames = employees.map((e) => sheetNameFor(e.name, used));
  const stats = employees.map((e) => statsOf(e.days));

  // text shared by every sheet: the cycle dates and the "days minus absent" rule
  const oldLabel = "26-Nov-2026 to 25-Dec-2026";
  const shared = read("xl/sharedStrings.xml").split(oldLabel).join(label).replace("30 \u2212 Absent/LOP", `${N} \u2212 Absent/LOP`);

  const protoEmployee = read("xl/worksheets/sheet2.xml");
  const protoMaster = read("xl/worksheets/sheet1.xml");

  const out: Record<string, Uint8Array> = {};
  const keep = (p: string) => !/^xl\/worksheets\/sheet\d+\.xml$/.test(p) && p !== "xl/calcChain.xml";
  const set = (p: string, s: string) => (out[p] = strToU8(s));

  // content types first
  const ct = read("[Content_Types].xml")
    .replace(/<Override PartName="\/xl\/worksheets\/sheet\d+\.xml"[^>]*\/>/g, "")
    .replace(/<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/, "");
  const sheetOverrides = [1, ...employees.map((_e, i) => i + 2)]
    .map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join("");
  set("[Content_Types].xml", ct.replace("<Override PartName=\"/xl/theme/theme1.xml\"", `${sheetOverrides}<Override PartName="/xl/theme/theme1.xml"`));

  for (const p of Object.keys(files)) {
    if (p === "[Content_Types].xml" || !keep(p)) continue;
    out[p] = files[p];
  }
  set("xl/sharedStrings.xml", shared);
  // The check-in and check-out cells (styles 10 and 13) wrap, so stacked times show on separate lines.
  set("xl/styles.xml", wrapCheckTimes(read("xl/styles.xml")));

  set("xl/worksheets/sheet1.xml", masterSheet(protoMaster, employees.map((e) => e.name), stats, sheetNames, d));
  employees.forEach((e, i) => set(`xl/worksheets/sheet${i + 2}.xml`, employeeSheet(protoEmployee, e, cycle, label)));

  // chart and its position
  set("xl/charts/chart1.xml", chartXml(read("xl/charts/chart1.xml"), employees.map((e) => e.name), stats));
  const shift = employees.length - 8;
  set(
    "xl/drawings/drawing1.xml",
    read("xl/drawings/drawing1.xml").replace(/<xdr:row>(\d+)<\/xdr:row>/g, (_m, n: string) => `<xdr:row>${Number(n) + shift}</xdr:row>`)
  );

  // workbook, relationships, document properties
  const nSheets = employees.length + 1;
  const sheetTags =
    `<sheet name="Master Sheet" sheetId="1" r:id="rId1"/>` +
    sheetNames.map((n, i) => `<sheet name="${esc(n).replace(/"/g, "&quot;")}" sheetId="${i + 2}" r:id="rId${i + 2}"/>`).join("");
  const names = sheetNames
    .map((n, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i + 1}" hidden="1">${esc(quoteSheet(n))}!$A$7:$I$${7 + N}</definedName>`)
    .join("");
  const wb = read("xl/workbook.xml")
    .replace(/<sheets>.*?<\/sheets>/s, `<sheets>${sheetTags}</sheets>`)
    .replace(/<definedNames>.*?<\/definedNames>/s, `<definedNames>${names}</definedNames>`)
    .replace(/activeTab="\d+"/, 'activeTab="0"')
    .replace(/<mc:AlternateContent.*?<\/mc:AlternateContent>/s, "")
    .replace(/<calcPr ([^>]*?)\/>/, (_m, a: string) => `<calcPr ${a.replace(/ fullCalcOnLoad="\d"/, "")} fullCalcOnLoad="1"/>`);
  set("xl/workbook.xml", wb);

  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`;
  set(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      Array.from({ length: nSheets }, (_v, i) => rel(`rId${i + 1}`, "worksheet", `worksheets/sheet${i + 1}.xml`)).join("") +
      rel(`rId${nSheets + 1}`, "theme", "theme/theme1.xml") +
      rel(`rId${nSheets + 2}`, "styles", "styles.xml") +
      rel(`rId${nSheets + 3}`, "sharedStrings", "sharedStrings.xml") +
      "</Relationships>"
  );

  const titles = ["Master Sheet", ...sheetNames];
  set(
    "docProps/app.xml",
    read("docProps/app.xml")
      .replace(/<vt:i4>\d+<\/vt:i4>/, `<vt:i4>${nSheets}</vt:i4>`)
      .replace(/<TitlesOfParts>.*?<\/TitlesOfParts>/s, `<TitlesOfParts><vt:vector size="${nSheets}" baseType="lpstr">${titles.map((t) => `<vt:lpstr>${esc(t)}</vt:lpstr>`).join("")}</vt:vector></TitlesOfParts>`)
  );

  return zipSync(out, { level: 6 });
}
