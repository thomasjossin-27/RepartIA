import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  GripVertical,
  LayoutGrid,
  ListOrdered,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import type {
  AiStructureProposal,
  BalanceTargetsConfig,
  ClassConfig,
  CohortStats,
  PriorityCriterionId,
  PriorityImportance,
  PriorityRule,
  SchoolOption,
  StructuralUnlockSuggestion,
  Student,
  SupportConfig,
  SupportStrategy,
  TimetableConfig,
} from '../types/school';
import {
  ALL_SCHOOL_OPTIONS,
  analyzeOptionCrossing,
  analyzeStructuralConflicts,
  buildSmartDefaultConfigs,
  DEFAULT_BALANCE_TARGETS,
  DEFAULT_PRIORITY_RULES,
  findUncoveredStudents,
  PRIORITY_CRITERION_META,
} from '../utils/classEngine';
import {
  analyzeTimetableFeasibility,
  buildDeterministicEdtProposals,
} from '../utils/timetableEngine';
import { TimetableConstraintsPanel } from './TimetableConstraintsPanel';
import { formatStudentDisplayName } from '../utils/privacy';

interface ConfigAndAiViewProps {
  students: Student[];
  cohortStats: CohortStats;
  classConfigs: ClassConfig[];
  priorityRules: PriorityRule[];
  balanceTargets: BalanceTargetsConfig;
  supportConfig: SupportConfig;
  timetableConfig: TimetableConfig;
  aiProposals: AiStructureProposal[];
  isPseudonymized?: boolean;
  pseudoMap?: Map<string, string>;
  onChangeConfigs: (configs: ClassConfig[]) => void;
  onChangePriorityRules: (rules: PriorityRule[]) => void;
  onChangeBalanceTargets: (targets: BalanceTargetsConfig) => void;
  onChangeSupportConfig: (config: SupportConfig) => void;
  onChangeTimetableConfig: (config: TimetableConfig) => void;
  onUpdateStudentOptions: (studentId: string, nextOptions: SchoolOption[]) => void;
  onSaveAiProposals: (proposals: AiStructureProposal[]) => void;
  onGenerateClasses: () => void;
  onGoToDatabase: () => void;
}

type ConfigSubTab = 'structure' | 'priorities' | 'support' | 'timetable';

const IMPORTANCE_OPTIONS: Array<{
  id: PriorityImportance;
  label: string;
  activeClass: string;
  hint: string;
}> = [
  {
    id: 'strict',
    label: 'Stricte',
    activeClass: 'bg-indigo-700 text-white border-indigo-700',
    hint: 'Respecté en priorité absolue avant tout compromis.',
  },
  {
    id: 'high',
    label: 'Forte',
    activeClass: 'bg-slate-900 text-white border-slate-900',
    hint: 'Très influent dans les arbitrages entre divisions.',
  },
  {
    id: 'normal',
    label: 'Normale',
    activeClass: 'bg-slate-200 text-slate-900 border-slate-300',
    hint: 'Équilibre standard sans bloquer les règles supérieures.',
  },
  {
    id: 'low',
    label: 'Faible',
    activeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    hint: 'Pris en compte uniquement pour départager à marge égale.',
  },
  {
    id: 'off',
    label: 'Off',
    activeClass: 'bg-slate-100 text-slate-500 border-slate-300 line-through',
    hint: 'Critère ignoré lors de la génération.',
  },
];

const BALANCE_TARGET_PRESETS: Array<{
  id: string;
  label: string;
  targets: BalanceTargetsConfig;
}> = [
  {
    id: 'ultra',
    label: 'Ultra-serré',
    targets: {
      maxGradeSpread: 0.15,
      maxPunishmentSpread: 0.25,
      maxSanctionSpread: 0.06,
      maxAbsenceSpread: 1.5,
      maxTardySpread: 1.5,
    },
  },
  {
    id: 'balanced',
    label: 'Équilibré',
    targets: { ...DEFAULT_BALANCE_TARGETS },
  },
  {
    id: 'flexible',
    label: 'Souple',
    targets: {
      maxGradeSpread: 0.8,
      maxPunishmentSpread: 1.2,
      maxSanctionSpread: 0.3,
      maxAbsenceSpread: 5.0,
      maxTardySpread: 4.0,
    },
  },
];

const BALANCE_TARGET_FIELDS: Array<{
  key: keyof BalanceTargetsConfig;
  label: string;
  unit: string;
  step: number;
  max: number;
}> = [
  { key: 'maxGradeSpread', label: 'Moyenne théorique', unit: 'pt /20', step: 0.05, max: 10 },
  { key: 'maxPunishmentSpread', label: 'Punitions / élève', unit: 'pt', step: 0.1, max: 20 },
  { key: 'maxSanctionSpread', label: 'Sanctions / élève', unit: 'pt', step: 0.05, max: 5 },
  { key: 'maxAbsenceSpread', label: 'Absences (1/2j) / él.', unit: '1/2j', step: 0.5, max: 50 },
  { key: 'maxTardySpread', label: 'Retards / élève', unit: 'ret.', step: 0.5, max: 50 },
];

