import * as XLSX from 'xlsx';
import type {
  AcademicLevel,
  Gender,
  LV2Option,
  RougeCriteria,
  SchoolOption,
  Student,
} from '../types/school';
import { DEFAULT_ROUGE_CRITERIA, isStudentRougeByCriteria } from './classEngine';

/**
 * Strip accents, lowercase, and normalize punctuation for French name matching.
 */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-'’_.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalize CSV cell artifacts like `"""="""`, `"""+"""`, `"""-"""`.
 */
export function normalizeLevel(raw: unknown): AcademicLevel {
  const cleaned = String(raw ?? '')
    .replace(/"/g, '')
    .trim();
  if (cleaned === '+' || cleaned.includes('+')) return '+';
  if (cleaned === '-' || cleaned.includes('-')) return '-';
  return '=';
}

/**
 * Derive coarse academic level (+ / = / -) from a /20 general average when no explicit +/=/- column is provided.
 */
export function levelFromAverageGrade(grade: number | null | undefined): AcademicLevel {
  if (grade === null || grade === undefined || !Number.isFinite(grade)) return '=';
  if (grade >= 14) return '+';
  if (grade < 10) return '-';
  return '=';
}

/**
 * Parse French decimal grade strings from Pronote (e.g. "12,72", "18.5", "Abs", "-").
 * Returns null for Abs / "-" / blank, or a clamped number on [0, 20].
 */
export function parseFrenchGrade(raw: unknown): number | null {
  const cleaned = String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/"/g, '')
    .trim();
  if (!cleaned || cleaned === '-' || /^abs\b/i.test(cleaned) || /^n\.?n\.?$/i.test(cleaned)) {
    return null;
  }
  const normalized = cleaned.replace(',', '.').replace(/\/20$/i, '').trim();
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0 || num > 20) return null;
  return Math.round(num * 100) / 100;
}

/**
 * Parse non-negative integer counters from Pronote vie scolaire exports (e.g. "14", "1 234", "-", "").
 */
export function parseFrenchCounter(raw: unknown): number {
  const cleaned = String(raw ?? '')
    .replace(/[\u00a0\s]/g, '')
    .replace(/"/g, '')
    .trim();
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned.replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num);
}

/**
 * Split a Pronote combined student name ("MOREAU LAURENT Maëlle", "MARTIN - DUPONT Lucas")
 * into UPPERCASE lastName and MixedCase firstName.
 */
export function splitPronoteFullName(fullName: string): { lastName: string; firstName: string } {
  const trimmed = fullName.replace(/\s+/g, ' ').trim();
  if (!trimmed) return { lastName: '', firstName: '' };
  const tokens = trimmed.split(' ');
  if (tokens.length === 1) return { lastName: tokens[0], firstName: '' };

  const lastParts: string[] = [];
  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    const lettersOnly = tok.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '');
    const isAllCaps = lettersOnly.length > 0 && lettersOnly === lettersOnly.toUpperCase();
    const isHyphenJoiner = tok === '-' && lastParts.length > 0;
    if (isAllCaps || isHyphenJoiner) {
      lastParts.push(tok);
      idx++;
    } else {
      break;
    }
  }

  if (lastParts.length > 0 && idx < tokens.length) {
    return {
      lastName: lastParts.join(' '),
      firstName: tokens.slice(idx).join(' '),
    };
  }
  return {
    lastName: tokens[0],
    firstName: tokens.slice(1).join(' '),
  };
}

export function normalizeGender(raw: unknown): Gender {
  const cleaned = normalizeText(String(raw ?? ''));
  return cleaned.startsWith('f') ? 'F' : 'M';
}

export function normalizeBoolean(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const cleaned = normalizeText(String(raw ?? ''));
  return (
    cleaned === 'true' ||
    cleaned === 'vrai' ||
    cleaned === 'oui' ||
    cleaned === '1' ||
    cleaned === 'x' ||
    cleaned === 'r' ||
    cleaned.includes('rouge')
  );
}

export function normalizeLV2(raw: unknown): LV2Option {
  const cleaned = String(raw ?? '').trim();
  const norm = normalizeText(cleaned);
  if (!norm) return 'Esp2';
  if (norm.includes('ald') || norm.includes('all')) return 'Ald2';
  if (norm.includes('esp')) return 'Esp2';
  if (norm.includes('ital') || norm === 'it2' || norm === 'it') return 'It2';
  return cleaned;
}

