import type {
  AcademicLevel,
  BalanceTargetsConfig,
  ClassConfig,
  ClassMetrics,
  CohortProfileCombo,
  CohortStats,
  ConflictCluster,
  DirectMoveCandidate,
  LV2Option,
  MandatoryRule,
  MandatoryRuleStatus,
  PriorityCriterionId,
  PriorityImportance,
  PriorityRule,
  PriorityWeights,
  RougeCriteria,
  SchoolOption,
  StructuralConflictItem,
  StructuralConflictReport,
  StructuralUnlockSuggestion,
  Student,
  SupportConfig,
  SwapCandidate,
  SwapTier,
  VigilanceItem,
} from '../types/school';

export const ALL_SCHOOL_OPTIONS: SchoolOption[] = ['Sciences', 'LCA', 'LCE'];

export interface PriorityCriterionMeta {
  id: PriorityCriterionId;
  title: string;
  detail: string;
  canDisable: boolean;
}

export const PRIORITY_CRITERION_META: Record<PriorityCriterionId, PriorityCriterionMeta> = {
  lv2: {
    id: 'lv2',
    title: 'Langues vivantes (LV2)',
    detail: 'Respect des choix Allemand / Espagnol par division',
    canDisable: false,
  },
  cham: {
    id: 'cham',
    title: 'Dispositif CHAM',
    detail: 'Affectation dans les classes horaires aménagés musique',
    canDisable: false,
  },
  rouge: {
    id: 'rouge',
    title: 'Élèves « Rouge »',
    detail: 'Répartition homogène des profils « Rouge » (écart ≤ 1)',
    canDisable: true,
  },
  options: {
    id: 'options',
    title: 'Options (Sciences, LCA, LCE)',
    detail: 'Respect des options demandées par les élèves',
    canDisable: false,
  },
  support: {
    id: 'support',
    title: 'ULIS & AESH mutualisés',
    detail: 'Regroupement par AESH disponible et équilibre ULIS',
    canDisable: true,
  },
  separations: {
    id: 'separations',
    title: 'Élèves à séparer',
    detail: 'Évitement des conflits et consignes « PAS AVEC »',
    canDisable: true,
  },
  grades: {
    id: 'grades',
    title: 'Équilibre des moyennes (/20)',
    detail: 'Homogénéité de la moyenne théorique (ou niveaux +/=/-) entre divisions',
    canDisable: true,
  },
  vieScolaire: {
    id: 'vieScolaire',
    title: 'Équilibre vie scolaire',
    detail: 'Moyennes par élève de punitions, sanctions, absences et retards',
    canDisable: true,
  },
  affinities: {
    id: 'affinities',
    title: 'Vœux d’affinité',
    detail: 'Camarades demandés dans la même classe',
    canDisable: true,
  },
  balance: {
    id: 'balance',
    title: 'Mixité F/G & effectifs',
    detail: 'Équilibre Filles/Garçons et tailles de classes',
    canDisable: true,
  },
};

export const DEFAULT_PRIORITY_RULES: PriorityRule[] = [
  { id: 'lv2', importance: 'strict' },
  { id: 'cham', importance: 'strict' },
  { id: 'rouge', importance: 'high' },
  { id: 'options', importance: 'strict' },
  { id: 'support', importance: 'high' },
  { id: 'separations', importance: 'high' },
  { id: 'grades', importance: 'high' },
  { id: 'vieScolaire', importance: 'high' },
  { id: 'affinities', importance: 'normal' },
  { id: 'balance', importance: 'normal' },
];

const RANK_MULTIPLIERS = [1.8, 1.6, 1.45, 1.3, 1.15, 1.0, 0.9, 0.8, 0.7, 0.6];

const IMPORTANCE_MULTIPLIERS: Record<PriorityImportance, number> = {
  strict: 1.75,
  high: 1.25,
  normal: 1.0,
  low: 0.45,
  off: 0,
};

const VALID_IMPORTANCES = new Set<PriorityImportance>(['strict', 'high', 'normal', 'low', 'off']);

export function normalizePriorityRules(rules?: PriorityRule[]): PriorityRule[] {
  if (!Array.isArray(rules) || rules.length === 0) {
    return DEFAULT_PRIORITY_RULES.map((r) => ({ ...r }));
  }

  const seen = new Set<PriorityCriterionId>();
  const normalized: PriorityRule[] = [];

  for (const rule of rules) {
    if (!rule || !PRIORITY_CRITERION_META[rule.id] || seen.has(rule.id)) continue;
    seen.add(rule.id);
    const meta = PRIORITY_CRITERION_META[rule.id];
    const defaultRule = DEFAULT_PRIORITY_RULES.find((d) => d.id === rule.id)!;
    let importance: PriorityImportance = VALID_IMPORTANCES.has(rule.importance)
      ? rule.importance
      : defaultRule.importance;
    if (!meta.canDisable && importance === 'off') {
      importance = 'low';
    }
    normalized.push({ id: rule.id, importance });
  }

  for (const fallback of DEFAULT_PRIORITY_RULES) {
    if (!seen.has(fallback.id)) {
      normalized.push({ ...fallback });
    }
  }

  return normalized;
}

export function derivePriorityWeights(rules: PriorityRule[]): PriorityWeights {
  const normalized = normalizePriorityRules(rules);
  const factors = new Map<PriorityCriterionId, number>();

  normalized.forEach((rule, index) => {
    const rankMult = RANK_MULTIPLIERS[index] ?? 0.55;
    const impMult = IMPORTANCE_MULTIPLIERS[rule.importance] ?? 1.0;
    factors.set(rule.id, rankMult * impMult);
  });

  const factorOf = (id: PriorityCriterionId) => factors.get(id) ?? 1;

  return {
    lv2: Math.round(3400 * factorOf('lv2')),
    cham: Math.round(3100 * factorOf('cham')),
    rougeBalance: Math.round(250 * factorOf('rouge')),
    options: Math.round(3000 * factorOf('options')),
    supportBalance: Math.round((factorOf('support') / 1.4375) * 100) / 100,
    separations: Math.round(3400 * factorOf('separations')),
    affinities: Math.round(335 * factorOf('affinities')),
    genderBalance: Math.round(160 * factorOf('balance')),
    levelBalance: Math.round(520 * factorOf('grades')),
    vieScolaireBalance: Math.round(520 * factorOf('vieScolaire')),
    sizeBalance: Math.round(435 * factorOf('balance')),
  };
}

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  lv2: 10000,
  cham: 8000,
  rougeBalance: 450,
  options: 6000,
  supportBalance: 1,
  separations: 3000,
  affinities: 240,
  genderBalance: 95,
  levelBalance: 585,
  vieScolaireBalance: 520,
  sizeBalance: 260,
};

export const DEFAULT_BALANCE_TARGETS: BalanceTargetsConfig = {
  maxGradeSpread: 0.3,
  maxPunishmentSpread: 0.5,
  maxSanctionSpread: 0.1,
  maxAbsenceSpread: 3.0,
  maxTardySpread: 2.5,
};

export function normalizeBalanceTargets(
  raw?: Partial<BalanceTargetsConfig> | null
): BalanceTargetsConfig {
  const clampNum = (v: unknown, fallback: number, max: number) => {
    const num = Number(v);
    if (!Number.isFinite(num) || num < 0) return fallback;
    return Math.min(max, Math.round(num * 100) / 100);
  };
  return {
    maxGradeSpread: clampNum(raw?.maxGradeSpread, DEFAULT_BALANCE_TARGETS.maxGradeSpread, 10),
    maxPunishmentSpread: clampNum(
      raw?.maxPunishmentSpread,
      DEFAULT_BALANCE_TARGETS.maxPunishmentSpread,
      20
    ),
    maxSanctionSpread: clampNum(
      raw?.maxSanctionSpread,
      DEFAULT_BALANCE_TARGETS.maxSanctionSpread,
      5
    ),
    maxAbsenceSpread: clampNum(
      raw?.maxAbsenceSpread,
      DEFAULT_BALANCE_TARGETS.maxAbsenceSpread,
      50
    ),
    maxTardySpread: clampNum(raw?.maxTardySpread, DEFAULT_BALANCE_TARGETS.maxTardySpread, 50),
  };
}

export const MANDATORY_RULE_PENALTY = 24000;

/**
 * Deduplicate and sanitize mandatory pair rules against the current student list.
 */
export function normalizeMandatoryRules(
  rules?: MandatoryRule[] | null,
  students?: Student[]
): MandatoryRule[] {
  if (!Array.isArray(rules) || rules.length === 0) return [];
  const validIds = students ? new Set(students.map((s) => s.id)) : null;
  const byPair = new Map<string, MandatoryRule>();

  for (const rule of rules) {
    if (!rule || (rule.type !== 'together' && rule.type !== 'separate')) continue;
    if (!rule.studentAId || !rule.studentBId || rule.studentAId === rule.studentBId) continue;
    if (validIds && (!validIds.has(rule.studentAId) || !validIds.has(rule.studentBId))) continue;
    const pairKey = [rule.studentAId, rule.studentBId].sort().join('::');
    byPair.set(pairKey, {
      id: rule.id || `rule-${pairKey}`,
      type: rule.type,
      studentAId: rule.studentAId,
      studentBId: rule.studentBId,
      reason: rule.reason?.trim() || undefined,
    });
  }

  return Array.from(byPair.values());
}

/**
 * Evaluate structural feasibility and live satisfaction for every mandatory pair rule.
 */
export function evaluateMandatoryRulesStatus(
  rules: MandatoryRule[],
  students: Student[],
  configs: ClassConfig[]
): MandatoryRuleStatus[] {
  const byId = new Map(students.map((s) => [s.id, s]));
  const normalized = normalizeMandatoryRules(rules, students);
  const statuses: MandatoryRuleStatus[] = [];

  for (const rule of normalized) {
    const studentA = byId.get(rule.studentAId);
    const studentB = byId.get(rule.studentBId);
    if (!studentA || !studentB) continue;

    const compatA = configs.filter((c) => isStudentCompatibleWithClass(studentA, c).compatible);
    const compatB = configs.filter((c) => isStudentCompatibleWithClass(studentB, c).compatible);
    const compatBSet = new Set(compatB.map((c) => c.id));
    const sharedClassIds = compatA.filter((c) => compatBSet.has(c.id)).map((c) => c.id);

    let possible = true;
    let impossibleReason: string | undefined;

    if (rule.type === 'together') {
      if (configs.length > 0 && sharedClassIds.length === 0) {
        possible = false;
        const profA = [studentA.lv2, studentA.cham ? 'CHAM' : null, ...studentA.options]
          .filter(Boolean)
          .join('+');
        const profB = [studentB.lv2, studentB.cham ? 'CHAM' : null, ...studentB.options]
          .filter(Boolean)
          .join('+');
        impossibleReason = `Aucune division compatible pour réunir ${profA} et ${profB}. Ajustez la structure dans Paramètres.`;
      }
    } else {
      if (
        configs.length > 0 &&
        compatA.length === 1 &&
        compatB.length === 1 &&
        compatA[0].id === compatB[0].id
      ) {
        possible = false;
        impossibleReason = `Verrouillés dans la même division (${compatA[0].name}) par la structure actuelle.`;
      }
    }

    const classA = studentA.assignedClass || '';
    const classB = studentB.assignedClass || '';
    const bothAssigned = Boolean(classA && classB);
    const satisfied = bothAssigned
      ? rule.type === 'together'
        ? classA === classB
        : classA !== classB
      : true;

    statuses.push({
      rule,
      studentA,
      studentB,
      possible,
      sharedClassIds,
      impossibleReason,
      satisfied,
      classA,
      classB,
    });
  }

  return statuses;
}

function countBrokenMandatoryRules(
  rules: MandatoryRule[],
  assignment: Map<string, string>
): number {
  let broken = 0;
  for (const r of rules) {
    const cA = assignment.get(r.studentAId);
    const cB = assignment.get(r.studentBId);
    if (!cA || !cB) continue;
    if (r.type === 'together' && cA !== cB) broken++;
    if (r.type === 'separate' && cA === cB) broken++;
  }
  return broken;
}

export const DEFAULT_SUPPORT_CONFIG: SupportConfig = {
  ulisStrategy: 'balance',
  maxUlisPerClass: 2,
  aeshStrategy: 'group',
  aeshPoolCount: 2,
  maxAeshPerClass: 3,
};

export const DEFAULT_ROUGE_CRITERIA: RougeCriteria = {
  minSanctions: 1,
  minPunishments: 6,
  minTardies: 0,
  minAbsences: 0,
  keepManualRouge: false,
};

export function isStudentRougeByCriteria(
  student: Pick<
    Student,
    'sanctionsCount' | 'punishmentsCount' | 'tardiesCount' | 'absencesHalfDays'
  >,
  criteria: RougeCriteria = DEFAULT_ROUGE_CRITERIA
): boolean {
  if (criteria.minSanctions > 0 && (student.sanctionsCount ?? 0) >= criteria.minSanctions) {
    return true;
  }
  if (criteria.minPunishments > 0 && (student.punishmentsCount ?? 0) >= criteria.minPunishments) {
    return true;
  }
  if (criteria.minTardies > 0 && (student.tardiesCount ?? 0) >= criteria.minTardies) {
    return true;
  }
  if (criteria.minAbsences > 0 && (student.absencesHalfDays ?? 0) >= criteria.minAbsences) {
    return true;
  }
  return false;
}

export function applyRougeCriteriaToStudents(
  students: Student[],
  criteria: RougeCriteria = DEFAULT_ROUGE_CRITERIA
): { students: Student[]; rougeCount: number; newlyFlaggedCount: number } {
  let rougeCount = 0;
  let newlyFlaggedCount = 0;

  const updated = students.map((s) => {
    const hasVs =
      s.sanctionsCount !== undefined ||
      s.punishmentsCount !== undefined ||
      s.tardiesCount !== undefined ||
      s.absencesHalfDays !== undefined;
    if (!hasVs) {
      if (s.isRouge) rougeCount++;
      return s;
    }
    const autoRouge = isStudentRougeByCriteria(s, criteria);
    const nextIsRouge = criteria.keepManualRouge ? s.isRouge || autoRouge : autoRouge;
    if (nextIsRouge) rougeCount++;
    if (nextIsRouge && !s.isRouge) newlyFlaggedCount++;
    return nextIsRouge === s.isRouge ? s : { ...s, isRouge: nextIsRouge };
  });

  return { students: updated, rougeCount, newlyFlaggedCount };
}

