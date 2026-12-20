import test from 'node:test';
import assert from 'node:assert/strict';
import { extractMatrixFromPronotePdfBuffer } from './pdfParser';
import { mergePronoteMatrixIntoStudents, parseStudentsFromMatrix } from './csvParser';
import {
  analyzeCohortStats,
  applyRougeCriteriaToStudents,
  DEFAULT_ROUGE_CRITERIA,
} from './classEngine';
import { buildSyntheticSampleCohort } from './syntheticCohort';

/**
 * Generates a minimal valid multi-page PDF 1.4 buffer in memory with exact positioned text cells
 * so pdfParser (pdfjs-dist) is tested end-to-end with 100% fictional student data.
 */
function buildSyntheticPdfBuffer(pages: Array<Array<{ x: number; y: number; text: string }>>): Uint8Array {
  const escapePdf = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const objects: string[] = [];

  // 1: Catalog, 2: Pages, 3: Font
  const pageObjIds: number[] = [];
  const contentObjIds: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    pageObjIds.push(4 + i * 2);
    contentObjIds.push(5 + i * 2);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);

  for (let i = 0; i < pages.length; i++) {
    const pageId = pageObjIds[i];
    const contentId = contentObjIds[i];
    const streamLines = pages[i]
      .map((item) => `BT /F1 10 Tf 1 0 0 1 ${item.x} ${item.y} Tm (${escapePdf(item.text)}) Tj ET`)
      .join('\n');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(streamLines, 'latin1')} >>\nstream\n${streamLines}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(pdf, 'latin1'));
}

test('extracts multi-band Pronote Results & Vie scolaire PDF (page 1 grades + page 2 vie scolaire) using synthetic data', async () => {
  const page1 = [
    { x: 30, y: 780, text: 'Classes' },
    { x: 90, y: 780, text: 'Eleves' },
    { x: 240, y: 780, text: 'Ne(e) le' },
    { x: 330, y: 780, text: 'Moy. gen.' },
    // Rows
    { x: 30, y: 750, text: '4A' },
    { x: 90, y: 750, text: 'MOREAU Camille' },
    { x: 240, y: 750, text: '12/04/2013' },
    { x: 330, y: 750, text: '17,45' },

    { x: 30, y: 730, text: '4B' },
    { x: 90, y: 730, text: 'DUPONT Lucas' },
    { x: 240, y: 730, text: '05/09/2013' },
    { x: 330, y: 730, text: '9,20' },

    { x: 30, y: 710, text: '4B' },
    { x: 90, y: 710, text: 'ARRIVANT Sacha' },
    { x: 240, y: 710, text: '17/03/2013' },
    { x: 330, y: 710, text: 'Abs' },

    { x: 30, y: 690, text: '4 classes' },
    { x: 90, y: 690, text: '3 eleves' },
    { x: 330, y: 690, text: '13,33' },
  ];

  const page2 = [
    { x: 60, y: 780, text: "1/2j d'abs." },
    { x: 150, y: 780, text: 'Retards' },
    { x: 230, y: 780, text: 'Punitions' },
    { x: 320, y: 780, text: 'Sanctions' },
    // Rows matching page 1 order
    { x: 60, y: 750, text: '-' },
    { x: 150, y: 750, text: '1' },
    { x: 230, y: 750, text: '-' },
    { x: 320, y: 750, text: '-' },

    { x: 60, y: 730, text: '24' },
    { x: 150, y: 730, text: '9' },
    { x: 230, y: 730, text: '8' },
    { x: 320, y: 730, text: '1' },

    { x: 60, y: 710, text: '3' },
    { x: 150, y: 710, text: '1' },
    { x: 230, y: 710, text: '-' },
    { x: 320, y: 710, text: '-' },

    { x: 60, y: 690, text: '27' },
    { x: 150, y: 690, text: '11' },
    { x: 230, y: 690, text: '8' },
    { x: 320, y: 690, text: '1' },
  ];

  const pdfBytes = buildSyntheticPdfBuffer([page1, page2]);
  const matrix = await extractMatrixFromPronotePdfBuffer(pdfBytes);

  assert.ok(matrix.length >= 4);
  const students = parseStudentsFromMatrix(matrix);
  assert.equal(students.length, 3, 'Must extract 3 synthetic students and skip footer row');

  const camille = students.find((s) => s.lastName === 'MOREAU')!;
  assert.equal(camille.averageGrade, 17.45);
  assert.equal(camille.tardiesCount, 1);
  assert.equal(camille.isRouge, false);

  const lucas = students.find((s) => s.lastName === 'DUPONT')!;
  assert.equal(lucas.averageGrade, 9.2);
  assert.equal(lucas.absencesHalfDays, 24);
  assert.equal(lucas.punishmentsCount, 8);
  assert.equal(lucas.sanctionsCount, 1);
  assert.equal(lucas.isRouge, true);

  const sacha = students.find((s) => s.lastName === 'ARRIVANT')!;
  assert.equal(sacha.averageGrade, null);
  assert.equal(sacha.absencesHalfDays, 3);

  const stats = analyzeCohortStats(students);
  assert.equal(stats.gradedCount, 2);
  assert.equal(stats.totalSanctions, 1);

  const strict = applyRougeCriteriaToStudents(students, {
    ...DEFAULT_ROUGE_CRITERIA,
    minSanctions: 2,
    minPunishments: 0,
    keepManualRouge: false,
  });
  assert.equal(strict.rougeCount, 0);

  // Merge synthetic PDF matrix into synthetic cohort -> adds ARRIVANT Sacha cleanly
  const existing = buildSyntheticSampleCohort(20);
  const merged = mergePronoteMatrixIntoStudents(existing, matrix, {
    ...DEFAULT_ROUGE_CRITERIA,
    keepManualRouge: true,
  });
  assert.ok(merged.students.some((s) => s.lastName === 'ARRIVANT' && s.firstName === 'Sacha'));
});
