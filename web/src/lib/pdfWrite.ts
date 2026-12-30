import { unzlibSync, zlibSync } from "fflate";
import boldUrl from "@fontsource/nunito-sans/files/nunito-sans-latin-700-normal.woff?url";
import regularUrl from "@fontsource/nunito-sans/files/nunito-sans-latin-400-normal.woff?url";

/** Draws the company holiday calendar as a PDF, matching the printed Kairos layout (logo, ruled table, policy, address). */
export interface CalendarRow {
  date: string;
  day: string;
  name: string;
}
export interface CalendarPdf {
  year: string;
  holidays: CalendarRow[];
  optional: CalendarRow[];
}

const ADDRESS = "Unit #501, Maple Celestia, Plot #49, Jayabheri Enclave, Gachibowli, Hyderabad-500032, Telangana, India";
const PAGE_W = 595.56;
const PAGE_H = 842.04;
const LEFT = 54;
/** Column rules of the table, left to right. */
const RULES = [48.6, 129.1, 221.8, 358.5, 547];
const CELLS = [54, 134.5, 227.1, 363.9];
const ROW_H = 16.86;

// ---------- Fonts ----------
/** Characters WinAnsi keeps between 128 and 159, where it differs from Latin-1. */
const WIN: Record<string, number> = { "€": 128, "…": 133, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151 };
function codeOf(ch: string): number {
  const c = ch.charCodeAt(0);
  if (WIN[ch]) return WIN[ch];
  return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) ? c : 63;
}
const hex = (s: string) => `<${[...s].map((c) => codeOf(c).toString(16).padStart(2, "0")).join("")}>`;

interface Font {
  file: Uint8Array;
  /** Width of each WinAnsi code from 32 to 255, in thousandths of the font size. */
  widths: number[];
  ascent: number;
  descent: number;
  bbox: number[];
}

