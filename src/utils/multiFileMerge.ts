import type {
  Gender,
  LV2Option,
  RougeCriteria,
  SchoolOption,
  Student,
} from '../types/school';
import { DEFAULT_ROUGE_CRITERIA, isStudentRougeByCriteria } from './classEngine';
import {
  detectHeaderRowIndex,
  extractRemarkSeparations,
  findColumnIndex,
  isPronoteSummaryRow,
  levelFromAverageGrade,
  normalizeBoolean,
  normalizeGender,
  normalizeLevel,
  normalizeLV2,
  normalizeText,
  parseFrenchCounter,
  parseFrenchGrade,
  readSpreadsheetBufferToMatrix,
  resolveAllStudentLinks,
  splitNameList,
  splitPronoteFullName,
} from './csvParser';
import { extractMatrixFromPronotePdfBuffer } from './pdfParser';

export type ImportSourceKind = 'results' | 'options' | 'affinities';

export interface ResultsRecord {
  fullName: string;
  lastName: string;
  firstName: string;
  className: string;
  birthDate: string;
  averageGrade: number | null;
  hasGradeCol: boolean;
  absencesHalfDays: number;
  tardiesCount: number;
  punishmentsCount: number;
  sanctionsCount: number;
  hasVieScolaire: boolean;
}

export interface OptionsRecord {
  fullName: string;
  lastName: string;
  firstName: string;
  className: string;
  birthDate: string;
  gender?: Gender;
  lv2: LV2Option;
  cham: boolean;
  options: SchoolOption[];
  isULIS: boolean;
  isAESH: boolean;
  supportNotes: string;
  hasSortieDate: boolean;
  sortieDate: string;
}

export interface AffinitiesRecord {
  fullName: string;
  lastName: string;
  firstName: string;
  className: string;
  gender?: Gender;
  isRougeManual?: boolean;
  levelRaw?: string;
  lv2?: LV2Option;
  cham?: boolean;
  options?: SchoolOption[];
  support: string;
  previousClass: string;
  wishesRaw: string[];
  separationsRaw: string[];
  remarks: string;
}

export interface ParsedSourceSummary<T> {
  kind: ImportSourceKind;
  fileName: string;
  records: T[];
  rowCount: number;
  highlights: string;
  warnings: string[];
}

export interface MultiFileConcordanceReport {
  anchorSource: ImportSourceKind;
  totalUnified: number;
  resultsMatched: number;
  resultsTotal: number;
  optionsMatched: number;
  optionsTotal: number;
  affinitiesMatched: number;
  affinitiesTotal: number;
  gradedCount: number;
  autoRougeCount: number;
  wishesStudentsCount: number;
  separationsStudentsCount: number;
  unmatchedInResults: string[];
  unmatchedInOptions: string[];
  unmatchedInAffinities: string[];
  activeOptionsAddedNames: string[];
  departedSkippedCount: number;
  extraIncludedCount: number;
}

export interface MultiFileBuildResult {
  students: Student[];
  report: MultiFileConcordanceReport;
}

/**
 * Read any supported file (.pdf, .xlsx, .xls, .csv) into a 2D string matrix.
 */