export function studentHasULIS(student: Pick<Student, 'support'>): boolean {
  return /\bulis\b/i.test(student.support);
}

export function studentHasAESH(student: Pick<Student, 'support'>): boolean {
  return /\baesh\b/i.test(student.support);
}

export function studentHasUPE2A(student: Pick<Student, 'support'>): boolean {
  return /\bupe2a\b/i.test(student.support);
}

export function buildSmartDefaultSupportConfig(
  students: Student[],
  classCount = 4
): SupportConfig {
  const safeClasses = Math.max(1, classCount);
  const ulisCount = students.filter((s) => studentHasULIS(s)).length;
  const aeshCount = students.filter((s) => studentHasAESH(s)).length;

  const maxAeshPerClass = aeshCount > 0 ? 3 : 3;
  const aeshPoolCount =
    aeshCount > 0
      ? Math.max(1, Math.min(safeClasses, Math.ceil(aeshCount / maxAeshPerClass)))
      : Math.min(safeClasses, 2);

  const adjustedMaxAesh =
    aeshCount > 0 && aeshPoolCount * maxAeshPerClass < aeshCount
      ? Math.ceil(aeshCount / aeshPoolCount)
      : maxAeshPerClass;

  const maxUlisPerClass =
    ulisCount > 0 ? Math.max(2, Math.ceil(ulisCount / safeClasses)) : 2;

  return {
    ulisStrategy: 'balance',
    maxUlisPerClass,
    aeshStrategy: 'group',
    aeshPoolCount,
    maxAeshPerClass: adjustedMaxAesh,
  };
}

export interface CompatibilityResult {
  compatible: boolean;
  reasons: string[];
  /** Secondary options (Option 2 = probable, Option 3 = si possible) not offered in this division */
  droppedOptionalOptions?: Array<{ option: SchoolOption; rank: 2 | 3 }>;
}

/**
 * Hierarchical option rules:
 * - Option 1 (index 0): Obligation -> hard requirement (compatible = false if missing)
 * - Option 2 (index 1): Probable -> strongly prioritized in scoring, soft on hard compatibility
 * - Option 3 (index 2): Que si possible -> low-weight tie-breaker, never blocks compatibility
 */
export function isStudentCompatibleWithClass(
  student: Student,
  config: ClassConfig
): CompatibilityResult {
  const reasons: string[] = [];
  const droppedOptionalOptions: Array<{ option: SchoolOption; rank: 2 | 3 }> = [];

  if (config.allowedLV2.length > 0 && !config.allowedLV2.includes(student.lv2)) {
    reasons.push(`LV2 ${student.lv2} non proposée`);
  }

  if (student.cham && !config.hasCHAM) {
    reasons.push('CHAM non proposée');
  }

  student.options.forEach((opt, idx) => {
    if (!config.allowedOptions.includes(opt)) {
      if (idx === 0) {
        reasons.push(`Option 1 (${opt}) non proposée`);
      } else if (idx === 1) {
        droppedOptionalOptions.push({ option: opt, rank: 2 });
      } else {
        droppedOptionalOptions.push({ option: opt, rank: 3 });
      }
    }
  });

  if (studentHasULIS(student) && config.acceptsULIS === false) {
    reasons.push('Accueil ULIS non ouvert dans cette division');
  }

  if (studentHasAESH(student) && config.acceptsAESH === false) {
    reasons.push('Accueil AESH non ouvert dans cette division');
  }

  return {
    compatible: reasons.length === 0,
    reasons,
    droppedOptionalOptions,
  };
}

export function findUncoveredStudents(
  students: Student[],
  configs: ClassConfig[]
): Array<{ student: Student; missingSummary: string }> {
  const uncovered: Array<{ student: Student; missingSummary: string }> = [];
  for (const student of students) {
    const anyMatch = configs.some((c) => isStudentCompatibleWithClass(student, c).compatible);
    if (!anyMatch) {
      const profileParts = [
        student.lv2,
        student.cham ? 'CHAM' : null,
        student.options[0] ? `Opt.1 ${student.options[0]}` : null,
        studentHasULIS(student) ? 'ULIS' : null,
        studentHasAESH(student) ? 'AESH' : null,
      ].filter(Boolean);
      uncovered.push({
        student,
        missingSummary: profileParts.join(' + '),
      });
    }
  }
  return uncovered;
}

export interface OptionCrossingFilter {
  lv2: string | null;
  cham: boolean;
  options: SchoolOption[];
  onlyCumulative: boolean;
}

export interface OptionCrossingStudentItem {
  student: Student;
  /** Divisions satisfying LV2 + CHAM + ALL student options (1, 2, 3) */
  fullMatchClasses: ClassConfig[];
  /** Divisions satisfying LV2 + CHAM + Option 1 (obligation) */
  option1MatchClasses: ClassConfig[];
  /** Divisions satisfying LV2 + CHAM + Option 1 + Option 2 (when >= 2 options) */
  option12MatchClasses: ClassConfig[];
  /** Feasibility status under the current division matrix */
  status: 'full' | 'partial_opt2' | 'partial_opt3' | 'blocked';
}

export interface OptionCrossingAnalysis {
  matchingStudents: OptionCrossingStudentItem[];
  /** Divisions that host every checked criterion simultaneously */
  crossingCompatibleClasses: ClassConfig[];
  /** Undirected separation pairs among matchingStudents */
  internalConflictsCount: number;
  /** Student IDs involved in an internal conflict within matchingStudents */
  internalConflictStudentIds: string[];
  /** Whether any filter checkbox is active */
  hasActiveFilter: boolean;
}

export function analyzeOptionCrossing(
  students: Student[],
  configs: ClassConfig[],
  filter: OptionCrossingFilter
): OptionCrossingAnalysis {
  const hasActiveFilter =
    Boolean(filter.lv2) ||
    filter.cham ||
    filter.options.length > 0 ||
    filter.onlyCumulative;

  const filtered = students
    .filter((s) => {
      if (filter.lv2 && s.lv2 !== filter.lv2) return false;
      if (filter.cham && !s.cham) return false;
      if (filter.options.length > 0 && !filter.options.every((opt) => s.options.includes(opt))) {
        return false;
      }
      if (filter.onlyCumulative) {
        const cumulativeCount = s.options.length + (s.cham ? 1 : 0);
        if (cumulativeCount < 2) return false;
      } else if (!hasActiveFilter) {
        // Default view when nothing is checked: focus on students with at least one option or CHAM
        if (!s.cham && s.options.length === 0) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aCumul = a.options.length + (a.cham ? 1 : 0);
      const bCumul = b.options.length + (b.cham ? 1 : 0);
      if (bCumul !== aCumul) return bCumul - aCumul;
      return (
        a.lastName.localeCompare(b.lastName, 'fr') ||
        a.firstName.localeCompare(b.firstName, 'fr')
      );
    });

  const crossingCompatibleClasses = configs.filter((c) => {
    if (filter.lv2 && c.allowedLV2.length > 0 && !c.allowedLV2.includes(filter.lv2)) return false;
    if (filter.cham && !c.hasCHAM) return false;
    if (!filter.options.every((opt) => c.allowedOptions.includes(opt))) return false;
    return true;
  });

  const matchingStudents: OptionCrossingStudentItem[] = filtered.map((student) => {
    const option1MatchClasses = configs.filter(
      (c) => isStudentCompatibleWithClass(student, c).compatible
    );
    const fullMatchClasses = option1MatchClasses.filter((c) =>
      student.options.every((opt) => c.allowedOptions.includes(opt))
    );
    const option12MatchClasses = option1MatchClasses.filter((c) =>
      student.options.slice(0, 2).every((opt) => c.allowedOptions.includes(opt))
    );

    let status: OptionCrossingStudentItem['status'];
    if (option1MatchClasses.length === 0) {
      status = 'blocked';
    } else if (fullMatchClasses.length > 0) {
      status = 'full';
    } else if (student.options.length >= 3 && option12MatchClasses.length > 0) {
      // Option 1 + Option 2 covered; only Option 3 ("si possible") is dropped
      status = 'partial_opt3';
    } else {
      // Option 1 covered; Option 2 ("probable") cannot be combined in current matrix
      status = 'partial_opt2';
    }

    return {
      student,
      fullMatchClasses,
      option1MatchClasses,
      option12MatchClasses,
      status,
    };
  });

  const matchingIds = new Set(filtered.map((s) => s.id));
  const seenPairs = new Set<string>();
  const conflictIds = new Set<string>();
  for (const s of filtered) {
    for (const otherId of s.separateFromIds) {
      if (!matchingIds.has(otherId)) continue;
      seenPairs.add([s.id, otherId].sort().join('::'));
      conflictIds.add(s.id);
      conflictIds.add(otherId);
    }
  }

  return {
    matchingStudents,
    crossingCompatibleClasses,
    internalConflictsCount: seenPairs.size,
    internalConflictStudentIds: Array.from(conflictIds),
    hasActiveFilter,
  };
}

export function getStudentProfileComboKey(
  student: Pick<Student, 'lv2' | 'cham' | 'options'>
): string {
  const sortedOpts = [...student.options].sort();
  return `${student.lv2}|${student.cham ? 'CHAM' : ''}|${sortedOpts.join('+')}`;
}

export function getStudentsForProfileCombo(students: Student[], comboKey: string): Student[] {
  return students
    .filter((s) => getStudentProfileComboKey(s) === comboKey)
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName, 'fr') ||
        a.firstName.localeCompare(b.firstName, 'fr')
    );
}

export function analyzeCohortStats(students: Student[]): CohortStats {
  const levelCounts: Record<AcademicLevel, number> = { '+': 0, '=': 0, '-': 0 };
  const lv2Counts: Record<string, number> = {};
  const chamByLv2: Record<string, number> = {};
  const aeshByLv2: Record<string, number> = {};
  const ulisByLv2: Record<string, number> = {};
  const optionCounts: Record<SchoolOption, number> = { Sciences: 0, LCA: 0, LCE: 0 };

  let femaleCount = 0;
  let maleCount = 0;
  let rougeCount = 0;
  let chamTotal = 0;
  let supportCount = 0;
  let ulisCount = 0;
  let aeshCount = 0;
  let ulisAndAeshCount = 0;
  let upe2aCount = 0;
  let studentsWithWishesCount = 0;
  let gradedCount = 0;
  let gradeSum = 0;
  let hasVieScolaireData = false;
  let totalAbsencesHalfDays = 0;
  let totalTardies = 0;
  let totalPunishments = 0;
  let totalSanctions = 0;

  const sepPairs = new Set<string>();
  const comboMap = new Map<string, CohortProfileCombo>();

  for (const s of students) {
    if (s.gender === 'F') femaleCount++;
    else maleCount++;

    if (s.isRouge) rougeCount++;
    levelCounts[s.level]++;

    if (typeof s.averageGrade === 'number' && Number.isFinite(s.averageGrade)) {
      gradedCount++;
      gradeSum += s.averageGrade;
    }
    if (
      s.absencesHalfDays !== undefined ||
      s.tardiesCount !== undefined ||
      s.punishmentsCount !== undefined ||
      s.sanctionsCount !== undefined
    ) {
      hasVieScolaireData = true;
      totalAbsencesHalfDays += s.absencesHalfDays ?? 0;
      totalTardies += s.tardiesCount ?? 0;
      totalPunishments += s.punishmentsCount ?? 0;
      totalSanctions += s.sanctionsCount ?? 0;
    }

    lv2Counts[s.lv2] = (lv2Counts[s.lv2] ?? 0) + 1;

    if (s.cham) {
      chamTotal++;
      chamByLv2[s.lv2] = (chamByLv2[s.lv2] ?? 0) + 1;
    }

    for (const opt of s.options) {
      optionCounts[opt]++;
    }

    if (s.support.trim().length > 0) supportCount++;
    const hasUlis = studentHasULIS(s);
    const hasAesh = studentHasAESH(s);
    if (hasUlis) {
      ulisCount++;
      ulisByLv2[s.lv2] = (ulisByLv2[s.lv2] ?? 0) + 1;
    }
    if (hasAesh) {
      aeshCount++;
      aeshByLv2[s.lv2] = (aeshByLv2[s.lv2] ?? 0) + 1;
    }
    if (hasUlis && hasAesh) ulisAndAeshCount++;
    if (studentHasUPE2A(s)) upe2aCount++;

    if (s.wishIds.length > 0) studentsWithWishesCount++;

    for (const otherId of s.separateFromIds) {
      const pairKey = [s.id, otherId].sort().join('::');
      sepPairs.add(pairKey);
    }

    const sortedOpts = [...s.options].sort();
    const comboKey = getStudentProfileComboKey(s);
    const existing = comboMap.get(comboKey);
    if (existing) {
      existing.count++;
      if (s.isRouge) existing.rougeCount++;
      if (s.gender === 'F') existing.femaleCount++;
      else existing.maleCount++;
      if (hasUlis) existing.ulisCount = (existing.ulisCount ?? 0) + 1;
      if (hasAesh) existing.aeshCount = (existing.aeshCount ?? 0) + 1;
      if (hasUlis && hasAesh) existing.ulisAndAeshCount = (existing.ulisAndAeshCount ?? 0) + 1;
    } else {
      comboMap.set(comboKey, {
        key: comboKey,
        lv2: s.lv2,
        cham: s.cham,
        options: sortedOpts,
        count: 1,
        rougeCount: s.isRouge ? 1 : 0,
        femaleCount: s.gender === 'F' ? 1 : 0,
        maleCount: s.gender === 'M' ? 1 : 0,
        ulisCount: hasUlis ? 1 : 0,
        aeshCount: hasAesh ? 1 : 0,
        ulisAndAeshCount: hasUlis && hasAesh ? 1 : 0,
      });
    }
  }

  const profileCombos = Array.from(comboMap.values()).sort((a, b) => b.count - a.count);

  // Group unique undirected separation pairs by their shared restrictive profile constraints
  const byId = new Map(students.map((s) => [s.id, s]));
  const clusterMap = new Map<string, ConflictCluster>();
  for (const pairKey of sepPairs) {
    const [idA, idB] = pairKey.split('::');
    const a = byId.get(idA);
    const b = byId.get(idB);
    if (!a || !b) continue;

    const sharedParts: string[] = [];
    let sharedKey = 'mixed';

    if (a.lv2 === b.lv2) {
      sharedParts.push(a.lv2);
      sharedKey = a.lv2;
    }
    if (a.cham && b.cham) {
      sharedParts.push('CHAM');
      if (sharedKey === 'mixed' || sharedKey === 'Esp2') sharedKey = 'CHAM';
    }
    for (const opt of ['LCA', 'LCE'] as const) {
      if (a.options.includes(opt) && b.options.includes(opt)) {
        sharedParts.push(opt);
        if (sharedKey === 'mixed' || sharedKey === 'Esp2') sharedKey = opt;
      }
    }

    const label =
      sharedParts.length > 0
        ? sharedParts.join(' + ')
        : `Inter-LV2 (${[a.lv2, b.lv2].sort().join(' ↔ ')})`;

    const existing = clusterMap.get(label);
    if (existing) {
      existing.pairCount++;
    } else {
      clusterMap.set(label, { label, sharedKey, pairCount: 1 });
    }
  }

  const conflictClusters = Array.from(clusterMap.values()).sort(
    (a, b) => b.pairCount - a.pairCount || a.label.localeCompare(b.label, 'fr')
  );

  return {
    total: students.length,
    femaleCount,
    maleCount,
    rougeCount,
    levelCounts,
    lv2Counts,
    chamTotal,
    chamByLv2,
    optionCounts,
    supportCount,
    ulisCount,
    aeshCount,
    ulisAndAeshCount,
    upe2aCount,
    aeshByLv2,
    ulisByLv2,
    separationPairsCount: sepPairs.size,
    conflictClusters,
    studentsWithWishesCount,
    profileCombos,
    gradedCount,
    cohortAverageGrade:
      gradedCount > 0 ? Math.round((gradeSum / gradedCount) * 100) / 100 : null,
    hasVieScolaireData,
    totalAbsencesHalfDays,
    totalTardies,
    totalPunishments,
    totalSanctions,
    avgAbsencesHalfDays:
      students.length > 0
        ? Math.round((totalAbsencesHalfDays / students.length) * 10) / 10
        : 0,
    avgTardies:
      students.length > 0 ? Math.round((totalTardies / students.length) * 10) / 10 : 0,
    avgPunishments:
      students.length > 0
        ? Math.round((totalPunishments / students.length) * 10) / 10
        : 0,
    avgSanctions:
      students.length > 0
        ? Math.round((totalSanctions / students.length) * 100) / 100
        : 0,
  };
}

