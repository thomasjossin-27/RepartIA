import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Download,
  Heart,
  Link2,
  Lock,
  Play,
  Redo2,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Undo2,
  Unlink2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ClassConfig,
  ClassMetrics,
  MandatoryRule,
  PriorityWeights,
  Student,
  SupportConfig,
  SwapCandidate,
} from '../types/school';
import {
  computeAllClassMetrics,
  computeDirectMoveCandidates,
  computeSwapCandidates,
  describeStructuralLockReason,
  evaluateMandatoryRulesStatus,
  hasSeparationConstraint,
  isStudentCompatibleWithClass,
} from '../utils/classEngine';
import { formatStudentDisplayName, formatStudentShortName } from '../utils/privacy';

interface ClassBoardViewProps {
  students: Student[];
  classConfigs: ClassConfig[];
  weights: PriorityWeights;
  supportConfig: SupportConfig;
  mandatoryRules: MandatoryRule[];
  isPseudonymized: boolean;
  pseudoMap: Map<string, string>;
  selectedStudentId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  lastActionNotice: string | null;
  onSelectStudent: (studentId: string | null) => void;
  onSwapStudents: (studentAId: string, studentBId: string, summary: string) => void;
  onMoveStudent: (studentId: string, targetClassId: string, summary: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onRegenerate: () => void;
  onGenerateClasses: () => void;
  onGoToDatabase: () => void;
  onGoToConfig: () => void;
  onExportCsv: () => void;
  onDismissNotice: () => void;
}

type BoardHighlightFilter =
  | 'none'
  | 'conflicts'
  | 'rouge'
  | 'support'
  | 'noWishes'
  | 'isolated'
  | 'cham';

export function ClassBoardView({
  students,
  classConfigs,
  weights,
  supportConfig,
  mandatoryRules,
  isPseudonymized,
  pseudoMap,
  selectedStudentId,
  canUndo,
  canRedo,
  lastActionNotice,
  onSelectStudent,
  onSwapStudents,
  onMoveStudent,
  onUndo,
  onRedo,
  onRegenerate,
  onGenerateClasses,
  onGoToDatabase,
  onGoToConfig,
  onExportCsv,
  onDismissNotice,
}: ClassBoardViewProps) {
  const displayName = (s: Pick<Student, 'id' | 'fullName'>) =>
    formatStudentDisplayName(s, isPseudonymized, pseudoMap);
  const shortName = (s: Pick<Student, 'id' | 'firstName' | 'lastName' | 'fullName'>) =>
    formatStudentShortName(s, isPseudonymized, pseudoMap);
  const [highlightFilter, setHighlightFilter] = useState<BoardHighlightFilter>('none');
  const [boardSearch, setBoardSearch] = useState('');
  const [showCautionSwaps, setShowCautionSwaps] = useState(false);

  const byId = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const classMetrics = useMemo(
    () => computeAllClassMetrics(students, classConfigs),
    [students, classConfigs]
  );

  const metricsByClass = useMemo(
    () => new Map<string, ClassMetrics>(classMetrics.map((m) => [m.classId, m])),
    [classMetrics]
  );

  const selectedStudent = selectedStudentId ? byId.get(selectedStudentId) ?? null : null;

  // Escape key clears student selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedStudentId) {
        onSelectStudent(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedStudentId, onSelectStudent]);

  // Real-time swap & direct transfer candidates for selected student
  const swapMap = useMemo(() => {
    if (!selectedStudent) return new Map<string, SwapCandidate>();
    return computeSwapCandidates(
      students,
      classConfigs,
      selectedStudent.id,
      weights,
      supportConfig,
      mandatoryRules
    );
  }, [students, classConfigs, selectedStudent, weights, supportConfig, mandatoryRules]);

  const directMoveCandidates = useMemo(() => {
    if (!selectedStudent) return [];
    return computeDirectMoveCandidates(
      students,
      classConfigs,
      selectedStudent.id,
      weights,
      supportConfig,
      mandatoryRules
    );
  }, [students, classConfigs, selectedStudent, weights, supportConfig, mandatoryRules]);

  const mandatoryStatuses = useMemo(
    () => evaluateMandatoryRulesStatus(mandatoryRules, students, classConfigs),
    [mandatoryRules, students, classConfigs]
  );

  const selectedMandatoryRules = useMemo(() => {
    if (!selectedStudent) return [];
    return mandatoryStatuses.filter(
      (st) => st.studentA.id === selectedStudent.id || st.studentB.id === selectedStudent.id
    );
  }, [selectedStudent, mandatoryStatuses]);

  const swapCounts = useMemo(() => {
    let recommended = 0;
    let compatible = 0;
    let caution = 0;
    for (const c of swapMap.values()) {
      if (c.tier === 'recommended') recommended++;
      else if (c.tier === 'compatible') compatible++;
      else if (c.tier === 'caution') caution++;
    }
    return { recommended, compatible, caution };
  }, [swapMap]);

  // Complete bidirectional relational context for the selected student (conflicts, separations, wishes, compatibility)
  const selectedRelations = useMemo(() => {
    if (!selectedStudent) return null;

    const selectedCompat = classConfigs.filter(
      (c) => isStudentCompatibleWithClass(selectedStudent, c).compatible
    );

    const separations: Array<{
      student: Student;
      isActiveConflict: boolean;
      direction: 'outgoing' | 'incoming' | 'mutual';
      isStructural: boolean;
      lockReason?: string;
    }> = [];

    for (const other of students) {
      if (other.id === selectedStudent.id) continue;
      if (!hasSeparationConstraint(selectedStudent, other)) continue;
      const out = selectedStudent.separateFromIds.includes(other.id);
      const inc = other.separateFromIds.includes(selectedStudent.id);
      const direction: 'outgoing' | 'incoming' | 'mutual' =
        out && inc ? 'mutual' : out ? 'outgoing' : 'incoming';
      const isActiveConflict =
        Boolean(selectedStudent.assignedClass) &&
        other.assignedClass === selectedStudent.assignedClass;

      const otherCompat = classConfigs.filter(
        (c) => isStudentCompatibleWithClass(other, c).compatible
      );
      const isStructural =
        selectedCompat.length === 1 &&
        otherCompat.length === 1 &&
        selectedCompat[0].id === otherCompat[0].id;
      const lockReason = isStructural
        ? describeStructuralLockReason(selectedStudent, other, selectedCompat[0], classConfigs)
        : undefined;

      separations.push({
        student: other,
        isActiveConflict,
        direction,
        isStructural,
        lockReason,
      });
    }

    separations.sort((a, b) => {
      if (a.isActiveConflict !== b.isActiveConflict) return a.isActiveConflict ? -1 : 1;
      return a.student.fullName.localeCompare(b.student.fullName, 'fr');
    });

    const wishes: Array<{
      student: Student;
      inSameClass: boolean;
    }> = [];
    for (const wid of selectedStudent.wishIds) {
      const friend = byId.get(wid);
      if (!friend) continue;
      wishes.push({
        student: friend,
        inSameClass:
          Boolean(selectedStudent.assignedClass) &&
          friend.assignedClass === selectedStudent.assignedClass,
      });
    }
    wishes.sort((a, b) => {
      if (a.inSameClass !== b.inSameClass) return a.inSameClass ? -1 : 1;
      return a.student.fullName.localeCompare(b.student.fullName, 'fr');
    });

    const activeConflictIds = new Set(
      separations.filter((s) => s.isActiveConflict).map((s) => s.student.id)
    );
    const otherClassSepIds = new Set(
      separations.filter((s) => !s.isActiveConflict).map((s) => s.student.id)
    );
    const wishIdSet = new Set(wishes.map((w) => w.student.id));

    return {
      compatibleClassNames: selectedCompat.map((c) => c.name),
      separations,
      activeConflictCount: activeConflictIds.size,
      hasStructuralConflict: separations.some((s) => s.isActiveConflict && s.isStructural),
      wishes,
      wishesSatisfiedCount: wishes.filter((w) => w.inSameClass).length,
      activeConflictIds,
      otherClassSepIds,
      wishIdSet,
    };
  }, [selectedStudent, students, classConfigs, byId]);

