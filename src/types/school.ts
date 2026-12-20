export type Gender = 'F' | 'M';
export type AcademicLevel = '+' | '=' | '-';
export type LV2Option = 'Ald2' | 'Esp2' | string;
export type SchoolOption = 'Sciences' | 'LCA' | 'LCE';

export interface Student {
  id: string;
  /** Current assigned class id (e.g., "4A"), empty if unassigned */
  assignedClass: string;
  /** Original class from imported file if present */
  initialClass: string;
  lastName: string;
  firstName: string;
  fullName: string;
  gender: Gender;
  /** Comportement problématique ("rouge") */
  isRouge: boolean;
  level: AcademicLevel;
  lv2: LV2Option;
  cham: boolean;
  options: SchoolOption[];
  /** ULIS, AESH, ULIS AESH, UPE2A, etc. */
  support: string;
  /** Previous division (e.g. 5A, 5B) */
  previousClass: string;
  /** Raw text of affinity wishes ("Même classe que") */
  wishesRaw: string[];
  /** Resolved student IDs for affinity wishes */
  wishIds: string[];
  /** Raw text of separation constraints ("Pas même classe que") */
  separationsRaw: string[];
  /** Resolved student IDs for separations (includes remarks like "PAS AVEC ...") */
  separateFromIds: string[];
  /** Free-text remarks (e.g. "PAS AVEC ANIS !") */
  remarks: string;
  /** Moyenne générale sur 20 importée depuis Pronote (null si Abs / non évalué, undefined si non importée) */
  averageGrade?: number | null;
  /** Demi-journées d'absence (Pronote : 1/2j d'abs.) */
  absencesHalfDays?: number;
  /** Nombre de retards (Pronote) */
  tardiesCount?: number;
  /** Nombre de punitions scolaires (Pronote) */
  punishmentsCount?: number;
  /** Nombre de sanctions disciplinaires (Pronote — poids fort) */
  sanctionsCount?: number;
}

export type SupportStrategy = 'balance' | 'group';

export interface SupportConfig {
  /** Stratégie ULIS : équilibrer sur les classes habilitées ou regrouper */
  ulisStrategy: SupportStrategy;
  /** Plafond recommandé d'élèves ULIS par classe */
  maxUlisPerClass: number;
  /** Stratégie AESH partagé/mutualisé : regrouper selon le nombre d'AESH ou équilibrer */
  aeshStrategy: SupportStrategy;
  /** Nombre d'AESH mutualisés / partagés disponibles sur le niveau */
  aeshPoolCount: number;
  /** Nombre maximal d'élèves notifiés AESH gérables par un(e) AESH dans une classe */
  maxAeshPerClass: number;
}

export interface RougeCriteria {
  /** Nombre minimal de sanctions disciplinaires pour classer en « Rouge » (0 = désactivé) */
  minSanctions: number;
  /** Nombre minimal de punitions scolaires pour classer en « Rouge » (0 = désactivé) */
  minPunishments: number;
  /** Nombre minimal de retards pour classer en « Rouge » (0 = désactivé) */
  minTardies: number;
  /** Nombre minimal de 1/2 journées d'absence pour classer en « Rouge » (0 = désactivé) */
  minAbsences: number;
  /** Conserver les élèves déjà marqués « Rouge » manuellement */
  keepManualRouge: boolean;
}

export type DayId = 'lun' | 'mar' | 'mer' | 'jeu' | 'ven';
export type PeriodSlotId = 'M1' | 'M2' | 'M3' | 'M4' | 'S1' | 'S2' | 'S3' | 'S4';
export type DaySlotKey = `${DayId}-${PeriodSlotId}`;

/**
 * How a teaching/option aligns across divisions on the school timetable:
 * - 'barrette': restricted cross-class alignment (e.g. Ald2, CHAM, LCA, LCE on max 1-2 classes)
 * - 'niveau': level-wide single-slot alignment across all classes (e.g. Sciences 4SEF 1h Jeudi S1)
 * - 'libre': independent whole-class scheduling (e.g. Esp2 in 100% Esp2 classes)
 */
export type BarretteMode = 'barrette' | 'niveau' | 'libre';