/**
 * Derive a concise French explanation of why a separation pair (a, b) is structurally locked
 * into a single division under the current class configuration.
 */
export function describeStructuralLockReason(
  a: Student,
  b: Student,
  lockedConfig: ClassConfig,
  allConfigs: ClassConfig[]
): string {
  // Check if a single shared feature exists ONLY in lockedConfig
  if (
    a.lv2 === b.lv2 &&
    allConfigs.filter((c) => c.allowedLV2.includes(a.lv2)).length === 1
  ) {
    return `Seule ${lockedConfig.name} propose ${a.lv2}`;
  }
  if (a.cham && b.cham && allConfigs.filter((c) => c.hasCHAM).length === 1) {
    return `Seule ${lockedConfig.name} propose CHAM`;
  }
  for (const opt of ALL_SCHOOL_OPTIONS) {
    if (
      a.options.includes(opt) &&
      b.options.includes(opt) &&
      allConfigs.filter((c) => c.allowedOptions.includes(opt)).length === 1
    ) {
      return `Seule ${lockedConfig.name} propose l'option ${opt}`;
    }
  }

  const formatRestrictiveProfile = (s: Student): string => {
    const parts: string[] = [];
    if (allConfigs.some((c) => !c.allowedLV2.includes(s.lv2))) {
      parts.push(s.lv2);
    }
    if (s.cham && allConfigs.some((c) => !c.hasCHAM)) {
      parts.push('CHAM');
    }
    for (const opt of s.options) {
      if (allConfigs.some((c) => !c.allowedOptions.includes(opt))) {
        parts.push(opt);
      }
    }
    if (studentHasULIS(s) && allConfigs.some((c) => c.acceptsULIS === false)) {
      parts.push('ULIS');
    }
    if (studentHasAESH(s) && allConfigs.some((c) => c.acceptsAESH === false)) {
      parts.push('AESH');
    }
    return parts.length > 0 ? parts.join(' + ') : s.lv2;
  };

  const profA = formatRestrictiveProfile(a);
  const profB = formatRestrictiveProfile(b);
  if (profA === profB) {
    return `Seule ${lockedConfig.name} propose ${profA}`;
  }
  return `Seule ${lockedConfig.name} accueille ${profA} et ${profB}`;
}

/**
 * Detects separation conflicts that are mathematically unavoidable under the given class
 * configuration (both students have only 1 compatible class, and it is the same one),
 * and computes top 1-click structure adjustments that unlock the most conflicts.
 */
export function analyzeStructuralConflicts(
  students: Student[],
  configs: ClassConfig[]
): StructuralConflictReport {
  if (students.length === 0 || configs.length === 0) {
    return { totalLocked: 0, byClass: {}, items: [], unlockSuggestions: [] };
  }

  const byId = new Map(students.map((s) => [s.id, s]));
  const compatByStudent = new Map<string, ClassConfig[]>();
  for (const s of students) {
    compatByStudent.set(
      s.id,
      configs.filter((c) => isStudentCompatibleWithClass(s, c).compatible)
    );
  }

  const seenPairs = new Set<string>();
  const items: StructuralConflictItem[] = [];
  const byClass: Record<string, number> = {};
  const lockedStudentPairs: Array<[Student, Student]> = [];

  for (const s of students) {
    for (const sepId of s.separateFromIds) {
      const other = byId.get(sepId);
      if (!other || other.id === s.id) continue;
      const pairKey = [s.id, other.id].sort().join('::');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const compatA = compatByStudent.get(s.id) ?? [];
      const compatB = compatByStudent.get(other.id) ?? [];
      if (compatA.length === 1 && compatB.length === 1 && compatA[0].id === compatB[0].id) {
        const lockedCfg = compatA[0];
        const [first, second] =
          s.fullName.localeCompare(other.fullName, 'fr') <= 0 ? [s, other] : [other, s];
        lockedStudentPairs.push([first, second]);
        byClass[lockedCfg.id] = (byClass[lockedCfg.id] ?? 0) + 1;
        items.push({
          studentAId: first.id,
          studentAName: first.fullName,
          studentBId: second.id,
          studentBName: second.fullName,
          lockedClassId: lockedCfg.id,
          lockedClassName: lockedCfg.name,
          lockReason: describeStructuralLockReason(first, second, lockedCfg, configs),
        });
      }
    }
  }

  if (items.length === 0) {
    return { totalLocked: 0, byClass, items, unlockSuggestions: [] };
  }

  // Evaluate 1-change structure mutations to find the highest-impact conflict unlocks
  const involvedStudents = Array.from(
    new Map(lockedStudentPairs.flatMap(([a, b]) => [[a.id, a], [b.id, b]])).values()
  );

  const countStillLocked = (testConfigs: ClassConfig[]): number => {
    let still = 0;
    for (const [a, b] of lockedStudentPairs) {
      const cA = testConfigs.filter((c) => isStudentCompatibleWithClass(a, c).compatible);
      const cB = testConfigs.filter((c) => isStudentCompatibleWithClass(b, c).compatible);
      if (cA.length === 1 && cB.length === 1 && cA[0].id === cB[0].id) {
        still++;
      }
    }
    return still;
  };

  const involvedLv2s = Array.from(new Set(involvedStudents.map((s) => s.lv2)));
  const involvedHasCham = involvedStudents.some((s) => s.cham);
  const involvedOpts = ALL_SCHOOL_OPTIONS.filter((opt) =>
    involvedStudents.some((s) => s.options.includes(opt))
  );
  const involvedHasUlis = involvedStudents.some((s) => studentHasULIS(s));
  const involvedHasAesh = involvedStudents.some((s) => studentHasAESH(s));

  type RankedSuggestion = StructuralUnlockSuggestion & { tieBreakWeight: number };
  const rawSuggestions: RankedSuggestion[] = [];

  const classComplexity = (c: ClassConfig): number =>
    c.allowedLV2.length + (c.hasCHAM ? 2 : 0) + c.allowedOptions.length;

  for (const cfg of configs) {
    // 1. LV2 openings
    for (const lv2 of involvedLv2s) {
      if (cfg.allowedLV2.includes(lv2)) continue;
      const mutated = configs.map((c) =>
        c.id === cfg.id ? { ...c, allowedLV2: [...c.allowedLV2, lv2].sort() } : c
      );
      const remaining = countStillLocked(mutated);
      const unlocked = items.length - remaining;
      if (unlocked > 0) {
        rawSuggestions.push({
          classId: cfg.id,
          className: cfg.name,
          featureType: 'lv2',
          featureValue: lv2,
          label: `Ouvrir ${lv2} en ${cfg.name}`,
          unlockedCount: unlocked,
          remainingConflicts: remaining,
          tieBreakWeight: 10 + classComplexity(cfg),
        });
      }
    }

    // 2. Option openings
    for (const opt of involvedOpts) {
      if (cfg.allowedOptions.includes(opt)) continue;
      const mutated = configs.map((c) =>
        c.id === cfg.id
          ? {
              ...c,
              allowedOptions: ALL_SCHOOL_OPTIONS.filter(
                (o) => o === opt || c.allowedOptions.includes(o)
              ),
            }
          : c
      );
      const remaining = countStillLocked(mutated);
      const unlocked = items.length - remaining;
      if (unlocked > 0) {
        rawSuggestions.push({
          classId: cfg.id,
          className: cfg.name,
          featureType: 'option',
          featureValue: opt,
          label: `Ouvrir ${opt} en ${cfg.name}`,
          unlockedCount: unlocked,
          remainingConflicts: remaining,
          tieBreakWeight: 5 + classComplexity(cfg),
        });
      }
    }

    // 3. CHAM opening (higher EDT cost -> slightly higher tieBreakWeight)
    if (involvedHasCham && !cfg.hasCHAM) {
      const mutated = configs.map((c) => (c.id === cfg.id ? { ...c, hasCHAM: true } : c));
      const remaining = countStillLocked(mutated);
      const unlocked = items.length - remaining;
      if (unlocked > 0) {
        rawSuggestions.push({
          classId: cfg.id,
          className: cfg.name,
          featureType: 'cham',
          featureValue: 'CHAM',
          label: `Ouvrir CHAM en ${cfg.name}`,
          unlockedCount: unlocked,
          remainingConflicts: remaining,
          tieBreakWeight: 25 + classComplexity(cfg),
        });
      }
    }

    // 4. ULIS / AESH openings
    if (involvedHasUlis && cfg.acceptsULIS === false) {
      const mutated = configs.map((c) => (c.id === cfg.id ? { ...c, acceptsULIS: true } : c));
      const remaining = countStillLocked(mutated);
      const unlocked = items.length - remaining;
      if (unlocked > 0) {
        rawSuggestions.push({
          classId: cfg.id,
          className: cfg.name,
          featureType: 'ulis',
          featureValue: 'ULIS',
          label: `Autoriser ULIS en ${cfg.name}`,
          unlockedCount: unlocked,
          remainingConflicts: remaining,
          tieBreakWeight: 8 + classComplexity(cfg),
        });
      }
    }
    if (involvedHasAesh && cfg.acceptsAESH === false) {
      const mutated = configs.map((c) => (c.id === cfg.id ? { ...c, acceptsAESH: true } : c));
      const remaining = countStillLocked(mutated);
      const unlocked = items.length - remaining;
      if (unlocked > 0) {
        rawSuggestions.push({
          classId: cfg.id,
          className: cfg.name,
          featureType: 'aesh',
          featureValue: 'AESH',
          label: `Autoriser AESH en ${cfg.name}`,
          unlockedCount: unlocked,
          remainingConflicts: remaining,
          tieBreakWeight: 12 + classComplexity(cfg),
        });
      }
    }
  }

  rawSuggestions.sort(
    (a, b) =>
      b.unlockedCount - a.unlockedCount ||
      a.tieBreakWeight - b.tieBreakWeight ||
      a.className.localeCompare(b.className, 'fr')
  );

  // Deduplicate by (featureType + featureValue) keeping the best target class per feature
  const seenFeature = new Set<string>();
  const unlockSuggestions: StructuralUnlockSuggestion[] = [];
  for (const s of rawSuggestions) {
    const fKey = `${s.featureType}:${s.featureValue}`;
    if (seenFeature.has(fKey)) continue;
    seenFeature.add(fKey);
    unlockSuggestions.push({
      classId: s.classId,
      className: s.className,
      featureType: s.featureType,
      featureValue: s.featureValue,
      label: s.label,
      unlockedCount: s.unlockedCount,
      remainingConflicts: s.remainingConflicts,
    });
    if (unlockSuggestions.length >= 3) break;
  }

  return {
    totalLocked: items.length,
    byClass,
    items,
    unlockSuggestions,
  };
}

/**
 * Derive smart default class configs for a given cohort & target number of classes.
 * If the imported file already defines exact classes matching `targetCount`,
 * infer their LV2/CHAM/options so the starting configuration matches reality.
 * Otherwise construct a balanced configuration covering 100% of student profiles.
 */