  // Precompute active conflicts and satisfied wish set per student for fast rendering
  const studentStatusMap = useMemo(() => {
    const map = new Map<
      string,
      {
        conflictWithNames: string[];
        wishesMatchedNames: string[];
        isIsolated: boolean;
        incompatReasons: string[];
      }
    >();

    for (const m of classMetrics) {
      const classStudents = students.filter((s) => s.assignedClass === m.classId);
      const classIds = new Set(classStudents.map((s) => s.id));
      const incompatByStu = new Map(m.incompatibleStudents.map((i) => [i.studentId, i.reasons]));

      for (const s of classStudents) {
        const conflictWithNames: string[] = [];
        for (const other of classStudents) {
          if (other.id === s.id) continue;
          if (s.separateFromIds.includes(other.id) || other.separateFromIds.includes(s.id)) {
            conflictWithNames.push(formatStudentDisplayName(other, isPseudonymized, pseudoMap));
          }
        }
        const wishesMatchedNames = s.wishIds
          .filter((wid) => classIds.has(wid))
          .map((wid) => {
            const peer = byId.get(wid);
            return peer ? formatStudentDisplayName(peer, isPseudonymized, pseudoMap) : null;
          })
          .filter((name): name is string => Boolean(name));

        map.set(s.id, {
          conflictWithNames,
          wishesMatchedNames,
          isIsolated: s.wishIds.length > 0 && wishesMatchedNames.length === 0,
          incompatReasons: incompatByStu.get(s.id) ?? [],
        });
      }
    }
    return map;
  }, [students, classMetrics, byId, isPseudonymized, pseudoMap]);

  // Global summary numbers
  const globalTotals = useMemo(() => {
    const conflicts = classMetrics.reduce((acc, m) => acc + m.conflictPairs.length, 0);
    const incompats = classMetrics.reduce((acc, m) => acc + m.incompatibleStudents.length, 0);
    const wishesTotal = classMetrics.reduce((acc, m) => acc + m.wishesTotalStudents, 0);
    const wishesOk = classMetrics.reduce((acc, m) => acc + m.wishesSatisfiedStudents, 0);
    const noWishesCount = students.filter(
      (s) => Boolean(s.assignedClass) && s.wishIds.length === 0 && s.wishesRaw.length === 0
    ).length;
    const rouges = classMetrics.map((m) => m.rougeCount);
    const rougeSpread = rouges.length > 0 ? Math.max(...rouges) - Math.min(...rouges) : 0;
    const sizes = classMetrics.map((m) => m.total);
    const sizeSpread = sizes.length > 0 ? Math.max(...sizes) - Math.min(...sizes) : 0;
    const totalAesh = classMetrics.reduce((acc, m) => acc + m.aeshCount, 0);
    const aeshClassesUsed = classMetrics.filter((m) => m.aeshCount > 0).length;
    const validAverages = classMetrics
      .map((m) => m.averageGrade)
      .filter((v): v is number => v !== null);
    const gradeSpread =
      validAverages.length >= 2
        ? Math.round((Math.max(...validAverages) - Math.min(...validAverages)) * 100) / 100
        : null;
    const hasAnyVieScolaire = students.some(
      (s) =>
        s.sanctionsCount !== undefined ||
        s.punishmentsCount !== undefined ||
        s.absencesHalfDays !== undefined ||
        s.tardiesCount !== undefined
    );
    const mandatoryTotal = mandatoryStatuses.length;
    const mandatoryOk = mandatoryStatuses.filter((st) => st.satisfied).length;
    return {
      conflicts,
      incompats,
      wishesPct: wishesTotal > 0 ? Math.round((wishesOk / wishesTotal) * 100) : 100,
      wishesOk,
      wishesTotal,
      noWishesCount,
      rougeSpread,
      sizeSpread,
      totalAesh,
      aeshClassesUsed,
      gradeSpread,
      hasAnyVieScolaire,
      mandatoryTotal,
      mandatoryOk,
    };
  }, [classMetrics, students, mandatoryStatuses]);

  const handleRowClick = (clicked: Student) => {
    if (!selectedStudent) {
      onSelectStudent(clicked.id);
      return;
    }

    if (clicked.id === selectedStudent.id) {
      onSelectStudent(null);
      return;
    }

    // Clicking someone in the same class simply switches selection to them
    if (clicked.assignedClass === selectedStudent.assignedClass) {
      onSelectStudent(clicked.id);
      return;
    }

    const candidate = swapMap.get(clicked.id);
    if (!candidate || !candidate.hardCompatible) {
      // Switch selection to that student instead if incompatible
      onSelectStudent(clicked.id);
      return;
    }

    if (candidate.tier === 'caution' && !showCautionSwaps) {
      onSelectStudent(clicked.id);
      return;
    }

    const summary = `Échange effectué : ${displayName(selectedStudent)} (${selectedStudent.assignedClass} → ${clicked.assignedClass}) ↔ ${displayName(clicked)} (${clicked.assignedClass} → ${selectedStudent.assignedClass}) · ${candidate.highlights.join(', ')}`;
    onSwapStudents(selectedStudent.id, clicked.id, summary);
  };