export async function readAnyFileBufferToMatrix(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): Promise<string[][]> {
  if (fileName.toLowerCase().endsWith('.pdf')) {
    return extractMatrixFromPronotePdfBuffer(buffer);
  }
  const ab: ArrayBuffer =
    buffer instanceof ArrayBuffer
      ? buffer
      : buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  return readSpreadsheetBufferToMatrix(ab, fileName);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function normalizedTokenSetKey(fullName: string): string {
  return normalizeText(fullName)
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

function isTruthyOptionCell(raw: string): boolean {
  const norm = normalizeText(raw);
  if (!norm) return false;
  if (norm === '0' || norm === 'non' || norm === 'false' || norm === 'faux' || norm === '-') {
    return false;
  }
  return true;
}

function extractClassFromGroups(groupsRaw: string): string {
  // Prefer explicit class+group markers like "4A Gp1", "4B Gp2", "4C sans CHAM", "4D VDC"
  const match = groupsRaw.match(/\b([3-6][A-Z])\s+(?:Gp|GROUPE|ESP|ssCHAM|sans|VDC)/i);
  if (match) return match[1].toUpperCase();
  const fallback = groupsRaw.match(/\b([3-6][A-Z])\b/);
  return fallback ? fallback[1].toUpperCase() : '';
}

function parsePronoteGroupsAndOptions(
  groupsRaw: string,
  optionCells: string[],
  projectRaw: string,
  explicit: {
    lv2Cell: string;
    chamCell: string;
    sciCell: string;
    lcaCell: string;
    lceCell: string;
    supportCell: string;
  }
): {
  classFromGroups: string;
  lv2: LV2Option;
  cham: boolean;
  options: SchoolOption[];
  isULIS: boolean;
  isAESH: boolean;
  supportNotes: string;
} {
  const groupsTokens = groupsRaw
    .split(/[,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const allOptionText = optionCells.join(' | ');
  const normOptions = normalizeText(allOptionText);
  const normProject = normalizeText(projectRaw);
  const normSupport = normalizeText(explicit.supportCell);

  // 1. LV2 detection (explicit column > Option 1..4 > Groupes)
  let lv2: LV2Option = 'Esp2';
  if (explicit.lv2Cell) {
    lv2 = normalizeLV2(explicit.lv2Cell);
  } else if (normOptions.includes('allemand') || /\bald\s*2?\b/.test(normOptions)) {
    lv2 = 'Ald2';
  } else if (normOptions.includes('italien') || /\bit\s*2?\b/.test(normOptions)) {
    lv2 = 'It2';
  } else if (normOptions.includes('espagnol') || /\besp\s*2?\b/.test(normOptions)) {
    lv2 = 'Esp2';
  } else if (groupsTokens.some((t) => /\b\d?[A-Z]*\s*ALL\b/i.test(t) || /\bALD2?\b/i.test(t))) {
    lv2 = 'Ald2';
  } else if (groupsTokens.some((t) => /\bITAL/i.test(t))) {
    lv2 = 'It2';
  }

  // 2. CHAM detection — explicitly ignore "ssCHAM" / "sans CHAM"
  const groupHasCham = groupsTokens.some((tok) => {
    const nt = normalizeText(tok);
    if (!nt.includes('cham')) return false;
    if (nt.includes('sscham') || nt.includes('sans cham') || nt.includes('ss cham')) return false;
    return true;
  });
  const optionHasCham =
    normOptions.includes('form instrumentale') ||
    normOptions.includes('prat coll voc instr') ||
    /\bcham\b/.test(normOptions);
  const cham = isTruthyOptionCell(explicit.chamCell) || groupHasCham || optionHasCham;

  // 3. School options (Sciences / 4SEF, LCA / Latin, LCE / Euro)
  const options: SchoolOption[] = [];
  const addOpt = (opt: SchoolOption) => {
    if (!options.includes(opt)) options.push(opt);
  };

  const hasSciences =
    isTruthyOptionCell(explicit.sciCell) ||
    groupsTokens.some((t) => /\b\d?SEF\b/i.test(t) || /\bSCIENCES?\b/i.test(t)) ||
    /\b(sciences?|sef)\b/.test(normOptions);
  if (hasSciences) addOpt('Sciences');

  const hasLCA =
    isTruthyOptionCell(explicit.lcaCell) ||
    groupsTokens.some((t) => /\b\d?LCA\b/i.test(t) || /\bLATIN\b/i.test(t)) ||
    /\b(lca|latin|grec)\b/.test(normOptions);
  if (hasLCA) addOpt('LCA');

  const hasLCE =
    isTruthyOptionCell(explicit.lceCell) ||
    groupsTokens.some((t) => /\b\d?LCE\b/i.test(t) || /\bEURO\b/i.test(t)) ||
    /\b(lce|euro)\b/.test(normOptions);
  if (hasLCE) addOpt('LCE');

  // 4. ULIS & AESH detection
  const isULIS =
    normSupport.includes('ulis') ||
    normProject.includes('ulis') ||
    groupsTokens.some((t) => /\b\d?ULIS\b/i.test(t));
  const isAESH = normSupport.includes('aesh') || normProject.includes('aesh');

  const supportParts: string[] = [];
  if (isULIS) supportParts.push('ULIS');
  if (isAESH) supportParts.push('AESH');

  return {
    classFromGroups: extractClassFromGroups(groupsRaw),
    lv2,
    cham,
    options,
    isULIS,
    isAESH,
    supportNotes: supportParts.join(' '),
  };
}

/**
 * Parse File 1: Notes & vie scolaire (Pronote PDF / Excel / CSV).
 */
export function parseResultsSourceMatrix(
  matrix: string[][],
  fileName: string
): ParsedSourceSummary<ResultsRecord> {
  if (matrix.length < 2) {
    throw new Error('Le fichier Notes & vie scolaire semble vide.');
  }
  const headerIdx = detectHeaderRowIndex(matrix);
  const headers = matrix[headerIdx].map((h) => String(h ?? '').trim());

  const idxClass = findColumnIndex(headers, [/^classes?$/, /^div(ision)?\s*actuelle$/]);
  const idxFullName = findColumnIndex(headers, [/^nom\s+prenom$/, /^eleves?$/, /^nom\s*complet$/]);
  const idxLastName = findColumnIndex(headers, [/^nom$/, /^nom\s*de\s*famille$/]);
  const idxFirstName = findColumnIndex(headers, [/^prenom$/]);
  const idxBirth = findColumnIndex(headers, [/^ne\s*\(?e\)?\s*le$/, /naissance/]);
  const idxAvgGrade = findColumnIndex(headers, [
    /moy\s*gen/,
    /^moyenne(\s*generale)?$/,
    /^moy(\s*\/?\s*20)?$/,
  ]);
  const idxAbsences = findColumnIndex(headers, [/1\s*\/\s*2\s*j.*abs/, /demi.*abs/, /^abs(ences?)?$/]);
  const idxTardies = findColumnIndex(headers, [/retard/]);
  const idxPunishments = findColumnIndex(headers, [/punition/]);
  const idxSanctions = findColumnIndex(headers, [/sanction/]);

  if (idxFullName === -1 && idxLastName === -1) {
    throw new Error('Colonne Élèves / Nom introuvable dans le fichier Notes & vie scolaire.');
  }

  const hasGradeCol = idxAvgGrade !== -1;
  const hasVieScolaire =
    idxAbsences !== -1 || idxTardies !== -1 || idxPunishments !== -1 || idxSanctions !== -1;

  if (!hasGradeCol && !hasVieScolaire) {
    throw new Error(
      "Aucune colonne de notes (Moy. gén.) ni de vie scolaire (Abs., Retards, Punitions, Sanctions) n'a été détectée."
    );
  }

  const records: ResultsRecord[] = [];
  const seenKeys = new Set<string>();
  let gradedSum = 0;
  let gradedCount = 0;
  let totalSanctions = 0;
  let totalPunishments = 0;

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const r = matrix[i];
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');
    const className = cell(idxClass);
    let fullName = cell(idxFullName);
    let lastName = cell(idxLastName);
    let firstName = cell(idxFirstName);

    if (!fullName && (lastName || firstName)) {
      fullName = `${lastName} ${firstName}`.trim();
    } else if (fullName && (!lastName || !firstName)) {
      const split = splitPronoteFullName(fullName);
      lastName = lastName || split.lastName;
      firstName = firstName || split.firstName;
    }

    if (!fullName || isPronoteSummaryRow(fullName, className)) continue;

    const dedupKey = normalizeText(fullName);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const avg = hasGradeCol ? parseFrenchGrade(cell(idxAvgGrade)) : null;
    if (avg !== null) {
      gradedSum += avg;
      gradedCount++;
    }
    const absencesHalfDays = idxAbsences !== -1 ? parseFrenchCounter(cell(idxAbsences)) : 0;
    const tardiesCount = idxTardies !== -1 ? parseFrenchCounter(cell(idxTardies)) : 0;
    const punishmentsCount = idxPunishments !== -1 ? parseFrenchCounter(cell(idxPunishments)) : 0;
    const sanctionsCount = idxSanctions !== -1 ? parseFrenchCounter(cell(idxSanctions)) : 0;
    totalSanctions += sanctionsCount;
    totalPunishments += punishmentsCount;

    records.push({
      fullName,
      lastName: lastName || fullName,
      firstName,
      className,
      birthDate: cell(idxBirth),
      averageGrade: avg,
      hasGradeCol,
      absencesHalfDays,
      tardiesCount,
      punishmentsCount,
      sanctionsCount,
      hasVieScolaire,
    });
  }

  const avgText =
    gradedCount > 0 ? `moy. ${(gradedSum / gradedCount).toFixed(2).replace('.', ',')}/20` : 'sans notes';
  const vieText = hasVieScolaire ? ` · ${totalSanctions} sanc. · ${totalPunishments} pun.` : '';

  return {
    kind: 'results',
    fileName,
    records,
    rowCount: records.length,
    highlights: `${records.length} élèves · ${avgText}${vieText}`,
    warnings: [],
  };
}

/**
 * Parse File 2: Options, LV2 & dispositifs (Pronote Options/Groupes PDF or Excel/CSV).
 */
export function parseOptionsSourceMatrix(
  matrix: string[][],
  fileName: string
): ParsedSourceSummary<OptionsRecord> {
  if (matrix.length < 2) {
    throw new Error('Le fichier Options & LV2 semble vide.');
  }
  const headerIdx = detectHeaderRowIndex(matrix);
  const headers = matrix[headerIdx].map((h) => String(h ?? '').trim());

  const idxFullName = findColumnIndex(headers, [/^nom\s+prenom$/, /^eleves?$/, /^nom\s*complet$/]);
  const idxLastName = findColumnIndex(headers, [/^nom$/, /^nom\s*de\s*famille$/]);
  const idxFirstName = findColumnIndex(headers, [/^prenom$/]);
  const idxClass = findColumnIndex(headers, [
    /^classes?$/,
    /^classe\s+de\s+rattachement$/,
    /^div(ision)?\s*actuelle$/,
  ]);
  const idxBirth = findColumnIndex(headers, [/^ne\s*\(?e\)?\s*le$/, /naissance/]);
  const idxGender = findColumnIndex(headers, [/^sexe$/, /^genre$/]);
  const idxGroups = findColumnIndex(headers, [/^groupes?$/]);
  const idxProject = findColumnIndex(headers, [/projet\s+d\s*accompagnement/, /accompagnement/]);
  const idxSortie = findColumnIndex(headers, [/^sortie$/, /date\s*de\s*sortie/]);
  const idxLV2 = findColumnIndex(headers, [/^lv\s*2$/]);
  const idxCHAM = findColumnIndex(headers, [/cham/]);
  const idxSciences = findColumnIndex(headers, [/sciences?/]);
  const idxLCA = findColumnIndex(headers, [/\blca\b/, /latin/]);
  const idxLCE = findColumnIndex(headers, [/\blce\b/, /euro/]);
  const idxSupport = findColumnIndex(headers, [/ulis/, /aesh/]);

  // Collect all Option 1..4 (or Options) columns
  const optionColIndices: number[] = [];
  headers.forEach((h, idx) => {
    const norm = normalizeText(h);
    if (/^options?(\s+\d+)?$/.test(norm)) {
      optionColIndices.push(idx);
    }
  });

  if (idxFullName === -1 && idxLastName === -1) {
    throw new Error('Colonne Élève / Nom introuvable dans le fichier Options & LV2.');
  }

  const byStudentKey = new Map<string, OptionsRecord>();
  let departedDuplicates = 0;

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const r = matrix[i];
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');

    let fullName = cell(idxFullName);
    let lastName = cell(idxLastName);
    let firstName = cell(idxFirstName);
    const rawClass = cell(idxClass);

    if (!fullName && (lastName || firstName)) {
      fullName = `${lastName} ${firstName}`.trim();
    } else if (fullName && (!lastName || !firstName)) {
      const split = splitPronoteFullName(fullName);
      lastName = lastName || split.lastName;
      firstName = firstName || split.firstName;
    }

    if (!fullName || isPronoteSummaryRow(fullName, rawClass)) continue;

    const groupsRaw = cell(idxGroups);
    const projectRaw = cell(idxProject);
    const sortieDate = cell(idxSortie);
    const hasSortieDate = sortieDate.length > 0 && sortieDate !== '-';
    const optionCells = optionColIndices.map((idx) => cell(idx)).filter(Boolean);

    const parsed = parsePronoteGroupsAndOptions(groupsRaw, optionCells, projectRaw, {
      lv2Cell: cell(idxLV2),
      chamCell: cell(idxCHAM),
      sciCell: cell(idxSciences),
      lcaCell: cell(idxLCA),
      lceCell: cell(idxLCE),
      supportCell: cell(idxSupport),
    });

    const record: OptionsRecord = {
      fullName,
      lastName: lastName || fullName,
      firstName,
      className: rawClass || parsed.classFromGroups,
      birthDate: cell(idxBirth),
      ...(idxGender !== -1 && cell(idxGender) ? { gender: normalizeGender(cell(idxGender)) } : {}),
      lv2: parsed.lv2,
      cham: parsed.cham,
      options: parsed.options,
      isULIS: parsed.isULIS,
      isAESH: parsed.isAESH,
      supportNotes: parsed.supportNotes,
      hasSortieDate,
      sortieDate,
    };

    const key = normalizeText(fullName);
    const existing = byStudentKey.get(key);
    if (!existing) {
      byStudentKey.set(key, record);
    } else if (existing.hasSortieDate && !record.hasSortieDate) {
      // Replace departed class row (e.g. GANI Yanis departed 4D -> active 4B)
      byStudentKey.set(key, record);
      departedDuplicates++;
    } else if (!existing.hasSortieDate && record.hasSortieDate) {
      departedDuplicates++;
    } else {
      // Merge options if same active student appeared twice
      const mergedOptions = Array.from(new Set([...existing.options, ...record.options]));
      byStudentKey.set(key, {
        ...existing,
        cham: existing.cham || record.cham,
        options: mergedOptions,
        isULIS: existing.isULIS || record.isULIS,
        isAESH: existing.isAESH || record.isAESH,
      });
    }
  }

  const records = Array.from(byStudentKey.values());
  const ald2Count = records.filter((r) => r.lv2 === 'Ald2').length;
  const chamCount = records.filter((r) => r.cham).length;
  const ulisCount = records.filter((r) => r.isULIS).length;
  const warnings: string[] = [];
  if (departedDuplicates > 0) {
    warnings.push(
      `${departedDuplicates} changement${departedDuplicates > 1 ? 's' : ''} de classe dédoublonné${departedDuplicates > 1 ? 's' : ''} (fiche active conservée).`
    );
  }

  return {
    kind: 'options',
    fileName,
    records,
    rowCount: records.length,
    highlights: `${records.length} élèves · ${ald2Count} Ald2 · ${chamCount} CHAM · ${ulisCount} ULIS`,
    warnings,
  };
}

/**
 * Parse File 3: Affinités, séparations & compléments (TEST_CONSTI PDF / Excel / CSV / Google Forms).
 */
export function parseAffinitiesSourceMatrix(
  matrix: string[][],
  fileName: string
): ParsedSourceSummary<AffinitiesRecord> {
  if (matrix.length < 2) {
    throw new Error('Le fichier Affinités & séparations semble vide.');
  }
  const headerIdx = detectHeaderRowIndex(matrix);
  const headers = matrix[headerIdx].map((h) => String(h ?? '').trim());

  const idxClass = findColumnIndex(headers, [/^classes?$/, /^div(ision)?\s*actuelle$/]);
  const idxFullName = findColumnIndex(headers, [/^nom\s+prenom$/, /^eleves?$/, /^nom\s*complet$/]);
  const idxLastName = findColumnIndex(headers, [/^nom$/, /^nom\s*de\s*famille$/]);
  const idxFirstName = findColumnIndex(headers, [/^prenom$/]);
  const idxGender = findColumnIndex(headers, [/^sexe$/, /^genre$/]);
  const idxCompt = findColumnIndex(headers, [/^compt/, /rouge/, /comportement/]);
  const idxLevel = findColumnIndex(headers, [/^niveau$/, /^moyenne$/]);
  const idxLV2 = findColumnIndex(headers, [/^lv\s*2$/]);
  const idxCHAM = findColumnIndex(headers, [/cham/]);
  const idxSciences = findColumnIndex(headers, [/sciences?/]);
  const idxLCA = findColumnIndex(headers, [/\blca\b/, /latin/]);
  const idxLCE = findColumnIndex(headers, [/\blce\b/, /euro/]);
  const idxSupport = findColumnIndex(headers, [/ulis/, /aesh/]);
  const idxPrevClass = findColumnIndex(headers, [/^div\b/, /ancienne/, /precedente/]);
  const idxWishes = findColumnIndex(headers, [
    /^meme\s+classe\s+que$/,
    /affinite/,
    /voeu/,
    /souhait/,
    /avec\s+qui/,
    /camarades?\s+souhaite/,
  ]);
  const idxSeparations = findColumnIndex(headers, [
    /^pas\s+meme\s+classe\s+que$/,
    /a\s+separer/,
    /separation/,
    /ne\s+pas\s+mettre/,
    /eviter/,
  ]);
  const idxRemarks = findColumnIndex(headers, [/remarque/, /commentaire/, /observation/]);

  if (idxFullName === -1 && idxLastName === -1) {
    throw new Error('Colonne NOM Prénom / Élève introuvable dans le fichier Affinités.');
  }

  const records: AffinitiesRecord[] = [];
  const seenKeys = new Set<string>();

  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const r = matrix[i];
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');
    const className = cell(idxClass);
    let fullName = cell(idxFullName);
    let lastName = cell(idxLastName);
    let firstName = cell(idxFirstName);

    if (!fullName && (lastName || firstName)) {
      fullName = `${lastName} ${firstName}`.trim();
    } else if (fullName && (!lastName || !firstName)) {
      const split = splitPronoteFullName(fullName);
      lastName = lastName || split.lastName;
      firstName = firstName || split.firstName;
    }

    if (!fullName || isPronoteSummaryRow(fullName, className)) continue;

    const dedupKey = normalizeText(fullName);
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const remarks = cell(idxRemarks);
    const wishesRaw = splitNameList(cell(idxWishes));
    const sepRaw = splitNameList(cell(idxSeparations));
    const remarkSeps = extractRemarkSeparations(remarks);
    const allSeps = Array.from(new Set([...sepRaw, ...remarkSeps]));

    const fallbackOptions: SchoolOption[] = [];
    if (isTruthyOptionCell(cell(idxSciences))) fallbackOptions.push('Sciences');
    if (isTruthyOptionCell(cell(idxLCA))) fallbackOptions.push('LCA');
    if (isTruthyOptionCell(cell(idxLCE))) fallbackOptions.push('LCE');

    const hasOptionsCols = idxSciences !== -1 || idxLCA !== -1 || idxLCE !== -1;

    records.push({
      fullName,
      lastName: lastName || fullName,
      firstName,
      className,
      ...(idxGender !== -1 && cell(idxGender) ? { gender: normalizeGender(cell(idxGender)) } : {}),
      ...(idxCompt !== -1 && cell(idxCompt)
        ? { isRougeManual: normalizeBoolean(cell(idxCompt)) }
        : {}),
      ...(idxLevel !== -1 && cell(idxLevel) ? { levelRaw: cell(idxLevel) } : {}),
      ...(idxLV2 !== -1 && cell(idxLV2) ? { lv2: normalizeLV2(cell(idxLV2)) } : {}),
      ...(idxCHAM !== -1 ? { cham: isTruthyOptionCell(cell(idxCHAM)) } : {}),
      ...(hasOptionsCols ? { options: fallbackOptions } : {}),
      support: cell(idxSupport),
      previousClass: cell(idxPrevClass),
      wishesRaw,
      separationsRaw: allSeps,
      remarks,
    });
  }

  const withWishes = records.filter((r) => r.wishesRaw.length > 0).length;
  const withSeps = records.filter((r) => r.separationsRaw.length > 0).length;
  const withGender = records.filter((r) => r.gender !== undefined).length;

  return {
    kind: 'affinities',
    fileName,
    records,
    rowCount: records.length,
    highlights: `${records.length} élèves · ${withWishes} avec vœux · ${withSeps} avec séparations${
      withGender > 0 ? ' · F/G inclus' : ''
    }`,
    warnings: [],
  };
}

interface IndexedStudent {
  key: string;
  tokenKey: string;
  birthDate: string;
  lastNameNorm: string;
  student: Student;
}

function findMatchingRosterIndex(
  candidate: { fullName: string; lastName: string; birthDate?: string },
  roster: IndexedStudent[]
): number {
  const norm = normalizeText(candidate.fullName);
  if (!norm) return -1;

  // 1. Exact normalized fullName match
  const exactIdx = roster.findIndex((r) => r.key === norm);
  if (exactIdx !== -1) return exactIdx;

  // 2. Token-set match (handles "Prénom NOM" vs "NOM Prénom" or hyphen spacing)
  const tokKey = normalizedTokenSetKey(candidate.fullName);
  const tokMatches = roster
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => r.tokenKey === tokKey);
  if (tokMatches.length === 1) return tokMatches[0].idx;

  // 3. Birthdate + surname token overlap (high confidence across Pronote exports)
  const birth = (candidate.birthDate ?? '').trim();
  const candLastNorm = normalizeText(candidate.lastName);
  if (birth && candLastNorm) {
    const birthMatches = roster
      .map((r, idx) => ({ r, idx }))
      .filter(
        ({ r }) =>
          r.birthDate === birth &&
          (r.lastNameNorm.includes(candLastNorm) ||
            candLastNorm.includes(r.lastNameNorm) ||
            levenshtein(r.lastNameNorm, candLastNorm) <= 2)
      );
    if (birthMatches.length === 1) return birthMatches[0].idx;
  }

  // 4. Close Levenshtein match (<= 2 edits) on normalized full name, only when unambiguous
  let bestIdx = -1;
  let bestDist = 3;
  let tied = false;
  for (let i = 0; i < roster.length; i++) {
    const d = levenshtein(norm, roster[i].key);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
      tied = false;
    } else if (d === bestDist) {
      tied = true;
    }
  }
  if (!tied && bestIdx !== -1 && bestDist <= 2) {
    return bestIdx;
  }

  // 5. Truncated surname prefix match (e.g. "ISVILLIERS BUISSERETH Marvens" vs "BOISVILLIERS BUISSERETH Marvens")
  const candTokens = norm.split(' ').filter((t) => t.length >= 3);
  if (candTokens.length >= 2) {
    const suffixMatches = roster
      .map((r, idx) => ({ r, idx }))
      .filter(({ r }) => {
        const rTokens = r.key.split(' ').filter((t) => t.length >= 3);
        if (rTokens.length < 2) return false;
        // First name (last token) matches AND another token matches or ends with candidate's truncated surname
        const sameFirst = rTokens[rTokens.length - 1] === candTokens[candTokens.length - 1];
        if (!sameFirst) return false;
        return rTokens[0].endsWith(candTokens[0]) || candTokens[0].endsWith(rTokens[0]);
      });
    if (suffixMatches.length === 1) return suffixMatches[0].idx;
  }

  return -1;
}

