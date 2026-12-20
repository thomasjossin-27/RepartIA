import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * Sets the PDF.js worker URL (e.g. a Blob URL built from the bundled worker source so
 * PDF parsing works identically offline, on GitHub Pages, and inside a single-file file:// HTML).
 */
export function setPdfWorkerSrc(url: string): void {
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = url;
  }
}

interface PdfTextItem {
  str: string;
  x: number;
  width: number;
  y: number;
}

interface PdfRawRow {
  y: number;
  items: PdfTextItem[];
}

interface ColumnBand {
  headers: string[];
  normalizedKey: string;
  colX: number[];
  colCenters: number[];
  isCenteredSpreadsheet: boolean;
  rows: { y: number; cells: string[] }[];
}

interface SectionBlock {
  bands: ColumnBand[];
}

function normalizeHeaderToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, ' ')
    .trim();
}

const KNOWN_HEADER_PATTERNS: RegExp[] = [
  /^classes?$/,
  /^classe\s+de\s+rattachement$/,
  /^eleves?$/,
  /^nom$/,
  /^prenom$/,
  /^nom\s+prenom$/,
  /^ne\s*e?\s*le$/,
  /^regimes?$/,
  /^groupes?$/,
  /^projet\s+d\s*accompagnement$/,
  /^entree$/,
  /^sortie$/,
  /^professeur\s+principal$/,
  /^tuteur$/,
  /^moy\s*gen/,
  /^moyenne$/,
  /^notes?\s*(>=|>|<|<=)?\s*moy/,
  /^1\/2\s*j.*abs/,
  /^abs(ences?)?$/,
  /^retards?$/,
  /^punitions?$/,
  /^sanctions?$/,
  /^sexe$/,
  /^compt$/,
  /^lv\s*2$/,
  /^options?(\s+\d+)?$/,
  /^\d*\s*cham$/,
  /^\d*\s*sciences?$/,
  /^\d*\s*lca$/,
  /^\d*\s*lce$/,
  /^ulis\s*\/?\s*aesh$/,
  /^div\s*\d/,
  /^meme\s+classe\s+que$/,
  /^pas\s+meme\s+classe\s+que$/,
  /^demandes\s+respecte/,
  /^conflits?$/,
  /^remarques?$/,
];

function isKnownHeaderCell(text: string): boolean {
  const norm = normalizeHeaderToken(text);
  if (!norm) return false;
  return KNOWN_HEADER_PATTERNS.some((rx) => rx.test(norm));
}

function isDecorativeFooterRow(row: PdfRawRow): boolean {
  const joined = row.items
    .map((it) => it.str.trim())
    .join(' ')
    .trim();
  if (!joined) return true;
  const norm = normalizeHeaderToken(joined);
  if (/^page\s+\d+(\s*\/\s*\d+)?$/.test(norm)) return true;
  if (/index\s+education/.test(norm)) return true;
  if (/^imprime\s+le\b/.test(norm)) return true;
  return false;
}

function isSpreadsheetCommentsPage(rows: PdfRawRow[]): boolean {
  if (rows.length === 0) return false;
  let commentSignals = 0;
  for (const row of rows.slice(0, 6)) {
    const joined = row.items.map((it) => it.str.trim()).join(' ');
    if (/^Cell\s*:\s*[A-Z]+\d+/i.test(joined) || /^Comment\s*:/i.test(joined)) {
      commentSignals++;
    }
  }
  return commentSignals >= 2;
}

function groupPageItemsIntoRows(items: PdfTextItem[], yTolerance = 3.5): PdfRawRow[] {
  const rows: PdfRawRow[] = [];
  for (const item of items) {
    const trimmed = item.str.trim();
    if (!trimmed) continue;
    let target = rows.find((r) => Math.abs(r.y - item.y) <= yTolerance);
    if (!target) {
      target = { y: item.y, items: [] };
      rows.push(target);
    }
    target.items.push({ str: trimmed, x: item.x, width: item.width, y: item.y });
  }
  // PDF coordinates have origin at bottom-left, so higher Y = higher on the page
  rows.sort((a, b) => b.y - a.y);
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
  }
  return rows.filter((r) => !isDecorativeFooterRow(r));
}

