/**
 * A very small PDF writer for plain tables: A4, Helvetica, one or more pages. It has no dependencies, so the download
 * works offline and costs nothing to load.
 */
export interface PdfBlock {
  /** Block banner, e.g. "Holidays (13)". */
  banner: string;
  /** Table columns (left edge in points, title). */
  headers: string[];
  rows: string[][];
}

export interface PdfDoc {
  title: string;
  intro: string;
  blocks: PdfBlock[];
  /** Paragraphs under the tables (e.g. the optional holiday policy). Lines starting with "- " are bullets. */
  footnotes: string[];
  heading?: string;
}

const W = 595.28;
const H = 841.89;
const MARGIN = 50;
const COLS = [50, 100, 190, 300];

/** WinAnsi bytes for a string; what the font can't draw becomes "?". */
function winAnsi(s: string): string {
  const map: Record<string, string> = { "\u2019": "'", "\u2018": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u2022": "-" };
  let out = "";
  for (const ch of s) {
    const m = map[ch] ?? ch;
    for (const c of m) {
      const code = c.charCodeAt(0);
      out += code >= 32 && code <= 126 ? c : code >= 160 && code <= 255 ? c : "?";
    }
  }
  return out;
}
const esc = (s: string) => winAnsi(s).replace(/[\\()]/g, (c) => `\\${c}`);

/** Wraps text to about `max` characters per line, on spaces. */
function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if ((line + " " + word).trim().length > max && line) {
      out.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) out.push(line);
  return out;
}

export function buildPdf(doc: PdfDoc): Uint8Array {
  const pages: string[][] = [[]];
  let y = H - MARGIN;
  const cmd = (s: string) => pages[pages.length - 1].push(s);
  const room = (h: number) => {
    if (y - h < MARGIN) {
      pages.push([]);
      y = H - MARGIN;
    }
  };
  const text = (s: string, x: number, size: number, bold = false, grey = false) =>
    cmd(`BT /${bold ? "F2" : "F1"} ${size} Tf ${grey ? "0.35 g" : "0 g"} ${x.toFixed(2)} ${y.toFixed(2)} Td (${esc(s)}) Tj ET`);

  text(doc.title, MARGIN, 18, true);
  y -= 28;
  for (const l of wrap(doc.intro, 92)) {
    text(l, MARGIN, 10, false, true);
    y -= 14;
  }
  y -= 8;

  for (const b of doc.blocks) {
    room(70);
    cmd(`0.945 0.96 0.976 rg ${MARGIN} ${(y - 6).toFixed(2)} ${(W - 2 * MARGIN).toFixed(2)} 22 re f`);
    text(b.banner, MARGIN + 6, 11, true);
    y -= 26;
    cmd(`0.8 0.84 0.88 RG 0.5 w ${MARGIN} ${(y + 12).toFixed(2)} m ${W - MARGIN} ${(y + 12).toFixed(2)} l S`);
    b.headers.forEach((h, i) => text(h, COLS[i] ?? COLS[COLS.length - 1], 10, true));
    y -= 6;
    cmd(`0.8 0.84 0.88 RG 0.5 w ${MARGIN} ${y.toFixed(2)} m ${W - MARGIN} ${y.toFixed(2)} l S`);
    y -= 15;
    for (const r of b.rows) {
      room(20);
      r.forEach((c, i) => text(i === r.length - 1 && c.length > 52 ? c.slice(0, 49) + "..." : c, COLS[i] ?? COLS[COLS.length - 1], 10));
      y -= 17;
    }
    y -= 8;
  }

  for (const para of doc.footnotes) {
    const bullet = para.startsWith("- ");
    const lines = wrap(bullet ? para.slice(2) : para, bullet ? 86 : 92);
    room(14 * lines.length + 6);
    lines.forEach((l, i) => {
      if (bullet && i === 0) text("-", MARGIN + 2, 10);
      text(l, bullet ? MARGIN + 14 : MARGIN, 10, !bullet && lines.length === 1 && para.length < 40);
      y -= 14;
    });
    y -= 2;
  }

  // Assemble the file: catalog, pages, fonts, then one content stream per page.
  const objs: string[] = [];
  const add = (body: string) => objs.push(body) && objs.length;
  const catalog = add("<< /Type /Catalog /Pages 2 0 R >>");
  void catalog;
  add(""); // pages object, filled below
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  for (const p of pages) {
    const stream = p.join("\n");
    const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const page = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`);
    kids.push(page);
  }
  objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] >>`;
  const info = add(`<< /Title (${esc(doc.title)}) /Producer (OneDesk) >>`);

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

export function downloadPdf(bytes: Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