function mergeSupportStrings(a: string, b: string): string {
  const combined = `${a} ${b}`.toUpperCase();
  const parts: string[] = [];
  if (combined.includes('ULIS')) parts.push('ULIS');
  if (combined.includes('AESH')) parts.push('AESH');
  return parts.join(' ');
}

/**
 * Reconcile 1, 2, or 3 uploaded sources (Notes & vie scolaire, Options & LV2, Affinités & séparations)
 * into a single unified Student[] database with full concordance diagnostics.
 */
export function buildUnifiedStudentsFromSources(params: {
  results?: ParsedSourceSummary<ResultsRecord> | null;
  options?: ParsedSourceSummary<OptionsRecord> | null;
  affinities?: ParsedSourceSummary<AffinitiesRecord> | null;
  rougeCriteria?: RougeCriteria;
  includeActiveOptionArrivals?: boolean;
  includeExtraStudents?: boolean;
}): MultiFileBuildResult {
  const {
    results = null,
    options = null,
    affinities = null,
    rougeCriteria = DEFAULT_ROUGE_CRITERIA,
    includeActiveOptionArrivals = true,
    includeExtraStudents = false,
  } = params;

  if (!results && !options && !affinities) {
    throw new Error('Ajoutez au moins un fichier pour construire la base élèves.');
  }

  const anchorSource: ImportSourceKind = results
    ? 'results'
    : options
      ? 'options'
      : 'affinities';

  const roster: IndexedStudent[] = [];
  let departedSkippedCount = 0;
  let extraIncludedCount = 0;

  const pushNewStudent = (stu: Student, birthDate = '') => {
    roster.push({
      key: normalizeText(stu.fullName),
      tokenKey: normalizedTokenSetKey(stu.fullName),
      birthDate: birthDate.trim(),
      lastNameNorm: normalizeText(stu.lastName),
      student: stu,
    });
  };

  // Step 1: Seed master roster from anchor source
  if (anchorSource === 'results' && results) {
    results.records.forEach((rec, i) => {
      const isRouge = rec.hasVieScolaire
        ? isStudentRougeByCriteria(
            {
              sanctionsCount: rec.sanctionsCount,
              punishmentsCount: rec.punishmentsCount,
              tardiesCount: rec.tardiesCount,
              absencesHalfDays: rec.absencesHalfDays,
            },
            rougeCriteria
          )
        : false;
      pushNewStudent(
        {
          id: `stu-${i + 1}-${normalizeText(rec.fullName).replace(/\s+/g, '-').slice(0, 20)}`,
          assignedClass: rec.className,
          initialClass: rec.className,
          lastName: rec.lastName,
          firstName: rec.firstName,
          fullName: rec.fullName,
          gender: 'M',
          isRouge,
          level: levelFromAverageGrade(rec.averageGrade),
          lv2: 'Esp2',
          cham: false,
          options: [],
          support: '',
          previousClass: '',
          wishesRaw: [],
          wishIds: [],
          separationsRaw: [],
          separateFromIds: [],
          remarks: '',
          ...(rec.hasGradeCol ? { averageGrade: rec.averageGrade } : {}),
          ...(rec.hasVieScolaire
            ? {
                absencesHalfDays: rec.absencesHalfDays,
                tardiesCount: rec.tardiesCount,
                punishmentsCount: rec.punishmentsCount,
                sanctionsCount: rec.sanctionsCount,
              }
            : {}),
        },
        rec.birthDate
      );
    });
  } else if (anchorSource === 'options' && options) {
    options.records.forEach((rec, i) => {
      if (rec.hasSortieDate) {
        departedSkippedCount++;
        return;
      }
      pushNewStudent(
        {
          id: `stu-${i + 1}-${normalizeText(rec.fullName).replace(/\s+/g, '-').slice(0, 20)}`,
          assignedClass: rec.className,
          initialClass: rec.className,
          lastName: rec.lastName,
          firstName: rec.firstName,
          fullName: rec.fullName,
          gender: rec.gender ?? 'M',
          isRouge: false,
          level: '=',
          lv2: rec.lv2,
          cham: rec.cham,
          options: [...rec.options],
          support: rec.supportNotes,
          previousClass: '',
          wishesRaw: [],
          wishIds: [],
          separationsRaw: [],
          separateFromIds: [],
          remarks: '',
        },
        rec.birthDate
      );
    });
  } else if (anchorSource === 'affinities' && affinities) {
    affinities.records.forEach((rec, i) => {
      pushNewStudent({
        id: `stu-${i + 1}-${normalizeText(rec.fullName).replace(/\s+/g, '-').slice(0, 20)}`,
        assignedClass: rec.className,
        initialClass: rec.className,
        lastName: rec.lastName,
        firstName: rec.firstName,
        fullName: rec.fullName,
        gender: rec.gender ?? 'M',
        isRouge: Boolean(rec.isRougeManual),
        level: rec.levelRaw ? normalizeLevel(rec.levelRaw) : '=',
        lv2: rec.lv2 ?? 'Esp2',
        cham: Boolean(rec.cham),
        options: rec.options ? [...rec.options] : [],
        support: rec.support,
        previousClass: rec.previousClass,
        wishesRaw: [...rec.wishesRaw],
        wishIds: [],
        separationsRaw: [...rec.separationsRaw],
        separateFromIds: [],
        remarks: rec.remarks,
      });
    });
  }

  let resultsMatched = anchorSource === 'results' && results ? results.records.length : 0;
  let optionsMatched =
    anchorSource === 'options' && options ? roster.length : 0;
  let affinitiesMatched =
    anchorSource === 'affinities' && affinities ? affinities.records.length : 0;

  const unmatchedInResults: string[] = [];
  const unmatchedInOptions: string[] = [];
  const unmatchedInAffinities: string[] = [];
  const activeOptionsAddedNames: string[] = [];
  const matchedOptionIndices = new Set<number>();

  if (anchorSource === 'options') {
    for (let i = 0; i < roster.length; i++) matchedOptionIndices.add(i);
  }

  // Step 2: Merge Options source into roster (when not anchor)
  if (options && anchorSource !== 'options') {
    for (const rec of options.records) {
      const idx = findMatchingRosterIndex(rec, roster);
      if (idx !== -1) {
        const s = roster[idx].student;
        s.lv2 = rec.lv2;
        s.cham = rec.cham;
        s.options = [...rec.options];
        if (rec.gender) s.gender = rec.gender;
        if (rec.className && !s.assignedClass) {
          s.assignedClass = rec.className;
          s.initialClass = rec.className;
        }
        s.support = mergeSupportStrings(s.support, rec.supportNotes);
        matchedOptionIndices.add(idx);
        optionsMatched++;
      } else if (rec.hasSortieDate) {
        departedSkippedCount++;
      } else if (includeActiveOptionArrivals || includeExtraStudents) {
        const newIdx = roster.length;
        pushNewStudent(
          {
            id: `stu-opt-${roster.length + 1}-${normalizeText(rec.fullName).replace(/\s+/g, '-').slice(0, 20)}`,
            assignedClass: rec.className,
            initialClass: rec.className,
            lastName: rec.lastName,
            firstName: rec.firstName,
            fullName: rec.fullName,
            gender: rec.gender ?? 'M',
            isRouge: false,
            level: '=',
            lv2: rec.lv2,
            cham: rec.cham,
            options: [...rec.options],
            support: rec.supportNotes,
            previousClass: '',
            wishesRaw: [],
            wishIds: [],
            separationsRaw: [],
            separateFromIds: [],
            remarks: '',
          },
          rec.birthDate
        );
        matchedOptionIndices.add(newIdx);
        optionsMatched++;
        activeOptionsAddedNames.push(rec.fullName);
        if (!includeActiveOptionArrivals) {
          extraIncludedCount++;
        }
      } else {
        unmatchedInOptions.push(rec.fullName);
      }
    }
  }

  // Step 3: Merge Affinities source into roster (when not anchor)
  if (affinities && anchorSource !== 'affinities') {
    for (const rec of affinities.records) {
      const idx = findMatchingRosterIndex(rec, roster);
      if (idx !== -1) {
        const s = roster[idx].student;
        if (rec.gender) s.gender = rec.gender;
        if (rec.wishesRaw.length > 0) s.wishesRaw = [...rec.wishesRaw];
        if (rec.separationsRaw.length > 0) s.separationsRaw = [...rec.separationsRaw];
        if (rec.remarks) s.remarks = rec.remarks;
        if (rec.previousClass) s.previousClass = rec.previousClass;
        if (rec.support) {
          s.support = mergeSupportStrings(s.support, rec.support);
        }
        // Only pull LV2 / CHAM / options from Affinities if Options file was not provided or did not match this student
        if (!matchedOptionIndices.has(idx)) {
          if (rec.lv2) s.lv2 = rec.lv2;
          if (rec.cham !== undefined) s.cham = rec.cham;
          if (rec.options && rec.options.length > 0) s.options = [...rec.options];
        }
        if (rec.isRougeManual) {
          if (!results || rougeCriteria.keepManualRouge) {
            s.isRouge = true;
          }
        }
        affinitiesMatched++;
      } else if (includeExtraStudents) {
        pushNewStudent({
          id: `stu-aff-${roster.length + 1}-${normalizeText(rec.fullName).replace(/\s+/g, '-').slice(0, 20)}`,
          assignedClass: rec.className,
          initialClass: rec.className,
          lastName: rec.lastName,
          firstName: rec.firstName,
          fullName: rec.fullName,
          gender: rec.gender ?? 'M',
          isRouge: Boolean(rec.isRougeManual),
          level: rec.levelRaw ? normalizeLevel(rec.levelRaw) : '=',
          lv2: rec.lv2 ?? 'Esp2',
          cham: Boolean(rec.cham),
          options: rec.options ? [...rec.options] : [],
          support: rec.support,
          previousClass: rec.previousClass,
          wishesRaw: [...rec.wishesRaw],
          wishIds: [],
          separationsRaw: [...rec.separationsRaw],
          separateFromIds: [],
          remarks: rec.remarks,
        });
        affinitiesMatched++;
        extraIncludedCount++;
      } else {
        unmatchedInAffinities.push(rec.fullName);
      }
    }
  }

  const resolvedStudents = resolveAllStudentLinks(roster.map((r) => r.student));

  const gradedCount = resolvedStudents.filter(
    (s) => s.averageGrade !== undefined && s.averageGrade !== null
  ).length;
  const autoRougeCount = resolvedStudents.filter((s) => s.isRouge).length;
  const wishesStudentsCount = resolvedStudents.filter((s) => s.wishesRaw.length > 0).length;
  const separationsStudentsCount = resolvedStudents.filter(
    (s) => s.separationsRaw.length > 0
  ).length;

  return {
    students: resolvedStudents,
    report: {
      anchorSource,
      totalUnified: resolvedStudents.length,
      resultsMatched,
      resultsTotal: results?.records.length ?? 0,
      optionsMatched,
      optionsTotal: options?.records.length ?? 0,
      affinitiesMatched,
      affinitiesTotal: affinities?.records.length ?? 0,
      gradedCount,
      autoRougeCount,
      wishesStudentsCount,
      separationsStudentsCount,
      unmatchedInResults,
      unmatchedInOptions,
      unmatchedInAffinities,
      activeOptionsAddedNames,
      departedSkippedCount,
      extraIncludedCount,
    },
  };
}