export function splitNameList(raw: unknown): string[] {
  const str = String(raw ?? '').trim();
  if (!str) return [];
  return str
    .split(/[,;/\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Extract explicit separation tokens from remarks like "PAS AVEC ANIS !".
 */
export function extractRemarkSeparations(remarks: string): string[] {
  if (!remarks) return [];
  const results: string[] = [];
  const regex = /pas\s+avec\s+([^!.;,\n]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(remarks)) !== null) {
    const rawTarget = match[1].trim();
    if (rawTarget) {
      results.push(rawTarget);
    }
  }
  return results;
}

/**
 * RFC-4180 aware CSV parser (handles quoted commas, escaped quotes, CRLF/LF, and semicolon delimiter auto-detection).
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/)[0] ?? '';
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (next === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  const normHeaders = headers.map((h) => normalizeText(h));
  for (const pat of patterns) {
    const idx = normHeaders.findIndex((h) => pat.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Levenshtein edit distance for resilient French first-name typo matching (e.g. "Zuyad" -> "Ziyad", "Mertin", "Naicha").
 */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[b.length];
}

/**
 * Resolve a raw human-typed name token (e.g., "Yasin P", "Melina H", "Bolu", "Maena", "Anis")
 * against the full student roster.
 */
export function resolveNameToStudentId(
  rawToken: string,
  students: Student[],
  selfId?: string
): string | null {
  const query = normalizeText(rawToken);
  if (!query || query.length < 2) return null;

  const queryParts = query.split(' ').filter(Boolean);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const s of students) {
    if (s.id === selfId) continue;

    const fullNorm = normalizeText(s.fullName);
    const revFullNorm = normalizeText(`${s.firstName} ${s.lastName}`);
    const firstNorm = normalizeText(s.firstName);
    const lastNorm = normalizeText(s.lastName);
    const firstParts = firstNorm.split(' ').filter(Boolean);
    const lastParts = lastNorm.split(' ').filter(Boolean);

    let score = 0;

    // 1. Exact full name match
    if (query === fullNorm || query === revFullNorm) {
      score = 100;
    }
    // 2. Exact first name or last name match
    else if (query === firstNorm) {
      score = 88;
    } else if (query === lastNorm) {
      score = 84;
    }
    // 3. Multi-word query like "Yasin P", "Melina H", "Junior M", "Yanis G", "Franck Junior", "Mattheo RODMOND"
    else if (queryParts.length >= 2) {
      const [p1, p2] = queryParts;
      const firstMatchesP1 =
        firstNorm === p1 ||
        firstParts.includes(p1) ||
        (p1.length >= 4 && firstNorm.startsWith(p1)) ||
        (p1.length >= 4 && levenshtein(p1, firstParts[0] ?? '') <= 1);
      const lastMatchesP2 =
        lastNorm === p2 ||
        lastParts.includes(p2) ||
        lastNorm.startsWith(p2) ||
        lastParts.some((lp) => lp.startsWith(p2));

      const lastMatchesP1 =
        lastNorm === p1 || lastParts.includes(p1) || (p1.length >= 4 && lastNorm.startsWith(p1));
      const firstMatchesP2 =
        firstNorm === p2 || firstParts.includes(p2) || firstNorm.startsWith(p2);

      if (firstMatchesP1 && lastMatchesP2) {
        score = 95;
      } else if (lastMatchesP1 && firstMatchesP2) {
        score = 94;
      } else if (firstNorm.includes(query) || lastNorm.includes(query)) {
        score = 85;
      }
    }
    // 4. Single token partial / prefix / fuzzy match (e.g., "Bolu" -> "Boluwatife", "Fytah" -> "Fytahiana", "Zuyad" -> "Ziyad")
    else {
      if (firstParts.includes(query)) {
        score = 82;
      } else if (lastParts.includes(query)) {
        score = 78;
      } else if (query.length >= 4 && firstParts.some((fp) => fp.startsWith(query))) {
        score = 75;
      } else if (query.length >= 4 && lastParts.some((lp) => lp.startsWith(query))) {
        score = 70;
      } else if (query.length >= 4) {
        const distFirst = Math.min(
          levenshtein(query, firstNorm),
          ...firstParts.map((fp) => levenshtein(query, fp))
        );
        const maxAllowed = query.length >= 6 ? 2 : 1;
        if (distFirst <= maxAllowed) {
          score = 68 - distFirst * 6;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = s.id;
    }
  }

  return bestScore >= 60 ? bestId : null;
}

/**
 * Re-resolve all wishIds and separateFromIds across the roster (called after import or student edit).
 */
export function resolveAllStudentLinks(students: Student[]): Student[] {
  return students.map((student) => {
    const wishSet = new Set<string>();
    for (const token of student.wishesRaw) {
      const id = resolveNameToStudentId(token, students, student.id);
      if (id) wishSet.add(id);
    }

    const sepSet = new Set<string>();
    const allSepTokens = [
      ...student.separationsRaw,
      ...extractRemarkSeparations(student.remarks),
    ];
    for (const token of allSepTokens) {
      const id = resolveNameToStudentId(token, students, student.id);
      if (id) sepSet.add(id);
    }

    return {
      ...student,
      wishIds: Array.from(wishSet),
      separateFromIds: Array.from(sepSet),
    };
  });
}

/**
 * Detect the actual header row among the first 8 rows (handles Excel title banners above column headers).
 */
export function detectHeaderRowIndex(rows: string[][]): number {
  const knownHeaderPatterns = [
    /^nom(\s+prenom|\s*complet)?$/,
    /^prenom$/,
    /^eleves?$/,
    /^sexe$/,
    /^genre$/,
    /^lv2/,
    /^langue/,
    /^option/,
    /^classes?$/,
    /cham/,
    /sciences/,
    /ulis|aesh/,
    /moy.*gen|moyenne/,
    /punition/,
    /sanction/,
    /retard/,
    /abs/,
  ];

  let bestIdx = 0;
  let bestMatches = -1;
  const limit = Math.min(rows.length, 8);
  for (let i = 0; i < limit; i++) {
    const normCells = rows[i].map((c) => normalizeText(String(c ?? '')));
    let matches = 0;
    for (const pat of knownHeaderPatterns) {
      if (normCells.some((c) => pat.test(c))) matches++;
    }
    if (matches > bestMatches) {
      bestMatches = matches;
      bestIdx = i;
    }
  }
  return bestMatches >= 2 ? bestIdx : 0;
}

export function isPronoteSummaryRow(fullName: string, classCell: string): boolean {
  const normName = normalizeText(fullName);
  const normClass = normalizeText(classCell);
  if (/^\d+\s+eleves?$/.test(normName)) return true;
  if (/^\d+\s+classes?$/.test(normClass)) return true;
  if (/^(total|moyenne|synthese)\b/.test(normName) || /^(total|moyenne)\b/.test(normClass)) {
    return true;
  }
  return false;
}

export function extractClassFromGroups(groupsRaw: string): string {
  // Prefer explicit class+group markers like "4A Gp1", "4B Gp2", "4C sans CHAM", "4D VDC"
  const match = groupsRaw.match(/\b([3-6][A-Z])\s+(?:Gp|GROUPE|ESP|ssCHAM|sans|VDC)/i);
  if (match) return match[1].toUpperCase();
  const fallback = groupsRaw.match(/\b([3-6][A-Z])\b/);
  return fallback ? fallback[1].toUpperCase() : '';
}

function isTruthyOptionValue(raw: string): boolean {
  const norm = normalizeText(raw);
  if (!norm) return false;
  return norm !== '0' && norm !== 'non' && norm !== 'false' && norm !== 'faux' && norm !== '-';
}

/**
 * Shared Pronote Groupes + Option 1..4 + Projet d'accompagnement parser used by single-file import,
 * Pronote enrichment, and 3-file unified concordance.
 */
export function parsePronoteGroupsAndOptions(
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
  const cham = isTruthyOptionValue(explicit.chamCell) || groupHasCham || optionHasCham;

  // 3. School options (Sciences / 4SEF, LCA / Latin, LCE / Euro)
  const options: SchoolOption[] = [];
  const addOpt = (opt: SchoolOption) => {
    if (!options.includes(opt)) options.push(opt);
  };

  const hasSciences =
    isTruthyOptionValue(explicit.sciCell) ||
    groupsTokens.some((t) => /\b\d?SEF\b/i.test(t) || /\bSCIENCES?\b/i.test(t)) ||
    /\b(sciences?|sef)\b/.test(normOptions);
  if (hasSciences) addOpt('Sciences');

  const hasLCA =
    isTruthyOptionValue(explicit.lcaCell) ||
    groupsTokens.some((t) => /\b\d?LCA\b/i.test(t) || /\bLATIN\b/i.test(t)) ||
    /\b(lca|latin|grec)\b/.test(normOptions);
  if (hasLCA) addOpt('LCA');

  const hasLCE =
    isTruthyOptionValue(explicit.lceCell) ||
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

function normalizedTokenSetKey(fullName: string): string {
  return normalizeText(fullName)
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

function mergeSupportLabels(a: string, b: string): string {
  const trimmedA = a.trim();
  const trimmedB = b.trim();
  if (!trimmedA) return trimmedB;
  if (!trimmedB) return trimmedA;
  const upperA = trimmedA.toUpperCase();
  const additions: string[] = [];
  if (trimmedB.toUpperCase().includes('ULIS') && !upperA.includes('ULIS')) additions.push('ULIS');
  if (trimmedB.toUpperCase().includes('AESH') && !upperA.includes('AESH')) additions.push('AESH');
  return additions.length > 0 ? `${trimmedA} ${additions.join(' ')}`.trim() : trimmedA;
}

/**
 * Strict full-name matcher for cross-file Pronote/spreadsheet reconciliation.
 * Avoids false positives from single first-name matching while handling accents, hyphens,
 * reversed name order ("Prénom NOM"), minor typos (<=2 edits), and truncated compound surnames.
 */
export function matchFullNameToStudentId(fullName: string, students: Student[]): string | null {
  const norm = normalizeText(fullName);
  if (!norm) return null;

  // 1. Exact normalized full name
  const exact = students.find((s) => normalizeText(s.fullName) === norm);
  if (exact) return exact.id;

  // 2. Unambiguous token-set match (handles "Prénom NOM" vs "NOM Prénom" or hyphen spacing)
  const tokKey = normalizedTokenSetKey(fullName);
  const tokMatches = students.filter((s) => normalizedTokenSetKey(s.fullName) === tokKey);
  if (tokMatches.length === 1) return tokMatches[0].id;

  // 3. Unambiguous close Levenshtein match (<= 2 edits) on full name
  let bestId: string | null = null;
  let bestDist = 3;
  let tied = false;
  for (const s of students) {
    const d = levenshtein(norm, normalizeText(s.fullName));
    if (d < bestDist) {
      bestDist = d;
      bestId = s.id;
      tied = false;
    } else if (d === bestDist) {
      tied = true;
    }
  }
  if (!tied && bestId && bestDist <= 2) {
    return bestId;
  }

  // 4. Truncated compound surname + exact first name (e.g. "ISVILLIERS BUISSERETH Marvens")
  const candTokens = norm.split(' ').filter((t) => t.length >= 3);
  if (candTokens.length >= 2) {
    const suffixMatches = students.filter((s) => {
      const rTokens = normalizeText(s.fullName)
        .split(' ')
        .filter((t) => t.length >= 3);
      if (rTokens.length < 2) return false;
      const sameFirst = rTokens[rTokens.length - 1] === candTokens[candTokens.length - 1];
      if (!sameFirst) return false;
      return rTokens[0].endsWith(candTokens[0]) || candTokens[0].endsWith(rTokens[0]);
    });
    if (suffixMatches.length === 1) return suffixMatches[0].id;
  }

  return null;
}

/**
 * Build structured Student records from a 2D string matrix (from CSV, XLSX, or Pronote PDF).
 */
export function parseStudentsFromMatrix(rows: string[][]): Student[] {
  if (rows.length < 2) return [];
  const headerIdx = detectHeaderRowIndex(rows);
  const headers = rows[headerIdx].map((h) => String(h ?? '').trim());

  const idxClass = findColumnIndex(headers, [
    /^classes?$/,
    /^classe\s+de\s+rattachement$/,
    /^div(ision)?\s*actuelle$/,
  ]);
  const idxFullName = findColumnIndex(headers, [/^nom\s+prenom$/, /^eleves?$/, /^nom\s*complet$/, /^identite$/]);
  const idxLastName = findColumnIndex(headers, [/^nom$/, /^nom\s*de\s*famille$/]);
  const idxFirstName = findColumnIndex(headers, [/^prenom$/]);
  const idxGender = findColumnIndex(headers, [/^sexe$/, /^genre$/, /^f\s*g$/]);
  const idxCompt = findColumnIndex(headers, [/^compt/, /rouge/, /comport/, /vigilance/]);
  const idxLevel = findColumnIndex(headers, [/^niv/, /niveau/]);
  const idxAvgGrade = findColumnIndex(headers, [/moy\s*gen/, /^moyenne(\s*generale)?$/, /^moy(\s*\/?\s*20)?$/]);
  const idxAbsences = findColumnIndex(headers, [/1\s*\/\s*2\s*j.*abs/, /demi.*abs/, /^abs(ences?)?$/]);
  const idxTardies = findColumnIndex(headers, [/retard/]);
  const idxPunishments = findColumnIndex(headers, [/punition/]);
  const idxSanctions = findColumnIndex(headers, [/sanction/]);
  const idxLV2 = findColumnIndex(headers, [/^lv\s*2/, /langue/]);
  const idxCHAM = findColumnIndex(headers, [/cham/]);
  const idxSciences = findColumnIndex(headers, [/sciences?/]);
  const idxLCA = findColumnIndex(headers, [/\blca\b/, /latin/]);
  const idxLCE = findColumnIndex(headers, [/\blce\b/, /euro/]);
  const idxGenericOptions = findColumnIndex(headers, [/^options?$/, /enseignement.*facultatif/, /specialite/]);
  const idxGroups = findColumnIndex(headers, [/^groupes?$/]);
  const idxProject = findColumnIndex(headers, [/projet\s+d\s*accompagnement/]);
  const idxSortie = findColumnIndex(headers, [/^sortie$/, /date\s*de\s*sortie/]);
  const idxSupport = findColumnIndex(headers, [/ulis/, /aesh/, /upe2a/, /dispositif/, /accompagnement/, /amenagement/, /pps/, /avs/, /besoin/]);
  const idxPrevClass = findColumnIndex(headers, [/div\s*2/, /ancienne/, /precedente/, /classe\s*prec/, /5e/, /6e/]);
  const idxWishes = findColumnIndex(headers, [/^meme\s+classe/, /affinite/, /voeu/, /avec\s*qui/]);
  const idxSeparations = findColumnIndex(headers, [/pas\s+meme\s+classe/, /separer/, /a\s+separer/, /eviter/]);
  const idxRemarks = findColumnIndex(headers, [/remarque/, /commentaire/, /observation/, /^notes?$/]);

  const pronoteOptionColIndices: number[] = [];
  headers.forEach((h, idx) => {
    const norm = normalizeText(h);
    if (/^options?\s+\d+$/.test(norm)) {
      pronoteOptionColIndices.push(idx);
    }
  });
  const isPronoteOptionsFormat = idxGroups !== -1 || pronoteOptionColIndices.length > 0;

  const hasGradeCol = idxAvgGrade !== -1;
  const hasVieScolaireCols =
    idxAbsences !== -1 || idxTardies !== -1 || idxPunishments !== -1 || idxSanctions !== -1;

  const rawByKey = new Map<string, { student: Student; hasSortieDate: boolean }>();
  const rawOrder: string[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');

    let lastName = cell(idxLastName);
    let firstName = cell(idxFirstName);
    let fullName = cell(idxFullName);
    let initialClass = cell(idxClass);

    if (!fullName && (lastName || firstName)) {
      fullName = `${lastName} ${firstName}`.trim();
    } else if (fullName && !lastName && !firstName) {
      const split = splitPronoteFullName(fullName);
      lastName = split.lastName;
      firstName = split.firstName;
    }

    if (!fullName || isPronoteSummaryRow(fullName, initialClass)) continue;

    const sortieCell = cell(idxSortie);
    const hasSortieDate = sortieCell.length > 0 && sortieCell !== '-';

    let lv2: LV2Option = normalizeLV2(cell(idxLV2));
    let cham = false;
    let options: SchoolOption[] = [];
    let support = cell(idxSupport);

    if (isPronoteOptionsFormat) {
      const optionCells = [
        ...pronoteOptionColIndices.map((idx) => cell(idx)),
        cell(idxGenericOptions),
      ].filter(Boolean);
      const parsedOpt = parsePronoteGroupsAndOptions(
        cell(idxGroups),
        optionCells,
        cell(idxProject),
        {
          lv2Cell: cell(idxLV2),
          chamCell: cell(idxCHAM),
          sciCell: cell(idxSciences),
          lcaCell: cell(idxLCA),
          lceCell: cell(idxLCE),
          supportCell: idxSupport !== idxProject ? cell(idxSupport) : '',
        }
      );
      if (!initialClass && parsedOpt.classFromGroups) {
        initialClass = parsedOpt.classFromGroups;
      }
      lv2 = parsedOpt.lv2;
      cham = parsedOpt.cham;
      options = parsedOpt.options;
      support = parsedOpt.supportNotes;
    } else {
      const optionSet = new Set<SchoolOption>();
      if (isTruthyOptionValue(cell(idxSciences))) optionSet.add('Sciences');
      if (isTruthyOptionValue(cell(idxLCA))) optionSet.add('LCA');
      if (isTruthyOptionValue(cell(idxLCE))) optionSet.add('LCE');

      cham = isTruthyOptionValue(cell(idxCHAM));

      // Also parse combined "Options" column (e.g. "CHAM, Sciences, Latin" or "Euro / LCA")
      const genericOptionsRaw = cell(idxGenericOptions);
      if (genericOptionsRaw) {
        const normOpt = normalizeText(genericOptionsRaw);
        if (/\bcham\b/.test(normOpt)) cham = true;
        if (/\bsci(ences?)?\b/.test(normOpt)) optionSet.add('Sciences');
        if (/\b(lca|latin|grec)\b/.test(normOpt)) optionSet.add('LCA');
        if (/\b(lce|euro|section euro)\b/.test(normOpt)) optionSet.add('LCE');
      }

      options = (['Sciences', 'LCA', 'LCE'] as SchoolOption[]).filter((o) =>
        optionSet.has(o)
      );
    }

    const remarks = cell(idxRemarks);
    const averageGrade = hasGradeCol ? parseFrenchGrade(cell(idxAvgGrade)) : undefined;
    const rawLevelCell = cell(idxLevel);
    const level: AcademicLevel = rawLevelCell
      ? normalizeLevel(rawLevelCell)
      : hasGradeCol
        ? levelFromAverageGrade(averageGrade)
        : '=';

    const absencesHalfDays = idxAbsences !== -1 ? parseFrenchCounter(cell(idxAbsences)) : undefined;
    const tardiesCount = idxTardies !== -1 ? parseFrenchCounter(cell(idxTardies)) : undefined;
    const punishmentsCount =
      idxPunishments !== -1 ? parseFrenchCounter(cell(idxPunishments)) : undefined;
    const sanctionsCount = idxSanctions !== -1 ? parseFrenchCounter(cell(idxSanctions)) : undefined;

    const explicitComptCell = cell(idxCompt);
    const isRouge =
      idxCompt !== -1 && explicitComptCell
        ? normalizeBoolean(explicitComptCell)
        : hasVieScolaireCols
          ? isStudentRougeByCriteria(
              {
                sanctionsCount: sanctionsCount ?? 0,
                punishmentsCount: punishmentsCount ?? 0,
                tardiesCount: tardiesCount ?? 0,
                absencesHalfDays: absencesHalfDays ?? 0,
              },
              DEFAULT_ROUGE_CRITERIA
            )
          : false;

    const student: Student = {
      id: `stu-${i}-${normalizeText(fullName).replace(/\s+/g, '-').slice(0, 20)}`,
      assignedClass: initialClass,
      initialClass,
      lastName: lastName || fullName,
      firstName,
      fullName,
      gender: normalizeGender(cell(idxGender)),
      isRouge,
      level,
      lv2,
      cham,
      options,
      support,
      previousClass: cell(idxPrevClass),
      wishesRaw: splitNameList(cell(idxWishes)),
      wishIds: [],
      separationsRaw: splitNameList(cell(idxSeparations)),
      separateFromIds: [],
      remarks,
      ...(hasGradeCol ? { averageGrade } : {}),
      ...(hasVieScolaireCols
        ? {
            absencesHalfDays: absencesHalfDays ?? 0,
            tardiesCount: tardiesCount ?? 0,
            punishmentsCount: punishmentsCount ?? 0,
            sanctionsCount: sanctionsCount ?? 0,
          }
        : {}),
    };

    const key = normalizeText(fullName);
    const existing = rawByKey.get(key);
    if (!existing) {
      rawByKey.set(key, { student, hasSortieDate });
      rawOrder.push(key);
    } else if (existing.hasSortieDate && !hasSortieDate) {
      // Active transfer record replaces departed record (e.g. GANI Yanis 4D sortie -> 4B active)
      rawByKey.set(key, { student, hasSortieDate });
    }
  }

  const rawStudents: Student[] = [];
  for (const key of rawOrder) {
    const entry = rawByKey.get(key);
    if (!entry) continue;
    // Skip purely departed students when importing a Pronote Options file with explicit Sortie dates
    if (isPronoteOptionsFormat && entry.hasSortieDate) continue;
    rawStudents.push(entry.student);
  }

  return resolveAllStudentLinks(rawStudents);
}

export interface PronoteMergeResult {
  students: Student[];
  matchedCount: number;
  addedCount: number;
  addedNames: string[];
  unmatchedRows: number;
  departedSkippedCount: number;
  gradedMatchedCount: number;
  autoRougeCount: number;
  hasGrades: boolean;
  hasVieScolaire: boolean;
  hasOptions: boolean;
}

/**
 * Merge a Pronote Excel/CSV/PDF matrix (Notes & vie scolaire AND/OR Options & Groupes)
 * into an existing student cohort by matching full name, preserving all options/wishes/separations,
 * updating automatic « Rouge » flags, and automatically adding any active students present in Pronote
 * who were missing from the existing base (e.g. mid-year arrivals).
 */
export function mergePronoteMatrixIntoStudents(
  existingStudents: Student[],
  rows: string[][],
  rougeCriteria: RougeCriteria = { ...DEFAULT_ROUGE_CRITERIA, keepManualRouge: true },
  options: { addMissingStudents?: boolean } = {}
): PronoteMergeResult {
  const { addMissingStudents = true } = options;

  if (rows.length < 2) {
    throw new Error('Le fichier Pronote semble vide.');
  }
  const headerIdx = detectHeaderRowIndex(rows);
  const headers = rows[headerIdx].map((h) => String(h ?? '').trim());

  const idxClass = findColumnIndex(headers, [
    /^classes?$/,
    /^classe\s+de\s+rattachement$/,
    /^div(ision)?\s*actuelle$/,
  ]);
  const idxFullName = findColumnIndex(headers, [/^nom\s+prenom$/, /^eleves?$/, /^nom\s*complet$/, /^identite$/]);
  const idxLastName = findColumnIndex(headers, [/^nom$/, /^nom\s*de\s*famille$/]);
  const idxFirstName = findColumnIndex(headers, [/^prenom$/]);
  const idxGender = findColumnIndex(headers, [/^sexe$/, /^genre$/, /^f\s*g$/]);
  const idxAvgGrade = findColumnIndex(headers, [/moy\s*gen/, /^moyenne(\s*generale)?$/, /^moy(\s*\/?\s*20)?$/]);
  const idxAbsences = findColumnIndex(headers, [/1\s*\/\s*2\s*j.*abs/, /demi.*abs/, /^abs(ences?)?$/]);
  const idxTardies = findColumnIndex(headers, [/retard/]);
  const idxPunishments = findColumnIndex(headers, [/punition/]);
  const idxSanctions = findColumnIndex(headers, [/sanction/]);
  const idxGroups = findColumnIndex(headers, [/^groupes?$/]);
  const idxProject = findColumnIndex(headers, [/projet\s+d\s*accompagnement/]);
  const idxSortie = findColumnIndex(headers, [/^sortie$/, /date\s*de\s*sortie/]);
  const idxLV2 = findColumnIndex(headers, [/^lv\s*2$/]);
  const idxCHAM = findColumnIndex(headers, [/cham/]);
  const idxSciences = findColumnIndex(headers, [/sciences?/]);
  const idxLCA = findColumnIndex(headers, [/\blca\b/, /latin/]);
  const idxLCE = findColumnIndex(headers, [/\blce\b/, /euro/]);
  const idxSupport = findColumnIndex(headers, [/ulis/, /aesh/]);

  const optionColIndices: number[] = [];
  headers.forEach((h, idx) => {
    const norm = normalizeText(h);
    if (/^options?(\s+\d+)?$/.test(norm)) {
      optionColIndices.push(idx);
    }
  });

  const hasGrades = idxAvgGrade !== -1;
  const hasVieScolaire =
    idxAbsences !== -1 || idxTardies !== -1 || idxPunishments !== -1 || idxSanctions !== -1;
  const hasOptions =
    idxGroups !== -1 ||
    optionColIndices.length > 0 ||
    idxLV2 !== -1 ||
    idxCHAM !== -1 ||
    idxSciences !== -1 ||
    idxLCA !== -1 ||
    idxLCE !== -1;

  if (!hasGrades && !hasVieScolaire && !hasOptions) {
    throw new Error(
      "Aucune colonne Pronote reconnue (Moy. gén., 1/2j d'abs., Retards, Punitions, Sanctions, Groupes ou Options)."
    );
  }
  if (idxFullName === -1 && idxLastName === -1) {
    throw new Error('Colonne Élèves / Nom introuvable dans le fichier Pronote.');
  }

  interface ParsedPronoteRow {
    rowIndex: number;
    fullName: string;
    lastName: string;
    firstName: string;
    className: string;
    gender?: Gender;
    hasSortieDate: boolean;
    averageGrade?: number | null;
    absencesHalfDays?: number;
    tardiesCount?: number;
    punishmentsCount?: number;
    sanctionsCount?: number;
    lv2?: LV2Option;
    cham?: boolean;
    options?: SchoolOption[];
    supportNotes?: string;
  }

  // Deduplicate rows by normalized name (preferring active row over departed Sortie row for class transfers)
  const dedupedByKey = new Map<string, ParsedPronoteRow>();
  const rowKeysOrder: string[] = [];

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const cell = (idx: number) => (idx >= 0 && idx < r.length ? String(r[idx] ?? '').trim() : '');
    let className = cell(idxClass);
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

    const sortieCell = cell(idxSortie);
    const hasSortieDate = sortieCell.length > 0 && sortieCell !== '-';

    let optParsed:
      | {
          classFromGroups: string;
          lv2: LV2Option;
          cham: boolean;
          options: SchoolOption[];
          supportNotes: string;
        }
      | undefined;

    if (hasOptions) {
      const optionCells = optionColIndices.map((idx) => cell(idx)).filter(Boolean);
      optParsed = parsePronoteGroupsAndOptions(cell(idxGroups), optionCells, cell(idxProject), {
        lv2Cell: cell(idxLV2),
        chamCell: cell(idxCHAM),
        sciCell: cell(idxSciences),
        lcaCell: cell(idxLCA),
        lceCell: cell(idxLCE),
        supportCell: cell(idxSupport),
      });
      if (!className && optParsed.classFromGroups) {
        className = optParsed.classFromGroups;
      }
    }

    const parsedRow: ParsedPronoteRow = {
      rowIndex: i,
      fullName,
      lastName: lastName || fullName,
      firstName,
      className,
      ...(idxGender !== -1 && cell(idxGender) ? { gender: normalizeGender(cell(idxGender)) } : {}),
      hasSortieDate,
      ...(hasGrades ? { averageGrade: parseFrenchGrade(cell(idxAvgGrade)) } : {}),
      ...(idxAbsences !== -1 ? { absencesHalfDays: parseFrenchCounter(cell(idxAbsences)) } : {}),
      ...(idxTardies !== -1 ? { tardiesCount: parseFrenchCounter(cell(idxTardies)) } : {}),
      ...(idxPunishments !== -1 ? { punishmentsCount: parseFrenchCounter(cell(idxPunishments)) } : {}),
      ...(idxSanctions !== -1 ? { sanctionsCount: parseFrenchCounter(cell(idxSanctions)) } : {}),
      ...(optParsed
        ? {
            lv2: optParsed.lv2,
            cham: optParsed.cham,
            options: optParsed.options,
            supportNotes: optParsed.supportNotes,
          }
        : {}),
    };

    const key = normalizeText(fullName);
    const existingRow = dedupedByKey.get(key);
    if (!existingRow) {
      dedupedByKey.set(key, parsedRow);
      rowKeysOrder.push(key);
    } else if (existingRow.hasSortieDate && !parsedRow.hasSortieDate) {
      dedupedByKey.set(key, parsedRow);
    }
  }

  const updatesById = new Map<string, ParsedPronoteRow>();
  const addedStudents: Student[] = [];
  const addedNames: string[] = [];
  let unmatchedRows = 0;
  let departedSkippedCount = 0;
  let gradedMatchedCount = 0;
  let autoRougeCount = 0;

  for (const key of rowKeysOrder) {
    const rec = dedupedByKey.get(key);
    if (!rec) continue;

    const matchedId = matchFullNameToStudentId(rec.fullName, existingStudents);
    if (matchedId) {
      if (rec.averageGrade !== undefined && rec.averageGrade !== null) gradedMatchedCount++;
      updatesById.set(matchedId, rec);
      continue;
    }

    if (rec.hasSortieDate) {
      departedSkippedCount++;
      continue;
    }

    if (addMissingStudents) {
      if (rec.averageGrade !== undefined && rec.averageGrade !== null) gradedMatchedCount++;
      const triggered = hasVieScolaire
        ? isStudentRougeByCriteria(
            {
              sanctionsCount: rec.sanctionsCount ?? 0,
              punishmentsCount: rec.punishmentsCount ?? 0,
              tardiesCount: rec.tardiesCount ?? 0,
              absencesHalfDays: rec.absencesHalfDays ?? 0,
            },
            rougeCriteria
          )
        : false;
      if (triggered) autoRougeCount++;

      addedStudents.push({
        id: `stu-pronote-${rec.rowIndex}-${normalizeText(rec.fullName).replace(/\s+/g, '-').slice(0, 20)}`,
        assignedClass: rec.className,
        initialClass: rec.className,
        lastName: rec.lastName,
        firstName: rec.firstName,
        fullName: rec.fullName,
        gender: rec.gender ?? 'M',
        isRouge: triggered,
        level:
          rec.averageGrade !== undefined && rec.averageGrade !== null
            ? levelFromAverageGrade(rec.averageGrade)
            : '=',
        lv2: rec.lv2 ?? 'Esp2',
        cham: rec.cham ?? false,
        options: rec.options ? [...rec.options] : [],
        support: rec.supportNotes ?? '',
        previousClass: '',
        wishesRaw: [],
        wishIds: [],
        separationsRaw: [],
        separateFromIds: [],
        remarks: '',
        ...(hasGrades ? { averageGrade: rec.averageGrade ?? null } : {}),
        ...(hasVieScolaire
          ? {
              absencesHalfDays: rec.absencesHalfDays ?? 0,
              tardiesCount: rec.tardiesCount ?? 0,
              punishmentsCount: rec.punishmentsCount ?? 0,
              sanctionsCount: rec.sanctionsCount ?? 0,
            }
          : {}),
      });
      addedNames.push(rec.fullName);
    } else {
      unmatchedRows++;
    }
  }

  const updatedExisting = existingStudents.map((s) => {
    const patch = updatesById.get(s.id);
    if (!patch) return s;

    const nextGrade = patch.averageGrade !== undefined ? patch.averageGrade : s.averageGrade;
    const nextStudent: Student = {
      ...s,
      ...(patch.className && !s.assignedClass
        ? { assignedClass: patch.className, initialClass: patch.className }
        : {}),
      ...(patch.gender ? { gender: patch.gender } : {}),
      ...(patch.averageGrade !== undefined ? { averageGrade: patch.averageGrade } : {}),
      ...(patch.absencesHalfDays !== undefined ? { absencesHalfDays: patch.absencesHalfDays } : {}),
      ...(patch.tardiesCount !== undefined ? { tardiesCount: patch.tardiesCount } : {}),
      ...(patch.punishmentsCount !== undefined ? { punishmentsCount: patch.punishmentsCount } : {}),
      ...(patch.sanctionsCount !== undefined ? { sanctionsCount: patch.sanctionsCount } : {}),
      ...(patch.lv2 !== undefined ? { lv2: patch.lv2 } : {}),
      ...(patch.cham !== undefined ? { cham: patch.cham } : {}),
      ...(patch.options !== undefined ? { options: [...patch.options] } : {}),
      ...(patch.supportNotes ? { support: mergeSupportLabels(s.support, patch.supportNotes) } : {}),
      level:
        patch.averageGrade !== undefined && patch.averageGrade !== null
          ? levelFromAverageGrade(patch.averageGrade)
          : s.level,
      ...(nextGrade !== undefined ? { averageGrade: nextGrade } : {}),
    };

    if (hasVieScolaire) {
      const triggered = isStudentRougeByCriteria(nextStudent, rougeCriteria);
      if (triggered) autoRougeCount++;
      nextStudent.isRouge = rougeCriteria.keepManualRouge
        ? s.isRouge || triggered
        : triggered;
    }

    return nextStudent;
  });

  const combined =
    addedStudents.length > 0
      ? resolveAllStudentLinks([...updatedExisting, ...addedStudents])
      : updatedExisting;

  return {
    students: combined,
    matchedCount: updatesById.size,
    addedCount: addedStudents.length,
    addedNames,
    unmatchedRows,
    departedSkippedCount,
    gradedMatchedCount,
    autoRougeCount,
    hasGrades,
    hasVieScolaire,
    hasOptions,
  };
}

export function readSpreadsheetBufferToMatrix(buffer: ArrayBuffer, fileName: string): string[][] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    const utf8Text = new TextDecoder('utf-8').decode(buffer);
    const text = utf8Text.includes('\uFFFD')
      ? new TextDecoder('windows-1252').decode(buffer)
      : utf8Text;
    return parseCsvMatrix(text);
  }
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  }) as string[][];
}

