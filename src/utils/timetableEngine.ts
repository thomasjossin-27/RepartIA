import type {
  AiStructureProposal,
  BarretteMode,
  ClassConfig,
  CohortStats,
  DayId,
  DaySlotKey,
  PeriodSlotId,
  SchoolOption,
  SupportConfig,
  SubjectTimetableConstraint,
  TimetableConfig,
} from '../types/school';

export const SCHOOL_DAYS: Array<{ id: DayId; short: string; label: string }> = [
  { id: 'lun', short: 'Lun', label: 'Lundi' },
  { id: 'mar', short: 'Mar', label: 'Mardi' },
  { id: 'mer', short: 'Mer', label: 'Mercredi' },
  { id: 'jeu', short: 'Jeu', label: 'Jeudi' },
  { id: 'ven', short: 'Ven', label: 'Vendredi' },
];

export const MORNING_SLOTS: PeriodSlotId[] = ['M1', 'M2', 'M3', 'M4'];
export const AFTERNOON_SLOTS: PeriodSlotId[] = ['S1', 'S2', 'S3', 'S4'];
export const ALL_PERIOD_SLOTS: PeriodSlotId[] = [...MORNING_SLOTS, ...AFTERNOON_SLOTS];

export const DEFAULT_CLOSED_SLOTS: DaySlotKey[] = [
  'mer-S1',
  'mer-S2',
  'mer-S3',
  'mer-S4',
];

/**
 * Default collège 4e timetable model:
 * - 9 half-days / 36 slots (M1-M4, S1-S4, Mercredi afternoon closed), 26h core curriculum, Week A/B alternation
 * - CHAM: 6h barrette on max 2 classes, fixed slots Lun S3-S4 + Mar S1-S4 (Conservatoire)
 * - Ald2: 2.5h (2h + 1h quinzaine Sem A/B), Libre, placement libre
 * - Esp2: 2.5h (2h + 1h quinzaine Sem A/B), Libre, placement libre
 * - Sciences (4SEF): 1h, Niveau (toutes), placement libre
 * - LCA (Latin): 1h, Libre, placement libre
 * - LCE (Anglais Euro): 2h, Libre, placement libre
 */
export const DEFAULT_TIMETABLE_CONFIG: TimetableConfig = {
  halfDaysPerWeek: 9,
  slotsPerWeek: 36,
  baseCurriculumHours: 26,
  supportsQuinzaineAB: true,
  schoolClosedSlots: [...DEFAULT_CLOSED_SLOTS],
  subjectConstraints: [
    {
      key: 'CHAM',
      label: 'CHAM (Conservatoire + EMUGT + Orchestre)',
      category: 'cham',
      hoursPerWeek: 6,
      halfDaysRequired: 1.5,
      blockedSlots: [
        'lun-S3',
        'lun-S4',
        'mar-S1',
        'mar-S2',
        'mar-S3',
        'mar-S4',
      ],
      barretteMode: 'barrette',
      maxClasses: 2,
      reducesCoreHours: 1.5,
      note: 'Conservatoire (Lun S3-S4, Mar S1-S4) · Barrette sur 2 classes max',
    },
    {
      key: 'Ald2',
      label: 'LV2 Allemand (Ald2)',
      category: 'lv2',
      hoursPerWeek: 2.5,
      halfDaysRequired: 0,
      blockedSlots: [],
      barretteMode: 'libre',
      maxClasses: 4,
      hasQuinzaineAB: true,
      note: '2h + 1h quinzaine (Sem A/B) · Placement libre',
    },
    {
      key: 'Esp2',
      label: 'LV2 Espagnol (Esp2)',
      category: 'lv2',
      hoursPerWeek: 2.5,
      halfDaysRequired: 0,
      blockedSlots: [],
      barretteMode: 'libre',
      maxClasses: 4,
      hasQuinzaineAB: true,
      note: '2h + 1h quinzaine (Sem A/B) · Placement libre',
    },
    {
      key: 'Sciences',
      label: 'Option Sciences (4SEF)',
      category: 'option',
      hoursPerWeek: 1,
      halfDaysRequired: 0,
      blockedSlots: [],
      barretteMode: 'niveau',
      maxClasses: 4,
      note: 'Barrette globale niveau (1h commune) : ouvrable sur toutes les classes',
    },
    {
      key: 'LCA',
      label: 'Option LCA (Latin)',
      category: 'option',
      hoursPerWeek: 1,
      halfDaysRequired: 0,
      blockedSlots: [],
      barretteMode: 'libre',
      maxClasses: 4,
      note: '1h / sem. · Placement libre',
    },
    {
      key: 'LCE',
      label: 'Option LCE (Anglais Euro)',
      category: 'option',
      hoursPerWeek: 2,
      halfDaysRequired: 0,
      blockedSlots: [],
      barretteMode: 'libre',
      maxClasses: 4,
      note: '2h / sem. · Placement libre',
    },
  ],
  customConstraintsText: '',
};

/**
 * Creates a fresh deep copy of DEFAULT_TIMETABLE_CONFIG, automatically ensuring any extra
 * LV2 detected in the imported cohort (e.g. It2) is included.
 */
export function buildDefaultTimetableConfig(cohortStats?: CohortStats): TimetableConfig {
  const base: TimetableConfig = {
    ...DEFAULT_TIMETABLE_CONFIG,
    schoolClosedSlots: [...DEFAULT_TIMETABLE_CONFIG.schoolClosedSlots],
    subjectConstraints: DEFAULT_TIMETABLE_CONFIG.subjectConstraints.map((sc) => ({
      ...sc,
      blockedSlots: [...sc.blockedSlots],
    })),
  };

  if (cohortStats) {
    const existingKeys = new Set(base.subjectConstraints.map((s) => s.key));
    for (const lv2 of Object.keys(cohortStats.lv2Counts)) {
      if (!existingKeys.has(lv2)) {
        base.subjectConstraints.push({
          key: lv2,
          label: `LV2 ${lv2}`,
          category: 'lv2',
          hoursPerWeek: 2.5,
          halfDaysRequired: 0,
          blockedSlots: [],
          barretteMode: 'barrette',
          maxClasses: 2,
          hasQuinzaineAB: true,
        });
      }
    }
  }

  return base;
}