export function ConfigAndAiView({
  students,
  cohortStats,
  classConfigs,
  priorityRules,
  balanceTargets,
  supportConfig,
  timetableConfig,
  aiProposals,
  isPseudonymized = false,
  pseudoMap,
  onChangeConfigs,
  onChangePriorityRules,
  onChangeBalanceTargets,
  onChangeSupportConfig,
  onChangeTimetableConfig,
  onUpdateStudentOptions,
  onSaveAiProposals,
  onGenerateClasses,
  onGoToDatabase,
}: ConfigAndAiViewProps) {
  const [subTab, setSubTab] = useState<ConfigSubTab>('structure');
  const [isLoadingAi, setIsLoadingAi] = useState(false);
  const [aiError, setAiError] = useState('');
  const [appliedProposalId, setAppliedProposalId] = useState<string | null>(null);
  const [draggedPriorityId, setDraggedPriorityId] = useState<PriorityCriterionId | null>(null);
  const [dragOverPriorityId, setDragOverPriorityId] = useState<PriorityCriterionId | null>(null);
  const [filterLv2, setFilterLv2] = useState<string | null>(null);
  const [filterCham, setFilterCham] = useState(false);
  const [filterOptions, setFilterOptions] = useState<SchoolOption[]>([]);
  const [filterOnlyCumulative, setFilterOnlyCumulative] = useState(false);

  const isDefaultPriorityOrder = useMemo(() => {
    if (priorityRules.length !== DEFAULT_PRIORITY_RULES.length) return false;
    return priorityRules.every(
      (rule, idx) =>
        rule.id === DEFAULT_PRIORITY_RULES[idx].id &&
        rule.importance === DEFAULT_PRIORITY_RULES[idx].importance
    );
  }, [priorityRules]);

  const isDefaultBalanceTargets = useMemo(
    () =>
      balanceTargets.maxGradeSpread === DEFAULT_BALANCE_TARGETS.maxGradeSpread &&
      balanceTargets.maxPunishmentSpread === DEFAULT_BALANCE_TARGETS.maxPunishmentSpread &&
      balanceTargets.maxSanctionSpread === DEFAULT_BALANCE_TARGETS.maxSanctionSpread &&
      balanceTargets.maxAbsenceSpread === DEFAULT_BALANCE_TARGETS.maxAbsenceSpread &&
      balanceTargets.maxTardySpread === DEFAULT_BALANCE_TARGETS.maxTardySpread,
    [balanceTargets]
  );

  const updateBalanceTarget = (key: keyof BalanceTargetsConfig, rawValue: string) => {
    const parsed = Number(rawValue);
    const safeVal = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : 0;
    onChangeBalanceTargets({ ...balanceTargets, [key]: safeVal });
  };

  const movePriorityRule = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= priorityRules.length) return;
    const next = [...priorityRules];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onChangePriorityRules(next);
  };

  const reorderPriorityRuleById = (
    sourceId: PriorityCriterionId,
    targetId: PriorityCriterionId
  ) => {
    if (sourceId === targetId) return;
    const fromIdx = priorityRules.findIndex((r) => r.id === sourceId);
    const toIdx = priorityRules.findIndex((r) => r.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...priorityRules];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChangePriorityRules(next);
  };

  const setPriorityImportance = (id: PriorityCriterionId, importance: PriorityImportance) => {
    onChangePriorityRules(
      priorityRules.map((rule) => (rule.id === id ? { ...rule, importance } : rule))
    );
  };

  const availableLV2 = useMemo(() => {
    const keys = Object.keys(cohortStats.lv2Counts);
    if (keys.length === 0) return ['Ald2', 'Esp2'];
    return Array.from(new Set(['Ald2', 'Esp2', ...keys])).sort();
  }, [cohortStats.lv2Counts]);

  const uncovered = useMemo(
    () => findUncoveredStudents(students, classConfigs),
    [students, classConfigs]
  );

  const uncoveredByProfile = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of uncovered) {
      map.set(u.missingSummary, (map.get(u.missingSummary) ?? 0) + 1);
    }
    return Array.from(map.entries());
  }, [uncovered]);

  const structuralReport = useMemo(
    () => analyzeStructuralConflicts(students, classConfigs),
    [students, classConfigs]
  );

  const structuralReasonCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of structuralReport.items) {
      map.set(item.lockReason, (map.get(item.lockReason) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [structuralReport]);

  const edtAnalysis = useMemo(
    () => analyzeTimetableFeasibility(timetableConfig, cohortStats, classConfigs, supportConfig),
    [timetableConfig, cohortStats, classConfigs, supportConfig]
  );

  const optionCrossing = useMemo(
    () =>
      analyzeOptionCrossing(students, classConfigs, {
        lv2: filterLv2,
        cham: filterCham,
        options: filterOptions,
        onlyCumulative: filterOnlyCumulative,
      }),
    [students, classConfigs, filterLv2, filterCham, filterOptions, filterOnlyCumulative]
  );

  const cumulativeStudentsCount = useMemo(
    () => students.filter((s) => s.options.length + (s.cham ? 1 : 0) >= 2).length,
    [students]
  );

  const toggleCrossingOption = (opt: SchoolOption) => {
    setFilterOptions((prev) =>
      prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]
    );
  };

  const resetCrossingFilters = () => {
    setFilterLv2(null);
    setFilterCham(false);
    setFilterOptions([]);
    setFilterOnlyCumulative(false);
  };

  const swapStudentOptionRank = (student: Student, idxA: number, idxB: number) => {
    if (idxA < 0 || idxB >= student.options.length) return;
    const next = [...student.options];
    [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
    onUpdateStudentOptions(student.id, next);
  };

  const applyUnlockSuggestion = (suggestion: StructuralUnlockSuggestion) => {
    onChangeConfigs(
      classConfigs.map((c) => {
        if (c.id !== suggestion.classId) return c;
        if (suggestion.featureType === 'lv2') {
          if (c.allowedLV2.includes(suggestion.featureValue)) return c;
          return { ...c, allowedLV2: [...c.allowedLV2, suggestion.featureValue].sort() };
        }
        if (suggestion.featureType === 'cham') {
          return { ...c, hasCHAM: true };
        }
        if (suggestion.featureType === 'option') {
          const opt = suggestion.featureValue as SchoolOption;
          return {
            ...c,
            allowedOptions: ALL_SCHOOL_OPTIONS.filter(
              (o) => o === opt || c.allowedOptions.includes(o)
            ),
          };
        }
        if (suggestion.featureType === 'ulis') {
          return { ...c, acceptsULIS: true };
        }
        if (suggestion.featureType === 'aesh') {
          return { ...c, acceptsAESH: true };
        }
        return c;
      })
    );
    setAppliedProposalId(null);
  };

  const handleClassCountChange = (newCount: number) => {
    const clamped = Math.max(2, Math.min(8, newCount));
    const next = buildSmartDefaultConfigs(students, clamped);
    onChangeConfigs(next);
    if (supportConfig.aeshPoolCount > clamped) {
      onChangeSupportConfig({ ...supportConfig, aeshPoolCount: clamped });
    }
    setAppliedProposalId(null);
  };

  const toggleClassLV2 = (classId: string, lv2: string) => {
    onChangeConfigs(
      classConfigs.map((c) => {
        if (c.id !== classId) return c;
        const exists = c.allowedLV2.includes(lv2);
        const nextLV2 = exists
          ? c.allowedLV2.filter((l) => l !== lv2)
          : [...c.allowedLV2, lv2].sort();
        if (nextLV2.length === 0) return c;
        return { ...c, allowedLV2: nextLV2 };
      })
    );
    setAppliedProposalId(null);
  };

  const toggleClassCHAM = (classId: string) => {
    onChangeConfigs(
      classConfigs.map((c) => (c.id === classId ? { ...c, hasCHAM: !c.hasCHAM } : c))
    );
    setAppliedProposalId(null);
  };

  const toggleClassOption = (classId: string, opt: SchoolOption) => {
    onChangeConfigs(
      classConfigs.map((c) => {
        if (c.id !== classId) return c;
        const exists = c.allowedOptions.includes(opt);
        const nextOpts = exists
          ? c.allowedOptions.filter((o) => o !== opt)
          : ALL_SCHOOL_OPTIONS.filter((o) => o === opt || c.allowedOptions.includes(o));
        return { ...c, allowedOptions: nextOpts };
      })
    );
    setAppliedProposalId(null);
  };

  const toggleClassSupportFlag = (classId: string, field: 'acceptsULIS' | 'acceptsAESH') => {
    onChangeConfigs(
      classConfigs.map((c) => {
        if (c.id !== classId) return c;
        const current = c[field] !== false;
        return { ...c, [field]: !current };
      })
    );
    setAppliedProposalId(null);
  };

  const updateClassMaxSize = (classId: string, maxSize: number) => {
    const valid = Math.max(10, Math.min(40, Number.isFinite(maxSize) ? maxSize : 28));
    onChangeConfigs(
      classConfigs.map((c) => (c.id === classId ? { ...c, maxSize: valid } : c))
    );
  };

  const updateClassName = (classId: string, name: string) => {
    onChangeConfigs(
      classConfigs.map((c) => (c.id === classId ? { ...c, name: name.trim() || c.id } : c))
    );
  };

  const updateSupportField = <K extends keyof SupportConfig>(
    key: K,
    value: SupportConfig[K]
  ) => {
    onChangeSupportConfig({ ...supportConfig, [key]: value });
  };

  const handleRequestAiProposals = () => {
    setIsLoadingAi(true);
    setAiError('');
    try {
      const prefixMatch = classConfigs[0]?.name.match(/^(\d+)/);
      const levelPrefix = prefixMatch ? prefixMatch[1] : '4';
      const proposals = buildDeterministicEdtProposals(
        cohortStats,
        classConfigs.length,
        levelPrefix,
        timetableConfig,
        supportConfig
      );
      if (proposals.length === 0) {
        setAiError('Aucune structure exploitable calculée pour cette configuration.');
        return;
      }
      onSaveAiProposals(proposals);
    } catch {
      setAiError('Impossible de calculer les propositions de structure localement.');
    } finally {
      setIsLoadingAi(false);
    }
  };

  const applyProposal = (proposal: AiStructureProposal) => {
    if (proposal.classes.length === 0) return;
    onChangeConfigs(proposal.classes);
    setAppliedProposalId(proposal.id);
  };

  const targetAvg =
    classConfigs.length > 0 ? (students.length / classConfigs.length).toFixed(1) : '0';

  const aeshEnabledClasses = classConfigs.filter((c) => c.acceptsAESH !== false).length;
  const ulisEnabledClasses = classConfigs.filter((c) => c.acceptsULIS !== false).length;
  const effectiveAeshClasses =
    supportConfig.aeshStrategy === 'group'
      ? Math.min(aeshEnabledClasses, supportConfig.aeshPoolCount)
      : aeshEnabledClasses;
  const aeshCapacity = effectiveAeshClasses * supportConfig.maxAeshPerClass;
  const aeshCapacityOk = cohortStats.aeshCount === 0 || aeshCapacity >= cohortStats.aeshCount;
  const ulisCapacity = ulisEnabledClasses * supportConfig.maxUlisPerClass;
  const ulisCapacityOk = cohortStats.ulisCount === 0 || ulisCapacity >= cohortStats.ulisCount;
  const supportAlertCount = (!aeshCapacityOk ? 1 : 0) + (!ulisCapacityOk ? 1 : 0);

  if (students.length === 0) {
    return (
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Paramètres
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Préparez vos contraintes d'emploi du temps dès maintenant, puis importez vos élèves.
            </p>
          </div>

          <button
            type="button"
            onClick={onGoToDatabase}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Importer la base élèves</span>
          </button>
        </div>

        <TimetableConstraintsPanel
          timetableConfig={timetableConfig}
          cohortStats={cohortStats}
          classConfigs={classConfigs}
          supportConfig={supportConfig}
          onChangeTimetable={onChangeTimetableConfig}
        />
      </section>
    );
  }

  const subTabs: Array<{
    id: ConfigSubTab;
    label: string;
    meta?: string;
    metaTone?: string;
    icon: typeof LayoutGrid;
  }> = [
    {
      id: 'structure',
      label: 'Structure & Propositions',
      meta:
        uncovered.length > 0
          ? `${uncovered.length} non couv.`
          : structuralReport.totalLocked > 0
            ? `${structuralReport.totalLocked} bloq.`
            : `${classConfigs.length} cl.`,
      metaTone:
        uncovered.length > 0
          ? 'text-red-700'
          : structuralReport.totalLocked > 0
            ? 'text-amber-700'
            : 'text-slate-500',
      icon: LayoutGrid,
    },
    {
      id: 'priorities',
      label: 'Priorités',
      meta: isDefaultPriorityOrder && isDefaultBalanceTargets ? 'Standard' : 'Modifié',
      metaTone:
        isDefaultPriorityOrder && isDefaultBalanceTargets ? 'text-slate-500' : 'text-indigo-700',
      icon: ListOrdered,
    },
    {
      id: 'support',
      label: 'ULIS & AESH',
      meta:
        supportAlertCount > 0
          ? 'Capacité !'
          : `${cohortStats.ulisCount}U · ${cohortStats.aeshCount}A`,
      metaTone: supportAlertCount > 0 ? 'text-amber-700' : 'text-slate-500',
      icon: Users,
    },
    {
      id: 'timetable',
      label: 'Emploi du temps',
      meta: `${edtAnalysis.viabilityScore}/100`,
      metaTone:
        edtAnalysis.viabilityScore >= 80
          ? 'text-emerald-700'
          : edtAnalysis.viabilityScore >= 60
            ? 'text-amber-700'
            : 'text-red-700',
      icon: CalendarClock,
    },
  ];

  return (
    <section className="space-y-5">
      {/* Header & Single Dominant Primary CTA */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Paramètres
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 tabular-nums">
            {students.length} élèves · {classConfigs.length} divisions (moy. {targetAvg}/classe)
            {uncovered.length === 0 ? (
              <span className="text-emerald-700 font-medium"> · Couverture 100 %</span>
            ) : (
              <span className="text-red-700 font-semibold">
                {' '}
                · {uncovered.length} élève{uncovered.length > 1 ? 's' : ''} sans classe compatible
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onGenerateClasses}
          disabled={students.length === 0 || uncovered.length > 0}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" aria-hidden="true" />
          <span>Générer les classes</span>
        </button>
      </div>

      {/* Focused 4-section Sub-Navigation Bar */}
      <div
        role="tablist"
        aria-label="Sections des paramètres"
        data-testid="config-subtabs"
        className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl overflow-x-auto"
      >
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`flex-1 min-w-fit inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-700' : 'text-slate-400'}`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
              {tab.meta && (
                <span className={`font-mono text-[11px] font-semibold tabular-nums ${tab.metaTone}`}>
                  {tab.meta}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: STRUCTURE & PROPOSITIONS */}
      {subTab === 'structure' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 space-y-5">
            {/* Structure Matrix */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Divisions & enseignements ouverts
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Activez les LV2, CHAM, options et dispositifs autorisés dans chaque classe.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <label htmlFor="class-count-select" className="text-xs font-medium text-slate-700">
                    Divisions
                  </label>
                  <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                    <button
                      type="button"
                      aria-label="Réduire le nombre de classes"
                      onClick={() => handleClassCountChange(classConfigs.length - 1)}
                      disabled={classConfigs.length <= 2}
                      className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      −
                    </button>
                    <span
                      id="class-count-select"
                      className="px-3 py-1 font-mono text-sm font-semibold tabular-nums text-slate-900 border-x border-slate-200"
                    >
                      {classConfigs.length}
                    </span>
                    <button
                      type="button"
                      aria-label="Augmenter le nombre de classes"
                      onClick={() => handleClassCountChange(classConfigs.length + 1)}
                      disabled={classConfigs.length >= 8}
                      className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                      <th className="py-2.5 px-4">Division</th>
                      <th className="py-2.5 px-3">LV2 autorisées</th>
                      <th className="py-2.5 px-3">CHAM</th>
                      <th className="py-2.5 px-3">Options ouvertes</th>
                      <th className="py-2.5 px-3">ULIS / AESH</th>
                      <th className="py-2.5 px-4 text-right">Plafond</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {classConfigs.map((cfg) => {
                      const acceptsUlis = cfg.acceptsULIS !== false;
                      const acceptsAesh = cfg.acceptsAESH !== false;
                      return (
                        <tr key={cfg.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 w-24">
                            <input
                              type="text"
                              value={cfg.name}
                              aria-label={`Nom de la division ${cfg.id}`}
                              onChange={(e) => updateClassName(cfg.id, e.target.value)}
                              className="w-18 px-2 py-1 font-mono text-sm font-semibold text-slate-900 border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                            />
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {availableLV2.map((lv2) => {
                                const active = cfg.allowedLV2.includes(lv2);
                                return (
                                  <button
                                    key={lv2}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => toggleClassLV2(cfg.id, lv2)}
                                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-indigo-700 text-white border-indigo-700'
                                        : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                                    }`}
                                  >
                                    {lv2}
                                  </button>
                                );
                              })}
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              aria-pressed={cfg.hasCHAM}
                              onClick={() => toggleClassCHAM(cfg.id)}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                                cfg.hasCHAM
                                  ? 'bg-indigo-700 text-white border-indigo-700'
                                  : 'bg-white text-slate-500 border-slate-300 hover:border-slate-400'
                              }`}
                            >
                              {cfg.hasCHAM ? 'CHAM actif' : 'Sans CHAM'}
                            </button>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap gap-1.5">
                              {ALL_SCHOOL_OPTIONS.map((opt) => {
                                const active = cfg.allowedOptions.includes(opt);
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => toggleClassOption(cfg.id, opt)}
                                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400'
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                aria-pressed={acceptsUlis}
                                aria-label={`Autoriser ULIS en ${cfg.name}`}
                                onClick={() => toggleClassSupportFlag(cfg.id, 'acceptsULIS')}
                                className={`px-2 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                  acceptsUlis
                                    ? 'bg-teal-700 text-white border-teal-700'
                                    : 'bg-white text-slate-400 border-slate-300 hover:border-slate-400 line-through'
                                }`}
                              >
                                ULIS
                              </button>
                              <button
                                type="button"
                                aria-pressed={acceptsAesh}
                                aria-label={`Autoriser AESH en ${cfg.name}`}
                                onClick={() => toggleClassSupportFlag(cfg.id, 'acceptsAESH')}
                                className={`px-2 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                  acceptsAesh
                                    ? 'bg-teal-700 text-white border-teal-700'
                                    : 'bg-white text-slate-400 border-slate-300 hover:border-slate-400 line-through'
                                }`}
                              >
                                AESH
                              </button>
                            </div>
                          </td>

                          <td className="py-2.5 px-4 text-right">
                            <input
                              type="number"
                              min={10}
                              max={40}
                              value={cfg.maxSize}
                              aria-label={`Effectif maximal pour ${cfg.name}`}
                              onChange={(e) => updateClassMaxSize(cfg.id, Number(e.target.value))}
                              className="w-16 px-2 py-1 text-right font-mono text-sm tabular-nums border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Coverage & Structural Conflicts Verification Bar */}
              <div className="bg-slate-50 border-t border-slate-200 divide-y divide-slate-200/80">
                <div className="px-5 py-3">
                  {uncovered.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-emerald-700">
                      <span className="inline-flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Tous les élèves disposent d'au moins une classe compatible.</span>
                      </span>
                      {structuralReport.totalLocked === 0 && (
                        <span
                          data-testid="structural-conflicts-bar"
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-800 whitespace-nowrap"
                        >
                          <Unlock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>0 conflit structurel</span>
                        </span>
                      )}
                    </div>
                  ) : (
                    <div role="alert" className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-red-700">
                        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {uncovered.length} élève{uncovered.length > 1 ? 's' : ''} sans classe compatible : ouvrez les options manquantes ci-dessus.
                        </span>
                      </div>
                      <div className="text-xs text-red-700/90 pl-6">
                        {uncoveredByProfile
                          .map(([profile, cnt]) => `${profile} (${cnt} él.)`)
                          .join(' · ')}
                      </div>
                    </div>
                  )}
                </div>

                {structuralReport.totalLocked > 0 && (
                  <div
                    data-testid="structural-conflicts-bar"
                    className="px-5 py-3 bg-amber-50/85 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                        <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                        <span>
                          {structuralReport.totalLocked} conflit{structuralReport.totalLocked > 1 ? 's' : ''} verrouillé{structuralReport.totalLocked > 1 ? 's' : ''} par la structure actuelle
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-amber-800 tabular-nums">
                        {Object.entries(structuralReport.byClass)
                          .map(([cid, cnt]) => {
                            const clsName = classConfigs.find((c) => c.id === cid)?.name ?? cid;
                            return `${cnt} en ${clsName}`;
                          })
                          .join(' · ')}
                      </div>
                    </div>

                    {structuralReasonCounts.length > 0 && (
                      <div className="text-xs text-amber-900/90 pl-5">
                        {structuralReasonCounts
                          .slice(0, 2)
                          .map(([reason, cnt]) => `${reason} (${cnt} paire${cnt > 1 ? 's' : ''})`)
                          .join(' · ')}
                      </div>
                    )}

                    {structuralReport.unlockSuggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 pl-5">
                        <span className="text-[11px] font-medium text-amber-900">
                          Débloquer en 1 clic :
                        </span>
                        {structuralReport.unlockSuggestions.map((s) => (
                          <button
                            key={`${s.classId}-${s.featureType}-${s.featureValue}`}
                            type="button"
                            onClick={() => applyUnlockSuggestion(s)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-amber-950 bg-white hover:bg-amber-100 border border-amber-300 rounded-md transition-colors cursor-pointer"
                          >
                            <Unlock className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
                            <span>
                              + {s.label} (−{s.unlockedCount} conflit{s.unlockedCount > 1 ? 's' : ''})
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* EDT-Aware Structure Proposals */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Propositions de structure
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Suggère 3 configurations viables selon vos demandes élèves, vos contraintes EDT et vos conflits.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRequestAiProposals}
                  disabled={isLoadingAi || students.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>{isLoadingAi ? 'Calcul en cours...' : 'Proposer 3 structures'}</span>
                </button>
              </div>

              {aiError && (
                <div role="alert" className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {aiError}
                </div>
              )}

              {isLoadingAi && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1" aria-busy="true">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="border border-slate-200 rounded-lg p-4 space-y-2.5 animate-pulse">
                      <div className="h-4 bg-slate-200 rounded w-3/4" />
                      <div className="h-3 bg-slate-100 rounded w-full" />
                      <div className="h-14 bg-slate-100 rounded w-full" />
                    </div>
                  ))}
                </div>
              )}

              {!isLoadingAi && aiProposals.length > 0 && (
                <div className="divide-y divide-slate-200 border-t border-slate-200 -mx-5">
                  {aiProposals.map((proposal) => {
                    const missingForProposal = findUncoveredStudents(students, proposal.classes);
                    const proposalEdt = analyzeTimetableFeasibility(
                      timetableConfig,
                      cohortStats,
                      proposal.classes,
                      supportConfig
                    );
                    const proposalStructural = analyzeStructuralConflicts(students, proposal.classes);
                    const isApplied = appliedProposalId === proposal.id;
                    const scoreTone =
                      proposalEdt.viabilityScore >= 80
                        ? 'text-emerald-700'
                        : proposalEdt.viabilityScore >= 60
                          ? 'text-amber-700'
                          : 'text-red-700';
                    const conflictTone =
                      proposalStructural.totalLocked === 0
                        ? 'text-emerald-700'
                        : proposalStructural.totalLocked <= 5
                          ? 'text-amber-700'
                          : 'text-red-700';
                    return (
                      <div
                        key={proposal.id}
                        className={`px-5 py-4 space-y-3 transition-colors ${
                          isApplied ? 'bg-indigo-50/40' : ''
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                              <h3 className="text-sm font-bold text-slate-900">{proposal.title}</h3>
                              <span className={`font-mono text-xs font-semibold tabular-nums ${scoreTone}`}>
                                EDT {proposalEdt.viabilityScore}/100
                              </span>
                              <span className={`font-mono text-xs font-semibold tabular-nums ${conflictTone}`}>
                                {proposalStructural.totalLocked} conflit{proposalStructural.totalLocked > 1 ? 's' : ''} structurel{proposalStructural.totalLocked > 1 ? 's' : ''}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {proposal.summary}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => applyProposal(proposal)}
                              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                isApplied
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                            >
                              {isApplied ? 'Appliquée' : 'Appliquer'}
                            </button>
                            {isApplied && uncovered.length === 0 && (
                              <button
                                type="button"
                                onClick={onGenerateClasses}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                                <span>Générer</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                          {proposal.classes.map((cls) => (
                            <div
                              key={cls.id}
                              className="bg-slate-50/80 border border-slate-200/80 rounded-lg px-2.5 py-2 space-y-0.5"
                            >
                              <div className="font-mono font-semibold text-slate-900 flex items-center justify-between">
                                <span>{cls.name}</span>
                                <span className="text-slate-500 font-normal">max {cls.maxSize}</span>
                              </div>
                              <div className="text-slate-700 truncate">
                                {[
                                  cls.allowedLV2.join('/'),
                                  cls.hasCHAM ? 'CHAM' : null,
                                  ...cls.allowedOptions,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </div>
                          ))}
                        </div>

                        {missingForProposal.length > 0 && (
                          <div className="text-xs text-amber-700 font-medium">
                            Attention : {missingForProposal.length} profil(s) à ajuster après application
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right column (4 cols): Option Crossing Checkbox Explorer & Option 1/2/3 Hierarchy */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 border-b border-slate-200 space-y-2">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Profils d'options à couvrir
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cochez les options à croiser et hiérarchisez les cumuls élèves.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono font-bold text-white bg-indigo-700 rounded px-1">1</span>
                  <span>Obligation</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono font-bold text-indigo-900 bg-indigo-100 rounded px-1">2</span>
                  <span>Probable</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="font-mono font-bold text-slate-600 bg-slate-200 rounded px-1">3</span>
                  <span>Si possible</span>
                </span>
              </div>
            </div>

            {/* Checkbox Filters */}
            <div
              data-testid="option-crossing-filters"
              className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 space-y-2.5"
            >
              <div className="flex flex-wrap gap-1.5">
                {availableLV2.map((lv2) => {
                  const checked = filterLv2 === lv2;
                  const count = cohortStats.lv2Counts[lv2] ?? 0;
                  return (
                    <label
                      key={lv2}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer select-none ${
                        checked
                          ? 'bg-indigo-700 text-white border-indigo-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setFilterLv2(checked ? null : lv2)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center text-[10px] font-bold ${
                          checked
                            ? 'bg-white/20 border-white/60 text-white'
                            : 'bg-white border-slate-300 text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                      <span>{lv2}</span>
                      <span className={`font-mono text-[10px] tabular-nums ${checked ? 'text-indigo-100' : 'text-slate-400'}`}>
                        {count}
                      </span>
                    </label>
                  );
                })}

                <label
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer select-none ${
                    filterCham
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={filterCham}
                    onChange={(e) => setFilterCham(e.target.checked)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center text-[10px] font-bold ${
                      filterCham
                        ? 'bg-white/20 border-white/60 text-white'
                        : 'bg-white border-slate-300 text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span>CHAM</span>
                  <span className={`font-mono text-[10px] tabular-nums ${filterCham ? 'text-indigo-100' : 'text-slate-400'}`}>
                    {cohortStats.chamTotal}
                  </span>
                </label>

                {ALL_SCHOOL_OPTIONS.map((opt) => {
                  const checked = filterOptions.includes(opt);
                  const count = cohortStats.optionCounts[opt] ?? 0;
                  return (
                    <label
                      key={opt}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer select-none ${
                        checked
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCrossingOption(opt)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center text-[10px] font-bold ${
                          checked
                            ? 'bg-white/20 border-white/60 text-white'
                            : 'bg-white border-slate-300 text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                      <span>{opt}</span>
                      <span className={`font-mono text-[10px] tabular-nums ${checked ? 'text-slate-300' : 'text-slate-400'}`}>
                        {count}
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filterOnlyCumulative}
                    onChange={(e) => setFilterOnlyCumulative(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-700"
                  />
                  <span>Cumuls uniquement (2+)</span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    ({cumulativeStudentsCount})
                  </span>
                </label>

                {optionCrossing.hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetCrossingFilters}
                    className="text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
                  >
                    Effacer
                  </button>
                )}
              </div>
            </div>

            {/* Crossing Feasibility Summary */}
            <div
              data-testid="option-crossing-summary"
              className="px-4 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="font-semibold text-slate-900 tabular-nums">
                {optionCrossing.matchingStudents.length}{' '}
                {optionCrossing.matchingStudents.length > 1 ? 'élèves' : 'élève'}
                {!optionCrossing.hasActiveFilter && (
                  <span className="font-normal text-slate-500"> avec option / CHAM</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(filterLv2 || filterCham || filterOptions.length > 0) && (
                  <span
                    className={`font-medium tabular-nums ${
                      optionCrossing.crossingCompatibleClasses.length === 0
                        ? 'text-red-700 font-semibold'
                        : optionCrossing.crossingCompatibleClasses.length === 1
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {optionCrossing.crossingCompatibleClasses.length === 0
                      ? 'Croisement impossible'
                      : `Possible : ${optionCrossing.crossingCompatibleClasses.map((c) => c.name).join(', ')}`}
                  </span>
                )}

                {optionCrossing.internalConflictsCount > 0 && (
                  <span className="font-semibold text-amber-800 tabular-nums">
                    {optionCrossing.internalConflictsCount} conflit
                    {optionCrossing.internalConflictsCount > 1 ? 's' : ''} interne
                    {optionCrossing.internalConflictsCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Matching Students List (No F/G; focus on option crossings & rank 1/2/3) */}
            <div
              data-testid="option-crossing-students"
              className="divide-y divide-slate-100 max-h-[500px] overflow-y-auto"
            >
              {optionCrossing.matchingStudents.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500 space-y-1">
                  <div className="font-medium text-slate-700">
                    Aucun élève ne cumule ces options.
                  </div>
                  <div>
                    {optionCrossing.crossingCompatibleClasses.length > 0
                      ? `Croisement tout de même ouvert en ${optionCrossing.crossingCompatibleClasses.map((c) => c.name).join(', ')}.`
                      : 'Aucune classe n’ouvre ce croisement dans la structure actuelle.'}
                  </div>
                </div>
              ) : (
                optionCrossing.matchingStudents.map((item) => {
                  const { student: s, fullMatchClasses, option1MatchClasses, option12MatchClasses, status } = item;
                  const hasInternalConflict = optionCrossing.internalConflictStudentIds.includes(s.id);
                  const isCumul = s.options.length + (s.cham ? 1 : 0) >= 2;
                  const rankTitles = [
                    'Option 1 : obligation',
                    'Option 2 : probable',
                    'Option 3 : que si possible',
                  ];

                  return (
                    <div
                      key={s.id}
                      className={`px-4 py-2.5 space-y-1.5 ${
                        status === 'blocked'
                          ? 'bg-red-50/40'
                          : isCumul
                            ? 'bg-white'
                            : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {s.isRouge && (
                            <span
                              className="w-2 h-2 rounded-full bg-red-600 shrink-0"
                              title="Comportement rouge"
                            />
                          )}
                          <span className="font-semibold text-slate-900 truncate">
                            {formatStudentDisplayName(s, isPseudonymized, pseudoMap)}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {s.lv2}
                          </span>
                          {s.cham && (
                            <span className="text-[10px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded px-1 py-0.5 leading-none shrink-0">
                              CHAM
                            </span>
                          )}
                          {hasInternalConflict && (
                            <span
                              className="text-[10px] font-semibold text-amber-700 shrink-0"
                              title="Séparation avec un autre élève affiché"
                            >
                              (conflit)
                            </span>
                          )}
                        </div>

                        <div className="shrink-0 text-[11px] font-mono tabular-nums text-right">
                          {status === 'blocked' && (
                            <span className="font-semibold text-red-700">Opt.1 bloquée</span>
                          )}
                          {status === 'full' && (
                            <span
                              className={
                                fullMatchClasses.length === 1
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-emerald-700 font-semibold'
                              }
                              title="Toutes les options de cet élève sont cumulables dans ces classes"
                            >
                              {fullMatchClasses.map((c) => c.name).join(', ')}
                            </span>
                          )}
                          {status === 'partial_opt3' && (
                            <span
                              className="text-indigo-700 font-semibold"
                              title="Option 1 et Option 2 possibles ensemble ; Option 3 (si possible) non combinable"
                            >
                              1+2: {option12MatchClasses.map((c) => c.name).join(', ')}
                            </span>
                          )}
                          {status === 'partial_opt2' && (
                            <span
                              className="text-amber-700 font-semibold"
                              title="Option 1 (obligation) couverte ; Option 2 non combinable dans la structure actuelle"
                            >
                              1 seule: {option1MatchClasses.map((c) => c.name).join(', ')}
                            </span>
                          )}
                        </div>
                      </div>

                      {s.options.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1">
                          {s.options.map((opt, idx) => {
                            const coveredAtRank =
                              idx === 0
                                ? option1MatchClasses.length > 0
                                : idx === 1
                                  ? option12MatchClasses.length > 0
                                  : fullMatchClasses.length > 0;

                            const chipStyle =
                              idx === 0
                                ? coveredAtRank
                                  ? 'bg-indigo-700 text-white border-indigo-700'
                                  : 'bg-red-600 text-white border-red-600'
                                : idx === 1
                                  ? coveredAtRank
                                    ? 'bg-indigo-50 text-indigo-900 border-indigo-200'
                                    : 'bg-amber-50 text-amber-900 border-amber-300 border-dashed'
                                  : coveredAtRank
                                    ? 'bg-slate-100 text-slate-700 border-slate-200'
                                    : 'bg-white text-slate-400 border-slate-300 border-dashed';

                            return (
                              <div key={opt} className="inline-flex items-center gap-0.5">
                                <span
                                  title={`${rankTitles[idx] ?? `Option ${idx + 1}`}${coveredAtRank ? ' — possible' : ' — non cumulable dans cette structure'}`}
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded border leading-tight ${chipStyle}`}
                                >
                                  <span className="font-mono text-[10px] font-bold opacity-85">
                                    {idx + 1}
                                  </span>
                                  <span>{opt}</span>
                                </span>

                                {idx < s.options.length - 1 && (
                                  <button
                                    type="button"
                                    onClick={() => swapStudentOptionRank(s, idx, idx + 1)}
                                    aria-label={`Inverser option ${idx + 1} (${opt}) et option ${idx + 2} (${s.options[idx + 1]}) pour ${formatStudentDisplayName(s, isPseudonymized, pseudoMap)}`}
                                    title={`Passer ${s.options[idx + 1]} en option ${idx + 1}`}
                                    className="p-0.5 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
                                  >
                                    <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: PRIORITÉS */}
      {subTab === 'priorities' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div
            data-testid="priority-order-panel"
            className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Ordre & niveau des priorités
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Glissez un critère ou cliquez sur ↑ / ↓ pour changer son rang, puis choisissez son niveau d’importance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangePriorityRules(DEFAULT_PRIORITY_RULES.map((r) => ({ ...r })))}
                disabled={isDefaultPriorityOrder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Réinitialiser</span>
              </button>
            </div>

            <ol className="divide-y divide-slate-100">
              {priorityRules.map((rule, index) => {
                const meta = PRIORITY_CRITERION_META[rule.id];
                const isOff = rule.importance === 'off';
                const isDragged = draggedPriorityId === rule.id;
                const isDragOver =
                  dragOverPriorityId === rule.id && draggedPriorityId !== rule.id;
                const choices = meta.canDisable
                  ? IMPORTANCE_OPTIONS
                  : IMPORTANCE_OPTIONS.filter((o) => o.id !== 'off');

                return (
                  <li
                    key={rule.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedPriorityId(rule.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', rule.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverPriorityId !== rule.id) {
                        setDragOverPriorityId(rule.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverPriorityId === rule.id) {
                        setDragOverPriorityId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId =
                        draggedPriorityId ||
                        (e.dataTransfer.getData('text/plain') as PriorityCriterionId);
                      if (sourceId && PRIORITY_CRITERION_META[sourceId]) {
                        reorderPriorityRuleById(sourceId, rule.id);
                      }
                      setDraggedPriorityId(null);
                      setDragOverPriorityId(null);
                    }}
                    onDragEnd={() => {
                      setDraggedPriorityId(null);
                      setDragOverPriorityId(null);
                    }}
                    className={`px-5 py-3 transition-colors select-none ${
                      isDragOver
                        ? 'bg-indigo-50/70 ring-1 ring-inset ring-indigo-400'
                        : isDragged
                          ? 'bg-slate-50 opacity-50'
                          : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="flex items-center gap-1.5 pt-0.5 shrink-0 cursor-grab active:cursor-grabbing text-slate-400">
                          <GripVertical className="w-4 h-4" aria-hidden="true" />
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-md font-mono text-xs font-bold tabular-nums ${
                              isOff
                                ? 'bg-slate-100 text-slate-400'
                                : index < 3
                                  ? 'bg-indigo-700 text-white'
                                  : 'bg-slate-200 text-slate-800'
                            }`}
                          >
                            {index + 1}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold leading-snug ${
                              isOff ? 'text-slate-400 line-through' : 'text-slate-900'
                            }`}
                          >
                            {meta.title}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">{meta.detail}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pl-10 sm:pl-0 shrink-0">
                        <div
                          role="group"
                          aria-label={`Importance pour ${meta.title}`}
                          className="flex flex-wrap items-center gap-1"
                        >
                          {choices.map((opt) => {
                            const active = rule.importance === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                aria-label={`${meta.title} : ${opt.label}`}
                                onClick={() => setPriorityImportance(rule.id, opt.id)}
                                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                                  active
                                    ? opt.activeClass
                                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden shrink-0">
                          <button
                            type="button"
                            aria-label={`Monter ${meta.title}`}
                            onClick={() => movePriorityRule(index, -1)}
                            disabled={index === 0}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Descendre ${meta.title}`}
                            onClick={() => movePriorityRule(index, 1)}
                            disabled={index === priorityRules.length - 1}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed border-l border-slate-200 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-600">
              Le rang 1 prime sur le rang {priorityRules.length}. Les réglages s'appliquent au prochain clic sur « Générer les classes ».
            </div>
          </div>

          <aside className="xl:col-span-4 space-y-5">
            {/* Objectifs d'écart maximal entre classes */}
            <div
              data-testid="balance-targets-panel"
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Objectifs d’écart maximal
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Écart toléré entre la classe la plus haute et la plus basse (0 = sans plafond).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onChangeBalanceTargets({ ...DEFAULT_BALANCE_TARGETS })}
                  disabled={isDefaultBalanceTargets}
                  title="Rétablir les écarts par défaut"
                  aria-label="Rétablir les objectifs d'écart par défaut"
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div
                role="group"
                aria-label="Profils prédéfinis d'écart maximal"
                className="grid grid-cols-3 gap-1.5"
              >
                {BALANCE_TARGET_PRESETS.map((preset) => {
                  const isActive =
                    balanceTargets.maxGradeSpread === preset.targets.maxGradeSpread &&
                    balanceTargets.maxPunishmentSpread === preset.targets.maxPunishmentSpread &&
                    balanceTargets.maxSanctionSpread === preset.targets.maxSanctionSpread &&
                    balanceTargets.maxAbsenceSpread === preset.targets.maxAbsenceSpread &&
                    balanceTargets.maxTardySpread === preset.targets.maxTardySpread;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onChangeBalanceTargets({ ...preset.targets })}
                      className={`px-2 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-indigo-700 text-white border-indigo-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-1">
                {BALANCE_TARGET_FIELDS.map((field) => (
                  <div key={field.key} className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`target-${field.key}`}
                      className="text-xs font-medium text-slate-700"
                    >
                      {field.label}
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-mono text-slate-400">≤</span>
                      <input
                        id={`target-${field.key}`}
                        type="number"
                        min={0}
                        max={field.max}
                        step={field.step}
                        value={balanceTargets[field.key]}
                        onChange={(e) => updateBalanceTarget(field.key, e.target.value)}
                        className="w-16 px-2 py-1 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                      />
                      <span className="text-[11px] text-slate-500 w-10">{field.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Guide des niveaux
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  L'ordre définit qui gagne en cas de conflit ; le niveau règle la force de chaque critère.
                </p>
              </div>

              <dl className="space-y-3 text-xs">
                {IMPORTANCE_OPTIONS.map((opt) => (
                  <div key={opt.id} className="flex items-start gap-2.5">
                    <span
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border shrink-0 w-16 text-center ${opt.activeClass}`}
                    >
                      {opt.label}
                    </span>
                    <dd className="text-slate-600 leading-relaxed">{opt.hint}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </aside>
        </div>
      )}

      {/* SUB-TAB 3: ULIS & AESH */}
      {subTab === 'support' && (() => {
        const aeshLv2Details = Object.entries(cohortStats.aeshByLv2)
          .map(([lv2, cnt]) => `${cnt} ${lv2}`)
          .join(' · ');

        const strategyOptions: Array<{ id: SupportStrategy; label: string }> = [
          { id: 'group', label: 'Regrouper par AESH' },
          { id: 'balance', label: 'Équilibrer' },
        ];
        const ulisStrategyOptions: Array<{ id: SupportStrategy; label: string }> = [
          { id: 'balance', label: 'Équilibrer' },
          { id: 'group', label: 'Regrouper' },
        ];

        return (
          <div className="space-y-5">
            <div
              data-testid="ulis-aesh-settings"
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Accueil ULIS & AESH mutualisés / partagés
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adaptez le regroupement au nombre d'AESH disponibles et équilibrez l'accueil ULIS.
                  </p>
                </div>
                <div className="font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap shrink-0">
                  {cohortStats.ulisCount} ULIS · {cohortStats.aeshCount} AESH
                  {cohortStats.upe2aCount > 0 ? ` · ${cohortStats.upe2aCount} UPE2A` : ''}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                {/* AESH */}
                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        AESH partagés / mutualisés
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {cohortStats.aeshCount} élève{cohortStats.aeshCount > 1 ? 's' : ''} notifié{cohortStats.aeshCount > 1 ? 's' : ''}
                        {aeshLv2Details ? ` (${aeshLv2Details})` : ''}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
                      {strategyOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={supportConfig.aeshStrategy === opt.id}
                          onClick={() => updateSupportField('aeshStrategy', opt.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            supportConfig.aeshStrategy === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="aesh-pool-count" className="block text-xs font-medium text-slate-700">
                        AESH disponibles
                      </label>
                      <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                        <button
                          type="button"
                          aria-label="Réduire le nombre d'AESH disponibles"
                          onClick={() =>
                            updateSupportField('aeshPoolCount', Math.max(1, supportConfig.aeshPoolCount - 1))
                          }
                          disabled={supportConfig.aeshPoolCount <= 1 || supportConfig.aeshStrategy !== 'group'}
                          className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          −
                        </button>
                        <span
                          id="aesh-pool-count"
                          className="px-3 py-1 font-mono text-sm font-semibold tabular-nums text-slate-900 border-x border-slate-200"
                        >
                          {supportConfig.aeshPoolCount}
                        </span>
                        <button
                          type="button"
                          aria-label="Augmenter le nombre d'AESH disponibles"
                          onClick={() =>
                            updateSupportField(
                              'aeshPoolCount',
                              Math.min(classConfigs.length, supportConfig.aeshPoolCount + 1)
                            )
                          }
                          disabled={
                            supportConfig.aeshPoolCount >= classConfigs.length ||
                            supportConfig.aeshStrategy !== 'group'
                          }
                          className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {supportConfig.aeshStrategy === 'group'
                          ? `Regroupe sur ${effectiveAeshClasses} classe${effectiveAeshClasses > 1 ? 's' : ''} max`
                          : 'Réparti sur toutes les classes AESH'}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="max-aesh-per-class" className="block text-xs font-medium text-slate-700">
                        Max élèves / AESH
                      </label>
                      <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                        <button
                          type="button"
                          aria-label="Réduire le max d'élèves par AESH"
                          onClick={() =>
                            updateSupportField('maxAeshPerClass', Math.max(1, supportConfig.maxAeshPerClass - 1))
                          }
                          disabled={supportConfig.maxAeshPerClass <= 1}
                          className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          −
                        </button>
                        <span
                          id="max-aesh-per-class"
                          className="px-3 py-1 font-mono text-sm font-semibold tabular-nums text-slate-900 border-x border-slate-200"
                        >
                          {supportConfig.maxAeshPerClass}
                        </span>
                        <button
                          type="button"
                          aria-label="Augmenter le max d'élèves par AESH"
                          onClick={() =>
                            updateSupportField('maxAeshPerClass', Math.min(8, supportConfig.maxAeshPerClass + 1))
                          }
                          disabled={supportConfig.maxAeshPerClass >= 8}
                          className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500">Plafond par classe</p>
                    </div>
                  </div>

                  <div
                    className={`text-xs px-3 py-2 rounded-lg border tabular-nums ${
                      aeshCapacityOk
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    {aeshCapacityOk
                      ? `Capacité suffisante : ${effectiveAeshClasses} pôle${effectiveAeshClasses > 1 ? 's' : ''} × ${supportConfig.maxAeshPerClass} = ${aeshCapacity} places pour ${cohortStats.aeshCount} notifié${cohortStats.aeshCount > 1 ? 's' : ''}.`
                      : `Capacité insuffisante (${aeshCapacity} places pour ${cohortStats.aeshCount} élèves) : ajoutez un(e) AESH ou relevez le plafond.`}
                  </div>
                </div>

                {/* ULIS */}
                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Dispositif ULIS</h3>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {cohortStats.ulisCount} élève{cohortStats.ulisCount > 1 ? 's' : ''} ULIS
                        {cohortStats.ulisAndAeshCount > 0
                          ? ` (dont ${cohortStats.ulisAndAeshCount} ULIS + AESH)`
                          : ''}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg shrink-0">
                      {ulisStrategyOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={supportConfig.ulisStrategy === opt.id}
                          onClick={() => updateSupportField('ulisStrategy', opt.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            supportConfig.ulisStrategy === opt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="max-ulis-per-class" className="block text-xs font-medium text-slate-700">
                      Plafond ULIS par division
                    </label>
                    <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                      <button
                        type="button"
                        aria-label="Réduire le plafond ULIS par classe"
                        onClick={() =>
                          updateSupportField('maxUlisPerClass', Math.max(1, supportConfig.maxUlisPerClass - 1))
                        }
                        disabled={supportConfig.maxUlisPerClass <= 1}
                        className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        −
                      </button>
                      <span
                        id="max-ulis-per-class"
                        className="px-3 py-1 font-mono text-sm font-semibold tabular-nums text-slate-900 border-x border-slate-200"
                      >
                        {supportConfig.maxUlisPerClass}
                      </span>
                      <button
                        type="button"
                        aria-label="Augmenter le plafond ULIS par classe"
                        onClick={() =>
                          updateSupportField('maxUlisPerClass', Math.min(8, supportConfig.maxUlisPerClass + 1))
                        }
                        disabled={supportConfig.maxUlisPerClass >= 8}
                        className="px-2.5 py-1 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {ulisEnabledClasses} division{ulisEnabledClasses > 1 ? 's' : ''} ouverte{ulisEnabledClasses > 1 ? 's' : ''} à l'accueil ULIS.
                    </p>
                  </div>

                  <div
                    className={`text-xs px-3 py-2 rounded-lg border tabular-nums ${
                      ulisCapacityOk
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    {ulisCapacityOk
                      ? supportConfig.ulisStrategy === 'balance'
                        ? `Équilibrage actif : ${cohortStats.ulisCount} élèves sur ${ulisEnabledClasses} classe${ulisEnabledClasses > 1 ? 's' : ''} (capacité ${ulisCapacity}).`
                        : `Regroupement actif : jusqu'à ${supportConfig.maxUlisPerClass} élèves / classe (capacité ${ulisCapacity}).`
                      : `Plafond trop bas (${ulisCapacity} places pour ${cohortStats.ulisCount} élèves) : ouvrez davantage de divisions ou augmentez le plafond.`}
                  </div>
                </div>
              </div>

              {/* Per-division quick toggle bar so users don't have to switch sub-tabs */}
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-700">
                  Classes habilitées ULIS / AESH :
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  {classConfigs.map((cfg) => {
                    const acceptsUlis = cfg.acceptsULIS !== false;
                    const acceptsAesh = cfg.acceptsAESH !== false;
                    return (
                      <div key={cfg.id} className="inline-flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-semibold text-slate-800">{cfg.name}</span>
                        <button
                          type="button"
                          aria-pressed={acceptsUlis}
                          onClick={() => toggleClassSupportFlag(cfg.id, 'acceptsULIS')}
                          className={`px-1.5 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                            acceptsUlis
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-400 border-slate-300 line-through'
                          }`}
                        >
                          ULIS
                        </button>
                        <button
                          type="button"
                          aria-pressed={acceptsAesh}
                          onClick={() => toggleClassSupportFlag(cfg.id, 'acceptsAESH')}
                          className={`px-1.5 py-0.5 text-[11px] font-medium rounded border cursor-pointer ${
                            acceptsAesh
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-400 border-slate-300 line-through'
                          }`}
                        >
                          AESH
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* SUB-TAB 4: EMPLOI DU TEMPS (EDT) */}
      {subTab === 'timetable' && (
        <TimetableConstraintsPanel
          timetableConfig={timetableConfig}
          cohortStats={cohortStats}
          classConfigs={classConfigs}
          supportConfig={supportConfig}
          onChangeTimetable={onChangeTimetableConfig}
        />
      )}
    </section>
  );
}