export function buildSmartDefaultConfigs(
  students: Student[],
  targetCount?: number
): ClassConfig[] {
  const existingNames = Array.from(
    new Set(students.map((s) => s.assignedClass || s.initialClass).filter(Boolean))
  ).sort();

  const inferredCount =
    existingNames.length > 0
      ? existingNames.length
      : students.length > 0
        ? Math.max(2, Math.min(8, Math.round(students.length / 26)))
        : 4;
  const count = Math.max(2, Math.min(10, targetCount ?? inferredCount));
  const avgSize = students.length > 0 ? Math.ceil(students.length / count) + 2 : 28;

  // Detect level prefix (e.g. "4" from "4A")
  const prefixMatch = existingNames[0]?.match(/^(\d+)/);
  const levelPrefix = prefixMatch ? prefixMatch[1] : '4';

  // Case 1: Match existing classes from the uploaded file
  if (existingNames.length === count && existingNames.length > 0) {
    return existingNames.map((name) => {
      const members = students.filter((s) => (s.assignedClass || s.initialClass) === name);
      const lv2Set = new Set<LV2Option>(members.map((m) => m.lv2));
      const hasCHAM = members.some((m) => m.cham);
      const optSet = new Set<SchoolOption>();
      for (const m of members) {
        for (const o of m.options) optSet.add(o);
      }

      return {
        id: name,
        name,
        allowedLV2: lv2Set.size > 0 ? Array.from(lv2Set).sort() : ['Esp2'],
        hasCHAM,
        allowedOptions: ALL_SCHOOL_OPTIONS.filter((o) => optSet.has(o)),
        acceptsULIS: true,
        acceptsAESH: true,
        maxSize: Math.max(avgSize, members.length + 1),
      };
    });
  }

  // Case 2: Generate an EDT-viable set of `count` classes covering 100% of cohort profiles
  // Following real collège barrette rules: Ald2/CHAM/LCA/LCE <= 2 classes, Sciences level-wide, flexible buffer class
  const stats = analyzeCohortStats(students);
  const allLv2 = Object.keys(stats.lv2Counts).sort();
  const dominantLv2 =
    Object.entries(stats.lv2Counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Esp2';
  const hasAld2 = (stats.lv2Counts['Ald2'] ?? 0) > 0;
  const aldCount = stats.lv2Counts['Ald2'] ?? 0;

  const letters = 'ABCDEFGHIJ';
  const configs: ClassConfig[] = Array.from({ length: count }, (_, idx) => {
    const name = `${levelPrefix}${letters[idx] ?? idx + 1}`;
    return {
      id: name,
      name,
      allowedLV2: [dominantLv2],
      hasCHAM: false,
      allowedOptions: stats.optionCounts.Sciences > 0 ? ['Sciences'] : [],
      acceptsULIS: true,
      acceptsAESH: true,
      maxSize: avgSize,
    };
  });

  // Allocate Ald2 across 1 or 2 classes max (barrette LV2 synchronisée)
  if (hasAld2) {
    const aldClassesCount = aldCount > avgSize * 0.55 && count >= 3 ? 2 : 1;
    for (let i = 0; i < aldClassesCount; i++) {
      configs[i].allowedLV2 = Array.from(new Set([...configs[i].allowedLV2, 'Ald2'])).sort();
    }
  }
  for (const lv2 of allLv2) {
    if (lv2 !== 'Ald2' && lv2 !== dominantLv2) {
      configs[0].allowedLV2 = Array.from(new Set([...configs[0].allowedLV2, lv2])).sort();
    }
  }

  // Allocate CHAM on max 2 classes (e.g. 4A + 4C) to preserve buffer classes
  if (stats.chamTotal > 0) {
    if ((stats.chamByLv2['Ald2'] ?? 0) > 0) configs[0].hasCHAM = true;
    if ((stats.chamByLv2[dominantLv2] ?? 0) > 0) {
      const targetIdx = count >= 3 ? 2 : count - 1;
      configs[targetIdx].hasCHAM = true;
    } else if (!configs.some((c) => c.hasCHAM)) {
      configs[0].hasCHAM = true;
    }
  }

  // Allocate LCA (2 classes max: 4A + last class) & LCE (2 classes max: 4B + 4C mirror with CHAM)
  if (stats.optionCounts.LCA > 0) {
    configs[0].allowedOptions.push('LCA');
    if (count >= 3) configs[count - 1].allowedOptions.push('LCA');
  }
  if (stats.optionCounts.LCE > 0) {
    if (count >= 2) configs[1].allowedOptions.push('LCE');
    if (count >= 3) configs[2].allowedOptions.push('LCE');
    else configs[0].allowedOptions.push('LCE');
  }

  // Ensure every student profile combo has at least one compatible class
  for (const combo of stats.profileCombos) {
    let target = configs.find(
      (c) =>
        c.allowedLV2.includes(combo.lv2) &&
        (!combo.cham || c.hasCHAM) &&
        combo.options.every((o) => c.allowedOptions.includes(o))
    );
    if (!target) {
      // Pick the class matching LV2 (and CHAM if requested) with fewest options enabled
      const lv2Candidates = configs.filter((c) => c.allowedLV2.includes(combo.lv2));
      const pool = (lv2Candidates.length > 0 ? lv2Candidates : configs).slice();
      pool.sort((a, b) => {
        const aScore =
          (combo.cham && a.hasCHAM ? -5 : 0) + (a.hasCHAM ? 2 : 0) + a.allowedOptions.length;
        const bScore =
          (combo.cham && b.hasCHAM ? -5 : 0) + (b.hasCHAM ? 2 : 0) + b.allowedOptions.length;
        return aScore - bScore;
      });
      target = pool[0];
      if (!target.allowedLV2.includes(combo.lv2)) {
        target.allowedLV2 = [...target.allowedLV2, combo.lv2].sort();
      }
      if (combo.cham) target.hasCHAM = true;
      for (const opt of combo.options) {
        if (!target.allowedOptions.includes(opt)) {
          target.allowedOptions.push(opt);
        }
      }
    }
  }

  // Ensure all options order is normalized
  for (const c of configs) {
    c.allowedOptions = ALL_SCHOOL_OPTIONS.filter((o) => c.allowedOptions.includes(o));
  }

  return configs;
}

/**
 * Check if two students have a separation constraint in either direction.
 */
export function hasSeparationConstraint(a: Student, b: Student): boolean {
  return a.separateFromIds.includes(b.id) || b.separateFromIds.includes(a.id);
}

/**
 * Compute detailed per-class metrics for a given assignment.
 */
export function computeAllClassMetrics(
  students: Student[],
  configs: ClassConfig[]
): ClassMetrics[] {
  const byClass = new Map<string, Student[]>();
  for (const c of configs) byClass.set(c.id, []);
  for (const s of students) {
    if (s.assignedClass && byClass.has(s.assignedClass)) {
      byClass.get(s.assignedClass)!.push(s);
    }
  }

  return configs.map((config) => {
    const members = byClass.get(config.id) ?? [];
    const memberIds = new Set(members.map((m) => m.id));

    let femaleCount = 0;
    let maleCount = 0;
    let rougeCount = 0;
    let levelPlus = 0;
    let levelEqual = 0;
    let levelMinus = 0;
    let gradedCount = 0;
    let gradeSum = 0;
    let absencesHalfDays = 0;
    let tardiesCount = 0;
    let punishmentsCount = 0;
    let sanctionsCount = 0;
    let chamCount = 0;
    let supportCount = 0;
    let ulisCount = 0;
    let aeshCount = 0;
    let upe2aCount = 0;

    const lv2Breakdown: Record<string, number> = {};
    const optionCounts: Record<SchoolOption, number> = { Sciences: 0, LCA: 0, LCE: 0 };
    const incompatibleStudents: Array<{ studentId: string; reasons: string[] }> = [];
    const conflictPairs: Array<{ studentAId: string; studentBId: string; reason: string }> = [];
    const seenPairs = new Set<string>();

    let wishesTotalStudents = 0;
    let wishesSatisfiedStudents = 0;
    const isolatedStudents: string[] = [];

    for (const s of members) {
      if (s.gender === 'F') femaleCount++;
      else maleCount++;

      if (s.isRouge) rougeCount++;
      if (s.level === '+') levelPlus++;
      else if (s.level === '-') levelMinus++;
      else levelEqual++;

      if (typeof s.averageGrade === 'number' && Number.isFinite(s.averageGrade)) {
        gradedCount++;
        gradeSum += s.averageGrade;
      }
      absencesHalfDays += s.absencesHalfDays ?? 0;
      tardiesCount += s.tardiesCount ?? 0;
      punishmentsCount += s.punishmentsCount ?? 0;
      sanctionsCount += s.sanctionsCount ?? 0;

      lv2Breakdown[s.lv2] = (lv2Breakdown[s.lv2] ?? 0) + 1;
      if (s.cham) chamCount++;
      for (const opt of s.options) optionCounts[opt]++;
      if (s.support.trim().length > 0) supportCount++;
      if (studentHasULIS(s)) ulisCount++;
      if (studentHasAESH(s)) aeshCount++;
      if (studentHasUPE2A(s)) upe2aCount++;

      const compat = isStudentCompatibleWithClass(s, config);
      if (!compat.compatible) {
        incompatibleStudents.push({ studentId: s.id, reasons: compat.reasons });
      }

      if (s.wishIds.length > 0) {
        wishesTotalStudents++;
        const hasWishInClass = s.wishIds.some((wid) => memberIds.has(wid));
        if (hasWishInClass) {
          wishesSatisfiedStudents++;
        } else {
          isolatedStudents.push(s.id);
        }
      }

      for (const other of members) {
        if (other.id === s.id) continue;
        if (hasSeparationConstraint(s, other)) {
          const pairKey = [s.id, other.id].sort().join('::');
          if (!seenPairs.has(pairKey)) {
            seenPairs.add(pairKey);
            const reason =
              s.remarks.toLowerCase().includes('pas avec') ||
              other.remarks.toLowerCase().includes('pas avec')
                ? 'Séparation impérative (remarque / conflit)'
                : 'Demande de séparation (« Pas même classe que »)';
            conflictPairs.push({ studentAId: s.id, studentBId: other.id, reason });
          }
        }
      }
    }

    return {
      classId: config.id,
      className: config.name,
      total: members.length,
      maxSize: config.maxSize,
      femaleCount,
      maleCount,
      rougeCount,
      levelPlus,
      levelEqual,
      levelMinus,
      gradedCount,
      averageGrade:
        gradedCount > 0 ? Math.round((gradeSum / gradedCount) * 100) / 100 : null,
      absencesHalfDays,
      tardiesCount,
      punishmentsCount,
      sanctionsCount,
      avgAbsencesHalfDays:
        members.length > 0 ? Math.round((absencesHalfDays / members.length) * 10) / 10 : 0,
      avgTardies:
        members.length > 0 ? Math.round((tardiesCount / members.length) * 10) / 10 : 0,
      avgPunishments:
        members.length > 0 ? Math.round((punishmentsCount / members.length) * 10) / 10 : 0,
      avgSanctions:
        members.length > 0 ? Math.round((sanctionsCount / members.length) * 100) / 100 : 0,
      disciplineLoad: sanctionsCount * 4 + punishmentsCount,
      lv2Breakdown,
      chamCount,
      optionCounts,
      supportCount,
      ulisCount,
      aeshCount,
      upe2aCount,
      conflictPairs,
      incompatibleStudents,
      wishesTotalStudents,
      wishesSatisfiedStudents,
      isolatedStudents,
    };
  });
}

/**
 * Global objective score for an assignment map (higher is better).
 * Respects the exact priority hierarchy:
 * 1. LV2  2. CHAM  3. Élèves "rouge"  4. Options  5. Séparations  6. Affinités + ULIS/AESH + F/G + Niveaux + Effectifs
 */
export function evaluateAssignmentScore(
  students: Student[],
  assignment: Map<string, string>,
  configs: ClassConfig[],
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  supportConfig: SupportConfig = DEFAULT_SUPPORT_CONFIG,
  balanceTargets: BalanceTargetsConfig = DEFAULT_BALANCE_TARGETS,
  mandatoryRules: MandatoryRule[] = []
): number {
  const configById = new Map(configs.map((c) => [c.id, c]));
  const classCount = Math.max(1, configs.length);

  const classMembers = new Map<string, Student[]>();
  for (const c of configs) classMembers.set(c.id, []);

  let totalRouge = 0;
  let totalFemale = 0;
  let totalPlus = 0;
  let totalMinus = 0;
  let totalUlis = 0;
  let totalAesh = 0;
  let totalOtherSupport = 0;
  let totalGraded = 0;
  let totalGradeSum = 0;
  let totalSanctions = 0;
  let totalPunishments = 0;
  let totalAbsences = 0;
  let totalTardies = 0;

  for (const s of students) {
    const cid = assignment.get(s.id);
    if (cid && classMembers.has(cid)) {
      classMembers.get(cid)!.push(s);
    }
    if (s.isRouge) totalRouge++;
    if (s.gender === 'F') totalFemale++;
    if (s.level === '+') totalPlus++;
    if (s.level === '-') totalMinus++;
    if (typeof s.averageGrade === 'number' && Number.isFinite(s.averageGrade)) {
      totalGraded++;
      totalGradeSum += s.averageGrade;
    }
    totalSanctions += s.sanctionsCount ?? 0;
    totalPunishments += s.punishmentsCount ?? 0;
    totalAbsences += s.absencesHalfDays ?? 0;
    totalTardies += s.tardiesCount ?? 0;
    const hasU = studentHasULIS(s);
    const hasA = studentHasAESH(s);
    if (hasU) totalUlis++;
    if (hasA) totalAesh++;
    if (!hasU && !hasA && s.support.trim().length > 0) totalOtherSupport++;
  }

  const idealSize = students.length / classCount;
  const idealRouge = totalRouge / classCount;
  const idealFemaleRatio = students.length > 0 ? totalFemale / students.length : 0.5;
  const idealPlusRatio = students.length > 0 ? totalPlus / students.length : 0.33;
  const idealMinusRatio = students.length > 0 ? totalMinus / students.length : 0.33;
  const idealOtherSupport = totalOtherSupport / classCount;
  const cohortAvgGrade = totalGraded > 0 ? totalGradeSum / totalGraded : null;
  const cohortAvgSanctions = students.length > 0 ? totalSanctions / students.length : 0;
  const cohortAvgPunishments = students.length > 0 ? totalPunishments / students.length : 0;
  const cohortAvgAbsences = students.length > 0 ? totalAbsences / students.length : 0;
  const cohortAvgTardies = students.length > 0 ? totalTardies / students.length : 0;

  const ulisEnabledCount = Math.max(
    1,
    configs.filter((c) => c.acceptsULIS !== false).length
  );
  const aeshEnabledCount = Math.max(
    1,
    configs.filter((c) => c.acceptsAESH !== false).length
  );

  const ulisCountsPerClass: number[] = [];
  const aeshCountsPerClass: number[] = [];
  const classAvgGrades: number[] = [];
  const classAvgPunishments: number[] = [];
  const classAvgSanctions: number[] = [];
  const classAvgAbsences: number[] = [];
  const classAvgTardies: number[] = [];

  let score = 0;

  for (const config of configs) {
    const members = classMembers.get(config.id) ?? [];
    const memberIds = new Set(members.map((m) => m.id));
    const n = members.length;

    // Effectif & maxSize
    const sizeDiff = Math.abs(n - idealSize);
    score -= weights.sizeBalance * sizeDiff * sizeDiff;
    if (n > config.maxSize) {
      score -= (n - config.maxSize) * 1200;
    }

    let rouge = 0;
    let females = 0;
    let plus = 0;
    let minus = 0;
    let classGraded = 0;
    let classGradeSum = 0;
    let classSanctions = 0;
    let classPunishments = 0;
    let classAbsences = 0;
    let classTardies = 0;
    let ulis = 0;
    let aesh = 0;
    let otherSupport = 0;
    const seenConflicts = new Set<string>();

    for (const s of members) {
      // 1. LV2
      if (config.allowedLV2.length > 0 && !config.allowedLV2.includes(s.lv2)) {
        score -= weights.lv2;
      }
      // 2. CHAM
      if (s.cham && !config.hasCHAM) {
        score -= weights.cham;
      }
      // 4. Options (hierarchical: Option 1 = obligation, Option 2 = probable, Option 3 = si possible)
      s.options.forEach((opt, idx) => {
        if (!config.allowedOptions.includes(opt)) {
          if (idx === 0) {
            score -= weights.options;
          } else if (idx === 1) {
            score -= Math.round(weights.options * 0.5);
          } else {
            score -= Math.round(weights.options * 0.08);
          }
        }
      });

      // Per-class hard ULIS / AESH permissions
      const hasU = studentHasULIS(s);
      const hasA = studentHasAESH(s);
      if (hasU && config.acceptsULIS === false) {
        score -= 7000;
      }
      if (hasA && config.acceptsAESH === false) {
        score -= 7000;
      }

      if (s.isRouge) rouge++;
      if (s.gender === 'F') females++;
      if (s.level === '+') plus++;
      if (s.level === '-') minus++;
      if (typeof s.averageGrade === 'number' && Number.isFinite(s.averageGrade)) {
        classGraded++;
        classGradeSum += s.averageGrade;
      }
      classSanctions += s.sanctionsCount ?? 0;
      classPunishments += s.punishmentsCount ?? 0;
      classAbsences += s.absencesHalfDays ?? 0;
      classTardies += s.tardiesCount ?? 0;
      if (hasU) ulis++;
      if (hasA) aesh++;
      if (!hasU && !hasA && s.support.trim().length > 0) otherSupport++;

      // 5. Separations (counted once per undirected pair)
      for (const sepId of s.separateFromIds) {
        if (memberIds.has(sepId)) {
          const key = [s.id, sepId].sort().join('::');
          if (!seenConflicts.has(key)) {
            seenConflicts.add(key);
            score -= weights.separations;
          }
        }
      }

      // 6. Affinities (strong bonus for at least 1 friend, smaller bonus for extra friends)
      if (s.wishIds.length > 0) {
        let matched = 0;
        for (const wid of s.wishIds) {
          if (memberIds.has(wid)) matched++;
        }
        if (matched > 0) {
          score += weights.affinities + (matched - 1) * Math.round(weights.affinities * 0.22);
        } else {
          score -= Math.round(weights.affinities * 0.45);
        }
      }
    }

    ulisCountsPerClass.push(ulis);
    aeshCountsPerClass.push(aesh);

    // Anti-concentration penalty: discourage piling multiple avoidable conflicts into a single class
    if (seenConflicts.size > 1) {
      const excessConflicts = seenConflicts.size - 1;
      score -= excessConflicts * excessConflicts * 180;
    }

    // 3. Rouge balance
    const rougeDiff = Math.abs(rouge - idealRouge);
    score -= weights.rougeBalance * rougeDiff * rougeDiff;
    if (rouge > Math.ceil(idealRouge)) {
      score -= (rouge - Math.ceil(idealRouge)) * weights.rougeBalance * 1.5;
    }

    // 3b. Dedicated Vie scolaire balance (per-student averages: punitions, sanctions, absences, retards)
    const vieScolWeight = weights.vieScolaireBalance ?? weights.rougeBalance;
    if (n > 0) {
      const classAvgSanc = classSanctions / n;
      const classAvgPun = classPunishments / n;
      const classAvgAbs = classAbsences / n;
      const classAvgRet = classTardies / n;

      if (totalSanctions > 0) {
        classAvgSanctions.push(classAvgSanc);
        const sancAvgDiff = Math.abs(classAvgSanc - cohortAvgSanctions);
        score -= vieScolWeight * 90 * sancAvgDiff * sancAvgDiff;
      }
      if (totalPunishments > 0) {
        classAvgPunishments.push(classAvgPun);
        const punAvgDiff = Math.abs(classAvgPun - cohortAvgPunishments);
        score -= vieScolWeight * 1.9 * punAvgDiff * punAvgDiff;
      }
      if (totalAbsences > 0) {
        classAvgAbsences.push(classAvgAbs);
        const absAvgDiff = Math.abs(classAvgAbs - cohortAvgAbsences);
        score -= vieScolWeight * 0.045 * absAvgDiff * absAvgDiff;
      }
      if (totalTardies > 0) {
        classAvgTardies.push(classAvgRet);
        const retAvgDiff = Math.abs(classAvgRet - cohortAvgTardies);
        score -= vieScolWeight * 0.055 * retAvgDiff * retAvgDiff;
      }
    }

    // F/G balance & Academic level / Theoretical Grade Average balance
    if (n > 0) {
      const expectedF = n * idealFemaleRatio;
      const genderDiff = Math.abs(females - expectedF);
      score -= weights.genderBalance * genderDiff * genderDiff;

      if (cohortAvgGrade !== null && classGraded > 0) {
        const classAvg = classGradeSum / classGraded;
        classAvgGrades.push(classAvg);
        const avgDiff = Math.abs(classAvg - cohortAvgGrade);
        score -= weights.levelBalance * 3.8 * avgDiff * avgDiff;
      } else {
        const plusDiff = Math.abs(plus - n * idealPlusRatio);
        const minusDiff = Math.abs(minus - n * idealMinusRatio);
        score -= weights.levelBalance * 0.12 * (plusDiff * plusDiff + minusDiff * minusDiff);
      }
    }

    // ULIS balance when strategy is 'balance' (only across ULIS-enabled classes)
    const supportMult = weights.supportBalance ?? 1;
    if (totalUlis > 0 && supportConfig.ulisStrategy === 'balance' && config.acceptsULIS !== false) {
      const idealUlis = totalUlis / ulisEnabledCount;
      const ulisDiff = Math.abs(ulis - idealUlis);
      score -= 240 * supportMult * ulisDiff * ulisDiff;
    }
    if (ulis > supportConfig.maxUlisPerClass) {
      const over = ulis - supportConfig.maxUlisPerClass;
      score -= 1200 * supportMult * over * over;
    }

    // AESH balance when strategy is 'balance' (only across AESH-enabled classes)
    if (totalAesh > 0 && supportConfig.aeshStrategy === 'balance' && config.acceptsAESH !== false) {
      const idealAesh = totalAesh / aeshEnabledCount;
      const aeshDiff = Math.abs(aesh - idealAesh);
      score -= 260 * supportMult * aeshDiff * aeshDiff;
    }
    if (aesh > supportConfig.maxAeshPerClass) {
      const over = aesh - supportConfig.maxAeshPerClass;
      score -= 1650 * supportMult * over * over;
    }

    // Other support (UPE2A, etc.) gentle balance
    if (totalOtherSupport > 0) {
      const otherDiff = Math.abs(otherSupport - idealOtherSupport);
      score -= 35 * supportMult * otherDiff * otherDiff;
    }
  }

  // Max-Min Spread Ceiling Penalties (configurable targets in Paramètres -> Priorités)
  const vieScolWeightGlobal = weights.vieScolaireBalance ?? weights.rougeBalance;
  if (weights.levelBalance > 0 && classAvgGrades.length >= 2) {
    const gradeSpread = Math.max(...classAvgGrades) - Math.min(...classAvgGrades);
    if (balanceTargets.maxGradeSpread > 0 && gradeSpread > balanceTargets.maxGradeSpread) {
      const over = gradeSpread - balanceTargets.maxGradeSpread;
      score -= weights.levelBalance * (12 * over + 28 * over * over);
    }
  }
  if (vieScolWeightGlobal > 0) {
    if (classAvgPunishments.length >= 2 && balanceTargets.maxPunishmentSpread > 0) {
      const punSpread = Math.max(...classAvgPunishments) - Math.min(...classAvgPunishments);
      if (punSpread > balanceTargets.maxPunishmentSpread) {
        const over = punSpread - balanceTargets.maxPunishmentSpread;
        score -= vieScolWeightGlobal * (6 * over + 16 * over * over);
      }
    }
    if (classAvgSanctions.length >= 2 && balanceTargets.maxSanctionSpread > 0) {
      const sancSpread = Math.max(...classAvgSanctions) - Math.min(...classAvgSanctions);
      if (sancSpread > balanceTargets.maxSanctionSpread) {
        const over = sancSpread - balanceTargets.maxSanctionSpread;
        score -= vieScolWeightGlobal * (80 * over + 300 * over * over);
      }
    }
    if (classAvgAbsences.length >= 2 && balanceTargets.maxAbsenceSpread > 0) {
      const absSpread = Math.max(...classAvgAbsences) - Math.min(...classAvgAbsences);
      if (absSpread > balanceTargets.maxAbsenceSpread) {
        const over = absSpread - balanceTargets.maxAbsenceSpread;
        score -= vieScolWeightGlobal * (0.38 * over + 0.48 * over * over);
      }
    }
    if (classAvgTardies.length >= 2 && balanceTargets.maxTardySpread > 0) {
      const retSpread = Math.max(...classAvgTardies) - Math.min(...classAvgTardies);
      if (retSpread > balanceTargets.maxTardySpread) {
        const over = retSpread - balanceTargets.maxTardySpread;
        score -= vieScolWeightGlobal * (0.45 * over + 0.55 * over * over);
      }
    }
  }

  const supportMultGlobal = weights.supportBalance ?? 1;

  // AESH mutualisé / partagé regrouping across at most `aeshPoolCount` classes
  if (totalAesh > 0 && supportConfig.aeshStrategy === 'group') {
    const targetPoles = Math.max(1, Math.min(aeshEnabledCount, supportConfig.aeshPoolCount));
    const sortedDesc = [...aeshCountsPerClass].sort((a, b) => b - a);
    const activeAeshClasses = sortedDesc.filter((c) => c > 0).length;

    // Smooth gradient: penalize every AESH student sitting outside the top `targetPoles` classes
    let overflowStudents = 0;
    for (let i = targetPoles; i < sortedDesc.length; i++) {
      overflowStudents += sortedDesc[i];
    }
    score -= overflowStudents * 1450 * supportMultGlobal;

    if (activeAeshClasses > targetPoles) {
      score -= (activeAeshClasses - targetPoles) * 550 * supportMultGlobal;
    }

    // Within the top `targetPoles` poles, balance load evenly so each AESH has a manageable group
    const idealPerPole = totalAesh / targetPoles;
    for (let i = 0; i < Math.min(targetPoles, sortedDesc.length); i++) {
      const diff = Math.abs(sortedDesc[i] - idealPerPole);
      score -= 140 * supportMultGlobal * diff * diff;
    }
  }

  // ULIS regrouping when strategy is 'group'
  if (totalUlis > 0 && supportConfig.ulisStrategy === 'group') {
    const targetPoles = Math.max(
      1,
      Math.min(ulisEnabledCount, Math.ceil(totalUlis / Math.max(1, supportConfig.maxUlisPerClass)))
    );
    const sortedDesc = [...ulisCountsPerClass].sort((a, b) => b - a);
    const activeUlisClasses = sortedDesc.filter((c) => c > 0).length;
    let overflowStudents = 0;
    for (let i = targetPoles; i < sortedDesc.length; i++) {
      overflowStudents += sortedDesc[i];
    }
    score -= overflowStudents * 1050 * supportMultGlobal;
    if (activeUlisClasses > targetPoles) {
      score -= (activeUlisClasses - targetPoles) * 400 * supportMultGlobal;
    }
    const idealPerPole = totalUlis / targetPoles;
    for (let i = 0; i < Math.min(targetPoles, sortedDesc.length); i++) {
      const diff = Math.abs(sortedDesc[i] - idealPerPole);
      score -= 110 * supportMultGlobal * diff * diff;
    }
  }

  // Hard mandatory pair obligations (strictly above normal wishes, grades, vie scolaire, and soft separations)
  if (mandatoryRules.length > 0) {
    const brokenMandatory = countBrokenMandatoryRules(mandatoryRules, assignment);
    if (brokenMandatory > 0) {
      score -= brokenMandatory * MANDATORY_RULE_PENALTY;
    }
  }

  // Penalize unassigned students heavily
  for (const s of students) {
    const cid = assignment.get(s.id);
    if (!cid || !configById.has(cid)) {
      score -= 20000;
    }
  }

  return score;
}

/**
 * Simple deterministic PRNG (Mulberry32) so generation is fast, repeatable, and testable.
 */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Run the 6-priority class constitution optimizer.
 * Returns a new Student[] array with updated `assignedClass` values.
 */
export function generateClasses(
  students: Student[],
  configs: ClassConfig[],
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  seed = 42,
  supportConfig: SupportConfig = DEFAULT_SUPPORT_CONFIG,
  balanceTargets: BalanceTargetsConfig = DEFAULT_BALANCE_TARGETS,
  mandatoryRules: MandatoryRule[] = []
): Student[] {
  if (students.length === 0 || configs.length === 0) return students;

  const activeMandatoryRules = normalizeMandatoryRules(mandatoryRules, students);

  // Build compatibility map for each student
  const compatMap = new Map<string, string[]>();
  for (const s of students) {
    const compatIds = configs
      .filter((c) => isStudentCompatibleWithClass(s, c).compatible)
      .map((c) => c.id);
    compatMap.set(s.id, compatIds.length > 0 ? compatIds : configs.map((c) => c.id));
  }

  // Build connected components for 'together' mandatory rules so linked pairs/groups can relocate cleanly as a unit
  const mandatoryInvolvedIds = new Set<string>();
  const togetherAdj = new Map<string, Set<string>>();
  for (const r of activeMandatoryRules) {
    mandatoryInvolvedIds.add(r.studentAId);
    mandatoryInvolvedIds.add(r.studentBId);
    if (r.type === 'together') {
      if (!togetherAdj.has(r.studentAId)) togetherAdj.set(r.studentAId, new Set());
      if (!togetherAdj.has(r.studentBId)) togetherAdj.set(r.studentBId, new Set());
      togetherAdj.get(r.studentAId)!.add(r.studentBId);
      togetherAdj.get(r.studentBId)!.add(r.studentAId);
    }
  }
  const togetherGroups: Array<{ memberIds: string[]; sharedCompatIds: string[] }> = [];
  const visitedTogether = new Set<string>();
  for (const startId of togetherAdj.keys()) {
    if (visitedTogether.has(startId)) continue;
    const queue = [startId];
    visitedTogether.add(startId);
    const comp: string[] = [];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const nxt of togetherAdj.get(curr) ?? []) {
        if (!visitedTogether.has(nxt)) {
          visitedTogether.add(nxt);
          queue.push(nxt);
        }
      }
    }
    if (comp.length >= 2) {
      let shared = compatMap.get(comp[0]) ?? [];
      for (let k = 1; k < comp.length; k++) {
        const cSet = new Set(compatMap.get(comp[k]) ?? []);
        shared = shared.filter((cid) => cSet.has(cid));
      }
      if (shared.length > 0) {
        togetherGroups.push({ memberIds: comp, sharedCompatIds: shared });
      }
    }
  }

  const rng = createRng(seed);

  // Run 4 restarts with slight tie-break randomness and keep the highest-scoring constitution
  let bestAssignment = new Map<string, string>();
  let bestScore = -Infinity;

  const restarts = 4;
  for (let r = 0; r < restarts; r++) {
    const assignment = new Map<string, string>();

    // Phase 1: Most-constrained-first greedy placement (mandatory rules first)
    const ordered = [...students].sort((a, b) => {
      const aMand = mandatoryInvolvedIds.has(a.id) ? 1 : 0;
      const bMand = mandatoryInvolvedIds.has(b.id) ? 1 : 0;
      if (aMand !== bMand) return bMand - aMand;

      const aCompat = compatMap.get(a.id)!.length;
      const bCompat = compatMap.get(b.id)!.length;
      if (aCompat !== bCompat) return aCompat - bCompat;

      // Place CHAM, multi-option, AESH/ULIS, and rouge students earlier
      const aWeight =
        (a.cham ? 10 : 0) +
        a.options.length * 4 +
        (studentHasAESH(a) ? 7 : 0) +
        (studentHasULIS(a) ? 4 : 0) +
        (a.isRouge ? 6 : 0) +
        a.separateFromIds.length * 2;
      const bWeight =
        (b.cham ? 10 : 0) +
        b.options.length * 4 +
        (studentHasAESH(b) ? 7 : 0) +
        (studentHasULIS(b) ? 4 : 0) +
        (b.isRouge ? 6 : 0) +
        b.separateFromIds.length * 2;
      if (aWeight !== bWeight) return bWeight - aWeight;

      return r === 0 ? a.id.localeCompare(b.id) : rng() - 0.5;
    });

    for (const s of ordered) {
      const candidates = compatMap.get(s.id)!;
      let chosen = candidates[0];
      let bestLocal = -Infinity;

      for (const cid of candidates) {
        assignment.set(s.id, cid);
        const partialScore = evaluatePartialPlacement(
          s,
          cid,
          assignment,
          students,
          configs,
          weights,
          supportConfig,
          activeMandatoryRules
        );
        const jitter = r > 0 ? (rng() - 0.5) * 15 : 0;
        if (partialScore + jitter > bestLocal) {
          bestLocal = partialScore + jitter;
          chosen = cid;
        }
      }
      assignment.set(s.id, chosen);
    }

    // Ensure every feasible 'together' group starts united in a mutually compatible class
    for (const grp of togetherGroups) {
      let bestGrpClass = grp.sharedCompatIds[0];
      let bestGrpScore = -Infinity;
      for (const cid of grp.sharedCompatIds) {
        for (const mid of grp.memberIds) assignment.set(mid, cid);
        const sc = evaluateAssignmentScore(
          students,
          assignment,
          configs,
          weights,
          supportConfig,
          balanceTargets,
          activeMandatoryRules
        );
        if (sc > bestGrpScore) {
          bestGrpScore = sc;
          bestGrpClass = cid;
        }
      }
      for (const mid of grp.memberIds) assignment.set(mid, bestGrpClass);
    }

    // Phase 2: Iterative local optimization (direct moves + linked group moves + pairwise swaps)
    let currentScore = evaluateAssignmentScore(
      students,
      assignment,
      configs,
      weights,
      supportConfig,
      balanceTargets,
      activeMandatoryRules
    );
    let improved = true;
    let pass = 0;
    const maxPasses = 16;

    while (improved && pass < maxPasses) {
      improved = false;
      pass++;

      // 2a. Try direct moves for any student with >1 compatible class
      for (const s of students) {
        const compatIds = compatMap.get(s.id)!;
        if (compatIds.length <= 1) continue;
        const origClass = assignment.get(s.id)!;
        let bestMoveClass = origClass;
        let bestMoveScore = currentScore;

        for (const targetCid of compatIds) {
          if (targetCid === origClass) continue;
          assignment.set(s.id, targetCid);
          const candidateScore = evaluateAssignmentScore(
            students,
            assignment,
            configs,
            weights,
            supportConfig,
            balanceTargets,
            activeMandatoryRules
          );
          if (candidateScore > bestMoveScore + 0.01) {
            bestMoveScore = candidateScore;
            bestMoveClass = targetCid;
          }
        }

        if (bestMoveClass !== origClass) {
          assignment.set(s.id, bestMoveClass);
          currentScore = bestMoveScore;
          improved = true;
        } else {
          assignment.set(s.id, origClass);
        }
      }

      // 2a-bis. Try relocating linked 'together' groups together across mutually compatible classes
      for (const grp of togetherGroups) {
        if (grp.sharedCompatIds.length <= 1) continue;
        const origClasses = grp.memberIds.map((mid) => assignment.get(mid)!);
        let bestGrpClass: string | null = null;
        let bestGrpScore = currentScore;

        for (const targetCid of grp.sharedCompatIds) {
          if (origClasses.every((c) => c === targetCid)) continue;
          for (const mid of grp.memberIds) assignment.set(mid, targetCid);
          const candidateScore = evaluateAssignmentScore(
            students,
            assignment,
            configs,
            weights,
            supportConfig,
            balanceTargets,
            activeMandatoryRules
          );
          if (candidateScore > bestGrpScore + 0.01) {
            bestGrpScore = candidateScore;
            bestGrpClass = targetCid;
          }
        }

        if (bestGrpClass) {
          for (const mid of grp.memberIds) assignment.set(mid, bestGrpClass);
          currentScore = bestGrpScore;
          improved = true;
        } else {
          grp.memberIds.forEach((mid, idx) => assignment.set(mid, origClasses[idx]));
        }
      }

      // 2b. Try pairwise swaps between students in different classes
      for (let i = 0; i < students.length; i++) {
        const sA = students[i];
        const clsA = assignment.get(sA.id)!;
        const compatA = compatMap.get(sA.id)!;
        if (compatA.length <= 1) continue;

        let bestPartnerIdx = -1;
        let bestSwapScore = currentScore;

        for (let j = i + 1; j < students.length; j++) {
          const sB = students[j];
          const clsB = assignment.get(sB.id)!;
          if (clsA === clsB) continue;

          // Only consider compatible swaps
          if (!compatA.includes(clsB)) continue;
          if (!compatMap.get(sB.id)!.includes(clsA)) continue;

          assignment.set(sA.id, clsB);
          assignment.set(sB.id, clsA);
          const swapScore = evaluateAssignmentScore(
            students,
            assignment,
            configs,
            weights,
            supportConfig,
            balanceTargets,
            activeMandatoryRules
          );

          if (swapScore > bestSwapScore + 0.01) {
            bestSwapScore = swapScore;
            bestPartnerIdx = j;
          }

          // Revert before testing next j
          assignment.set(sA.id, clsA);
          assignment.set(sB.id, clsB);
        }

        if (bestPartnerIdx !== -1) {
          const sB = students[bestPartnerIdx];
          const clsB = assignment.get(sB.id)!;
          assignment.set(sA.id, clsB);
          assignment.set(sB.id, clsA);
          currentScore = bestSwapScore;
          improved = true;
        }
      }
    }

    if (currentScore > bestScore) {
      bestScore = currentScore;
      bestAssignment = new Map(assignment);
    }
  }

  return students.map((s) => ({
    ...s,
    assignedClass: bestAssignment.get(s.id) ?? configs[0].id,
  }));
}