/**
 * Formats a list of DaySlotKey into concise French ranges, e.g.
 * ['lun-S3', 'lun-S4', 'mar-S1', 'mar-S2', 'mar-S3', 'mar-S4'] -> "Lun S3,S4 · Mar S1-S4"
 */
export function formatBlockedSlotsSummary(slots: DaySlotKey[]): string {
  if (slots.length === 0) return 'Placement libre';

  const slotSet = new Set(slots);
  const parts: string[] = [];

  for (const day of SCHOOL_DAYS) {
    const morning = MORNING_SLOTS.filter((p) => slotSet.has(`${day.id}-${p}`));
    const afternoon = AFTERNOON_SLOTS.filter((p) => slotSet.has(`${day.id}-${p}`));

    const dayTokens: string[] = [];
    if (morning.length === 4) {
      dayTokens.push('M1-M4');
    } else if (morning.length > 0) {
      dayTokens.push(morning.join(','));
    }

    if (afternoon.length === 4) {
      dayTokens.push('S1-S4');
    } else if (afternoon.length > 0) {
      dayTokens.push(afternoon.join(','));
    }

    if (dayTokens.length > 0) {
      parts.push(`${day.short} ${dayTokens.join(' / ')}`);
    }
  }

  return parts.join(' · ');
}

export interface TimetableInsight {
  severity: 'ok' | 'warning' | 'critical';
  title: string;
  detail: string;
}

export interface BarretteGroupSummary {
  key: string;
  label: string;
  mode: BarretteMode;
  classNames: string[];
  hoursPerWeek: number;
  maxClasses: number;
  isOverDispersed: boolean;
  hasQuinzaineAB: boolean;
  mirroredNote?: string;
}

export interface ClassTimetableLoad {
  classId: string;
  className: string;
  effectiveCoreHours: number;
  blockedSlots: number;
  optionExtraSlots: number;
  mirroredSavedSlots: number;
  occupiedSlots: number;
  freeSlots: number;
  barretteCount: number;
  barretteLabels: string[];
  isBufferClass: boolean;
  status: 'confortable' | 'tendu' | 'sature';
}

export interface SlotCollisionSummary {
  subjectA: string;
  subjectB: string;
  sharedSlots: DaySlotKey[];
  impactedStudentsCount: number;
  mirroredInClasses: string[];
}

export interface TimetableAnalysis {
  openSchoolSlots: number;
  chamBlockedOpenSlots: number;
  chamRemainingSlots: number;
  maxStudentWeeklyLoad: number;
  viabilityScore: number;
  barrettes: BarretteGroupSummary[];
  classLoads: ClassTimetableLoad[];
  slotCollisions: SlotCollisionSummary[];
  mirrorSynergies: string[];
  insights: TimetableInsight[];
}

function getDefaultBarretteMode(sc?: SubjectTimetableConstraint): BarretteMode {
  if (sc?.barretteMode) return sc.barretteMode;
  if (!sc) return 'barrette';
  if (sc.key === 'Sciences') return 'niveau';
  if (sc.key === 'Esp2') return 'libre';
  return 'barrette';
}

function getDefaultMaxClasses(sc: SubjectTimetableConstraint | undefined, totalClasses: number): number {
  if (typeof sc?.maxClasses === 'number' && sc.maxClasses >= 1) return sc.maxClasses;
  const mode = getDefaultBarretteMode(sc);
  if (mode === 'niveau' || mode === 'libre') return Math.max(2, totalClasses);
  return 2;
}

function comboMatchesSubjectKey(
  combo: CohortStats['profileCombos'][number],
  key: string
): boolean {
  if (key === 'CHAM') return combo.cham;
  if (key === 'Sciences' || key === 'LCA' || key === 'LCE') {
    return combo.options.includes(key);
  }
  return combo.lv2 === key;
}

function classHostsSubjectKey(cfg: ClassConfig, key: string): boolean {
  if (key === 'CHAM') return cfg.hasCHAM;
  if (key === 'Sciences' || key === 'LCA' || key === 'LCE') {
    return cfg.allowedOptions.includes(key);
  }
  return cfg.allowedLV2.includes(key);
}

/**
 * Deterministic timetable viability analysis calibrated on real French collège schedules:
 * evaluates school capacity (half-days, slots, Week A/B quinzaine), CHAM blocked periods
 * (Conservatoire + EMUGT + Orchestre), restricted vs level-wide barrettes, mirror-slot
 * synergies vs student slot collisions, per-class free slot margin, and ULIS/AESH load separation.
 */