function isHeaderRow(row: PdfRawRow): boolean {
  if (row.items.length < 2) return false;
  let matchCount = 0;
  for (const item of row.items) {
    if (isKnownHeaderCell(item.str)) matchCount++;
  }
  return matchCount >= 2;
}

function isSingleColumnOptionOverflowHeader(row: PdfRawRow): boolean {
  if (row.items.length === 1) {
    const norm = normalizeHeaderToken(row.items[0].str);
    return /^option\s+\d+$/.test(norm);
  }
  return false;
}

function isOverflowOptionBand(headers: string[]): boolean {
  const norms = headers.map(normalizeHeaderToken);
  return (
    norms.length > 0 &&
    norms.every((h) => /^option\s+([5-9]|1\d)$/.test(h))
  );
}

/**
 * Detect whether a header row comes from a centered-header spreadsheet export (e.g. Excel/Sheets
 * landscape PDF like TEST_CONSTI) versus a fixed-grid Pronote export (left-aligned headers spaced
 * evenly ~67pt apart).
 */
function detectCenteredSpreadsheetHeader(row: PdfRawRow): boolean {
  if (row.items.length >= 10) return true;
  const norms = row.items.map((it) => normalizeHeaderToken(it.str));
  if (
    norms.some(
      (n) =>
        n === 'nom prenom' ||
        n === 'meme classe que' ||
        n === 'pas meme classe que' ||
        n === 'sexe' ||
        n === 'compt'
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Project a raw PDF row onto columns defined by a band header.
 * - For Pronote left-aligned fixed-grid exports: each column covers `[colX[c] - 4, colX[c+1] - 4)`.
 * - For centered-header Excel/Sheets landscape PDFs: each text item's horizontal center is mapped
 *   to the nearest column interval bounded by midpoints between adjacent header centers.
 */
function projectRowToColumns(row: PdfRawRow, band: ColumnBand): string[] {
  const colCount = band.colX.length;
  const cells = new Array<string>(colCount).fill('');

  if (band.isCenteredSpreadsheet) {
    const centers = band.colCenters;
    const boundaries: number[] = [];
    for (let c = 0; c < colCount - 1; c++) {
      boundaries.push((centers[c] + centers[c + 1]) / 2);
    }

    for (const item of row.items) {
      const itemCenter = item.x + Math.max(0, item.width) / 2;
      let colIdx = 0;
      while (colIdx < boundaries.length && itemCenter >= boundaries[colIdx]) {
        colIdx++;
      }
      cells[colIdx] = cells[colIdx] ? `${cells[colIdx]} ${item.str}` : item.str;
    }
    return cells;
  }

  const tolerance = 4;
  for (const item of row.items) {
    // Ignore negative-X clipped overflow fragments from previous page (e.g. "AT.COLL.VOC.INSTR.@-1.4")
    if (item.x < 0) continue;

    let colIdx = 0;
    for (let c = 0; c < colCount; c++) {
      const leftBound = band.colX[c] - tolerance;
      const rightBound = c + 1 < colCount ? band.colX[c + 1] - tolerance : Infinity;
      if (item.x >= leftBound && item.x < rightBound) {
        colIdx = c;
        break;
      }
      if (item.x >= leftBound) {
        colIdx = c;
      }
    }
    cells[colIdx] = cells[colIdx] ? `${cells[colIdx]} ${item.str}` : item.str;
  }

  return cells;
}

/**
 * Merge a single section's horizontal column bands into flat rows.
 * If two bands have identical row counts, zips row-by-row; otherwise aligns secondary bands
 * by matching Y coordinates within tolerance so sparse sub-bands never misalign students.
 */
function zipSectionBands(section: SectionBlock): { headers: string[]; rows: string[][] } {
  const usableBands = section.bands.filter((b) => !isOverflowOptionBand(b.headers));
  if (usableBands.length === 0) {
    return { headers: [], rows: [] };
  }
  if (usableBands.length === 1) {
    return {
      headers: usableBands[0].headers,
      rows: usableBands[0].rows.map((r) => r.cells),
    };
  }

  const primary = usableBands[0];
  const mergedHeaders = usableBands.flatMap((b) => b.headers);
  const mergedRows: string[][] = [];

  for (let r = 0; r < primary.rows.length; r++) {
    const primaryRow = primary.rows[r];
    const combined: string[] = [...primaryRow.cells];

    for (let bIdx = 1; bIdx < usableBands.length; bIdx++) {
      const band = usableBands[bIdx];
      let matchedCells: string[] | null = null;

      if (band.rows.length === primary.rows.length) {
        matchedCells = band.rows[r].cells;
      } else {
        // Match by closest Y coordinate within 4pt
        let bestDist = 4.5;
        for (const candidate of band.rows) {
          const d = Math.abs(candidate.y - primaryRow.y);
          if (d < bestDist) {
            bestDist = d;
            matchedCells = candidate.cells;
          }
        }
      }

      combined.push(
        ...(matchedCells ?? new Array<string>(band.headers.length).fill(''))
      );
    }

    mergedRows.push(combined);
  }

  return { headers: mergedHeaders, rows: mergedRows };
}

/**
 * pdf.js `getTextContent()` clips glyphs whose X coordinate exceeds the page MediaBox width.
 * Pronote exports often draw long `Groupes` cells (e.g. `4° CHAM, ..., 4LCA, 4SEF`) as a single
 * `showText` operator that extends past 595pt. Reading the raw `getOperatorList()` recovers the
 * 100% unclipped string at the exact `(x, y)` text matrix coordinate.
 */
async function recoverUnclippedItems(
  page: Awaited<ReturnType<Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>['getPage']>>,
  textItems: PdfTextItem[]
): Promise<void> {
  const pageWidth = Array.isArray(page.view) && page.view.length >= 3 ? Number(page.view[2]) : 595;
  const clippedCandidates = textItems.filter(
    (it) => it.width > 20 && it.x + it.width >= pageWidth - 18
  );
  if (clippedCandidates.length === 0) return;

  const ops = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;
  const unclipped: { x: number; y: number; str: string }[] = [];
  let tx = 0;
  let ty = 0;

  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === OPS.setTextMatrix && args && args.length > 0) {
      const first = args[0];
      const mat =
        first && typeof first === 'object' && '4' in first
          ? (first as ArrayLike<number>)
          : (args as ArrayLike<number>);
      tx = Number(mat[4] ?? 0);
      ty = Number(mat[5] ?? 0);
    } else if (fn === OPS.moveText && args && args.length >= 2) {
      tx += Number(args[0] ?? 0);
      ty += Number(args[1] ?? 0);
    } else if ((fn === OPS.showText || fn === OPS.showSpacedText) && Array.isArray(args?.[0])) {
      let full = '';
      for (const glyph of args[0]) {
        if (glyph && typeof glyph === 'object' && 'unicode' in glyph && typeof glyph.unicode === 'string') {
          full += glyph.unicode;
        }
      }
      const trimmed = full.trim();
      if (trimmed) {
        unclipped.push({ x: tx, y: ty, str: trimmed });
      }
    }
  }

  for (const item of clippedCandidates) {
    const trimmedItem = item.str.trim();
    if (!trimmedItem) continue;
    const match = unclipped.find(
      (u) =>
        Math.abs(u.x - item.x) <= 4 &&
        Math.abs(u.y - item.y) <= 4 &&
        u.str.length > trimmedItem.length &&
        u.str.startsWith(trimmedItem.slice(0, Math.min(12, trimmedItem.length)))
    );
    if (match) {
      item.str = match.str;
    }
  }
}

/**
 * Extract a unified 2D string matrix from any supported school PDF export:
 * 1. Pronote Results/Vie Scolaire multi-page horizontal-split PDF (`4e.pdf`, `Résultats_4e.pdf`)
 * 2. Pronote Options/Groupes multi-section per-class PDF (`Options_4e.pdf`, 4 pages per class)
 * 3. Landscape Excel/Google Sheets PDF (`TEST_CONSTI.pdf`, centered headers + optional comment page)
 */
export async function extractMatrixFromPronotePdfBuffer(
  buffer: ArrayBuffer | Uint8Array
): Promise<string[][]> {
  const data = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const sections: SectionBlock[] = [];
    let currentSection: SectionBlock | null = null;
    let currentBand: ColumnBand | null = null;
    let firstBandKey: string | null = null;

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const textItems: PdfTextItem[] = [];

      for (const raw of textContent.items) {
        if (!('str' in raw) || typeof raw.str !== 'string') continue;
        const transform = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
        const width = 'width' in raw && typeof raw.width === 'number' ? raw.width : 0;
        textItems.push({
          str: raw.str,
          x: Number(transform[4] ?? 0),
          width,
          y: Number(transform[5] ?? 0),
        });
      }

      await recoverUnclippedItems(page, textItems);

      const rawRows = groupPageItemsIntoRows(textItems);
      if (rawRows.length === 0) continue;

      // Skip Google Sheets / Excel trailing "Cell: Q1 / Comment: ..." pages
      if (isSpreadsheetCommentsPage(rawRows)) continue;

      // Skip single-column overflow header pages (e.g. "Option 12" with 0 data rows)
      if (rawRows.length === 1 && isSingleColumnOptionOverflowHeader(rawRows[0])) {
        continue;
      }

      let startIdx = 0;

      // Scan top lines of the page for a column header row
      const headerCandidateIdx = rawRows.slice(0, 5).findIndex((r) => isHeaderRow(r));
      if (headerCandidateIdx !== -1) {
        const headerRow = rawRows[headerCandidateIdx];
        const headers = headerRow.items.map((it) => it.str.trim());
        const normalizedKey = headers.map(normalizeHeaderToken).join('|');
        const colX = headerRow.items.map((it) => it.x);
        const colCenters = headerRow.items.map((it) => it.x + Math.max(0, it.width) / 2);
        const isCenteredSpreadsheet = detectCenteredSpreadsheetHeader(headerRow);

        if (!firstBandKey) {
          firstBandKey = normalizedKey;
        }

        if (currentSection && normalizedKey === firstBandKey && currentSection.bands.length > 1) {
          // A repeating primary header AFTER secondary bands (e.g. Options_4e class 4B on P5, 4C on P9, 4D on P13)
          // starts a brand-new section block!
          currentBand = {
            headers,
            normalizedKey,
            colX,
            colCenters,
            isCenteredSpreadsheet,
            rows: [],
          };
          currentSection = { bands: [currentBand] };
          sections.push(currentSection);
        } else if (currentBand && currentBand.normalizedKey === normalizedKey) {
          // Repeated header on a continuation page of the same band — refresh geometry and continue appending rows
          currentBand.colX = colX;
          currentBand.colCenters = colCenters;
          currentBand.isCenteredSpreadsheet = isCenteredSpreadsheet;
        } else {
          // New horizontal band within the current section (or the very first section)
          currentBand = {
            headers,
            normalizedKey,
            colX,
            colCenters,
            isCenteredSpreadsheet,
            rows: [],
          };
          if (!currentSection) {
            currentSection = { bands: [currentBand] };
            sections.push(currentSection);
          } else {
            currentSection.bands.push(currentBand);
          }
        }
        startIdx = headerCandidateIdx + 1;
      }

      if (!currentBand) continue;
      if (isOverflowOptionBand(currentBand.headers)) continue;

      for (let i = startIdx; i < rawRows.length; i++) {
        const projected = projectRowToColumns(rawRows[i], currentBand);
        if (projected.some((c) => c.trim().length > 0)) {
          currentBand.rows.push({ y: rawRows[i].y, cells: projected });
        }
      }
    }

    if (sections.length === 0) {
      throw new Error(
        "Aucun tableau reconnu dans ce PDF. Vérifiez qu'il s'agit bien d'un export texte (Pronote, Excel ou Google Sheets) et non d'un document scanné en image."
      );
    }

    // Concatenate all zipped sections vertically under a unified header
    const zippedSections = sections.map(zipSectionBands).filter((z) => z.headers.length > 0);
    if (zippedSections.length === 0) {
      throw new Error("Aucune donnée d'élève extraite de ce PDF.");
    }

    const masterHeaders = zippedSections[0].headers;
    const allRows: string[][] = [masterHeaders];
    for (const sec of zippedSections) {
      for (const row of sec.rows) {
        if (row.length === masterHeaders.length) {
          allRows.push(row);
        } else {
          const normalized = new Array<string>(masterHeaders.length).fill('');
          for (let c = 0; c < Math.min(row.length, masterHeaders.length); c++) {
            normalized[c] = row[c];
          }
          allRows.push(normalized);
        }
      }
    }

    return allRows;
  } finally {
    const destroyableDoc = pdfDoc as unknown as { destroy?: () => Promise<void> };
    if (typeof destroyableDoc.destroy === 'function') {
      await destroyableDoc.destroy();
    } else if (typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy();
    }
  }
}