function evaluatePartialPlacement(
  student: Student,
  targetClassId: string,
  assignment: Map<string, string>,
  allStudents: Student[],
  configs: ClassConfig[],
  weights: PriorityWeights,
  supportConfig: SupportConfig,
  mandatoryRules: MandatoryRule[] = []
): number {
  const classCount = Math.max(1, configs.length);
  const idealSize = allStudents.length / classCount;
  const totalRouge = allStudents.filter((s) => s.isRouge).length;
  const idealRouge = totalRouge / classCount;
  const targetConfig = configs.find((c) => c.id === targetClassId);

  let count = 0;
  let rouge = 0;
  let females = 0;
  let conflicts = 0;
  let wishes = 0;
  let ulisInTarget = 0;
  let aeshInTarget = 0;

  const activeAeshClasses = new Set<string>();

  for (const other of allStudents) {
    if (other.id === student.id) continue;
    const otherCid = assignment.get(other.id);
    if (!otherCid) continue;
    if (studentHasAESH(other)) activeAeshClasses.add(otherCid);
    if (otherCid !== targetClassId) continue;
    count++;
    if (other.isRouge) rouge++;
    if (other.gender === 'F') females++;
    if (studentHasULIS(other)) ulisInTarget++;
    if (studentHasAESH(other)) aeshInTarget++;
    if (hasSeparationConstraint(student, other)) conflicts++;
    if (student.wishIds.includes(other.id) || other.wishIds.includes(student.id)) wishes++;
  }

  let score = 0;
  if (targetConfig) {
    student.options.forEach((opt, idx) => {
      if (!targetConfig.allowedOptions.includes(opt)) {
        if (idx === 0) {
          score -= weights.options;
        } else if (idx === 1) {
          score -= Math.round(weights.options * 0.5);
        } else {
          score -= Math.round(weights.options * 0.08);
        }
      }
    });
  }
  score -= conflicts * weights.separations;
  score += wishes * Math.round(weights.affinities * 0.6);

  // Enforce mandatory pair rules during initial greedy placement
  for (const rule of mandatoryRules) {
    const partnerId =
      rule.studentAId === student.id
        ? rule.studentBId
        : rule.studentBId === student.id
          ? rule.studentAId
          : null;
    if (!partnerId) continue;
    const partnerClass = assignment.get(partnerId);
    if (!partnerClass) continue;
    if (rule.type === 'together') {
      score += partnerClass === targetClassId ? MANDATORY_RULE_PENALTY : -MANDATORY_RULE_PENALTY;
    } else {
      if (partnerClass === targetClassId) score -= MANDATORY_RULE_PENALTY;
    }
  }

  if (student.isRouge) {
    const newRouge = rouge + 1;
    score -= Math.pow(Math.max(0, newRouge - idealRouge), 2) * weights.rougeBalance * 2;
  }

  const supportMultPartial = weights.supportBalance ?? 1;

  if (studentHasAESH(student)) {
    const newAesh = aeshInTarget + 1;
    if (newAesh > supportConfig.maxAeshPerClass) {
      score -= (newAesh - supportConfig.maxAeshPerClass) * 1800 * supportMultPartial;
    } else if (supportConfig.aeshStrategy === 'group') {
      if (aeshInTarget > 0) {
        score += 900 * supportMultPartial;
      } else if (activeAeshClasses.size >= supportConfig.aeshPoolCount) {
        score -= 1500 * supportMultPartial;
      }
    } else {
      score -= aeshInTarget * 260 * supportMultPartial;
    }
  }

  if (studentHasULIS(student)) {
    const newUlis = ulisInTarget + 1;
    if (newUlis > supportConfig.maxUlisPerClass) {
      score -= (newUlis - supportConfig.maxUlisPerClass) * 1400 * supportMultPartial;
    } else if (supportConfig.ulisStrategy === 'balance') {
      score -= ulisInTarget * 240 * supportMultPartial;
    } else if (ulisInTarget > 0) {
      score += 450 * supportMultPartial;
    }
  }

  const newCount = count + 1;
  score -= Math.pow(Math.max(0, newCount - idealSize), 2) * weights.sizeBalance;
  if (targetConfig && newCount > targetConfig.maxSize) {
    score -= (newCount - targetConfig.maxSize) * 1500;
  }

  const newFemales = females + (student.gender === 'F' ? 1 : 0);
  const newMales = newCount - newFemales;
  score -= Math.abs(newFemales - newMales) * 18;

  return score;
}