export function analyzeTimetableFeasibility(
  timetable: TimetableConfig,
  cohortStats: CohortStats,
  classConfigs: ClassConfig[],
  supportConfig?: SupportConfig
): TimetableAnalysis {
  const closedSet = new Set(timetable.schoolClosedSlots);
  const openSchoolSlots = Math.max(1, timetable.slotsPerWeek);

  const byKey = new Map<string, SubjectTimetableConstraint>(
    timetable.subjectConstraints.map((c) => [c.key, c])
  );

  const getOpenSlots = (key: string): DaySlotKey[] => {
    const sc = byKey.get(key);
    if (!sc) return [];
    return sc.blockedSlots.filter((s) => !closedSet.has(s));
  };

  const chamConstraint = byKey.get('CHAM');
  const chamOpenSlots = getOpenSlots('CHAM');
  const chamOpenSet = new Set<DaySlotKey>(chamOpenSlots);
  const chamBlockedOpenSlots = chamOpenSlots.length;
  const chamRemainingSlots = Math.max(0, openSchoolSlots - chamBlockedOpenSlots);
  const chamCoreReduction = chamConstraint?.reducesCoreHours ?? 1.5;

  const insights: TimetableInsight[] = [];
  const barrettes: BarretteGroupSummary[] = [];
  const slotCollisions: SlotCollisionSummary[] = [];
  const mirrorSynergies: string[] = [];

  // 1. Detect shared slots between teachings -> Mirror synergies vs Real student collisions
  const constraintsWithSlots = timetable.subjectConstraints.filter(
    (sc) => getOpenSlots(sc.key).length > 0
  );

  for (let i = 0; i < constraintsWithSlots.length; i++) {
    for (let j = i + 1; j < constraintsWithSlots.length; j++) {
      const a = constraintsWithSlots[i];
      const b = constraintsWithSlots[j];
      const slotsA = new Set(getOpenSlots(a.key));
      const sharedSlots = getOpenSlots(b.key).filter((s) => slotsA.has(s));
      if (sharedSlots.length === 0) continue;

      let impactedStudentsCount = 0;
      for (const combo of cohortStats.profileCombos) {
        if (comboMatchesSubjectKey(combo, a.key) && comboMatchesSubjectKey(combo, b.key)) {
          impactedStudentsCount += combo.count;
        }
      }

      const mirroredInClasses = classConfigs
        .filter((cfg) => classHostsSubjectKey(cfg, a.key) && classHostsSubjectKey(cfg, b.key))
        .map((cfg) => cfg.name);

      slotCollisions.push({
        subjectA: a.key,
        subjectB: b.key,
        sharedSlots,
        impactedStudentsCount,
        mirroredInClasses,
      });

      const sharedLabel = formatBlockedSlotsSummary(sharedSlots);
      if (impactedStudentsCount > 0) {
        insights.push({
          severity: 'warning',
          title: `Collision créneaux ${a.key} ∩ ${b.key} (${impactedStudentsCount} él.)`,
          detail: `${sharedLabel} partagé${sharedSlots.length > 1 ? 's' : ''} entre ${a.key} et ${b.key} alors que ${impactedStudentsCount} élève${impactedStudentsCount > 1 ? 's cumulent' : ' cumule'} les deux : prévoir un décalage horaire ou un arbitrage d'option.`,
        });
      }

      if (mirroredInClasses.length > 0 && (a.key === 'CHAM' || b.key === 'CHAM')) {
        const otherKey = a.key === 'CHAM' ? b.key : a.key;
        const synergyText = `Miroir CHAM // ${otherKey} en ${mirroredInClasses.join(', ')} (${sharedSlots.length} cr. mutualisés : ${sharedLabel})`;
        mirrorSynergies.push(synergyText);
      }
    }
  }

  // 2. Analyze per-class timetable load (free slots margin, barrettes, mirror savings, buffer class)
  const classLoads: ClassTimetableLoad[] = classConfigs.map((cfg) => {
    const effectiveCoreHours = cfg.hasCHAM
      ? Math.max(15, timetable.baseCurriculumHours - chamCoreReduction)
      : timetable.baseCurriculumHours;
    const blockedSlots = cfg.hasCHAM ? chamBlockedOpenSlots : 0;

    let optionExtraSlots = 0;
    let mirroredSavedSlots = 0;
    const barretteLabels: string[] = [];

    // Mixed LV2 creates a synchronized LV2 barrette
    if (cfg.allowedLV2.length > 1) {
      barretteLabels.push(`LV2 (${cfg.allowedLV2.join('/')})`);
    }
    if (cfg.hasCHAM) {
      barretteLabels.push('CHAM');
    }

    for (const opt of cfg.allowedOptions) {
      const sc = byKey.get(opt);
      const optHours = sc?.hoursPerWeek ?? 1;
      const optMode = getDefaultBarretteMode(sc);
      if (optMode === 'barrette') {
        barretteLabels.push(opt);
      }
      if (cfg.hasCHAM && sc) {
        const overlapWithCham = getOpenSlots(opt).filter((s) => chamOpenSet.has(s)).length;
        const saved = Math.min(optHours, overlapWithCham);
        mirroredSavedSlots += saved;
        optionExtraSlots += Math.max(0, optHours - saved);
      } else {
        optionExtraSlots += optHours;
      }
    }

    const occupiedSlots =
      Math.round((effectiveCoreHours + blockedSlots + optionExtraSlots) * 10) / 10;
    const freeSlots = Math.round((openSchoolSlots - occupiedSlots) * 10) / 10;
    const barretteCount = barretteLabels.length;
    const isBufferClass = !cfg.hasCHAM && cfg.allowedLV2.length === 1 && barretteCount <= 1;

    const status: ClassTimetableLoad['status'] =
      freeSlots < 0
        ? 'sature'
        : freeSlots < 3.5 || barretteCount >= 4
          ? 'tendu'
          : 'confortable';

    return {
      classId: cfg.id,
      className: cfg.name,
      effectiveCoreHours,
      blockedSlots,
      optionExtraSlots,
      mirroredSavedSlots,
      occupiedSlots,
      freeSlots,
      barretteCount,
      barretteLabels,
      isBufferClass,
      status,
    };
  });

  // 3. Analyze student weekly load vs available slots (accounting for CHAM core-hour offset)
  let maxStudentWeeklyLoad = timetable.baseCurriculumHours;
  const overloadedChamCombos: Array<{ label: string; count: number; load: number }> = [];

  for (const combo of cohortStats.profileCombos) {
    let load = combo.cham
      ? Math.max(15, timetable.baseCurriculumHours - chamCoreReduction)
      : timetable.baseCurriculumHours;
    for (const opt of combo.options) {
      load += byKey.get(opt)?.hoursPerWeek ?? 0;
    }
    const availableForCombo = combo.cham ? chamRemainingSlots : openSchoolSlots;
    if (load > maxStudentWeeklyLoad) {
      maxStudentWeeklyLoad = load;
    }
    if (combo.cham && load > availableForCombo) {
      overloadedChamCombos.push({
        label: [combo.lv2, 'CHAM', ...combo.options].join('·'),
        count: combo.count,
        load,
      });
    }
  }

  if (overloadedChamCombos.length > 0) {
    const totalOverloadedStudents = overloadedChamCombos.reduce((acc, c) => acc + c.count, 0);
    const minLoad = Math.min(...overloadedChamCombos.map((c) => c.load));
    const maxLoad = Math.max(...overloadedChamCombos.map((c) => c.load));
    const rangeLabel = minLoad === maxLoad ? `${maxLoad}h` : `${minLoad}h à ${maxLoad}h`;
    const profilesSummary = overloadedChamCombos
      .slice(0, 4)
      .map((c) => `${c.label} (${c.count} él., ${c.load}h)`)
      .join(' · ');

    insights.push({
      severity: 'critical',
      title: `Surcharge créneaux CHAM multi-options (${totalOverloadedStudents} élève${totalOverloadedStudents > 1 ? 's' : ''})`,
      detail: `${rangeLabel} à placer dans seulement ${chamRemainingSlots} créneaux hors CHAM (${chamBlockedOpenSlots} créneaux bloqués) : ${profilesSummary}.`,
    });
  }

  // 4. Build barrette summaries & dispersion diagnostics
  // 4a. CHAM barrette
  const chamClasses = classConfigs.filter((c) => c.hasCHAM);
  if (cohortStats.chamTotal > 0 || chamClasses.length > 0) {
    const maxChamClasses = getDefaultMaxClasses(chamConstraint, classConfigs.length);
    const isOverDispersed = chamClasses.length > maxChamClasses;
    barrettes.push({
      key: 'CHAM',
      label: 'Barrette CHAM',
      mode: getDefaultBarretteMode(chamConstraint),
      classNames: chamClasses.map((c) => c.name),
      hoursPerWeek: chamConstraint?.hoursPerWeek ?? chamBlockedOpenSlots,
      maxClasses: maxChamClasses,
      isOverDispersed,
      hasQuinzaineAB: Boolean(chamConstraint?.hasQuinzaineAB),
      mirroredNote: mirrorSynergies.length > 0 ? mirrorSynergies[0] : undefined,
    });

    if (cohortStats.chamTotal > 0 && chamBlockedOpenSlots > 0) {
      const blockedText = formatBlockedSlotsSummary(chamOpenSlots);
      if (isOverDispersed) {
        insights.push({
          severity: 'warning',
          title: `CHAM dispersé sur ${chamClasses.length} divisions (max conseillé : ${maxChamClasses})`,
          detail: `Les ${chamBlockedOpenSlots} créneaux bloqués (${blockedText}) figent l'emploi du temps de ${chamClasses.length} classes : concentrer les ${cohortStats.chamTotal} CHAM sur ${maxChamClasses} divisions max libère les autres classes.`,
        });
      } else if (chamClasses.length > 0) {
        insights.push({
          severity: 'ok',
          title: `Barrette CHAM maîtrisée (${chamClasses.map((c) => c.name).join(' + ')} · ${chamRemainingSlots}/${openSchoolSlots} cr. libres)`,
          detail: `${blockedText} figés sur ${chamClasses.length} division${chamClasses.length > 1 ? 's' : ''}${
            mirrorSynergies.length > 0 ? ` · ${mirrorSynergies.join(' ; ')}` : ''
          }.`,
        });
      }
    }
  }

  // 4b. LV2 barrettes (focus on non-dominant / small LV2 like Ald2)
  const lv2Entries = Object.entries(cohortStats.lv2Counts).sort((a, b) => a[1] - b[1]);
  for (const [lv2, count] of lv2Entries) {
    if (count === 0) continue;
    const sc = byKey.get(lv2);
    const mode = getDefaultBarretteMode(sc);
    if (mode === 'libre') continue;

    const lv2Classes = classConfigs.filter((c) => c.allowedLV2.includes(lv2));
    const maxLv2Classes = getDefaultMaxClasses(sc, classConfigs.length);
    const avgPerClass = lv2Classes.length > 0 ? count / lv2Classes.length : count;
    const lv2Hours = sc?.hoursPerWeek ?? 2.5;
    const isOverDispersed = count <= 32 && lv2Classes.length > maxLv2Classes;

    barrettes.push({
      key: lv2,
      label: `Barrette LV2 ${lv2}`,
      mode,
      classNames: lv2Classes.map((c) => c.name),
      hoursPerWeek: lv2Hours,
      maxClasses: maxLv2Classes,
      isOverDispersed,
      hasQuinzaineAB: sc?.hasQuinzaineAB !== false,
    });

    if (isOverDispersed) {
      insights.push({
        severity: 'warning',
        title: `${lv2} peu nombreux (${count} él.) réparti sur ${lv2Classes.length} classes`,
        detail: `Moyenne de ${avgPerClass.toFixed(1)} él./classe pour ${lv2Hours}h/sem (quinzaine A/B) : oblige à aligner ${lv2Classes.length} classes en barrette simultanée. Regrouper ${lv2} sur ${maxLv2Classes} classe${maxLv2Classes > 1 ? 's' : ''} max laisse les autres 100 % Esp2.`,
      });
    } else if (lv2Classes.length > 0) {
      const pureOtherClasses = classConfigs
        .filter((c) => !c.allowedLV2.includes(lv2))
        .map((c) => c.name);
      insights.push({
        severity: 'ok',
        title: `Barrette ${lv2} optimisée (${lv2Classes.map((c) => c.name).join(' + ')} · ${count} él.)`,
        detail: `${lv2Hours}h/sem à synchroniser uniquement sur ${lv2Classes.map((c) => c.name).join(' et ')}${
          pureOtherClasses.length > 0
            ? ` — ${pureOtherClasses.join(', ')} restent libres sans barrette LV2.`
            : '.'
        }`,
      });
    }
  }

  // 4c. Options barrettes (Sciences, LCA, LCE)
  for (const opt of ['Sciences', 'LCA', 'LCE'] as const) {
    const count = cohortStats.optionCounts[opt] ?? 0;
    const openClasses = classConfigs.filter((c) => c.allowedOptions.includes(opt));
    if (count === 0 && openClasses.length === 0) continue;

    const sc = byKey.get(opt);
    const mode = getDefaultBarretteMode(sc);
    const maxOptClasses = getDefaultMaxClasses(sc, classConfigs.length);
    const hours = sc?.hoursPerWeek ?? (opt === 'Sciences' ? 1 : opt === 'LCE' ? 3 : 2);
    const isOverDispersed = mode === 'barrette' && openClasses.length > maxOptClasses;

    const mirrorInfo = slotCollisions.find(
      (col) =>
        (col.subjectA === opt || col.subjectB === opt) &&
        (col.subjectA === 'CHAM' || col.subjectB === 'CHAM') &&
        col.mirroredInClasses.length > 0
    );

    barrettes.push({
      key: opt,
      label: mode === 'niveau' ? `Barrette niveau ${opt}` : `Barrette ${opt}`,
      mode,
      classNames: openClasses.map((c) => c.name),
      hoursPerWeek: hours,
      maxClasses: maxOptClasses,
      isOverDispersed,
      hasQuinzaineAB: Boolean(sc?.hasQuinzaineAB),
      mirroredNote: mirrorInfo
        ? `Miroir CHAM sur ${mirrorInfo.mirroredInClasses.join(', ')}`
        : undefined,
    });

    if (isOverDispersed) {
      insights.push({
        severity: 'warning',
        title: `Option ${opt} (${hours}h/sem) dispersée sur ${openClasses.length} classes`,
        detail: `Max conseillé : ${maxOptClasses} divisions en barrette (${count} demandes). Réduire le nombre de classes portant ${opt} évite de multiplier les alignements rigides.`,
      });
    }
  }

  // 5. Anti-cumul & buffer class & ULIS/AESH pole separation check
  const overloadedClasses = classLoads.filter((cl) => cl.barretteCount >= 4);
  if (overloadedClasses.length > 0) {
    insights.push({
      severity: 'warning',
      title: `Forte rigidité EDT sur ${overloadedClasses.map((c) => c.className).join(', ')}`,
      detail: `Cumul de ${overloadedClasses[0].barretteCount} barrettes simultanées (${overloadedClasses[0].barretteLabels.join(' + ')}) : évitez d'y ajouter d'autres options ou dispositifs lourds.`,
    });
  }

  const bufferClasses = classLoads.filter((cl) => cl.isBufferClass);
  if (classConfigs.length >= 3 && bufferClasses.length === 0) {
    insights.push({
      severity: 'warning',
      title: 'Aucune division « tampon » souple en EDT',
      detail: `Toutes les classes portent CHAM ou plusieurs barrettes : conserver au moins 1 division 100 % Esp2 sans CHAM avec peu de barrettes facilite fortement le placement final des enseignants.`,
    });
  }

  if (
    supportConfig &&
    cohortStats.ulisCount > 0 &&
    cohortStats.aeshCount > 0 &&
    classConfigs.length >= 3
  ) {
    const heavyOverlap = classConfigs.filter(
      (c) =>
        c.hasCHAM &&
        c.allowedLV2.length > 1 &&
        c.acceptsULIS !== false &&
        c.acceptsAESH !== false
    );
    const onlySomeAcceptUlis = classConfigs.some((c) => c.acceptsULIS === false);
    const onlySomeAcceptAesh = classConfigs.some((c) => c.acceptsAESH === false);
    if (heavyOverlap.length > 0 && !onlySomeAcceptUlis && !onlySomeAcceptAesh) {
      insights.push({
        severity: 'ok',
        title: 'Astuce EDT : séparer les pôles AESH mutualisés et ULIS',
        detail: `Comme sur un EDT type (ex. pôles AESH sur classes Ald2 et pôles ULIS sur classes 100 % Esp2), dissocier l'accueil ULIS et AESH dans le tableau ci-dessus évite de surcharger une même division.`,
      });
    }
  }

  // 6. Compute objective 0-100 EDT Viability Score
  let score = 100;
  for (const cl of classLoads) {
    if (cl.freeSlots < 0) score -= 18;
    else if (cl.freeSlots < 2.5) score -= 6;
    if (cl.barretteCount >= 4) score -= 6;
  }
  for (const b of barrettes) {
    if (b.isOverDispersed) {
      score -= Math.min(18, 9 * (b.classNames.length - b.maxClasses));
    }
  }
  for (const col of slotCollisions) {
    if (col.impactedStudentsCount > 0) {
      score -= Math.min(8, 3 + col.impactedStudentsCount);
    }
  }
  if (classConfigs.length >= 3 && bufferClasses.length === 0) {
    score -= 7;
  }

  const viabilityScore = Math.max(15, Math.min(100, Math.round(score)));

  return {
    openSchoolSlots,
    chamBlockedOpenSlots,
    chamRemainingSlots,
    maxStudentWeeklyLoad,
    viabilityScore,
    barrettes,
    classLoads,
    slotCollisions,
    mirrorSynergies,
    insights,
  };
}