export interface SubjectTimetableConstraint {
  /** Identifier matching CHAM, Ald2, Esp2, Sciences, LCA, LCE, or a custom key */
  key: string;
  label: string;
  category: 'cham' | 'lv2' | 'option' | 'custom';
  /** Weekly hours required by this teaching/option (e.g. 1 for Sciences, 2.5 for LV2, 8 for CHAM) */
  hoursPerWeek: number;
  /** Half-days consumed/blocked per week (e.g. 2 for CHAM conservatoire + EMUGT/Orchestre) */
  halfDaysRequired: number;
  /** Specific college periods blocked or fixed (e.g. ['lun-S3', 'lun-S4', 'mar-S1', ...]) */
  blockedSlots: DaySlotKey[];
  /** Timetable alignment mode */
  barretteMode?: BarretteMode;
  /** Recommended max number of divisions sharing this barrette (e.g. 2 for Ald2/CHAM/LCA/LCE) */
  maxClasses?: number;
  /** Whether this teaching uses Week A / Week B alternation (quinzaine, e.g. LV2 2.5h = 2h + 1h Sem A) */
  hasQuinzaineAB?: boolean;
  /** Core-curriculum hours saved by this device (e.g. 1.5h for CHAM via EPS ssCHAM / Vie de classe sans CHAM) */
  reducesCoreHours?: number;
  /** Optional short constraint note */
  note?: string;
}

export interface TimetableConfig {
  /** Number of half-days available per week at the school (default: 9) */
  halfDaysPerWeek: number;
  /** Total weekly periods/hours available at the school (default: 36) */
  slotsPerWeek: number;
  /** Base weekly core-curriculum hours for a student at this grade level (default: 26) */
  baseCurriculumHours: number;
  /** Whether the school uses Week A / Week B (quinzaine) alternation for 0.5h slots */
  supportsQuinzaineAB?: boolean;
  /** Closed school slots (default: Mercredi S1-S4 when 9 half-days) */
  schoolClosedSlots: DaySlotKey[];
  /** Per-teaching/option hour, half-day, barrette, and blocked-slot constraints */
  subjectConstraints: SubjectTimetableConstraint[];
  /** Free-text operational timetable constraints for structure anticipation */
  customConstraintsText: string;
}

export interface ClassConfig {
  id: string;
  name: string;
  allowedLV2: LV2Option[];
  hasCHAM: boolean;
  allowedOptions: SchoolOption[];
  acceptsULIS?: boolean;
  acceptsAESH?: boolean;
  maxSize: number;
  notes?: string;
}

export type PriorityCriterionId =
  | 'lv2'
  | 'cham'
  | 'rouge'
  | 'options'
  | 'support'
  | 'separations'
  | 'grades'
  | 'vieScolaire'
  | 'affinities'
  | 'balance';

export type PriorityImportance = 'strict' | 'high' | 'normal' | 'low' | 'off';

export interface PriorityRule {
  id: PriorityCriterionId;
  importance: PriorityImportance;
}

export interface PriorityWeights {
  lv2: number;
  cham: number;
  rougeBalance: number;
  options: number;
  supportBalance?: number;
  separations: number;
  affinities: number;
  genderBalance: number;
  levelBalance: number;
  vieScolaireBalance?: number;
  sizeBalance: number;
}

export interface BalanceTargetsConfig {
  /** Max tolerated spread (pts /20) between highest & lowest class theoretical averages (0 = off) */
  maxGradeSpread: number;
  /** Max tolerated spread in average punishments per student across classes (0 = off) */
  maxPunishmentSpread: number;
  /** Max tolerated spread in average sanctions per student across classes (0 = off) */
  maxSanctionSpread: number;
  /** Max tolerated spread in average half-days of absences per student across classes (0 = off) */
  maxAbsenceSpread: number;
  /** Max tolerated spread in average tardies per student across classes (0 = off) */
  maxTardySpread: number;
}

export type MandatoryRuleType = 'together' | 'separate';

export interface MandatoryRule {
  id: string;
  type: MandatoryRuleType;
  studentAId: string;
  studentBId: string;
  reason?: string;
}

export interface MandatoryRuleStatus {
  rule: MandatoryRule;
  studentA: Student;
  studentB: Student;
  /** True when the current class structure makes this obligation achievable */
  possible: boolean;
  /** Compatible class IDs shared by A & B (for 'together') */
  sharedClassIds: string[];
  /** Human-readable explanation when impossible under the current class structure */
  impossibleReason?: string;
  /** True when current student.assignedClass values satisfy this obligation */
  satisfied: boolean;
  classA: string;
  classB: string;
}

export interface CohortProfileCombo {
  key: string;
  lv2: LV2Option;
  cham: boolean;
  options: SchoolOption[];
  count: number;
  rougeCount: number;
  femaleCount: number;
  maleCount: number;
  ulisCount?: number;
  aeshCount?: number;
  ulisAndAeshCount?: number;
}

export interface ConflictCluster {
  /** Human-readable shared constraint label (e.g. "Ald2", "Ald2 + LCA", "Esp2 + CHAM") */
  label: string;
  /** Primary shared restrictive constraint key (e.g. "Ald2", "CHAM", "LCA", "LCE", "Esp2", "mixed") */
  sharedKey: string;
  pairCount: number;
}

export interface StructuralConflictItem {
  studentAId: string;
  studentAName: string;
  studentBId: string;
  studentBName: string;
  lockedClassId: string;
  lockedClassName: string;
  lockReason: string;
}