/**
 * Evaluate all vigilance points across the constituted classes.
 */
export function evaluateVigilance(
  students: Student[],
  configs: ClassConfig[],
  supportConfig: SupportConfig = DEFAULT_SUPPORT_CONFIG,
  mandatoryRules: MandatoryRule[] = []
): VigilanceItem[] {
  const items: VigilanceItem[] = [];
  const metrics = computeAllClassMetrics(students, configs);
  const byId = new Map(students.map((s) => [s.id, s]));

  // 0. Critical: Broken mandatory pair obligations (together / separate)
  if (mandatoryRules.length > 0) {
    const statuses = evaluateMandatoryRulesStatus(mandatoryRules, students, configs);
    for (const st of statuses) {
      if (st.satisfied && st.possible) continue;
      const reasonSuffix = st.rule.reason ? ` (${st.rule.reason})` : '';
      if (!st.possible) {
        items.push({
          id: `mandatory-impossible-${st.rule.id}`,
          severity: 'critical',
          category: 'mandatory',
          title:
            st.rule.type === 'together'
              ? `Obligation « Ensemble » impossible : ${st.studentA.fullName} et ${st.studentB.fullName}`
              : `Obligation « Séparés » bloquée : ${st.studentA.fullName} et ${st.studentB.fullName}`,
          description: `${st.impossibleReason ?? 'Structure incompatible.'}${reasonSuffix}`,
          classId: st.classA || undefined,
          studentIds: [st.studentA.id, st.studentB.id],
          isStructural: true,
          lockReason: st.impossibleReason,
        });
      } else if (!st.satisfied) {
        items.push({
          id: `mandatory-broken-${st.rule.id}`,
          severity: 'critical',
          category: 'mandatory',
          title:
            st.rule.type === 'together'
              ? `Obligation « Ensemble » non respectée : ${st.studentA.fullName} (${st.classA}) et ${st.studentB.fullName} (${st.classB})`
              : `Obligation « Séparés » non respectée en ${st.classA} : ${st.studentA.fullName} et ${st.studentB.fullName}`,
          description:
            st.rule.type === 'together'
              ? `Ces deux élèves doivent obligatoirement être dans la même division${reasonSuffix}. Relancez la génération ou déplacez l’un des deux.`
              : `Ces deux élèves doivent obligatoirement être séparés${reasonSuffix}. Relancez la génération ou effectuez un échange.`,
          classId: st.classA || undefined,
          studentIds: [st.studentA.id, st.studentB.id],
          isStructural: false,
        });
      }
    }
  }

  // 1. Critical: Hard incompatibilities (LV2, CHAM, Options, ULIS/AESH class restrictions)
  for (const m of metrics) {
    for (const inc of m.incompatibleStudents) {
      const stu = byId.get(inc.studentId);
      if (!stu) continue;
      items.push({
        id: `incompat-${m.classId}-${stu.id}`,
        severity: 'critical',
        category: 'incompatibility',
        title: `Contrainte non respectée en ${m.className} : ${stu.fullName}`,
        description: inc.reasons.join(' · '),
        classId: m.classId,
        studentIds: [stu.id],
      });
    }
  }

  // 2. Critical: Separation conflicts in the same class (distinguishing structural vs evitable)
  for (const m of metrics) {
    for (const pair of m.conflictPairs) {
      const a = byId.get(pair.studentAId);
      const b = byId.get(pair.studentBId);
      if (!a || !b) continue;
      const compatA = configs.filter((c) => isStudentCompatibleWithClass(a, c).compatible);
      const compatB = configs.filter((c) => isStudentCompatibleWithClass(b, c).compatible);
      const isStructural =
        compatA.length === 1 &&
        compatB.length === 1 &&
        compatA[0].id === compatB[0].id &&
        compatA[0].id === m.classId;
      const lockReason = isStructural
        ? describeStructuralLockReason(a, b, compatA[0], configs)
        : undefined;
      const extraHint = isStructural
        ? ` — ${lockReason}. Ajustez la structure dans Paramètres pour pouvoir les séparer.`
        : ' — Résoluble directement par échange ou transfert vers une autre classe compatible.';
      items.push({
        id: `conflict-${m.classId}-${pair.studentAId}-${pair.studentBId}`,
        severity: 'critical',
        category: 'conflict',
        title: isStructural
          ? `Conflit structurel en ${m.className} : ${a.fullName} et ${b.fullName}`
          : `Conflit évitable en ${m.className} : ${a.fullName} et ${b.fullName}`,
        description: `${pair.reason}${extraHint}`,
        classId: m.classId,
        studentIds: [a.id, b.id],
        isStructural,
        lockReason,
      });
    }
  }

  // 3. Warning: Rouge imbalance across classes
  if (metrics.length >= 2) {
    const rouges = metrics.map((m) => m.rougeCount);
    const maxR = Math.max(...rouges);
    const minR = Math.min(...rouges);
    if (maxR - minR >= 2) {
      const overloaded = metrics.filter((m) => m.rougeCount === maxR);
      for (const ov of overloaded) {
        const rougeIds = students
          .filter((s) => s.assignedClass === ov.classId && s.isRouge)
          .map((s) => s.id);
        items.push({
          id: `rouge-spread-${ov.classId}`,
          severity: 'warning',
          category: 'rouge',
          title: `Concentration d'élèves « rouge » en ${ov.className} (${ov.rougeCount})`,
          description: `Écart de ${maxR - minR} élèves comportementaux par rapport à la classe la moins chargée (${minR}).`,
          classId: ov.classId,
          studentIds: rougeIds,
        });
      }
    }
  }

  // 4. Warning: Class size overflow or big spread
  if (metrics.length >= 2) {
    const totals = metrics.map((m) => m.total);
    const maxT = Math.max(...totals);
    const minT = Math.min(...totals);
    for (const m of metrics) {
      if (m.total > m.maxSize) {
        items.push({
          id: `size-over-${m.classId}`,
          severity: 'warning',
          category: 'size',
          title: `Effectif maximal dépassé en ${m.className} (${m.total}/${m.maxSize})`,
          description: `Cette division dépasse le plafond configuré de ${m.maxSize} élèves.`,
          classId: m.classId,
          studentIds: [],
        });
      }
    }
    if (maxT - minT >= 4) {
      items.push({
        id: 'size-spread',
        severity: 'warning',
        category: 'size',
        title: `Écart d'effectif important entre divisions (${minT} à ${maxT} élèves)`,
        description: `Un différentiel de ${maxT - minT} élèves existe entre la classe la plus légère et la plus chargée.`,
        studentIds: [],
      });
    }
  }

  // 5. Warning: Gender imbalance within a class (only when cohort actually contains both F and M)
  const cohortHasGirls = metrics.some((m) => m.femaleCount > 0);
  const cohortHasBoys = metrics.some((m) => m.maleCount > 0);
  if (cohortHasGirls && cohortHasBoys) {
    for (const m of metrics) {
      if (m.total >= 10 && Math.abs(m.femaleCount - m.maleCount) >= 7) {
        items.push({
          id: `gender-${m.classId}`,
          severity: 'warning',
          category: 'gender',
          title: `Déséquilibre Filles / Garçons en ${m.className} (${m.femaleCount} F / ${m.maleCount} G)`,
          description: `Écart de ${Math.abs(m.femaleCount - m.maleCount)} élèves entre filles et garçons dans cette classe.`,
          classId: m.classId,
          studentIds: [],
        });
      }
    }
  }

  // 5b. Warning: Pronote theoretical average spread across classes
  const gradedMetrics = metrics.filter(
    (m): m is ClassMetrics & { averageGrade: number } =>
      m.averageGrade !== null && m.gradedCount >= 3
  );
  if (gradedMetrics.length >= 2) {
    const sortedByAvg = [...gradedMetrics].sort((a, b) => a.averageGrade - b.averageGrade);
    const lowest = sortedByAvg[0];
    const highest = sortedByAvg[sortedByAvg.length - 1];
    const spread = Math.round((highest.averageGrade - lowest.averageGrade) * 100) / 100;
    if (spread >= 1.2) {
      items.push({
        id: 'grade-average-spread',
        severity: 'warning',
        category: 'level',
        title: `Écart de moyenne théorique entre divisions (${lowest.averageGrade.toFixed(1).replace('.', ',')} à ${highest.averageGrade.toFixed(1).replace('.', ',')}/20)`,
        description: `${highest.className} atteint ${highest.averageGrade.toFixed(2).replace('.', ',')}/20 contre ${lowest.averageGrade.toFixed(2).replace('.', ',')}/20 en ${lowest.className} (écart de ${spread.toFixed(2).replace('.', ',')} pts).`,
        classId: lowest.classId,
        studentIds: [],
      });
    }
  }

  // 5c. Warning: Pronote sanctions / punitions concentration across classes
  const totalCohortSanctions = metrics.reduce((acc, m) => acc + m.sanctionsCount, 0);
  const totalCohortPunishments = metrics.reduce((acc, m) => acc + m.punishmentsCount, 0);
  if (metrics.length >= 2 && (totalCohortSanctions >= 3 || totalCohortPunishments >= 15)) {
    const sortedByLoad = [...metrics].sort((a, b) => b.disciplineLoad - a.disciplineLoad);
    const heaviest = sortedByLoad[0];
    const lightest = sortedByLoad[sortedByLoad.length - 1];
    const sanctionSpread =
      Math.max(...metrics.map((m) => m.sanctionsCount)) -
      Math.min(...metrics.map((m) => m.sanctionsCount));
    const avgLoad =
      metrics.reduce((acc, m) => acc + m.disciplineLoad, 0) / metrics.length;
    if (
      sanctionSpread >= 3 ||
      (avgLoad >= 8 && heaviest.disciplineLoad >= avgLoad * 1.45 && heaviest.disciplineLoad - lightest.disciplineLoad >= 15)
    ) {
      const topStudentIds = students
        .filter(
          (s) =>
            s.assignedClass === heaviest.classId &&
            ((s.sanctionsCount ?? 0) > 0 || (s.punishmentsCount ?? 0) >= 3)
        )
        .sort(
          (a, b) =>
            (b.sanctionsCount ?? 0) * 4 +
            (b.punishmentsCount ?? 0) -
            ((a.sanctionsCount ?? 0) * 4 + (a.punishmentsCount ?? 0))
        )
        .slice(0, 6)
        .map((s) => s.id);
      items.push({
        id: `discipline-load-${heaviest.classId}`,
        severity: 'warning',
        category: 'discipline',
        title: `Charge disciplinaire élevée en ${heaviest.className} (${heaviest.sanctionsCount} sanc. · ${heaviest.punishmentsCount} pun.)`,
        description: `Concentrée par rapport à ${lightest.className} (${lightest.sanctionsCount} sanc. · ${lightest.punishmentsCount} pun.). Pensez à répartir les élèves les plus sanctionnés.`,
        classId: heaviest.classId,
        studentIds: topStudentIds,
      });
    }
  }

  // 6. Warning: AESH mutualisé / partagé regrouping & capacity + ULIS balance
  const aeshClasses = metrics
    .filter((m) => m.aeshCount > 0)
    .sort((a, b) => a.aeshCount - b.aeshCount);

  if (
    supportConfig.aeshStrategy === 'group' &&
    aeshClasses.length > supportConfig.aeshPoolCount
  ) {
    const smallestClass = aeshClasses[0];
    const targetIds = students
      .filter((s) => s.assignedClass === smallestClass.classId && studentHasAESH(s))
      .map((s) => s.id);
    const repartitionText = aeshClasses
      .map((m) => `${m.className} (${m.aeshCount})`)
      .join(', ');
    items.push({
      id: 'aesh-dispersion',
      severity: 'warning',
      category: 'support',
      title: `AESH mutualisés trop dispersés : ${aeshClasses.length} classes pour ${supportConfig.aeshPoolCount} AESH disponible${supportConfig.aeshPoolCount > 1 ? 's' : ''}`,
      description: `Répartition actuelle : ${repartitionText}. Regroupez les élèves notifiés AESH sur au plus ${supportConfig.aeshPoolCount} division${supportConfig.aeshPoolCount > 1 ? 's' : ''} (max ${supportConfig.maxAeshPerClass} él./AESH).`,
      classId: smallestClass.classId,
      studentIds: targetIds,
    });
  }

  for (const m of metrics) {
    if (m.aeshCount > supportConfig.maxAeshPerClass) {
      const aeshIds = students
        .filter((s) => s.assignedClass === m.classId && studentHasAESH(s))
        .map((s) => s.id);
      items.push({
        id: `aesh-over-${m.classId}`,
        severity: 'warning',
        category: 'support',
        title: `Surcharge AESH en ${m.className} (${m.aeshCount} élèves pour ${supportConfig.maxAeshPerClass} max)`,
        description: `Un(e) AESH mutualisé(e) risque de ne pas pouvoir accompagner ${m.aeshCount} élèves simultanément dans cette division.`,
        classId: m.classId,
        studentIds: aeshIds,
      });
    }

    if (m.ulisCount > supportConfig.maxUlisPerClass) {
      const ulisIds = students
        .filter((s) => s.assignedClass === m.classId && studentHasULIS(s))
        .map((s) => s.id);
      items.push({
        id: `ulis-over-${m.classId}`,
        severity: 'warning',
        category: 'support',
        title: `Plafond ULIS dépassé en ${m.className} (${m.ulisCount}/${supportConfig.maxUlisPerClass})`,
        description: `Cette division compte ${m.ulisCount} élèves ULIS alors que le plafond configuré est de ${supportConfig.maxUlisPerClass}.`,
        classId: m.classId,
        studentIds: ulisIds,
      });
    }
  }

  if (supportConfig.ulisStrategy === 'balance') {
    const ulisEligibleMetrics = metrics.filter((m) => {
      const cfg = configs.find((c) => c.id === m.classId);
      return cfg?.acceptsULIS !== false;
    });
    if (ulisEligibleMetrics.length >= 2) {
      const counts = ulisEligibleMetrics.map((m) => m.ulisCount);
      const maxU = Math.max(...counts);
      const minU = Math.min(...counts);
      if (maxU - minU >= 2) {
        const heavy = ulisEligibleMetrics.filter((m) => m.ulisCount === maxU);
        for (const h of heavy) {
          const ulisIds = students
            .filter((s) => s.assignedClass === h.classId && studentHasULIS(s))
            .map((s) => s.id);
          items.push({
            id: `ulis-balance-${h.classId}`,
            severity: 'warning',
            category: 'support',
            title: `Déséquilibre ULIS en ${h.className} (${h.ulisCount} élèves ULIS)`,
            description: `Écart de ${maxU - minU} élèves ULIS par rapport à la division la moins dotée (${minU}).`,
            classId: h.classId,
            studentIds: ulisIds,
          });
        }
      }
    }
  }

  // 7. Info: Isolated students (requested affinities, 0 satisfied)
  for (const m of metrics) {
    for (const stuId of m.isolatedStudents) {
      const stu = byId.get(stuId);
      if (!stu) continue;
      items.push({
        id: `isolated-${m.classId}-${stu.id}`,
        severity: 'info',
        category: 'affinity',
        title: `Aucun vœu d'affinité respecté en ${m.className} : ${stu.fullName}`,
        description: `Souhaitait être avec : ${stu.wishesRaw.join(', ')}.`,
        classId: m.classId,
        studentIds: [stu.id],
      });
    }
  }

  const order: Record<VigilanceItem['severity'], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return items.sort((a, b) => order[a.severity] - order[b.severity]);
}