export function mergePronoteBufferIntoStudents(
  existingStudents: Student[],
  buffer: ArrayBuffer,
  fileName: string,
  rougeCriteria?: RougeCriteria
): PronoteMergeResult {
  const matrix = readSpreadsheetBufferToMatrix(buffer, fileName);
  return mergePronoteMatrixIntoStudents(existingStudents, matrix, rougeCriteria);
}

export function parseCsvToStudents(csvText: string): Student[] {
  const matrix = parseCsvMatrix(csvText);
  return parseStudentsFromMatrix(matrix);
}

export function parseSpreadsheetBufferToStudents(buffer: ArrayBuffer, fileName: string): Student[] {
  const matrix = readSpreadsheetBufferToMatrix(buffer, fileName);
  return parseStudentsFromMatrix(matrix);
}

/**
 * Export the constituted classes back to an Excel workbook (.xlsx) or CSV matching the school's exact format,
 * including dynamically recomputed "Demandes respectées" and "Conflits".
 */
export function buildExportRows(students: Student[]): Record<string, string>[] {
  const byId = new Map(students.map((s) => [s.id, s]));

  return [...students]
    .sort((a, b) => {
      const clsCmp = (a.assignedClass || 'ZZZ').localeCompare(b.assignedClass || 'ZZZ');
      if (clsCmp !== 0) return clsCmp;
      return a.fullName.localeCompare(b.fullName, 'fr');
    })
    .map((s) => {
      const matchedWishes = s.wishIds
        .map((id) => byId.get(id))
        .filter((other): other is Student => !!other && other.assignedClass === s.assignedClass);

      const hasWishes = s.wishesRaw.length > 0;
      const wishStatus = !hasWishes || matchedWishes.length > 0 ? '✅' : '❌';

      const activeConflicts = s.separateFromIds
        .map((id) => byId.get(id))
        .filter((other): other is Student => !!other && other.assignedClass === s.assignedClass);

      return {
        Classe: s.assignedClass,
        'NOM Prénom': s.fullName,
        Nom: s.lastName,
        Prénom: s.firstName,
        Sexe: s.gender,
        Compt: s.isRouge ? 'TRUE' : 'FALSE',
        Niv: s.level,
        'Moy. gén.':
          s.averageGrade !== undefined && s.averageGrade !== null
            ? s.averageGrade.toFixed(2).replace('.', ',')
            : '',
        "1/2j d'abs.": s.absencesHalfDays !== undefined ? String(s.absencesHalfDays) : '',
        Retards: s.tardiesCount !== undefined ? String(s.tardiesCount) : '',
        Punitions: s.punishmentsCount !== undefined ? String(s.punishmentsCount) : '',
        Sanctions: s.sanctionsCount !== undefined ? String(s.sanctionsCount) : '',
        LV2: s.lv2,
        CHAM: s.cham ? 'CHAM' : '',
        Sciences: s.options.includes('Sciences') ? 'Sciences' : '',
        LCA: s.options.includes('LCA') ? 'LCA' : '',
        LCE: s.options.includes('LCE') ? 'LCE' : '',
        'ULIS / AESH': s.support,
        'Div préc.': s.previousClass,
        'Même classe que': s.wishesRaw.join(', '),
        'Vœu respecté': wishStatus,
        'Demandes respectées': matchedWishes.map((m) => m.fullName).join(', '),
        'Pas même classe que': s.separationsRaw.join(', '),
        Conflits: activeConflicts.map((c) => c.fullName).join(', '),
        Remarques: s.remarks,
      };
    });
}