/**
 * Deterministic EDT-aware structure generator producing 3 realistic, 100%-covering proposals
 * modeled on French collège barrettes (maxClasses <= 2 for Ald2/CHAM/LCA/LCE, level-wide Sciences,
 * CHAM//LCE mirror pairing, AESH vs ULIS pole separation, and a flexible buffer class).
 */
export function buildDeterministicEdtProposals(
  cohortStats: CohortStats,
  targetClassCount: number,
  levelPrefix: string,
  timetable: TimetableConfig,
  supportConfig?: SupportConfig
): AiStructureProposal[] {
  const count = Math.max(2, Math.min(8, targetClassCount));
  const letters = 'ABCDEFGHIJ';
  const baseMax = cohortStats.total > 0 ? Math.ceil(cohortStats.total / count) + 2 : 28;
  const allLv2 = Object.keys(cohortStats.lv2Counts).sort();
  const dominantLv2 =
    Object.entries(cohortStats.lv2Counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Esp2';
  const minorityLv2s = allLv2.filter((l) => l !== dominantLv2 && (cohortStats.lv2Counts[l] ?? 0) > 0);
  const byKey = new Map(timetable.subjectConstraints.map((sc) => [sc.key, sc]));

  const makeEmptyClasses = (): ClassConfig[] =>
    Array.from({ length: count }, (_, idx) => {
      const name = `${levelPrefix}${letters[idx] ?? idx + 1}`;
      return {
        id: name,
        name,
        allowedLV2: [dominantLv2],
        hasCHAM: false,
        allowedOptions: [],
        acceptsULIS: true,
        acceptsAESH: true,
        maxSize: baseMax,
      };
    });

  // Helper guaranteeing 100% of profileCombos + ULIS/AESH combinations are covered
  const ensureFullCoverage = (classes: ClassConfig[]) => {
    for (const combo of cohortStats.profileCombos) {
      const hasMatch = classes.some(
        (c) =>
          c.allowedLV2.includes(combo.lv2) &&
          (!combo.cham || c.hasCHAM) &&
          combo.options.every((o) => c.allowedOptions.includes(o))
      );
      if (hasMatch) continue;

      const candidates = classes.filter((c) => c.allowedLV2.includes(combo.lv2));
      const pool = (candidates.length > 0 ? candidates : classes).slice().sort((a, b) => {
        const scoreA =
          (combo.cham && a.hasCHAM ? -5 : 0) +
          (a.hasCHAM ? 3 : 0) +
          a.allowedOptions.length;
        const scoreB =
          (combo.cham && b.hasCHAM ? -5 : 0) +
          (b.hasCHAM ? 3 : 0) +
          b.allowedOptions.length;
        return scoreA - scoreB;
      });
      const target = pool[0];
      if (!target.allowedLV2.includes(combo.lv2)) {
        target.allowedLV2 = Array.from(new Set([...target.allowedLV2, combo.lv2])).sort();
      }
      if (combo.cham) target.hasCHAM = true;
      for (const opt of combo.options) {
        if (!target.allowedOptions.includes(opt)) {
          target.allowedOptions.push(opt);
        }
      }
    }

    // Ensure every profile combo that also carries ULIS, AESH, or ULIS+AESH has a matching host class
    for (const combo of cohortStats.profileCombos) {
      const supportReqs: Array<{ needUlis: boolean; needAesh: boolean }> = [];
      if ((combo.ulisAndAeshCount ?? 0) > 0) supportReqs.push({ needUlis: true, needAesh: true });
      if ((combo.ulisCount ?? 0) > (combo.ulisAndAeshCount ?? 0)) supportReqs.push({ needUlis: true, needAesh: false });
      if ((combo.aeshCount ?? 0) > (combo.ulisAndAeshCount ?? 0)) supportReqs.push({ needUlis: false, needAesh: true });

      for (const req of supportReqs) {
        const alreadyCovered = classes.some(
          (c) =>
            c.allowedLV2.includes(combo.lv2) &&
            (!combo.cham || c.hasCHAM) &&
            combo.options.every((o) => c.allowedOptions.includes(o)) &&
            (!req.needUlis || c.acceptsULIS !== false) &&
            (!req.needAesh || c.acceptsAESH !== false)
        );
        if (alreadyCovered) continue;

        const matchingBase = classes.filter(
          (c) =>
            c.allowedLV2.includes(combo.lv2) &&
            (!combo.cham || c.hasCHAM) &&
            combo.options.every((o) => c.allowedOptions.includes(o))
        );
        const host =
          matchingBase.find(
            (c) =>
              (req.needAesh && c.acceptsAESH !== false) ||
              (req.needUlis && c.acceptsULIS !== false)
          ) ??
          matchingBase[0] ??
          classes[0];
        if (req.needUlis) host.acceptsULIS = true;
        if (req.needAesh) host.acceptsAESH = true;
      }
    }

    // Ensure every LV2 having AESH or ULIS students has at least one class accepting AESH/ULIS
    for (const [lv2, cnt] of Object.entries(cohortStats.aeshByLv2)) {
      if (cnt <= 0) continue;
      if (!classes.some((c) => c.allowedLV2.includes(lv2) && c.acceptsAESH !== false)) {
        const match = classes.find((c) => c.allowedLV2.includes(lv2)) ?? classes[0];
        match.acceptsAESH = true;
      }
    }
    for (const [lv2, cnt] of Object.entries(cohortStats.ulisByLv2)) {
      if (cnt <= 0) continue;
      if (!classes.some((c) => c.allowedLV2.includes(lv2) && c.acceptsULIS !== false)) {
        const match = classes.find((c) => c.allowedLV2.includes(lv2)) ?? classes[classes.length - 1];
        match.acceptsULIS = true;
      }
    }
    // If any student combines BOTH ULIS + AESH, at least one class must accept both
    if (cohortStats.ulisAndAeshCount > 0) {
      if (!classes.some((c) => c.acceptsULIS !== false && c.acceptsAESH !== false)) {
        const aeshHost =
          classes.find((c) => c.acceptsAESH !== false && !c.hasCHAM) ??
          classes.find((c) => c.acceptsAESH !== false) ??
          classes[0];
        aeshHost.acceptsULIS = true;
      }
    }

    const optOrder: SchoolOption[] = ['Sciences', 'LCA', 'LCE'];
    for (const c of classes) {
      c.allowedOptions = optOrder.filter((o) => c.allowedOptions.includes(o));
    }
  };

  const internalConflictsForKey = (key: string): number =>
    (cohortStats.conflictClusters ?? [])
      .filter((c) => c.sharedKey === key)
      .reduce((acc, c) => acc + c.pairCount, 0);

  const hasClusterLabel = (fragment: string): boolean =>
    (cohortStats.conflictClusters ?? []).some(
      (c) => c.label.includes(fragment) && c.pairCount > 0
    );

  // --- Scenario 1: Barrettes & EDT Optimal (Modèle Collège Paul Bert) ---
  const s1 = makeEmptyClasses();
  const aldMax = Math.min(count, byKey.get('Ald2')?.maxClasses ?? 2);
  for (const minLv2 of minorityLv2s) {
    const minCount = cohortStats.lv2Counts[minLv2] ?? 0;
    const minConflicts = internalConflictsForKey(minLv2);
    const needTwoClasses = (minCount > baseMax * 0.55 || minConflicts >= 2) && count >= 3;
    const minClasses = needTwoClasses ? Math.min(2, aldMax) : 1;
    for (let i = 0; i < minClasses; i++) {
      s1[i].allowedLV2 = Array.from(new Set([...s1[i].allowedLV2, minLv2])).sort();
    }
  }
  // CHAM on 4A (if Ald2+CHAM exists) + 4C (100% Esp2 if count >= 3)
  if (cohortStats.chamTotal > 0) {
    const hasMinLv2Cham = minorityLv2s.some((l) => (cohortStats.chamByLv2[l] ?? 0) > 0);
    const hasDomLv2Cham = (cohortStats.chamByLv2[dominantLv2] ?? 0) > 0;
    if (hasMinLv2Cham) s1[0].hasCHAM = true;
    if (hasDomLv2Cham) {
      const idx = count >= 3 ? 2 : count - 1;
      s1[idx].hasCHAM = true;
    } else if (!hasMinLv2Cham) {
      s1[0].hasCHAM = true;
    }
  }
  // Sciences (barrette niveau) -> all classes
  if (cohortStats.optionCounts.Sciences > 0) {
    for (const c of s1) c.allowedOptions.push('Sciences');
  }
  // LCA -> 4A + last class (4D)
  if (cohortStats.optionCounts.LCA > 0) {
    s1[0].allowedOptions.push('LCA');
    if (count >= 3) s1[count - 1].allowedOptions.push('LCA');
  }
  // LCE -> 4B + 4C (mirror with CHAM on 4C!)
  if (cohortStats.optionCounts.LCE > 0) {
    if (count >= 2) s1[1].allowedOptions.push('LCE');
    if (count >= 3) s1[2].allowedOptions.push('LCE');
    else s1[0].allowedOptions.push('LCE');
  }
  // Separate AESH poles (first aeshPoolCount classes, matching Ald2) & ULIS poles (pure Esp2 classes when possible)
  if (supportConfig && cohortStats.aeshCount > 0 && supportConfig.aeshStrategy === 'group') {
    const poolCount = Math.max(1, Math.min(count, supportConfig.aeshPoolCount));
    s1.forEach((c, idx) => {
      c.acceptsAESH = idx < poolCount;
    });
  }
  if (cohortStats.ulisCount > 0 && cohortStats.aeshCount > 0 && count >= 4) {
    s1[0].acceptsULIS = false;
    s1[1].acceptsULIS = false;
    s1[2].acceptsULIS = true;
    s1[3].acceptsULIS = true;
  }
  ensureFullCoverage(s1);
  s1.forEach((c) => {
    const tags = [
      c.allowedLV2.length > 1 ? `Barrette ${c.allowedLV2.join('/')}` : `100 % ${c.allowedLV2[0]}`,
      c.hasCHAM ? 'Barrette CHAM' : null,
      c.allowedOptions.includes('LCE') && c.hasCHAM ? 'LCE en miroir CHAM' : null,
      c.acceptsAESH && !c.acceptsULIS ? 'Pôle AESH' : null,
      c.acceptsULIS && !c.acceptsAESH ? 'Pôle ULIS' : null,
    ].filter(Boolean);
    c.notes = tags.join(' · ');
  });

  // --- Scenario 2: Concentration maximale (sans verrouiller les groupes à forts conflits internes) ---
  const s2 = makeEmptyClasses();
  let s2KeptTwoMinLv2ForConflicts = false;
  for (const minLv2 of minorityLv2s) {
    s2[0].allowedLV2 = Array.from(new Set([...s2[0].allowedLV2, minLv2])).sort();
    const minCount = cohortStats.lv2Counts[minLv2] ?? 0;
    const minConflicts = internalConflictsForKey(minLv2);
    if ((minCount > baseMax * 0.85 || minConflicts >= 3) && count >= 2) {
      s2[1].allowedLV2 = Array.from(new Set([...s2[1].allowedLV2, minLv2])).sort();
      if (minConflicts >= 3) s2KeptTwoMinLv2ForConflicts = true;
    }
  }
  if (cohortStats.chamTotal > 0) {
    s2[0].hasCHAM = true;
    if (cohortStats.chamTotal > 14 && count >= 2) s2[1].hasCHAM = true;
  }
  if (cohortStats.optionCounts.Sciences > 0) {
    for (const c of s2) c.allowedOptions.push('Sciences');
  }
  if (cohortStats.optionCounts.LCA > 0) {
    s2[0].allowedOptions.push('LCA');
    if (count >= 3) s2[2].allowedOptions.push('LCA');
  }
  if (cohortStats.optionCounts.LCE > 0) {
    if (count >= 2) s2[1].allowedOptions.push('LCE');
    else s2[0].allowedOptions.push('LCE');
  }
  if (supportConfig && cohortStats.aeshCount > 0 && supportConfig.aeshStrategy === 'group') {
    const poolCount = Math.max(1, Math.min(count, supportConfig.aeshPoolCount));
    s2.forEach((c, idx) => {
      c.acceptsAESH = idx < poolCount;
    });
  }
  ensureFullCoverage(s2);
  s2.forEach((c) => {
    c.notes = !c.hasCHAM && c.allowedLV2.length === 1
      ? 'Classe tampon souple (placement EDT libre)'
      : `Pôle concentré (${c.allowedLV2.join('/')}${c.hasCHAM ? ' + CHAM' : ''})`;
  });

  // --- Scenario 3: Souplesse pédagogique & Zéro verrouillage de séparations ---
  const s3 = makeEmptyClasses();
  for (const minLv2 of minorityLv2s) {
    const minClasses = Math.min(count, 2);
    for (let i = 0; i < minClasses; i++) {
      s3[i].allowedLV2 = Array.from(new Set([...s3[i].allowedLV2, minLv2])).sort();
    }
  }
  if (cohortStats.chamTotal > 0) {
    s3[0].hasCHAM = true;
    if (count >= 3) s3[2].hasCHAM = true;
    else if (count === 2) s3[1].hasCHAM = true;
  }
  if (cohortStats.optionCounts.Sciences > 0) {
    for (const c of s3) c.allowedOptions.push('Sciences');
  }
  if (cohortStats.optionCounts.LCA > 0) {
    s3[0].allowedOptions.push('LCA');
    // If internal conflicts exist within minority-LV2 + LCA (e.g. Ald2 + LCA), open LCA on the 2nd Ald2 class (4B)
    // to unlock those separations while keeping the LCA barrette strictly on 2 divisions!
    if (hasClusterLabel('+ LCA') && count >= 2) {
      s3[1].allowedOptions.push('LCA');
    } else if (count >= 2) {
      s3[count - 1].allowedOptions.push('LCA');
    }
  }
  if (cohortStats.optionCounts.LCE > 0) {
    s3[0].allowedOptions.push('LCE');
    if (count >= 2) s3[1].allowedOptions.push('LCE');
    if (count >= 3) s3[2].allowedOptions.push('LCE');
  }
  if (supportConfig && cohortStats.aeshCount > 0 && supportConfig.aeshStrategy === 'group') {
    const poolCount = Math.max(1, Math.min(count, supportConfig.aeshPoolCount));
    s3.forEach((c, idx) => {
      c.acceptsAESH = idx < poolCount;
    });
  }
  ensureFullCoverage(s3);
  s3.forEach((c) => {
    c.notes = `Ouverture souple · ${c.allowedLV2.join('/')}${c.hasCHAM ? ' + CHAM' : ''}`;
  });

  const a1 = analyzeTimetableFeasibility(timetable, cohortStats, s1, supportConfig);
  const a2 = analyzeTimetableFeasibility(timetable, cohortStats, s2, supportConfig);
  const a3 = analyzeTimetableFeasibility(timetable, cohortStats, s3, supportConfig);

  return [
    {
      id: 'edt-barrettes-optimal',
      title: 'Scénario 1 — Barrettes EDT optimales & Pôles dissociés',
      summary: `Aligne chaque enseignement à effectif réduit sur 2 classes max (LV2, CHAM, LCA, LCE), ouvre Sciences en barrette niveau et dissocie les pôles AESH et ULIS pour préserver une classe tampon souple (score EDT ${a1.viabilityScore}/100).`,
      tradeoffs: `L'appariement LCE en miroir des créneaux CHAM économise des créneaux libres, mais les élèves cumulant CHAM + LCE nécessitent un arbitrage horaire ou un décalage d'un créneau.`,
      anticipatedConstraints: [
        ...a1.barrettes.map(
          (b) => `${b.label} : ${b.classNames.join(' + ')} (${b.hoursPerWeek}h/sem)`
        ),
        ...a1.mirrorSynergies,
      ].slice(0, 5),
      classes: s1,
    },
    {
      id: 'edt-concentration-max',
      title: 'Scénario 2 — Concentration maximale & Liberté EDT',
      summary: `Concentre CHAM sur le minimum strict de divisions${
        s2KeptTwoMinLv2ForConflicts
          ? ' tout en maintenant la LV2 minoritaire sur 2 classes pour éviter de verrouiller des conflits internes'
          : ' et regroupe la LV2 minoritaire au plus près'
      }, afin de libérer des classes 100 % ${dominantLv2} sans contrainte conservatoire (score EDT ${a2.viabilityScore}/100).`,
      tradeoffs: `Offre une très grande souplesse aux enseignants pour placer les cours, mais concentre davantage d'options sur les 2 premières classes.`,
      anticipatedConstraints: [
        ...a2.barrettes.map(
          (b) => `${b.label} : ${b.classNames.join(' + ')} (${b.hoursPerWeek}h/sem)`
        ),
        `${a2.classLoads.filter((c) => c.isBufferClass).length} division(s) tampon sans contrainte lourde`,
      ].slice(0, 5),
      classes: s2,
    },
    {
      id: 'edt-souplesse-separations',
      title: 'Scénario 3 — Souplesse maximale pour séparations & échanges',
      summary: `Répartit Ald2, CHAM et les options portant des conflits internes (ex. LCA sur les 2 divisions Ald2) pour supprimer les conflits structurels et multiplier les échanges possibles (score EDT ${a3.viabilityScore}/100).`,
      tradeoffs: `Légèrement plus exigeant sur l'alignement de la barrette LCE (3 classes), mais offre le meilleur taux de satisfaction des vœux et le plus faible nombre de conflits.`,
      anticipatedConstraints: [
        ...a3.barrettes.map(
          (b) => `${b.label} : ${b.classNames.join(' + ')} (${b.hoursPerWeek}h/sem)`
        ),
      ].slice(0, 5),
      classes: s3,
    },
  ];
}

/**
 * Produces a compact anonymized summary of timetable constraints + barrettes analysis
 * for the structure proposal engine.
 */
export function serializeTimetableForProposal(
  timetable: TimetableConfig,
  cohortStats?: CohortStats,
  classConfigs?: ClassConfig[],
  supportConfig?: SupportConfig
) {
  const analysis =
    cohortStats && classConfigs
      ? analyzeTimetableFeasibility(timetable, cohortStats, classConfigs, supportConfig)
      : null;

  return {
    demiJourneesDispo: timetable.halfDaysPerWeek,
    creneauxDispoHeures: timetable.slotsPerWeek,
    troncCommunHeures: timetable.baseCurriculumHours,
    quinzaineAB: timetable.supportsQuinzaineAB !== false,
    creneauxFermesCollege: formatBlockedSlotsSummary(timetable.schoolClosedSlots),
    enseignements: timetable.subjectConstraints.map((sc) => ({
      code: sc.key,
      heuresSem: sc.hoursPerWeek,
      demiJournees: sc.halfDaysRequired,
      modeBarrette: getDefaultBarretteMode(sc),
      maxClasses: sc.maxClasses,
      quinzaineAB: sc.hasQuinzaineAB || undefined,
      allegementTroncCommun: sc.reducesCoreHours || undefined,
      creneauxBloques:
        sc.blockedSlots.length > 0 ? formatBlockedSlotsSummary(sc.blockedSlots) : undefined,
      note: sc.note?.trim() || undefined,
    })),
    collisionsCreneauxDetectees: analysis?.slotCollisions
      .filter((c) => c.impactedStudentsCount > 0 || c.mirroredInClasses.length > 0)
      .map((c) => ({
        paire: `${c.subjectA} ∩ ${c.subjectB}`,
        creneaux: formatBlockedSlotsSummary(c.sharedSlots),
        elevesCumulant: c.impactedStudentsCount,
      })),
    contraintesLibres: timetable.customConstraintsText.trim() || undefined,
  };
}