function countTotalConflicts(students: Student[], assignment: Map<string, string>): number {
  const seen = new Set<string>();
  let total = 0;
  for (const s of students) {
    const c1 = assignment.get(s.id);
    if (!c1) continue;
    for (const sepId of s.separateFromIds) {
      if (assignment.get(sepId) === c1) {
        const key = [s.id, sepId].sort().join('::');
        if (!seen.has(key)) {
          seen.add(key);
          total++;
        }
      }
    }
  }
  return total;
}

function countSatisfiedWishesStudents(students: Student[], assignment: Map<string, string>): number {
  let count = 0;
  for (const s of students) {
    if (s.wishIds.length === 0) continue;
    const c = assignment.get(s.id);
    if (s.wishIds.some((wid) => assignment.get(wid) === c)) {
      count++;
    }
  }
  return count;
}

function computeRougeSpread(
  students: Student[],
  assignment: Map<string, string>,
  configs: ClassConfig[]
): number {
  const counts = configs.map(
    (c) => students.filter((s) => assignment.get(s.id) === c.id && s.isRouge).length
  );
  return counts.length > 0 ? Math.max(...counts) - Math.min(...counts) : 0;
}

function computeTotalGenderImbalance(
  students: Student[],
  assignment: Map<string, string>,
  configs: ClassConfig[]
): number {
  return configs.reduce((acc, c) => {
    const members = students.filter((s) => assignment.get(s.id) === c.id);
    const f = members.filter((s) => s.gender === 'F').length;
    const m = members.length - f;
    return acc + Math.abs(f - m);
  }, 0);
}