export function exportStudentsToXlsx(students: Student[], fileName = 'constitution_classes.xlsx'): void {
  const rows = buildExportRows(students);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Classes');

  // Also include a summary sheet per class
  const classNames = Array.from(new Set(students.map((s) => s.assignedClass).filter(Boolean))).sort();
  const summaryRows = classNames.map((cls) => {
    const members = students.filter((s) => s.assignedClass === cls);
    const graded = members.filter(
      (s): s is Student & { averageGrade: number } =>
        typeof s.averageGrade === 'number' && Number.isFinite(s.averageGrade)
    );
    const avgGrade =
      graded.length > 0
        ? (graded.reduce((acc, s) => acc + s.averageGrade, 0) / graded.length)
            .toFixed(2)
            .replace('.', ',')
        : '';
    const totalAbs = members.reduce((acc, s) => acc + (s.absencesHalfDays ?? 0), 0);
    const totalRet = members.reduce((acc, s) => acc + (s.tardiesCount ?? 0), 0);
    const totalPun = members.reduce((acc, s) => acc + (s.punishmentsCount ?? 0), 0);
    const totalSanc = members.reduce((acc, s) => acc + (s.sanctionsCount ?? 0), 0);
    const n = Math.max(1, members.length);
    return {
      Classe: cls,
      Effectif: members.length,
      Filles: members.filter((s) => s.gender === 'F').length,
      Garçons: members.filter((s) => s.gender === 'M').length,
      'Moy. théorique': avgGrade,
      'Rouge (Compt)': members.filter((s) => s.isRouge).length,
      'Moy. abs. (1/2j)': (totalAbs / n).toFixed(1).replace('.', ','),
      'Moy. retards': (totalRet / n).toFixed(1).replace('.', ','),
      'Moy. punitions': (totalPun / n).toFixed(1).replace('.', ','),
      'Moy. sanctions': (totalSanc / n).toFixed(2).replace('.', ','),
      'Total abs.': totalAbs,
      'Total retards': totalRet,
      'Total punitions': totalPun,
      'Total sanctions': totalSanc,
      Ald2: members.filter((s) => s.lv2 === 'Ald2').length,
      Esp2: members.filter((s) => s.lv2 === 'Esp2').length,
      CHAM: members.filter((s) => s.cham).length,
      Sciences: members.filter((s) => s.options.includes('Sciences')).length,
      LCA: members.filter((s) => s.options.includes('LCA')).length,
      LCE: members.filter((s) => s.options.includes('LCE')).length,
      'ULIS / AESH': members.filter((s) => s.support.trim().length > 0).length,
    };
  });
  if (summaryRows.length > 0) {
    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Synthèse');
  }

  XLSX.writeFile(workbook, fileName);
}

