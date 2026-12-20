import { useEffect, useMemo, useState } from 'react';
import { ClassBoardView } from './components/ClassBoardView';
import { ConfigAndAiView } from './components/ConfigAndAiView';
import { PrivacyModal } from './components/PrivacyModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { StudentDatabaseView } from './components/StudentDatabaseView';
import { TopBar } from './components/TopBar';
import { VigilanceView } from './components/VigilanceView';
import type {
  ActiveTab,
  AiStructureProposal,
  BalanceTargetsConfig,
  ClassConfig,
  MandatoryRule,
  PriorityRule,
  PriorityWeights,
  RougeCriteria,
  SchoolOption,
  Student,
  SupportConfig,
  TimetableConfig,
} from './types/school';
import {
  analyzeCohortStats,
  applyRougeCriteriaToStudents,
  buildSmartDefaultConfigs,
  buildSmartDefaultSupportConfig,
  computeAllClassMetrics,
  DEFAULT_BALANCE_TARGETS,
  DEFAULT_PRIORITY_RULES,
  DEFAULT_ROUGE_CRITERIA,
  DEFAULT_SUPPORT_CONFIG,
  derivePriorityWeights,
  evaluateMandatoryRulesStatus,
  evaluateVigilance,
  generateClasses,
  normalizeBalanceTargets,
  normalizeMandatoryRules,
  normalizePriorityRules,
} from './utils/classEngine';
import {
  downloadExcelTemplate,
  exportStudentsToCsv,
  exportStudentsToXlsx,
  mergePronoteMatrixIntoStudents,
  parseStudentsFromMatrix,
  readSpreadsheetBufferToMatrix,
  resolveAllStudentLinks,
} from './utils/csvParser';
import type { MultiFileConcordanceReport } from './utils/multiFileMerge';
import { extractMatrixFromPronotePdfBuffer } from './utils/pdfParser';
import {
  buildPseudonymMap,
  clearSessionWorkspace,
  decryptWorkspaceFile,
  encryptWorkspaceFile,
  loadSessionWorkspace,
  purgeLegacyLocalStorage,
  saveSessionWorkspace,
  triggerLocalJsonDownload,
} from './utils/privacy';
import { buildSyntheticSampleCohort } from './utils/syntheticCohort';
import { buildDefaultTimetableConfig } from './utils/timetableEngine';

interface PersistedWorkspace {
  students: Student[];
  classConfigs: ClassConfig[];
  priorityRules?: PriorityRule[];
  balanceTargets?: BalanceTargetsConfig;
  mandatoryRules?: MandatoryRule[];
  weights?: PriorityWeights;
  supportConfig?: SupportConfig;
  rougeCriteria?: RougeCriteria;
  timetableConfig?: TimetableConfig;
  sourceLabel: string;
}

function isPdfFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('database');
  const [students, setStudents] = useState<Student[]>([]);
  const [classConfigs, setClassConfigs] = useState<ClassConfig[]>([]);
  const [priorityRules, setPriorityRules] = useState<PriorityRule[]>(DEFAULT_PRIORITY_RULES);
  const [balanceTargets, setBalanceTargets] = useState<BalanceTargetsConfig>(
    DEFAULT_BALANCE_TARGETS
  );
  const [mandatoryRules, setMandatoryRules] = useState<MandatoryRule[]>([]);
  const weights = useMemo(() => derivePriorityWeights(priorityRules), [priorityRules]);
  const [supportConfig, setSupportConfig] = useState<SupportConfig>(DEFAULT_SUPPORT_CONFIG);
  const [rougeCriteria, setRougeCriteria] = useState<RougeCriteria>(DEFAULT_ROUGE_CRITERIA);
  const [timetableConfig, setTimetableConfig] = useState<TimetableConfig>(() =>
    buildDefaultTimetableConfig()
  );
  const [sourceLabel, setSourceLabel] = useState('');
  const [aiProposals, setAiProposals] = useState<AiStructureProposal[]>([]);

  const [isPseudonymized, setIsPseudonymized] = useState(false);
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);

  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [historyPast, setHistoryPast] = useState<Student[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<Student[][]>([]);
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null);
  const [generationSeed, setGenerationSeed] = useState(42);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [loadError, setLoadError] = useState('');

  const pseudoMap = useMemo(() => buildPseudonymMap(students), [students]);

  const hydrateWorkspace = (saved: PersistedWorkspace) => {
    const resolvedStudents = resolveAllStudentLinks(saved.students);
    const loadedConfigs = saved.classConfigs?.length
      ? saved.classConfigs
      : buildSmartDefaultConfigs(resolvedStudents);
    setStudents(resolvedStudents);
    setClassConfigs(loadedConfigs);
    setPriorityRules(normalizePriorityRules(saved.priorityRules));
    setBalanceTargets(normalizeBalanceTargets(saved.balanceTargets));
    setMandatoryRules(normalizeMandatoryRules(saved.mandatoryRules, resolvedStudents));
    setSupportConfig(
      saved.supportConfig ??
        buildSmartDefaultSupportConfig(resolvedStudents, loadedConfigs.length)
    );
    if (saved.rougeCriteria) {
      setRougeCriteria({ ...DEFAULT_ROUGE_CRITERIA, ...saved.rougeCriteria });
    }
    const savedTt = saved.timetableConfig;
    const isUntouchedLegacyDefault =
      savedTt &&
      savedTt.subjectConstraints?.some(
        (sc) =>
          sc.key === 'CHAM' &&
          sc.hoursPerWeek === 8 &&
          sc.blockedSlots?.includes('jeu-M4') &&
          sc.blockedSlots?.includes('ven-S1')
      ) &&
      savedTt.subjectConstraints?.some(
        (sc) => sc.key === 'LCE' && sc.hoursPerWeek === 3 && sc.barretteMode === 'barrette'
      );
    setTimetableConfig(
      savedTt && !isUntouchedLegacyDefault
        ? savedTt
        : buildDefaultTimetableConfig(analyzeCohortStats(resolvedStudents))
    );
    setSourceLabel(saved.sourceLabel || 'Session locale');
  };

  const loadSampleCohort = () => {
    setLoadError('');
    const parsed = buildSyntheticSampleCohort(100);
    const defaults = buildSmartDefaultConfigs(parsed);
    const defaultSupport = buildSmartDefaultSupportConfig(parsed, defaults.length);
    const stats = analyzeCohortStats(parsed);
    setStudents(parsed);
    setClassConfigs(defaults);
    setPriorityRules(DEFAULT_PRIORITY_RULES);
    setBalanceTargets(DEFAULT_BALANCE_TARGETS);
    setMandatoryRules([]);
    setSupportConfig(defaultSupport);
    setTimetableConfig(buildDefaultTimetableConfig(stats));
    setSourceLabel('Jeu d’essai fictif — 4e (100 élèves, données synthétiques)');
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedStudentId(null);
    setLastActionNotice(null);
    setAiProposals([]);
  };

  useEffect(() => {
    // Always purge any legacy plaintext localStorage entry on boot (RGPD compliance)
    purgeLegacyLocalStorage();
    const saved = loadSessionWorkspace<PersistedWorkspace>();
    if (saved && Array.isArray(saved.students) && saved.students.length > 0) {
      hydrateWorkspace(saved);
    }
    setIsBootstrapping(false);
  }, []);

  // Persist workspace strictly in sessionStorage (automatically wiped when closing browser/tab)
  useEffect(() => {
    if (isBootstrapping) return;
    if (students.length === 0) {
      clearSessionWorkspace();
      return;
    }
    const payload: PersistedWorkspace = {
      students,
      classConfigs,
      priorityRules,
      balanceTargets,
      mandatoryRules,
      weights,
      supportConfig,
      rougeCriteria,
      timetableConfig,
      sourceLabel,
    };
    saveSessionWorkspace(payload);
  }, [
    students,
    classConfigs,
    priorityRules,
    balanceTargets,
    mandatoryRules,
    weights,
    supportConfig,
    rougeCriteria,
    timetableConfig,
    sourceLabel,
    isBootstrapping,
  ]);

  const cohortStats = useMemo(() => analyzeCohortStats(students), [students]);

  const vigilanceItems = useMemo(
    () => evaluateVigilance(students, classConfigs, supportConfig, mandatoryRules),
    [students, classConfigs, supportConfig, mandatoryRules]
  );

  const criticalCount = useMemo(
    () => vigilanceItems.filter((v) => v.severity === 'critical').length,
    [vigilanceItems]
  );

  const commitStudentState = (nextStudents: Student[], notice?: string) => {
    setHistoryPast((prev) => [...prev.slice(-24), students]);
    setHistoryFuture([]);
    setStudents(nextStudents);
    if (notice) setLastActionNotice(notice);
  };

  const handleClearDatabase = () => {
    setStudents([]);
    setClassConfigs([]);
    setPriorityRules(DEFAULT_PRIORITY_RULES);
    setBalanceTargets(DEFAULT_BALANCE_TARGETS);
    setMandatoryRules([]);
    setSupportConfig(DEFAULT_SUPPORT_CONFIG);
    setTimetableConfig(buildDefaultTimetableConfig());
    setSourceLabel('');
    setAiProposals([]);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedStudentId(null);
    setLastActionNotice(null);
    setLoadError('');
    setIsPseudonymized(false);
    clearSessionWorkspace();
    setActiveTab('database');
  };

  const handleExportEncryptedSession = async (passphrase: string) => {
    const payload: PersistedWorkspace = {
      students,
      classConfigs,
      priorityRules,
      balanceTargets,
      mandatoryRules,
      weights,
      supportConfig,
      rougeCriteria,
      timetableConfig,
      sourceLabel,
    };
    const encryptedJson = await encryptWorkspaceFile(payload, passphrase);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerLocalJsonDownload(encryptedJson, `session_repartia_${stamp}.repartia`);
  };

  const handleImportSessionText = async (rawText: string, passphrase?: string) => {
    const { data } = await decryptWorkspaceFile<PersistedWorkspace>(rawText, passphrase);
    if (!data || !Array.isArray(data.students) || data.students.length === 0) {
      throw new Error('Cette archive ne contient aucune base élèves valide.');
    }
    hydrateWorkspace(data);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedStudentId(null);
    setAiProposals([]);
    setLastActionNotice(`Session restaurée (${data.students.length} élèves).`);
    setActiveTab('database');
  };

  const applyImportedStudents = (parsed: Student[], label: string, customNotice?: string) => {
    if (parsed.length === 0) {
      throw new Error(
        'Aucun élève détecté dans ce tableau. Vérifiez les en-têtes (Nom, Prénom, Sexe, LV2, Options...).'
      );
    }
    const defaults = buildSmartDefaultConfigs(parsed);
    const defaultSupport = buildSmartDefaultSupportConfig(parsed, defaults.length);
    const stats = analyzeCohortStats(parsed);
    setStudents(parsed);
    setClassConfigs(defaults);
    setMandatoryRules([]);
    setSupportConfig(defaultSupport);
    setTimetableConfig((prev) => {
      const fresh = buildDefaultTimetableConfig(stats);
      const existingKeys = new Set(prev.subjectConstraints.map((sc) => sc.key));
      const extras = fresh.subjectConstraints.filter((sc) => !existingKeys.has(sc.key));
      return extras.length > 0
        ? { ...prev, subjectConstraints: [...prev.subjectConstraints, ...extras] }
        : prev;
    });
    setSourceLabel(label);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedStudentId(null);
    setAiProposals([]);
    setLastActionNotice(customNotice ?? `${parsed.length} élèves importés depuis « ${label} ».`);
  };

  const handleImportFile = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const matrix = isPdfFile(file)
      ? await extractMatrixFromPronotePdfBuffer(buffer)
      : readSpreadsheetBufferToMatrix(buffer, file.name);
    const parsed = parseStudentsFromMatrix(matrix);
    applyImportedStudents(parsed, file.name);
  };

  const handleImportUnifiedStudents = (
    unified: Student[],
    label: string,
    report: MultiFileConcordanceReport
  ) => {
    const parts: string[] = [];
    if (report.resultsTotal > 0) parts.push(`${report.resultsMatched} notes/vie scol.`);
    if (report.optionsTotal > 0) parts.push(`${report.optionsMatched} options/LV2`);
    if (report.affinitiesTotal > 0) parts.push(`${report.affinitiesMatched} affinités`);
    if (report.autoRougeCount > 0) parts.push(`${report.autoRougeCount} Rouge`);
    const notice = `Base unifiée construite : ${unified.length} élèves (${parts.join(' · ')}).`;
    applyImportedStudents(unified, label, notice);
  };

  const handleMergePronoteFile = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const matrix = isPdfFile(file)
      ? await extractMatrixFromPronotePdfBuffer(buffer)
      : readSpreadsheetBufferToMatrix(buffer, file.name);
    const mergeCriteria: RougeCriteria = { ...rougeCriteria, keepManualRouge: true };
    const result = mergePronoteMatrixIntoStudents(students, matrix, mergeCriteria);
    if (result.matchedCount === 0 && result.addedCount === 0) {
      throw new Error(
        'Aucun élève du fichier Pronote n’a pu être apparié ou ajouté (vérifiez la colonne Élèves / Nom).'
      );
    }
    const parts: string[] = [];
    if (result.hasGrades) parts.push(`${result.gradedMatchedCount} moyennes`);
    if (result.hasVieScolaire) {
      parts.push(
        `vie scolaire (${result.autoRougeCount} élève${result.autoRougeCount > 1 ? 's' : ''} « Rouge » détecté${result.autoRougeCount > 1 ? 's' : ''})`
      );
    }
    if (result.hasOptions) parts.push('options / LV2');
    const addedNote =
      result.addedCount > 0
        ? ` + ${result.addedCount} nouvel${result.addedCount > 1 ? 'aux' : ''} élève${result.addedCount > 1 ? 's' : ''} ajouté${result.addedCount > 1 ? 's' : ''}`
        : '';
    commitStudentState(
      result.students,
      `Données Pronote fusionnées pour ${result.matchedCount} élève${result.matchedCount > 1 ? 's' : ''}${addedNote} (${parts.join(' + ')}).`
    );
    return result;
  };

  const handleApplyRougeCriteria = (nextCriteria: RougeCriteria) => {
    setRougeCriteria(nextCriteria);
    const applied = applyRougeCriteriaToStudents(students, nextCriteria);
    commitStudentState(
      applied.students,
      `Règle « Rouge » appliquée : ${applied.rougeCount} élève${applied.rougeCount > 1 ? 's' : ''} classé${applied.rougeCount > 1 ? 's' : ''} Rouge.`
    );
  };

  const handleSaveStudent = (updated: Student, isNew: boolean) => {
    const nextRaw = isNew
      ? [updated, ...students]
      : students.map((s) => (s.id === updated.id ? updated : s));
    const resolved = resolveAllStudentLinks(nextRaw);
    if (classConfigs.length === 0 && resolved.length > 0) {
      const defaults = buildSmartDefaultConfigs(resolved);
      setClassConfigs(defaults);
      setSupportConfig(buildSmartDefaultSupportConfig(resolved, defaults.length));
      if (!sourceLabel) setSourceLabel('Saisie manuelle');
    }
    commitStudentState(
      resolved,
      isNew
        ? `Élève ajouté : ${updated.fullName}.`
        : `Fiche mise à jour : ${updated.fullName}.`
    );
  };

  const handleDeleteStudent = (studentId: string) => {
    const target = students.find((s) => s.id === studentId);
    const nextRaw = students.filter((s) => s.id !== studentId);
    const resolved = resolveAllStudentLinks(nextRaw);
    if (selectedStudentId === studentId) setSelectedStudentId(null);
    if (resolved.length === 0) {
      handleClearDatabase();
      return;
    }
    setMandatoryRules((prev) => normalizeMandatoryRules(prev, resolved));
    commitStudentState(
      resolved,
      target ? `Élève supprimé : ${target.fullName}.` : undefined
    );
  };

  const handleUpdateStudentOptions = (studentId: string, nextOptions: SchoolOption[]) => {
    setStudents((prev) =>
      prev.map((s) => (s.id === studentId ? { ...s, options: nextOptions } : s))
    );
  };

  const handleGenerateClasses = (useNewSeed = false) => {
    if (students.length === 0) return;
    const activeConfigs =
      classConfigs.length > 0 ? classConfigs : buildSmartDefaultConfigs(students);
    if (classConfigs.length === 0) setClassConfigs(activeConfigs);

    const seed = useNewSeed ? generationSeed + 17 : generationSeed;
    if (useNewSeed) setGenerationSeed(seed);

    const beforeConflicts = computeAllClassMetrics(students, activeConfigs).reduce(
      (acc, m) => acc + m.conflictPairs.length,
      0
    );

    const generated = generateClasses(
      students,
      activeConfigs,
      weights,
      seed,
      supportConfig,
      balanceTargets,
      mandatoryRules
    );
    const afterMetrics = computeAllClassMetrics(generated, activeConfigs);
    const afterConflicts = afterMetrics.reduce((acc, m) => acc + m.conflictPairs.length, 0);
    const wishesTotal = afterMetrics.reduce((acc, m) => acc + m.wishesTotalStudents, 0);
    const wishesOk = afterMetrics.reduce((acc, m) => acc + m.wishesSatisfiedStudents, 0);
    const wishesPct = wishesTotal > 0 ? Math.round((wishesOk / wishesTotal) * 100) : 100;
    const aeshClassesUsed = afterMetrics.filter((m) => m.aeshCount > 0).length;
    const aeshNote =
      cohortStats.aeshCount > 0
        ? ` · AESH regroupés sur ${aeshClassesUsed} classe${aeshClassesUsed > 1 ? 's' : ''}`
        : '';
    const mandatoryStatuses = evaluateMandatoryRulesStatus(
      mandatoryRules,
      generated,
      activeConfigs
    );
    const mandatoryOkCount = mandatoryStatuses.filter((st) => st.satisfied).length;
    const mandatoryNote =
      mandatoryStatuses.length > 0
        ? ` · Obligations : ${mandatoryOkCount}/${mandatoryStatuses.length}`
        : '';

    setSelectedStudentId(null);
    commitStudentState(
      generated,
      `Classes générées : ${afterConflicts} conflit${afterConflicts > 1 ? 's' : ''} (avant : ${beforeConflicts}) · ${wishesPct} % de vœux satisfaits${mandatoryNote}${aeshNote}.`
    );
    setActiveTab('board');
  };

  const handleSwapStudents = (studentAId: string, studentBId: string, summary: string) => {
    const a = students.find((s) => s.id === studentAId);
    const b = students.find((s) => s.id === studentBId);
    if (!a || !b) return;
    const next = students.map((s) => {
      if (s.id === a.id) return { ...s, assignedClass: b.assignedClass };
      if (s.id === b.id) return { ...s, assignedClass: a.assignedClass };
      return s;
    });
    commitStudentState(next, summary);
    setSelectedStudentId(null);
  };

  const handleMoveStudent = (studentId: string, targetClassId: string, summary: string) => {
    const next = students.map((s) =>
      s.id === studentId ? { ...s, assignedClass: targetClassId } : s
    );
    commitStudentState(next, summary);
    setSelectedStudentId(null);
  };

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [students, ...prev.slice(0, 24)]);
    setStudents(previous);
    setSelectedStudentId(null);
    setLastActionNotice('Dernière modification annulée.');
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((prev) => prev.slice(1));
    setHistoryPast((prev) => [...prev.slice(-24), students]);
    setStudents(next);
    setSelectedStudentId(null);
    setLastActionNotice('Modification rétablie.');
  };

  const handleInspectStudentInBoard = (studentId: string) => {
    setSelectedStudentId(studentId);
    setActiveTab('board');
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        studentCount={students.length}
        criticalCount={criticalCount}
        isPseudonymized={isPseudonymized}
        onTogglePseudonymize={() => setIsPseudonymized((v) => !v)}
        onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
        onExportExcel={() => exportStudentsToXlsx(students, 'constitution_classes.xlsx')}
      />

      <main
        className={`flex-1 w-full mx-auto px-4 sm:px-6 ${
          activeTab === 'board' ? 'max-w-[1600px] py-2.5' : 'max-w-[1440px] py-6'
        }`}
      >
        {isBootstrapping ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
            <div className="h-6 bg-slate-200 rounded w-64" />
            <div className="h-4 bg-slate-100 rounded w-96" />
            <div className="h-64 bg-slate-100 rounded w-full" />
          </div>
        ) : loadError ? (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-700">
            {loadError}
          </div>
        ) : (
          <>
            {activeTab === 'database' && (
              <StudentDatabaseView
                students={students}
                cohortStats={cohortStats}
                classConfigs={classConfigs}
                rougeCriteria={rougeCriteria}
                mandatoryRules={mandatoryRules}
                sourceLabel={sourceLabel}
                isPseudonymized={isPseudonymized}
                pseudoMap={pseudoMap}
                onImportFile={handleImportFile}
                onImportUnifiedStudents={handleImportUnifiedStudents}
                onMergePronoteFile={handleMergePronoteFile}
                onApplyRougeCriteria={handleApplyRougeCriteria}
                onOpenPrivacy={() => setIsPrivacyModalOpen(true)}
                onClearDatabase={handleClearDatabase}
                onResetSample={loadSampleCohort}
                onDownloadTemplate={() => downloadExcelTemplate('modele_eleves_repartia.xlsx')}
                onSaveStudent={handleSaveStudent}
                onDeleteStudent={handleDeleteStudent}
                onChangeMandatoryRules={setMandatoryRules}
                onGoToConfig={() => setActiveTab('config')}
              />
            )}

            {activeTab === 'config' && (
              <ConfigAndAiView
                students={students}
                cohortStats={cohortStats}
                classConfigs={classConfigs}
                priorityRules={priorityRules}
                balanceTargets={balanceTargets}
                supportConfig={supportConfig}
                timetableConfig={timetableConfig}
                aiProposals={aiProposals}
                isPseudonymized={isPseudonymized}
                pseudoMap={pseudoMap}
                onChangeConfigs={setClassConfigs}
                onChangePriorityRules={setPriorityRules}
                onChangeBalanceTargets={setBalanceTargets}
                onChangeSupportConfig={setSupportConfig}
                onChangeTimetableConfig={setTimetableConfig}
                onUpdateStudentOptions={handleUpdateStudentOptions}
                onSaveAiProposals={setAiProposals}
                onGenerateClasses={() => handleGenerateClasses(false)}
                onGoToDatabase={() => setActiveTab('database')}
              />
            )}

            {activeTab === 'board' && (
              <ClassBoardView
                students={students}
                classConfigs={classConfigs}
                weights={weights}
                supportConfig={supportConfig}
                mandatoryRules={mandatoryRules}
                isPseudonymized={isPseudonymized}
                pseudoMap={pseudoMap}
                selectedStudentId={selectedStudentId}
                canUndo={historyPast.length > 0}
                canRedo={historyFuture.length > 0}
                lastActionNotice={lastActionNotice}
                onSelectStudent={setSelectedStudentId}
                onSwapStudents={handleSwapStudents}
                onMoveStudent={handleMoveStudent}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onRegenerate={() => handleGenerateClasses(true)}
                onGenerateClasses={() => handleGenerateClasses(false)}
                onGoToDatabase={() => setActiveTab('database')}
                onGoToConfig={() => setActiveTab('config')}
                onExportCsv={() => exportStudentsToCsv(students, 'constitution_classes.csv')}
                onDismissNotice={() => setLastActionNotice(null)}
              />
            )}

            {activeTab === 'vigilance' && (
              <VigilanceView
                students={students}
                classConfigs={classConfigs}
                supportConfig={supportConfig}
                mandatoryRules={mandatoryRules}
                isPseudonymized={isPseudonymized}
                pseudoMap={pseudoMap}
                onInspectStudentInBoard={handleInspectStudentInBoard}
                onGoToDatabase={() => setActiveTab('database')}
                onGoToConfig={() => setActiveTab('config')}
                onGenerateClasses={() => handleGenerateClasses(false)}
              />
            )}
          </>
        )}
      </main>

      <PrivacyModal
        isOpen={isPrivacyModalOpen}
        studentCount={students.length}
        isPseudonymized={isPseudonymized}
        onTogglePseudonymize={() => setIsPseudonymized((v) => !v)}
        onExportEncryptedSession={handleExportEncryptedSession}
        onImportSessionText={handleImportSessionText}
        onClearSession={handleClearDatabase}
        onClose={() => setIsPrivacyModalOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