export interface StructuralUnlockSuggestion {
  classId: string;
  className: string;
  featureType: 'lv2' | 'cham' | 'option' | 'ulis' | 'aesh';
  featureValue: string;
  label: string;
  unlockedCount: number;
  remainingConflicts: number;
}

export interface StructuralConflictReport {
  totalLocked: number;
  byClass: Record<string, number>;
  items: StructuralConflictItem[];
  unlockSuggestions: StructuralUnlockSuggestion[];
}

export interface CohortStats {
  total: number;
  femaleCount: number;
  maleCount: number;
  rougeCount: number;
  levelCounts: Record<AcademicLevel, number>;
  lv2Counts: Record<string, number>;
  chamTotal: number;
  chamByLv2: Record<string, number>;
  optionCounts: Record<SchoolOption, number>;
  supportCount: number;
  ulisCount: number;
  aeshCount: number;
  ulisAndAeshCount: number;
  upe2aCount: number;
  aeshByLv2: Record<string, number>;
  ulisByLv2: Record<string, number>;
  separationPairsCount: number;
  conflictClusters: ConflictCluster[];
  studentsWithWishesCount: number;
  profileCombos: CohortProfileCombo[];
  /** Number of students with a numeric averageGrade */
  gradedCount: number;
  /** Overall cohort mean grade (/20, excluding Abs/null) */
  cohortAverageGrade: number | null;
  /** True when at least one student has Pronote vie scolaire counters */
  hasVieScolaireData: boolean;
  totalAbsencesHalfDays: number;
  totalTardies: number;
  totalPunishments: number;
  totalSanctions: number;
  avgAbsencesHalfDays: number;
  avgTardies: number;
  avgPunishments: number;
  avgSanctions: number;
}

export interface ClassMetrics {
  classId: string;
  className: string;
  total: number;
  maxSize: number;
  femaleCount: number;
  maleCount: number;
  rougeCount: number;
  levelPlus: number;
  levelEqual: number;
  levelMinus: number;
  gradedCount: number;
  /** Moyenne théorique de la future classe (/20, hors élèves Abs) */
  averageGrade: number | null;
  absencesHalfDays: number;
  tardiesCount: number;
  punishmentsCount: number;
  sanctionsCount: number;
  /** Moyennes par élève dans la future classe */
  avgAbsencesHalfDays: number;
  avgTardies: number;
  avgPunishments: number;
  avgSanctions: number;
  /** Charge comportementale pondérée (sanctions * 4 + punitions) */
  disciplineLoad: number;
  lv2Breakdown: Record<string, number>;
  chamCount: number;
  optionCounts: Record<SchoolOption, number>;
  supportCount: number;
  ulisCount: number;
  aeshCount: number;
  upe2aCount: number;
  conflictPairs: Array<{ studentAId: string; studentBId: string; reason: string }>;
  incompatibleStudents: Array<{ studentId: string; reasons: string[] }>;
  wishesTotalStudents: number;
  wishesSatisfiedStudents: number;
  isolatedStudents: string[];
}

export type VigilanceSeverity = 'critical' | 'warning' | 'info';
export type VigilanceCategory =
  | 'mandatory'
  | 'conflict'
  | 'incompatibility'
  | 'rouge'
  | 'discipline'
  | 'gender'
  | 'size'
  | 'level'
  | 'support'
  | 'affinity';

export interface VigilanceItem {
  id: string;
  severity: VigilanceSeverity;
  category: VigilanceCategory;
  title: string;
  description: string;
  classId?: string;
  studentIds: string[];
  isStructural?: boolean;
  lockReason?: string;
}

export type SwapTier = 'recommended' | 'compatible' | 'caution' | 'incompatible';

export interface SwapCandidate {
  targetStudentId: string;
  targetClassId: string;
  tier: SwapTier;
  scoreDelta: number;
  hardCompatible: boolean;
  incompatibilityReasons: string[];
  conflictsDelta: number;
  wishesDelta: number;
  rougeSpreadDelta: number;
  genderImbalanceDelta: number;
  highlights: string[];
}

export interface DirectMoveCandidate {
  targetClassId: string;
  tier: SwapTier;
  scoreDelta: number;
  hardCompatible: boolean;
  incompatibilityReasons: string[];
  conflictsDelta: number;
  wishesDelta: number;
  highlights: string[];
}

export interface AiStructureProposal {
  id: string;
  title: string;
  summary: string;
  tradeoffs: string;
  anticipatedConstraints: string[];
  classes: ClassConfig[];
}

export interface AiVigilanceReport {
  summary: string;
  priorities: Array<{
    title: string;
    detail: string;
    action: string;
  }>;
}

export type ActiveTab = 'database' | 'config' | 'board' | 'vigilance';