/** Unpacks a web font (WOFF) to the TrueType file a PDF embeds, and reads its letter widths. */
export function readFont(woff: Uint8Array): Font {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  const count = v.getUint16(12);
  const tables = Array.from({ length: count }, (_, i) => {
    const p = 44 + i * 20;
    const [offset, packed, size] = [v.getUint32(p + 4), v.getUint32(p + 8), v.getUint32(p + 12)];
    const raw = woff.subarray(offset, offset + packed);
    return { tag: String.fromCharCode(...woff.subarray(p, p + 4)), sum: v.getUint32(p + 16), data: packed < size ? unzlibSync(raw) : raw };
  });
  let at = 12 + count * 16;
  const file = new Uint8Array(at + tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), 0));
  const o = new DataView(file.buffer);
  const pow = Math.floor(Math.log2(count));
  o.setUint32(0, v.getUint32(4));
  o.setUint16(4, count);
  o.setUint16(6, 16 << pow);
  o.setUint16(8, pow);
  o.setUint16(10, count * 16 - (16 << pow));
  tables.forEach((t, i) => {
    const p = 12 + i * 16;
    for (let k = 0; k < 4; k++) file[p + k] = t.tag.charCodeAt(k);
    o.setUint32(p + 4, t.sum);
    o.setUint32(p + 8, at);
    o.setUint32(p + 12, t.data.length);
    file.set(t.data, at);
    at += (t.data.length + 3) & ~3;
  });

  const table = (tag: string) => {
    const d = tables.find((t) => t.tag === tag)!.data;
    return new DataView(d.buffer, d.byteOffset, d.byteLength);
  };
  const [head, hhea, hmtx, cmap] = ["head", "hhea", "hmtx", "cmap"].map(table);
  const em = head.getUint16(18);
  const k = (n: number) => Math.round((n * 1000) / em);
  const metrics = hhea.getUint16(34);
  let sub = 0;
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const p = cmap.getUint32(4 + i * 8 + 4);
    if (cmap.getUint16(p) === 4) sub = p;
  }
  const segs = cmap.getUint16(sub + 6) / 2;
  const glyph = (code: number) => {
    for (let i = 0; i < segs; i++) {
      if (code > cmap.getUint16(sub + 14 + i * 2)) continue;
      const start = cmap.getUint16(sub + 16 + segs * 2 + i * 2);
      if (code < start) return 0;
      const delta = cmap.getUint16(sub + 16 + segs * 4 + i * 2);
      const rangeAt = sub + 16 + segs * 6 + i * 2;
      const range = cmap.getUint16(rangeAt);
      if (!range) return (code + delta) & 0xffff;
      const g = cmap.getUint16(rangeAt + range + (code - start) * 2);
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
  const unicode = new Map(Object.entries(WIN).map(([ch, code]) => [code, ch.charCodeAt(0)]));
  const widths = Array.from({ length: 224 }, (_, i) => k(hmtx.getUint16(Math.min(glyph(unicode.get(i + 32) ?? i + 32), metrics - 1) * 4)));
  return { file, widths, ascent: k(hhea.getInt16(4)), descent: k(hhea.getInt16(6)), bbox: [36, 38, 40, 42].map((p) => k(head.getInt16(p))) };
}

const widthOf = (f: Font, s: string, size: number) => ([...s].reduce((n, c) => n + f.widths[codeOf(c) - 32], 0) * size) / 1000;

function wrap(f: Font, s: string, size: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of s.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && widthOf(f, next, size) > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

function fit(f: Font, s: string, size: number, max: number): string {
  if (widthOf(f, s, size) <= max) return s;
  let cut = s;
  while (cut && widthOf(f, `${cut}…`, size) > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

export interface Picture {
  width: number;
  height: number;
  /** Red, green and blue of every pixel. */
  rgb: Uint8Array;
}

export function buildCalendarPdf(doc: CalendarPdf, fonts: { regular: Uint8Array; bold: Uint8Array }, logo: Picture | null): Uint8Array {
  const regular = readFont(fonts.regular);
  const bold = readFont(fonts.bold);
  const n = (v: number) => v.toFixed(2);
  const pages: string[][] = [];
  let out: string[] = [];
  // Distances are from the top of the page, as in the printed calendar.
  const text = (s: string, x: number, base: number, size: number, f: "F1" | "F2" = "F1") => out.push(`BT /${f} ${size} Tf ${n(x)} ${n(PAGE_H - base)} Td ${hex(s)} Tj ET`);
  const box = (x: number, top: number, w: number, h: number, grey: string) => out.push(`${grey} g ${n(x)} ${n(PAGE_H - top - h)} ${n(w)} ${n(h)} re f 0 g`);
  const newPage = () => {
    out = [];
    pages.push(out);
    if (logo) out.push(`q 87.1 0 0 24.2 ${n(252.9)} ${n(PAGE_H - 54.7)} cm /Logo Do Q`);
    // The address is set in a narrow italic, as on the letterhead.
    out.push(`BT /F3 10 Tf 78 Tz 126.74 37.82 Td ${hex(ADDRESS)} Tj 100 Tz ET`);
  };
  const centred = (s: string, middle: number, base: number, size: number) => text(s, middle - widthOf(bold, s, size) / 2, base, size, "F2");

  newPage();
  centred(`Holiday calendar | ${doc.year}`, 297.7, 99.1, 12);
  const intro = doc.optional.length
    ? `The list includes ${doc.holidays.length} company holidays and one Optional holiday that employees may avail from the approved optional holiday options.`
    : `The list includes ${doc.holidays.length} company holidays.`;
  wrap(regular, intro, 11, 487.6).forEach((l, i) => text(l, LEFT, 129.5 + i * 15.1, 11));

  let top = 163.7;
  const room = (h: number) => {
    if (top + h <= 770) return;
    newPage();
    top = 90;
  };
  const line = (y: number) => box(RULES[0] - 0.24, y - 0.24, RULES[4] - RULES[0] + 0.48, 0.48, "0");
  const row = (cells: string[], f: "F1" | "F2") => {
    room(ROW_H);
    line(top);
    for (const x of RULES) box(x - 0.24, top, 0.48, ROW_H, "0");
    cells.forEach((c, i) => text(fit(f === "F2" ? bold : regular, c, 12, RULES[i + 1] - CELLS[i] - 4), CELLS[i], top + 12.36, 12, f));
    top += ROW_H;
    line(top);
  };
  const banner = (s: string) => {
    room(ROW_H * 3);
    box(RULES[0], top, RULES[4] - RULES[0], ROW_H, "0.949");
    line(top);
    for (const x of [RULES[0], RULES[4]]) box(x - 0.24, top, 0.48, ROW_H, "0");
    centred(s, 297.9, top + 12.36, 12);
    top += ROW_H;
    line(top);
  };
  const rows = (list: CalendarRow[]) => list.forEach((r, i) => row([String(i + 1), r.date, r.day, r.name], "F1"));
  banner(`Holidays (${doc.holidays.length})`);
  row(["Sl. No", "Date", "Day", "Holiday"], "F2");
  rows(doc.holidays);

  if (doc.optional.length) {
    banner(`Optional (${doc.optional.length})`);
    rows(doc.optional);
    const policy = [
      `Employee is eligible to avail ONE Optional Holiday during the calendar year ${doc.year} from the approved options listed above.`,
      "The Optional Holiday must be applied for and approved in advance by the employee’s Reporting Manager.",
      "Approval will be subject to team requirements, business continuity, and workload considerations.",
      "Employees are requested to plan and apply for the Optional Holiday sufficiently in advance.",
    ].map((p) => wrap(regular, p, 11, 469.6));
    room(60 + policy.reduce((h, p) => h + p.length * 15 + 4.8, 0));
    let base = top + 42.6;
    text("Optional holiday policy", LEFT, base, 12, "F2");
    base += 20.2;
    for (const lines of policy) {
      text("•", LEFT, base, 11);
      for (const l of lines) {
        text(l, 72, base, 11);
        base += 15;
      }
      base += 4.75;
    }
  }

  // ---------- The file ----------
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
  const put = (b: Uint8Array) => {
    parts.push(b);
    size += b.length;
  };
  const object = (id: number, dict: string, data?: Uint8Array) => {
    offsets[id] = size;
    if (!data) return put(latin(`${id} 0 obj\n<< ${dict} >>\nendobj\n`));
    const z = zlibSync(data);
    put(latin(`${id} 0 obj\n<< ${dict} /Filter /FlateDecode /Length ${z.length} >>\nstream\n`));
    put(z);
    put(latin("\nendstream\nendobj\n"));
  };
  put(latin("%PDF-1.5\n%\xe2\xe3\xcf\xd3\n"));
  const first = 12;
  object(1, "/Type /Catalog /Pages 2 0 R");
  object(2, `/Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}]`);
  const font = (id: number, name: string, f: Font, weight: number) => {
    object(id, `/Type /Font /Subtype /TrueType /BaseFont /${name} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths [${f.widths.join(" ")}] /FontDescriptor ${id + 1} 0 R`);
    object(id + 1, `/Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${f.bbox.join(" ")}] /ItalicAngle 0 /Ascent ${f.ascent} /Descent ${f.descent} /CapHeight 705 /StemV ${weight} /FontFile2 ${id + 2} 0 R`);
    object(id + 2, `/Length1 ${f.file.length}`, f.file);
  };
  font(3, "NunitoSans-Regular", regular, 80);
  font(6, "NunitoSans-Bold", bold, 140);
  object(9, "/Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding");
  if (logo) object(10, `/Type /XObject /Subtype /Image /Width ${logo.width} /Height ${logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8`, logo.rgb);
  else object(10, "");
  object(11, `/Title ${hex(`Holiday calendar ${doc.year}`)} /Producer (OneDesk)`);
  pages.forEach((p, i) => {
    const id = first + i * 2;
    object(id, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 6 0 R /F3 9 0 R >>${logo ? " /XObject << /Logo 10 0 R >>" : ""} >> /Contents ${id + 1} 0 R`);
    object(id + 1, "", latin(p.join("\n")));
  });
  const xref = size;
  const total = offsets.length;
  put(latin(`xref\n0 ${total}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${total} /Root 1 0 R /Info 11 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const file = new Uint8Array(size);
  let pos = 0;
  for (const p of parts) {
    file.set(p, pos);
    pos += p.length;
  }
  return file;
}

/** The company logo on white. Without it (offline, say) the calendar is still made. */
async function loadLogo(): Promise<Picture | null> {
  try {
    const img = new Image();
    img.src = `${import.meta.env.BASE_URL}kairos-logo.png`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const rgb = new Uint8Array(c.width * c.height * 3);
    for (let i = 0, j = 0; i < px.length; i += 4) {
      rgb[j++] = px[i];
      rgb[j++] = px[i + 1];
      rgb[j++] = px[i + 2];
    }
    return { width: c.width, height: c.height, rgb };
  } catch {
    return null;
  }
}

export async function downloadCalendarPdf(doc: CalendarPdf) {
  const load = async (url: string) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error("The calendar's font didn't load. Check your connection and try again.");
    return new Uint8Array(await r.arrayBuffer());
  };
  const [regular, bold, logo] = await Promise.all([load(regularUrl), load(boldUrl), loadLogo()]);
  const url = URL.createObjectURL(new Blob([buildCalendarPdf(doc, { regular, bold }, logo)], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `Kairos_${doc.year}_Holiday_Calendar.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
