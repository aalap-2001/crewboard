/** One piece of text on a PDF page, with its position (x to the right, y upwards, in points). */
export interface PdfRun {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Turns the text runs of one page into table rows: runs on the same line become one row, and a wide gap between two
 * runs starts a new cell. Reading order is top to bottom, then left to right.
 */
export function rowsFromRuns(runs: PdfRun[]): string[][] {
  const live = runs.filter((r) => r.str.trim());
  live.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: PdfRun[][] = [];
  for (const r of live) {
    const last = lines[lines.length - 1];
    const tol = Math.max(2, (r.height || 10) * 0.35);
    if (last && Math.abs(last[0].y - r.y) <= tol) last.push(r);
    else lines.push([r]);
  }
  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let prevEnd = 0;
    line.forEach((r, i) => {
      const size = r.height || 10;
      // Words in one phrase are about a quarter of the font size apart; columns are much wider.
      const gap = r.x - prevEnd;
      if (i === 0 || gap > size * 1.2) cells.push(r.str.trim());
      else cells[cells.length - 1] += (gap > size * 0.08 && !/\s$/.test(cells[cells.length - 1]) && !/^\s/.test(r.str) ? " " : "") + r.str.trim();
      prevEnd = r.x + r.width;
    });
    return cells;
  });
}

/** Reads a PDF in the browser and returns its text as table rows. Nothing is sent anywhere. */
export async function readPdfRows(file: File): Promise<string[][]> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const rows: string[][] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, 10); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const runs: PdfRun[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        runs.push({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height || Math.abs(item.transform[3]) });
      }
      rows.push(...rowsFromRuns(runs));
    }
  } finally {
    void doc.destroy();
  }
  return rows;
}