  const highlightFilterButtons: Array<{ id: BoardHighlightFilter; label: string }> = [
    { id: 'none', label: 'Vue standard' },
    { id: 'conflicts', label: 'Conflits' },
    { id: 'rouge', label: 'Rouge' },
    { id: 'support', label: 'ULIS / AESH' },
    { id: 'noWishes', label: `Sans vœu (${globalTotals.noWishesCount})` },
    { id: 'isolated', label: 'Vœu non sat.' },
    { id: 'cham', label: 'CHAM' },
  ];

  const gridColsClass =
    classConfigs.length <= 2
      ? 'lg:grid-cols-2'
      : classConfigs.length === 3
        ? 'lg:grid-cols-3'
        : 'md:grid-cols-2 xl:grid-cols-4';

  const hasAnyAssigned = useMemo(
    () => students.some((s) => Boolean(s.assignedClass)),
    [students]
  );

  if (students.length === 0) {
    return (
      <section className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Classes constituées & Échanges interactifs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Importez d'abord une base élèves puis générez les classes pour accéder aux échanges guidés.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center space-y-4">
          <p className="text-sm font-medium text-slate-800">
            Aucune classe générée pour le moment.
          </p>
          <div>
            <button
              type="button"
              onClick={onGoToDatabase}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>Importer un fichier Excel / CSV</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!hasAnyAssigned) {
    return (
      <section className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Classes constituées & Échanges interactifs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Vos {students.length} élèves sont importés mais aucune répartition n'a encore été générée.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center space-y-4">
          <p className="text-sm font-semibold text-slate-900">
            Base de {students.length} élèves prête pour la constitution des classes
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Configurez le nombre de classes, les options ou une proposition de structure, ou lancez directement la génération automatique.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToConfig}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>Paramétrer les classes</span>
            </button>
            <button
              type="button"
              onClick={onGenerateClasses}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Générer les classes maintenant</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {/* Compact Header & Workspace Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
            Classes
          </h1>
          <p className="text-xs text-slate-500">
            {selectedStudent
              ? 'Cliquez sur un élève en vert ou bleu pour échanger · Échap pour fermer.'
              : 'Cliquez sur un élève pour voir ses liens et les échanges possibles.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-44 sm:w-52">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={boardSearch}
              onChange={(e) => setBoardSearch(e.target.value)}
              placeholder="Trouver un élève..."
              aria-label="Rechercher un élève dans les classes"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
            />
          </div>

          <div className="inline-flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Annuler la dernière modification"
              title="Annuler"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Annuler</span>
            </button>

            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Rétablir la modification"
              title="Rétablir"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 border-l border-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Rétablir</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onRegenerate}
            title="Relancer une nouvelle génération avec vos priorités"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Régénérer</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            title="Télécharger la répartition au format CSV"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Live Synthesis Strip & Focus Filter */}
      <div className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 tabular-nums">
          <span>
            Conflits :{' '}
            <strong className={globalTotals.conflicts > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              {globalTotals.conflicts}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            LV2/Options :{' '}
            <strong className={globalTotals.incompats > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
              {globalTotals.incompats === 0 ? '100 %' : `${globalTotals.incompats} anom.`}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Vœux :{' '}
            <strong className="text-slate-900 font-semibold">
              {globalTotals.wishesPct} % ({globalTotals.wishesOk}/{globalTotals.wishesTotal})
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Écart rouge :{' '}
            <strong className={globalTotals.rougeSpread > 1 ? 'text-amber-700 font-semibold' : 'text-slate-900 font-semibold'}>
              {globalTotals.rougeSpread}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>
            Effectif :{' '}
            <strong className="text-slate-900 font-semibold">±{globalTotals.sizeSpread}</strong>
          </span>
          {globalTotals.gradeSpread !== null && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                Écart moy. :{' '}
                <strong
                  className={
                    globalTotals.gradeSpread >= 1.2
                      ? 'text-amber-700 font-semibold'
                      : 'text-indigo-800 font-semibold'
                  }
                >
                  {globalTotals.gradeSpread.toFixed(2).replace('.', ',')} pts
                </strong>
              </span>
            </>
          )}
          {globalTotals.mandatoryTotal > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span data-testid="board-mandatory-summary">
                Obligations :{' '}
                <strong
                  className={
                    globalTotals.mandatoryOk < globalTotals.mandatoryTotal
                      ? 'text-red-700 font-semibold'
                      : 'text-emerald-700 font-semibold'
                  }
                >
                  {globalTotals.mandatoryOk}/{globalTotals.mandatoryTotal}
                </strong>
              </span>
            </>
          )}
          {globalTotals.totalAesh > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                AESH :{' '}
                <strong
                  className={
                    supportConfig.aeshStrategy === 'group' &&
                    globalTotals.aeshClassesUsed > supportConfig.aeshPoolCount
                      ? 'text-amber-700 font-semibold'
                      : 'text-teal-700 font-semibold'
                  }
                >
                  {globalTotals.aeshClassesUsed}/
                  {supportConfig.aeshStrategy === 'group'
                    ? supportConfig.aeshPoolCount
                    : classConfigs.length}{' '}
                  cl.
                </strong>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto shrink-0">
          {highlightFilterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => {
                setHighlightFilter(btn.id);
                if (selectedStudent) onSelectStudent(null);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                highlightFilter === btn.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Feedback Notice after swap/generation */}
      {lastActionNotice && (
        <div
          role="status"
          className="bg-slate-900 text-white rounded-xl px-4 py-3 flex items-center justify-between gap-4 text-xs sm:text-sm"
        >
          <span>{lastActionNotice}</span>
          <div className="flex items-center gap-2 shrink-0">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                className="px-2.5 py-1 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-md transition-colors cursor-pointer"
              >
                Annuler
              </button>
            )}
            <button
              type="button"
              onClick={onDismissNotice}
              aria-label="Fermer la notification"
              className="p-1 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Active Selected-Student Inspector & Swap-Highlighting Panel */}
      {selectedStudent && selectedRelations && (
        <div
          data-testid="swap-selection-banner"
          className="bg-white border-2 border-indigo-600/80 rounded-xl overflow-hidden shadow-xs"
        >
          {/* Inspector Header: Full Student Identity & Swap Summary */}
          <div className="bg-indigo-50/90 px-4 py-2.5 border-b border-indigo-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
              <ArrowLeftRight className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
              <span className="font-mono text-xs font-bold text-white bg-indigo-700 px-2 py-0.5 rounded shrink-0">
                {selectedStudent.assignedClass}
              </span>
              <span className="font-display text-sm font-bold text-slate-900">
                {displayName(selectedStudent)}
              </span>

              {selectedStudent.isRouge && (
                <span className="font-mono text-[10.5px] font-bold text-red-800 bg-red-100 border border-red-300 px-1.5 py-0.5 rounded whitespace-nowrap">
                  ROUGE
                </span>
              )}

              <span className="font-mono text-xs text-slate-700 tabular-nums">
                {selectedStudent.gender} ·{' '}
                {typeof selectedStudent.averageGrade === 'number' ? (
                  <strong className="text-indigo-900">
                    Moy {selectedStudent.averageGrade.toFixed(2).replace('.', ',')}/20
                  </strong>
                ) : selectedStudent.averageGrade === null ? (
                  <span className="text-slate-500">Moy Abs</span>
                ) : (
                  <>Niv {selectedStudent.level}</>
                )}{' '}
                ·{' '}
                <strong className={selectedStudent.lv2 === 'Ald2' ? 'text-indigo-800' : 'text-slate-900'}>
                  {selectedStudent.lv2}
                </strong>
                {selectedStudent.cham ? ' · CHAM' : ''}
                {selectedStudent.options.length > 0 ? ` · ${selectedStudent.options.join(' · ')}` : ''}
                {selectedStudent.support ? ` · ${selectedStudent.support}` : ''}
                {selectedStudent.previousClass ? ` · Ex-${selectedStudent.previousClass}` : ''}
              </span>

              {(selectedStudent.sanctionsCount !== undefined ||
                selectedStudent.punishmentsCount !== undefined ||
                selectedStudent.absencesHalfDays !== undefined ||
                selectedStudent.tardiesCount !== undefined) && (
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 tabular-nums whitespace-nowrap">
                  <span className={(selectedStudent.sanctionsCount ?? 0) > 0 ? 'font-bold text-red-700' : ''}>
                    {selectedStudent.sanctionsCount ?? 0} sanc.
                  </span>
                  {' · '}
                  <span className={(selectedStudent.punishmentsCount ?? 0) >= 5 ? 'font-semibold text-amber-800' : ''}>
                    {selectedStudent.punishmentsCount ?? 0} pun.
                  </span>
                  {' · '}
                  {selectedStudent.absencesHalfDays ?? 0} abs. · {selectedStudent.tardiesCount ?? 0} ret.
                </span>
              )}

              <span
                className={`font-mono text-[11px] px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  selectedRelations.compatibleClassNames.length <= 1
                    ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold'
                    : 'bg-white border-indigo-200 text-slate-700'
                }`}
              >
                {selectedRelations.compatibleClassNames.length <= 1
                  ? `Verrouillé en ${selectedRelations.compatibleClassNames[0] ?? selectedStudent.assignedClass}`
                  : `Compat. : ${selectedRelations.compatibleClassNames.join(', ')}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="flex items-center gap-2 text-xs tabular-nums">
                <span className="font-semibold text-emerald-800">
                  {swapCounts.recommended} rec.
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-semibold text-indigo-800">
                  {swapCounts.compatible} compat.
                </span>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showCautionSwaps}
                  onChange={(e) => setShowCautionSwaps(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-700"
                />
                <span>Échanges à risque ({swapCounts.caution})</span>
              </label>

              <button
                type="button"
                onClick={() => onSelectStudent(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fermer</span>
              </button>
            </div>
          </div>

          {/* Dedicated Remark Alert Strip */}
          {selectedStudent.remarks && (
            <div className="px-4 py-1.5 bg-red-50/90 border-b border-red-200/80 flex items-center gap-2 text-xs text-red-900">
              <AlertTriangle className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
              <span className="font-semibold">Remarque :</span>
              <span>{selectedStudent.remarks}</span>
            </div>
          )}

          {/* Dedicated Mandatory Obligations Strip */}
          {selectedMandatoryRules.length > 0 && (
            <div
              data-testid="inspector-mandatory-rules"
              className="px-4 py-2 bg-indigo-50/60 border-b border-indigo-200/80 flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="font-bold text-indigo-950 whitespace-nowrap">
                Obligation{selectedMandatoryRules.length > 1 ? 's' : ''} :
              </span>
              {selectedMandatoryRules.map((st) => {
                const peer =
                  st.studentA.id === selectedStudent.id ? st.studentB : st.studentA;
                const isTogether = st.rule.type === 'together';
                return (
                  <button
                    key={st.rule.id}
                    type="button"
                    onClick={() => onSelectStudent(peer.id)}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      !st.possible || !st.satisfied
                        ? 'bg-red-50 border-red-300 text-red-900 hover:bg-red-100'
                        : isTogether
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                          : 'bg-white border-indigo-300 text-slate-800 hover:bg-indigo-50'
                    }`}
                  >
                    {isTogether ? (
                      <Link2 className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
                    ) : (
                      <Unlink2 className="w-3 h-3 text-red-700 shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-semibold">
                      {isTogether ? 'Ensemble avec' : 'Séparé de'} {displayName(peer)}
                    </span>
                    <span className="font-mono text-[10.5px] text-slate-600">
                      ({peer.assignedClass || '—'})
                    </span>
                    {!st.satisfied && (
                      <span className="font-mono text-[10px] font-bold text-white bg-red-600 px-1 py-px rounded">
                        {st.possible ? 'NON RESPECTÉE' : 'IMPOSSIBLE'}
                      </span>
                    )}
                    {st.rule.reason && (
                      <span className="text-[11px] text-slate-500">· {st.rule.reason}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* 2-Column Relational Grid: Separations & Conflicts vs Affinity Wishes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            {/* Left Column: Separations & Active Conflicts (Bidirectional) */}
            <div data-testid="inspector-separations" className="px-4 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <ShieldAlert className="w-3.5 h-3.5 text-red-700 shrink-0" aria-hidden="true" />
                  <span>Séparations & Conflits ({selectedRelations.separations.length})</span>
                </span>
                {selectedRelations.activeConflictCount > 0 ? (
                  <span className="font-mono text-[11px] font-bold text-red-700 tabular-nums">
                    {selectedRelations.activeConflictCount} conflit{selectedRelations.activeConflictCount > 1 ? 's' : ''} actif{selectedRelations.activeConflictCount > 1 ? 's' : ''} en {selectedStudent.assignedClass}
                  </span>
                ) : selectedRelations.separations.length > 0 ? (
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Tous séparés</span>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">Aucune contrainte</span>
                )}
              </div>

              {selectedRelations.separations.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 max-h-[96px] overflow-y-auto pr-1">
                  {selectedRelations.separations.map((rel) => (
                    <button
                      key={rel.student.id}
                      type="button"
                      onClick={() => onSelectStudent(rel.student.id)}
                      title={
                        rel.lockReason
                          ? `${rel.lockReason} — Cliquer pour inspecter ${displayName(rel.student)}`
                          : `Cliquer pour inspecter ${displayName(rel.student)}`
                      }
                      className={`inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-md border text-xs text-left transition-colors cursor-pointer ${
                        rel.isActiveConflict
                          ? 'bg-red-50 border-red-300 text-red-950 hover:bg-red-100'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-semibold">{displayName(rel.student)}</span>
                      <span className="font-mono text-[10.5px] font-semibold text-slate-600">
                        ({rel.student.assignedClass || '—'})
                      </span>
                      {rel.isActiveConflict ? (
                        <>
                          <span className="font-mono text-[10px] font-bold text-white bg-red-600 px-1.5 py-px rounded">
                            CONFLIT ACTIF
                          </span>
                          <span
                            className={`font-mono text-[10px] font-semibold px-1 py-px rounded border ${
                              rel.isStructural
                                ? 'bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-white text-red-700 border-red-200'
                            }`}
                          >
                            {rel.isStructural ? 'Structurel' : 'Évitable'}
                          </span>
                        </>
                      ) : (
                        <span className="font-mono text-[10.5px] text-emerald-700 font-medium">
                          Séparé
                        </span>
                      )}
                      {rel.direction === 'incoming' && (
                        <span className="text-[10px] text-slate-500">
                          (demandé par {shortName(rel.student)})
                        </span>
                      )}
                      {rel.isActiveConflict && rel.lockReason && (
                        <span className="text-[10.5px] text-amber-900 font-medium">
                          · {rel.lockReason}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              ) : selectedStudent.separationsRaw.length > 0 ? (
                <div className="text-xs text-amber-800">
                  Non résolu dans la base : {selectedStudent.separationsRaw.join(', ')}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Aucun élève à séparer (ni demandé par cet élève, ni demandé contre lui).
                </p>
              )}
            </div>

            {/* Right Column: Affinity Wishes */}
            <div data-testid="inspector-wishes" className="px-4 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Heart className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Vœux d'affinité ({selectedRelations.wishes.length})</span>
                </span>
                {selectedRelations.wishes.length > 0 ? (
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      selectedRelations.wishesSatisfiedCount > 0
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {selectedRelations.wishesSatisfiedCount}/{selectedRelations.wishes.length} en {selectedStudent.assignedClass}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">Aucun vœu saisi</span>
                )}
              </div>

              {selectedRelations.wishes.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 max-h-[96px] overflow-y-auto pr-1">
                  {selectedRelations.wishes.map((w) => (
                    <button
                      key={w.student.id}
                      type="button"
                      onClick={() => onSelectStudent(w.student.id)}
                      title={`Cliquer pour inspecter ${displayName(w.student)}`}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-xs transition-colors cursor-pointer ${
                        w.inSameClass
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-medium">{displayName(w.student)}</span>
                      <span
                        className={`font-mono text-[10.5px] font-semibold ${
                          w.inSameClass ? 'text-emerald-700' : 'text-indigo-700'
                        }`}
                      >
                        {w.inSameClass
                          ? `Ensemble (${w.student.assignedClass})`
                          : `En ${w.student.assignedClass || '—'}`}
                      </span>
                    </button>
                  ))}
                </div>
              ) : selectedStudent.wishesRaw.length > 0 ? (
                <div className="text-xs text-slate-600">
                  Vœux texte : {selectedStudent.wishesRaw.join(', ')}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Aucun camarade demandé (« Même classe que »).
                </p>
              )}
            </div>
          </div>

          {/* Bottom Strip: Direct Transfers or Structural Unlock Hint + Board Legend */}
          <div className="px-4 py-2 bg-slate-50/90 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {directMoveCandidates.some((d) => d.hardCompatible) ? (
                <>
                  <span className="text-slate-600 font-medium">Transférer seul vers :</span>
                  {directMoveCandidates
                    .filter((d) => d.hardCompatible)
                    .map((d) => {
                      const targetMetrics = metricsByClass.get(d.targetClassId);
                      return (
                        <button
                          key={d.targetClassId}
                          type="button"
                          onClick={() =>
                            onMoveStudent(
                              selectedStudent.id,
                              d.targetClassId,
                              `Transfert effectué : ${displayName(selectedStudent)} (${selectedStudent.assignedClass} → ${d.targetClassId}) · ${d.highlights.join(', ')}`
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-medium transition-colors cursor-pointer ${
                            d.tier === 'recommended'
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100'
                              : d.tier === 'caution'
                                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-white border-indigo-300 text-indigo-800 hover:bg-indigo-100'
                          }`}
                        >
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {d.targetClassId} ({targetMetrics ? `${targetMetrics.total + 1} él.` : ''}) · {d.highlights[0]}
                          </span>
                        </button>
                      );
                    })}
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2 text-amber-900">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                  <span>
                    Aucune autre classe compatible avec ce profil ({selectedStudent.lv2}
                    {selectedStudent.cham ? ' + CHAM' : ''}
                    {selectedStudent.options.length > 0 ? ` + ${selectedStudent.options.join(' + ')}` : ''}).
                  </span>
                  <button
                    type="button"
                    onClick={onGoToConfig}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                    <span>Ajuster dans Paramètres</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 shrink-0">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-emerald-500" aria-hidden="true" />
                Recommandé
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-indigo-500" aria-hidden="true" />
                Compatible
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-red-600" aria-hidden="true" />
                Conflit / À séparer
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-sky-500" aria-hidden="true" />
                Vœu
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Column Class Grid (full-height compact single-line rosters) */}
      <div className={`grid grid-cols-1 ${gridColsClass} gap-3 items-start`}>
        {classConfigs.map((cfg) => {
          const metrics = metricsByClass.get(cfg.id);
          const rawClassStudents = students
            .filter((s) => s.assignedClass === cfg.id)
            .sort((a, b) => a.fullName.localeCompare(b.fullName, 'fr'));

          // When a student from ANOTHER class is selected, float highlighted swap candidates to the top
          const isOtherClassInSwapMode =
            Boolean(selectedStudent) && selectedStudent?.assignedClass !== cfg.id;

          const tierOrder: Record<string, number> = {
            recommended: 0,
            compatible: 1,
            caution: showCautionSwaps ? 2 : 3,
            incompatible: 4,
          };

          const classStudents = isOtherClassInSwapMode
            ? [...rawClassStudents].sort((a, b) => {
                const cA = swapMap.get(a.id);
                const cB = swapMap.get(b.id);
                const rA = tierOrder[cA?.tier ?? 'incompatible'] ?? 4;
                const rB = tierOrder[cB?.tier ?? 'incompatible'] ?? 4;
                if (rA !== rB) return rA - rB;
                if (cA && cB && cA.scoreDelta !== cB.scoreDelta) {
                  return cB.scoreDelta - cA.scoreDelta;
                }
                return a.fullName.localeCompare(b.fullName, 'fr');
              })
            : rawClassStudents;

          const optionSummary = [
            cfg.allowedLV2.join('/'),
            cfg.hasCHAM ? 'CHAM' : null,
            ...cfg.allowedOptions.map((o) => (o === 'Sciences' ? 'Sci' : o)),
          ]
            .filter(Boolean)
            .join(' · ');

          const classNoWishesCount = rawClassStudents.filter(
            (s) => s.wishIds.length === 0 && s.wishesRaw.length === 0
          ).length;

          return (
            <div
              key={cfg.id}
              data-testid={`class-column-${cfg.id}`}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
            >
              {/* Compact Class Header */}
              <div className="px-3 py-2 border-b border-slate-200 bg-slate-50/80 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <h2 className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                      Classe {cfg.name}
                    </h2>
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        metrics && metrics.total > cfg.maxSize ? 'text-red-700' : 'text-slate-600'
                      }`}
                    >
                      {metrics?.total ?? 0}/{cfg.maxSize}
                    </span>
                  </div>

                  {metrics && (
                    <div className="text-[11px] whitespace-nowrap shrink-0">
                      {highlightFilter === 'noWishes' ? (
                        <span className="font-mono font-semibold text-violet-700 tabular-nums">
                          {classNoWishesCount} sans vœu
                        </span>
                      ) : metrics.conflictPairs.length > 0 || metrics.incompatibleStudents.length > 0 ? (
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>
                            {metrics.conflictPairs.length > 0
                              ? `${metrics.conflictPairs.length} confl.`
                              : `${metrics.incompatibleStudents.length} anom.`}
                          </span>
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-medium">OK</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-500 truncate" title={optionSummary}>
                  {optionSummary}
                </div>

                {metrics && (
                  <div className="space-y-1 pt-1 border-t border-slate-200/80">
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10.5px] tabular-nums text-slate-600">
                      <span title="Filles / Garçons">
                        {metrics.femaleCount}F/{metrics.maleCount}G
                      </span>
                      <span
                        title="Élèves comportement Rouge"
                        className={metrics.rougeCount > 0 ? 'text-red-700 font-semibold' : ''}
                      >
                        R:{metrics.rougeCount}
                      </span>
                      {metrics.averageGrade !== null ? (
                        <span
                          title={`Moyenne théorique : ${metrics.averageGrade.toFixed(2).replace('.', ',')}/20 (${metrics.gradedCount} notés) · Niveaux +${metrics.levelPlus} =${metrics.levelEqual} -${metrics.levelMinus}`}
                          className="text-indigo-800 font-semibold"
                        >
                          Moy.{metrics.averageGrade.toFixed(1).replace('.', ',')}
                        </span>
                      ) : (
                        <span title="Niveaux (+ / = / -)">
                          +{metrics.levelPlus} ={metrics.levelEqual} -{metrics.levelMinus}
                        </span>
                      )}
                      <span title="Vœux satisfaits">
                        V:{metrics.wishesSatisfiedStudents}/{metrics.wishesTotalStudents}
                      </span>
                      <span title="ULIS / AESH">
                        <span
                          className={
                            metrics.ulisCount > supportConfig.maxUlisPerClass
                              ? 'text-amber-700 font-semibold'
                              : ''
                          }
                        >
                          U:{metrics.ulisCount}
                        </span>{' '}
                        <span
                          className={
                            metrics.aeshCount > supportConfig.maxAeshPerClass
                              ? 'text-amber-700 font-semibold'
                              : metrics.aeshCount > 0
                                ? 'text-teal-700 font-semibold'
                                : 'text-slate-400'
                          }
                        >
                          A:{metrics.aeshCount}
                        </span>
                      </span>
                    </div>

                    {globalTotals.hasAnyVieScolaire && (
                      <div
                        className="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-200/60 font-mono text-[9.5px] tabular-nums text-slate-500"
                        title={`Moyennes par élève (et totaux classe) — Absences : ${metrics.avgAbsencesHalfDays.toFixed(1).replace('.', ',')} (${metrics.absencesHalfDays}) · Retards : ${metrics.avgTardies.toFixed(1).replace('.', ',')} (${metrics.tardiesCount}) · Punitions : ${metrics.avgPunishments.toFixed(1).replace('.', ',')} (${metrics.punishmentsCount}) · Sanctions : ${metrics.avgSanctions.toFixed(2).replace('.', ',')} (${metrics.sanctionsCount})`}
                      >
                        <span className="text-slate-400">Moy/él</span>
                        <span>Abs:{metrics.avgAbsencesHalfDays.toFixed(1).replace('.', ',')}</span>
                        <span>Ret:{metrics.avgTardies.toFixed(1).replace('.', ',')}</span>
                        <span
                          className={
                            metrics.punishmentsCount > 0 ? 'text-amber-800 font-medium' : ''
                          }
                        >
                          Pun:{metrics.avgPunishments.toFixed(1).replace('.', ',')}
                        </span>
                        <span
                          className={
                            metrics.sanctionsCount > 0 ? 'text-red-700 font-semibold' : ''
                          }
                        >
                          Sanc:{metrics.avgSanctions.toFixed(2).replace('.', ',')}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Compact Single-Line Student Roster */}
              <div className="divide-y divide-slate-100">
                {classStudents.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-slate-400">
                    Aucun élève affecté
                  </div>
                ) : (
                  classStudents.map((stu, idx) => {
                    const status = studentStatusMap.get(stu.id);
                    const isSelected = selectedStudent?.id === stu.id;
                    const swapCandidate =
                      selectedStudent && selectedStudent.assignedClass !== stu.assignedClass
                        ? swapMap.get(stu.id)
                        : undefined;

                    const isHighlightedSwap =
                      swapCandidate &&
                      (swapCandidate.tier === 'recommended' ||
                        swapCandidate.tier === 'compatible' ||
                        (swapCandidate.tier === 'caution' && showCautionSwaps));

                    const prevStu = idx > 0 ? classStudents[idx - 1] : null;
                    const prevCand =
                      prevStu && isOtherClassInSwapMode ? swapMap.get(prevStu.id) : undefined;
                    const prevWasHighlighted =
                      prevCand &&
                      (prevCand.tier === 'recommended' ||
                        prevCand.tier === 'compatible' ||
                        (prevCand.tier === 'caution' && showCautionSwaps));

                    const showNonSwapDivider =
                      isOtherClassInSwapMode && !isHighlightedSwap && prevWasHighlighted;

                    const isSelectedActiveConflict = Boolean(
                      selectedRelations?.activeConflictIds.has(stu.id)
                    );
                    const isSelectedOtherSep = Boolean(
                      selectedRelations?.otherClassSepIds.has(stu.id)
                    );
                    const isSelectedWish = Boolean(selectedRelations?.wishIdSet.has(stu.id));

                    let rowClasses =
                      'w-full text-left px-2.5 py-[2.5px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-indigo-700 ';
                    let swapTag: { text: string; tone: 'emerald' | 'indigo' | 'amber' } | null = null;

                    if (isSelected) {
                      rowClasses += 'bg-indigo-100/95 ring-2 ring-inset ring-indigo-700';
                    } else if (swapCandidate) {
                      if (swapCandidate.tier === 'recommended') {
                        rowClasses +=
                          'bg-emerald-50 hover:bg-emerald-100/80 ring-1 ring-inset ring-emerald-400';
                        swapTag = {
                          text: swapCandidate.highlights[0] || 'Recommandé',
                          tone: 'emerald',
                        };
                      } else if (swapCandidate.tier === 'compatible') {
                        rowClasses +=
                          'bg-indigo-50/75 hover:bg-indigo-100/75 ring-1 ring-inset ring-indigo-300';
                        swapTag = {
                          text:
                            swapCandidate.highlights[0] === 'Échange neutre'
                              ? 'Échanger'
                              : swapCandidate.highlights[0] || 'Échanger',
                          tone: 'indigo',
                        };
                      } else if (swapCandidate.tier === 'caution' && showCautionSwaps) {
                        rowClasses +=
                          'bg-amber-50/70 hover:bg-amber-100/70 ring-1 ring-inset ring-amber-300';
                        swapTag = {
                          text: swapCandidate.highlights[0] || 'Alerte',
                          tone: 'amber',
                        };
                      } else if (isSelectedOtherSep) {
                        rowClasses +=
                          'bg-rose-50/85 hover:bg-rose-100/80 border-l-4 border-l-rose-600';
                      } else if (isSelectedWish) {
                        rowClasses +=
                          'bg-sky-50/75 hover:bg-sky-100/75 border-l-4 border-l-sky-500';
                      } else {
                        rowClasses += 'opacity-35 hover:opacity-75 bg-white';
                      }
                      if (isSelectedOtherSep && isHighlightedSwap) {
                        rowClasses += ' border-l-4 border-l-rose-600';
                      } else if (isSelectedWish && isHighlightedSwap) {
                        rowClasses += ' border-l-4 border-l-sky-500';
                      }
                    } else if (selectedStudent && selectedStudent.assignedClass === stu.assignedClass) {
                      if (isSelectedActiveConflict) {
                        rowClasses +=
                          'bg-red-50 hover:bg-red-100/80 border-l-4 border-l-red-600 ring-1 ring-inset ring-red-300';
                      } else if (isSelectedWish) {
                        rowClasses +=
                          'bg-emerald-50/65 hover:bg-emerald-100/60 border-l-4 border-l-emerald-500';
                      } else {
                        rowClasses += 'bg-white hover:bg-slate-50 opacity-75';
                      }
                    } else {
                      const searchNorm = boardSearch.trim().toLowerCase();
                      const matchesSearch =
                        !searchNorm ||
                        stu.fullName.toLowerCase().includes(searchNorm) ||
                        stu.lv2.toLowerCase().includes(searchNorm) ||
                        stu.support.toLowerCase().includes(searchNorm) ||
                        stu.options.some((o) => o.toLowerCase().includes(searchNorm));
                      const hasNoWishes = stu.wishIds.length === 0 && stu.wishesRaw.length === 0;
                      const matchesFilter =
                        highlightFilter === 'none' ||
                        (highlightFilter === 'rouge' && stu.isRouge) ||
                        (highlightFilter === 'conflicts' && (status?.conflictWithNames.length ?? 0) > 0) ||
                        (highlightFilter === 'support' && stu.support.trim().length > 0) ||
                        (highlightFilter === 'noWishes' && hasNoWishes) ||
                        (highlightFilter === 'isolated' && Boolean(status?.isIsolated)) ||
                        (highlightFilter === 'cham' && stu.cham);

                      if (!matchesFilter || !matchesSearch) {
                        rowClasses += 'opacity-25 hover:opacity-80 bg-white';
                      } else if (searchNorm && matchesSearch) {
                        rowClasses += 'bg-indigo-50/90 hover:bg-indigo-100/75 ring-1 ring-inset ring-indigo-300';
                      } else if (highlightFilter === 'noWishes' && hasNoWishes) {
                        rowClasses +=
                          'bg-violet-50/85 hover:bg-violet-100/75 ring-1 ring-inset ring-violet-300';
                      } else if ((status?.conflictWithNames.length ?? 0) > 0 || (status?.incompatReasons.length ?? 0) > 0) {
                        rowClasses += 'bg-red-50/70 hover:bg-red-50';
                      } else {
                        rowClasses += 'bg-white hover:bg-slate-50';
                      }
                    }

                    const shortOptions = stu.options.map((o) => (o === 'Sciences' ? 'Sci' : o));
                    const shortSupport = stu.support
                      ? stu.support
                          .replace(/ULIS\s*\+\s*AESH/i, 'U+A')
                          .replace(/ULIS\s+AESH/i, 'U+A')
                          .replace(/AESH.*/i, 'AESH')
                          .replace(/ULIS.*/i, 'ULIS')
                      : '';

                    const fullDetailsTooltip = [
                      displayName(stu),
                      typeof stu.averageGrade === 'number'
                        ? `${stu.gender} · Moy ${stu.averageGrade.toFixed(2).replace('.', ',')}/20 · ${stu.lv2}`
                        : stu.averageGrade === null
                          ? `${stu.gender} · Moy Abs · ${stu.lv2}`
                          : `${stu.gender} · Niv ${stu.level} · ${stu.lv2}`,
                      stu.cham ? 'CHAM' : null,
                      stu.options.length > 0 ? stu.options.join(', ') : null,
                      stu.support || null,
                      stu.isRouge ? 'Comportement Rouge' : null,
                      (stu.sanctionsCount ?? 0) > 0 || (stu.punishmentsCount ?? 0) > 0
                        ? `Vie scol. : ${stu.sanctionsCount ?? 0} sanc., ${stu.punishmentsCount ?? 0} pun., ${stu.absencesHalfDays ?? 0} abs., ${stu.tardiesCount ?? 0} ret.`
                        : null,
                      isSelectedActiveConflict && selectedStudent
                        ? `CONFLIT ACTIF avec ${displayName(selectedStudent)}`
                        : null,
                      isSelectedOtherSep && selectedStudent
                        ? `À séparer de ${displayName(selectedStudent)}`
                        : null,
                      isSelectedWish && selectedStudent
                        ? `Vœu d'affinité de ${displayName(selectedStudent)}`
                        : null,
                      status?.conflictWithNames.length
                        ? `Conflit avec : ${status.conflictWithNames.join(', ')}`
                        : null,
                      swapCandidate && !swapCandidate.hardCompatible
                        ? swapCandidate.incompatibilityReasons.join(' | ')
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    const hasConflict = (status?.conflictWithNames.length ?? 0) > 0;
                    const relationAttr = isSelectedActiveConflict
                      ? 'active-conflict'
                      : isSelectedOtherSep
                        ? 'other-separation'
                        : isSelectedWish
                          ? 'wish'
                          : 'none';

                    return (
                      <div key={stu.id}>
                        {showNonSwapDivider && (
                          <div className="px-2.5 py-1 bg-slate-50 text-[10px] font-medium text-slate-500 border-y border-slate-200/80">
                            Autres élèves (incompatibles ou à risque)
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRowClick(stu)}
                          title={fullDetailsTooltip}
                          aria-pressed={isSelected}
                          data-swap-tier={swapCandidate?.tier ?? (isSelected ? 'selected' : 'idle')}
                          data-selected-relation={relationAttr}
                          className={rowClasses}
                        >
                          <div className="flex items-center justify-between gap-1.5 min-h-[18px]">
                            {/* Left: Student name (+ compact red dot when Rouge) */}
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              {stu.isRouge && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-red-600 shrink-0"
                                  aria-label="Comportement rouge"
                                  title="Comportement rouge"
                                />
                              )}
                              <span
                                className={`text-[11.5px] leading-tight truncate ${
                                  isSelectedActiveConflict
                                    ? 'font-bold text-red-950'
                                    : stu.isRouge
                                      ? 'font-semibold text-red-900'
                                      : 'font-medium text-slate-900'
                                }`}
                              >
                                {displayName(stu)}
                              </span>
                            </div>

                            {/* Right: Inline metadata, options & relational markers on the exact same line */}
                            <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] leading-tight tabular-nums whitespace-nowrap">
                              {typeof stu.averageGrade === 'number' ? (
                                <span
                                  className={
                                    stu.averageGrade >= 14
                                      ? 'text-emerald-700 font-medium'
                                      : stu.averageGrade < 10
                                        ? 'text-red-700 font-medium'
                                        : 'text-slate-500'
                                  }
                                >
                                  {stu.gender} {stu.averageGrade.toFixed(1).replace('.', ',')}
                                </span>
                              ) : stu.averageGrade === null ? (
                                <span className="text-slate-400">{stu.gender} Abs</span>
                              ) : (
                                <span className="text-slate-400">
                                  {stu.gender}{stu.level}
                                </span>
                              )}
                              {(stu.sanctionsCount ?? 0) > 0 ? (
                                <span
                                  className="text-red-700 font-bold"
                                  title={`${stu.sanctionsCount} sanction(s), ${stu.punishmentsCount ?? 0} punition(s)`}
                                >
                                  {stu.sanctionsCount}S
                                </span>
                              ) : (stu.punishmentsCount ?? 0) >= 5 ? (
                                <span
                                  className="text-amber-700 font-semibold"
                                  title={`${stu.punishmentsCount} punitions`}
                                >
                                  {stu.punishmentsCount}P
                                </span>
                              ) : null}
                              <span
                                className={
                                  stu.lv2 === 'Ald2'
                                    ? 'text-indigo-700 font-semibold'
                                    : 'text-slate-500'
                                }
                              >
                                {stu.lv2}
                              </span>
                              {stu.cham && (
                                <span className="text-amber-700 font-semibold">CHAM</span>
                              )}
                              {shortOptions.length > 0 && (
                                <span className="text-slate-700 font-medium">
                                  {shortOptions.join('·')}
                                </span>
                              )}
                              {shortSupport && (
                                <span className="text-teal-700 font-semibold">{shortSupport}</span>
                              )}
                              {isSelectedActiveConflict ? (
                                <span className="font-sans font-bold text-[9.5px] text-white bg-red-600 px-1 py-px rounded ml-0.5">
                                  CONFLIT
                                </span>
                              ) : isSelectedOtherSep ? (
                                <span className="font-sans font-semibold text-[9.5px] text-rose-800 bg-rose-100 border border-rose-300 px-1 py-px rounded ml-0.5">
                                  À séparer
                                </span>
                              ) : isSelectedWish && !swapTag ? (
                                <span
                                  className={`font-sans font-semibold text-[9.5px] px-1 py-px rounded ml-0.5 ${
                                    selectedStudent?.assignedClass === stu.assignedClass
                                      ? 'text-emerald-800 bg-emerald-100'
                                      : 'text-sky-800 bg-sky-100'
                                  }`}
                                >
                                  {selectedStudent?.assignedClass === stu.assignedClass
                                    ? 'Vœu ✓'
                                    : 'Vœu'}
                                </span>
                              ) : null}
                              {swapTag ? (
                                <span
                                  className={`font-sans font-semibold ml-0.5 ${
                                    swapTag.tone === 'emerald'
                                      ? 'text-emerald-800'
                                      : swapTag.tone === 'amber'
                                        ? 'text-amber-800'
                                        : 'text-indigo-700'
                                  }`}
                                >
                                  · {swapTag.text}
                                </span>
                              ) : !selectedStudent &&
                                highlightFilter === 'noWishes' &&
                                stu.wishIds.length === 0 &&
                                stu.wishesRaw.length === 0 ? (
                                <span className="font-sans font-semibold text-[9.5px] text-violet-800 bg-violet-100 px-1 py-px rounded ml-0.5">
                                  Sans vœu
                                </span>
                              ) : !selectedStudent && hasConflict ? (
                                <span className="font-sans font-semibold text-red-700">
                                  · C{status!.conflictWithNames.length}
                                </span>
                              ) : !selectedStudent && status?.isIsolated ? (
                                <span className="font-sans text-amber-700">· 0v</span>
                              ) : null}
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