export function exportStudentsToCsv(students: Student[], fileName = 'constitution_classes.csv'): void {
  const rows = buildExportRows(students);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Download a clean Excel template (.xlsx) so schools can immediately prepare or test an import file.
 */
export function downloadExcelTemplate(fileName = 'modele_import_eleves.xlsx'): void {
  const sampleRows = [
    {
      Nom: 'DUPONT',
      Prénom: 'Camille',
      Sexe: 'F',
      Compt: 'FALSE',
      Niv: '+',
      LV2: 'Ald2',
      CHAM: 'CHAM',
      Sciences: 'Sciences',
      LCA: 'LCA',
      LCE: '',
      'ULIS / AESH': '',
      'Div préc.': '5A',
      'Même classe que': 'Lucas, Inès',
      'Pas même classe que': 'Théo',
      Remarques: '',
    },
    {
      Nom: 'MARTIN',
      Prénom: 'Lucas',
      Sexe: 'M',
      Compt: 'TRUE',
      Niv: '=',
      LV2: 'Esp2',
      CHAM: '',
      Sciences: '',
      LCA: '',
      LCE: 'LCE',
      'ULIS / AESH': 'AESH',
      'Div préc.': '5B',
      'Même classe que': 'Camille',
      'Pas même classe que': '',
      Remarques: '',
    },
  ];
  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Élèves');
  XLSX.writeFile(workbook, fileName);
}