function computeActiveAeshClasses(
  students: Student[],
  assignment: Map<string, string>
): number {
  const active = new Set<string>();
  for (const s of students) {
    if (studentHasAESH(s)) {
      const cid = assignment.get(s.id);
      if (cid) active.add(cid);
    }
  }
  return active.size;
}

/**
 * Compute all swap candidates across other classes for a selected student.
 * Powers the interactive highlight ("proposer les échanges possibles en surbrillance").
 */
export function computeSwapCandidates(
  students: Student[],
  configs: ClassConfig[],
  selectedStudentId: string,
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  supportConfig: SupportConfig = DEFAULT_SUPPORT_CONFIG,
  mandatoryRules: MandatoryRule[] = []
): Map<string, SwapCandidate> {
  const result = new Map<string, SwapCandidate>();
  const selected = students.find((s) => s.id === selectedStudentId);
  if (!selected || !selected.assignedClass) return result;

  const activeMandatory = normalizeMandatoryRules(mandatoryRules, students);
  const configById = new Map(configs.map((c) => [c.id, c]));
  const originConfig = configById.get(selected.assignedClass);
  if (!originConfig) return result;

  const baseAssignment = new Map(students.map((s) => [s.id, s.assignedClass]));
  const baseScore = evaluateAssignmentScore(
    students,
    baseAssignment,
    configs,
    weights,
    supportConfig,
    DEFAULT_BALANCE_TARGETS,
    activeMandatory
  );
  const baseConflicts = countTotalConflicts(students, baseAssignment);
  const baseBrokenMandatory = countBrokenMandatoryRules(activeMandatory, baseAssignment);
  const baseWishes = countSatisfiedWishesStudents(students, baseAssignment);
  const baseRougeSpread = computeRougeSpread(students, baseAssignment, configs);
  const baseGenderImb = computeTotalGenderImbalance(students, baseAssignment, configs);
  const baseAeshClasses = computeActiveAeshClasses(students, baseAssignment);

  for (const target of students) {
    if (target.id === selected.id || !target.assignedClass) continue;
    if (target.assignedClass === selected.assignedClass) continue;

    const targetConfig = configById.get(target.assignedClass);
    if (!targetConfig) continue;

    const selectedIntoTarget = isStudentCompatibleWithClass(selected, targetConfig);
    const targetIntoOrigin = isStudentCompatibleWithClass(target, originConfig);
    const hardCompatible = selectedIntoTarget.compatible && targetIntoOrigin.compatible;
    const incompatibilityReasons = [
      ...selectedIntoTarget.reasons.map((r) => `${selected.firstName} → ${targetConfig.name} : ${r}`),
      ...targetIntoOrigin.reasons.map((r) => `${target.firstName} → ${originConfig.name} : ${r}`),
    ];

    if (!hardCompatible) {
      result.set(target.id, {
        targetStudentId: target.id,
        targetClassId: target.assignedClass,
        tier: 'incompatible',
        scoreDelta: -10000,
        hardCompatible: false,
        incompatibilityReasons,
        conflictsDelta: 0,
        wishesDelta: 0,
        rougeSpreadDelta: 0,
        genderImbalanceDelta: 0,
        highlights: [],
      });
      continue;
    }

    // Evaluate swap
    baseAssignment.set(selected.id, target.assignedClass);
    baseAssignment.set(target.id, selected.assignedClass);

    const newScore = evaluateAssignmentScore(
      students,
      baseAssignment,
      configs,
      weights,
      supportConfig,
      DEFAULT_BALANCE_TARGETS,
      activeMandatory
    );
    const newConflicts = countTotalConflicts(students, baseAssignment);
    const newBrokenMandatory = countBrokenMandatoryRules(activeMandatory, baseAssignment);
    const newWishes = countSatisfiedWishesStudents(students, baseAssignment);
    const newRougeSpread = computeRougeSpread(students, baseAssignment, configs);
    const newGenderImb = computeTotalGenderImbalance(students, baseAssignment, configs);
    const newAeshClasses = computeActiveAeshClasses(students, baseAssignment);

    // Revert
    baseAssignment.set(selected.id, selected.assignedClass);
    baseAssignment.set(target.id, target.assignedClass);

    const scoreDelta = Math.round(newScore - baseScore);
    const conflictsDelta = newConflicts - baseConflicts;
    const mandatoryDelta = newBrokenMandatory - baseBrokenMandatory;
    const wishesDelta = newWishes - baseWishes;
    const rougeSpreadDelta = newRougeSpread - baseRougeSpread;
    const genderImbalanceDelta = newGenderImb - baseGenderImb;
    const aeshClassesDelta = newAeshClasses - baseAeshClasses;

    const highlights: string[] = [];
    if (mandatoryDelta > 0) {
      highlights.push(`Rompt ${mandatoryDelta} obligation${mandatoryDelta > 1 ? 's' : ''}`);
    } else if (mandatoryDelta < 0) {
      highlights.push(`Satisfait ${Math.abs(mandatoryDelta)} obligation${Math.abs(mandatoryDelta) > 1 ? 's' : ''}`);
    }
    if (conflictsDelta < 0) {
      highlights.push(`Résout ${Math.abs(conflictsDelta)} conflit${Math.abs(conflictsDelta) > 1 ? 's' : ''}`);
    } else if (conflictsDelta > 0) {
      highlights.push(`Crée ${conflictsDelta} conflit${conflictsDelta > 1 ? 's' : ''}`);
    }
    if (supportConfig.aeshStrategy === 'group') {
      if (aeshClassesDelta < 0) {
        highlights.push('Regroupe AESH');
      } else if (aeshClassesDelta > 0 && newAeshClasses > supportConfig.aeshPoolCount) {
        highlights.push('Disperse AESH');
      }
    }
    if (wishesDelta > 0) {
      highlights.push(`+${wishesDelta} vœu satisfait`);
    } else if (wishesDelta < 0) {
      highlights.push(`${wishesDelta} vœu`);
    }
    if (rougeSpreadDelta < 0) {
      highlights.push('Améliore rouge');
    } else if (rougeSpreadDelta > 0) {
      highlights.push('Déséquilibre rouge');
    }
    if (genderImbalanceDelta < 0) {
      highlights.push('Améliore F/G');
    } else if (genderImbalanceDelta > 2) {
      highlights.push('Dégrade F/G');
    }
    const droppedOpt2 = [
      ...(selectedIntoTarget.droppedOptionalOptions ?? []).filter((d) => d.rank === 2),
      ...(targetIntoOrigin.droppedOptionalOptions ?? []).filter((d) => d.rank === 2),
    ];
    if (droppedOpt2.length > 0) {
      highlights.push(`Perd Opt.2 (${droppedOpt2.map((d) => d.option).join(', ')})`);
    }
    if (highlights.length === 0) {
      highlights.push('Échange neutre');
    }

    const breaksAeshPool =
      supportConfig.aeshStrategy === 'group' &&
      aeshClassesDelta > 0 &&
      newAeshClasses > supportConfig.aeshPoolCount;

    let tier: SwapTier;
    if (
      mandatoryDelta > 0 ||
      conflictsDelta > 0 ||
      rougeSpreadDelta > 0 ||
      breaksAeshPool ||
      droppedOpt2.length > 0
    ) {
      tier = 'caution';
    } else if (
      mandatoryDelta < 0 ||
      conflictsDelta < 0 ||
      rougeSpreadDelta < 0 ||
      (supportConfig.aeshStrategy === 'group' && aeshClassesDelta < 0) ||
      scoreDelta >= 10 ||
      (wishesDelta > 0 && scoreDelta >= -20)
    ) {
      tier = 'recommended';
    } else {
      tier = 'compatible';
    }

    result.set(target.id, {
      targetStudentId: target.id,
      targetClassId: target.assignedClass,
      tier,
      scoreDelta,
      hardCompatible: true,
      incompatibilityReasons: [],
      conflictsDelta,
      wishesDelta,
      rougeSpreadDelta,
      genderImbalanceDelta,
      highlights,
    });
  }

  return result;
}

/**
 * Compute direct transfer options (moving the selected student to another class without swapping).
 */
export function computeDirectMoveCandidates(
  students: Student[],
  configs: ClassConfig[],
  selectedStudentId: string,
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
  supportConfig: SupportConfig = DEFAULT_SUPPORT_CONFIG,
  mandatoryRules: MandatoryRule[] = []
): DirectMoveCandidate[] {
  const selected = students.find((s) => s.id === selectedStudentId);
  if (!selected) return [];

  const activeMandatory = normalizeMandatoryRules(mandatoryRules, students);
  const baseAssignment = new Map(students.map((s) => [s.id, s.assignedClass]));
  const baseScore = evaluateAssignmentScore(
    students,
    baseAssignment,
    configs,
    weights,
    supportConfig,
    DEFAULT_BALANCE_TARGETS,
    activeMandatory
  );
  const baseConflicts = countTotalConflicts(students, baseAssignment);
  const baseBrokenMandatory = countBrokenMandatoryRules(activeMandatory, baseAssignment);
  const baseWishes = countSatisfiedWishesStudents(students, baseAssignment);
  const baseAeshClasses = computeActiveAeshClasses(students, baseAssignment);

  const candidates: DirectMoveCandidate[] = [];

  for (const targetConfig of configs) {
    if (targetConfig.id === selected.assignedClass) continue;
    const compat = isStudentCompatibleWithClass(selected, targetConfig);
    if (!compat.compatible) {
      candidates.push({
        targetClassId: targetConfig.id,
        tier: 'incompatible',
        scoreDelta: -10000,
        hardCompatible: false,
        incompatibilityReasons: compat.reasons,
        conflictsDelta: 0,
        wishesDelta: 0,
        highlights: compat.reasons,
      });
      continue;
    }

    baseAssignment.set(selected.id, targetConfig.id);
    const newScore = evaluateAssignmentScore(
      students,
      baseAssignment,
      configs,
      weights,
      supportConfig,
      DEFAULT_BALANCE_TARGETS,
      activeMandatory
    );
    const newConflicts = countTotalConflicts(students, baseAssignment);
    const newBrokenMandatory = countBrokenMandatoryRules(activeMandatory, baseAssignment);
    const newWishes = countSatisfiedWishesStudents(students, baseAssignment);
    const newAeshClasses = computeActiveAeshClasses(students, baseAssignment);
    baseAssignment.set(selected.id, selected.assignedClass);

    const scoreDelta = Math.round(newScore - baseScore);
    const conflictsDelta = newConflicts - baseConflicts;
    const mandatoryDelta = newBrokenMandatory - baseBrokenMandatory;
    const wishesDelta = newWishes - baseWishes;
    const aeshClassesDelta = newAeshClasses - baseAeshClasses;

    const highlights: string[] = [];
    if (mandatoryDelta > 0) {
      highlights.push(`Rompt ${mandatoryDelta} obligation${mandatoryDelta > 1 ? 's' : ''}`);
    } else if (mandatoryDelta < 0) {
      highlights.push(`Satisfait ${Math.abs(mandatoryDelta)} obligation${Math.abs(mandatoryDelta) > 1 ? 's' : ''}`);
    }
    if (conflictsDelta < 0) {
      highlights.push(`Résout ${Math.abs(conflictsDelta)} conflit${Math.abs(conflictsDelta) > 1 ? 's' : ''}`);
    } else if (conflictsDelta > 0) {
      highlights.push(`Crée ${conflictsDelta} conflit${conflictsDelta > 1 ? 's' : ''}`);
    }
    if (supportConfig.aeshStrategy === 'group') {
      if (aeshClassesDelta < 0) highlights.push('Regroupe AESH');
      else if (aeshClassesDelta > 0 && newAeshClasses > supportConfig.aeshPoolCount) {
        highlights.push('Disperse AESH');
      }
    }
    if (wishesDelta > 0) highlights.push(`+${wishesDelta} vœu${wishesDelta > 1 ? 'x' : ''}`);
    if (highlights.length === 0) highlights.push('Transfert compatible');

    const breaksAeshPool =
      supportConfig.aeshStrategy === 'group' &&
      aeshClassesDelta > 0 &&
      newAeshClasses > supportConfig.aeshPoolCount;

    const tier: SwapTier =
      mandatoryDelta > 0 || conflictsDelta > 0 || breaksAeshPool
        ? 'caution'
        : mandatoryDelta < 0 ||
            conflictsDelta < 0 ||
            (supportConfig.aeshStrategy === 'group' && aeshClassesDelta < 0) ||
            scoreDelta >= 40
          ? 'recommended'
          : 'compatible';

    candidates.push({
      targetClassId: targetConfig.id,
      tier,
      scoreDelta,
      hardCompatible: true,
      incompatibilityReasons: [],
      conflictsDelta,
      wishesDelta,
      highlights,
    });
  }

  return candidates;
}
