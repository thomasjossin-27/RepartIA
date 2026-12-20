import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  FilePlus2,
  FileSpreadsheet,
  Layers,
  Link2,
  Lock,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  ClassConfig,
  CohortStats,
  MandatoryRule,
  RougeCriteria,
  Student,
} from '../types/school';
import {
  evaluateMandatoryRulesStatus,
  isStudentRougeByCriteria,
} from '../utils/classEngine';
import { normalizeText, type PronoteMergeResult } from '../utils/csvParser';
import type { MultiFileConcordanceReport } from '../utils/multiFileMerge';
import { formatStudentDisplayName, formatStudentShortName } from '../utils/privacy';
import { MandatoryRulesPanel } from './MandatoryRulesPanel';
import { MultiFileImportModal } from './MultiFileImportModal';
import { StudentEditModal } from './StudentEditModal';

interface StudentDatabaseViewProps {
  students: Student[];
  cohortStats: CohortStats;
  classConfigs: ClassConfig[];
  rougeCriteria: RougeCriteria;
  mandatoryRules: MandatoryRule[];
  sourceLabel: string;
  isPseudonymized: boolean;
  pseudoMap: Map<string, string>;
  onImportFile: (file: File) => Promise<void>;
  onImportUnifiedStudents: (
    students: Student[],
    sourceLabel: string,
    report: MultiFileConcordanceReport
  ) => void;
  onMergePronoteFile: (file: File) => Promise<PronoteMergeResult>;
  onApplyRougeCriteria: (criteria: RougeCriteria) => void;
  onOpenPrivacy: () => void;
  onClearDatabase: () => void;
  onResetSample: () => void;
  onDownloadTemplate: () => void;
  onSaveStudent: (student: Student, isNew: boolean) => void;
  onDeleteStudent: (studentId: string) => void;
  onChangeMandatoryRules: (rules: MandatoryRule[]) => void;
  onGoToConfig: () => void;
}

type DatabaseSubTab = 'roster' | 'obligations';
type QuickFilter = 'all' | 'rouge' | 'obligations' | 'cham' | 'ald2' | 'esp2' | 'support';

const WORKFLOW_STEPS = [
  {
    num: '1',
    title: 'Importer la base',
    desc: 'PDF Pronote, Excel ou CSV (100 % local), puis édition directe des fiches.',
  },
  {
    num: '2',
    title: 'Paramétrer',
    desc: 'Divisions, priorités, accueil ULIS/AESH et contraintes EDT.',
  },
  {
    num: '3',
    title: 'Générer les classes',
    desc: 'Répartition équilibrée respectant vos règles et séparations.',
  },
  {
    num: '4',
    title: 'Affiner par échanges',
    desc: 'Cliquez sur un élève pour voir les échanges compatibles.',
  },
];

export function StudentDatabaseView({
  students,
  cohortStats,
  classConfigs,
  rougeCriteria,
  mandatoryRules,
  sourceLabel,
  isPseudonymized,
  pseudoMap,
  onImportFile,
  onImportUnifiedStudents,
  onMergePronoteFile,
  onApplyRougeCriteria,
  onOpenPrivacy,
  onClearDatabase,
  onResetSample,
  onDownloadTemplate,
  onSaveStudent,
  onDeleteStudent,
  onChangeMandatoryRules,
  onGoToConfig,
}: StudentDatabaseViewProps) {
  const [subTab, setSubTab] = useState<DatabaseSubTab>('roster');
  const [search, setSearch] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [isMultiFileModalOpen, setIsMultiFileModalOpen] = useState(false);
  const [isImportMenuOpen, setIsImportMenuOpen] = useState(false);
  const [isRougeRuleOpen, setIsRougeRuleOpen] = useState(false);
  const [draftRougeCriteria, setDraftRougeCriteria] = useState<RougeCriteria>(rougeCriteria);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importError, setImportError] = useState('');
  const [pronoteNotice, setPronoteNotice] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pronoteFileInputRef = useRef<HTMLInputElement>(null);
  const importMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftRougeCriteria(rougeCriteria);
  }, [rougeCriteria]);

  useEffect(() => {
    if (!isImportMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (importMenuRef.current && !importMenuRef.current.contains(e.target as Node)) {
        setIsImportMenuOpen(false);
        setConfirmClear(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsImportMenuOpen(false);
        setConfirmClear(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isImportMenuOpen]);

  const byId = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const mandatoryStatuses = useMemo(
    () => evaluateMandatoryRulesStatus(mandatoryRules, students, classConfigs),
    [mandatoryRules, students, classConfigs]
  );

  const mandatoryImpossibleCount = useMemo(
    () => mandatoryStatuses.filter((st) => !st.possible).length,
    [mandatoryStatuses]
  );

  const mandatoryBrokenCount = useMemo(
    () =>
      mandatoryStatuses.filter(
        (st) => st.possible && Boolean(st.classA && st.classB) && !st.satisfied
      ).length,
    [mandatoryStatuses]
  );

  const mandatoryByStudentId = useMemo(() => {
    const map = new Map<
      string,
      Array<{ type: 'together' | 'separate'; peerName: string; reason?: string }>
    >();
    for (const st of mandatoryStatuses) {
      const listA = map.get(st.studentA.id) ?? [];
      listA.push({
        type: st.rule.type,
        peerName: formatStudentShortName(st.studentB, isPseudonymized, pseudoMap),
        reason: st.rule.reason,
      });
      map.set(st.studentA.id, listA);

      const listB = map.get(st.studentB.id) ?? [];
      listB.push({
        type: st.rule.type,
        peerName: formatStudentShortName(st.studentA, isPseudonymized, pseudoMap),
        reason: st.rule.reason,
      });
      map.set(st.studentB.id, listB);
    }
    return map;
  }, [mandatoryStatuses, isPseudonymized, pseudoMap]);

  const filteredStudents = useMemo(() => {
    const q = normalizeText(search);
    return students.filter((s) => {
      if (quickFilter === 'rouge' && !s.isRouge) return false;
      if (quickFilter === 'obligations' && !mandatoryByStudentId.has(s.id)) return false;
      if (quickFilter === 'cham' && !s.cham) return false;
      if (quickFilter === 'ald2' && s.lv2 !== 'Ald2') return false;
      if (quickFilter === 'esp2' && s.lv2 !== 'Esp2') return false;
      if (quickFilter === 'support' && !s.support.trim()) return false;

      if (!q) return true;
      return (
        normalizeText(s.fullName).includes(q) ||
        normalizeText(s.assignedClass).includes(q) ||
        normalizeText(s.previousClass).includes(q) ||
        normalizeText(s.lv2).includes(q) ||
        s.options.some((o) => normalizeText(o).includes(q)) ||
        normalizeText(s.support).includes(q) ||
        normalizeText(s.remarks).includes(q)
      );
    });
  }, [students, search, quickFilter, mandatoryByStudentId]);

  const processImportedFile = async (file: File) => {
    setImportError('');
    setPronoteNotice('');
    setIsImporting(true);
    try {
      await onImportFile(file);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Impossible d'importer ce fichier."
      );
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processImportedFile(file);
  };

  const handlePronoteFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setPronoteNotice('');
    setIsImporting(true);
    try {
      const result = await onMergePronoteFile(file);
      const summaryParts: string[] = [];
      if (result.hasGrades) summaryParts.push(`${result.gradedMatchedCount} moyennes`);
      if (result.hasVieScolaire) {
        summaryParts.push('absences, retards, punitions et sanctions');
      }
      if (result.hasOptions) summaryParts.push('options et LV2');
      const addedPreview =
        result.addedCount > 0
          ? ` · +${result.addedCount} élève${result.addedCount > 1 ? 's' : ''} ajouté${result.addedCount > 1 ? 's' : ''} (${result.addedNames.slice(0, 5).join(', ')}${result.addedNames.length > 5 ? ` et ${result.addedNames.length - 5} autre${result.addedNames.length - 5 > 1 ? 's' : ''}` : ''})`
          : '';
      setPronoteNotice(
        `Export Pronote fusionné : ${result.matchedCount} élève${result.matchedCount > 1 ? 's' : ''} enrichi${result.matchedCount > 1 ? 's' : ''}${addedPreview} (${summaryParts.join(' + ')}).`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Impossible de fusionner cet export Pronote."
      );
    } finally {
      setIsImporting(false);
      if (pronoteFileInputRef.current) pronoteFileInputRef.current.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processImportedFile(file);
  };

  const hasPronoteGrades = cohortStats.cohortAverageGrade !== null;
  const hasPronoteData = hasPronoteGrades || cohortStats.hasVieScolaireData;

  const previewRougeCount = useMemo(() => {
    return students.filter((s) => {
      const hasVs =
        s.sanctionsCount !== undefined ||
        s.punishmentsCount !== undefined ||
        s.tardiesCount !== undefined ||
        s.absencesHalfDays !== undefined;
      if (!hasVs) return s.isRouge;
      const auto = isStudentRougeByCriteria(s, draftRougeCriteria);
      return draftRougeCriteria.keepManualRouge ? s.isRouge || auto : auto;
    }).length;
  }, [students, draftRougeCriteria]);

  const activeRougeRuleText = useMemo(() => {
    const parts: string[] = [];
    if (rougeCriteria.minSanctions > 0) parts.push(`Sanctions ≥ ${rougeCriteria.minSanctions}`);
    if (rougeCriteria.minPunishments > 0) parts.push(`Punitions ≥ ${rougeCriteria.minPunishments}`);
    if (rougeCriteria.minTardies > 0) parts.push(`Retards ≥ ${rougeCriteria.minTardies}`);
    if (rougeCriteria.minAbsences > 0) parts.push(`Absences ≥ ${rougeCriteria.minAbsences}`);
    return parts.length > 0 ? parts.join(' ou ') : 'Aucun seuil automatique';
  }, [rougeCriteria]);

  const filterButtons: Array<{ id: QuickFilter; label: string }> = [
    { id: 'all', label: `Tous (${cohortStats.total})` },
    { id: 'rouge', label: `Rouge (${cohortStats.rougeCount})` },
    ...(mandatoryByStudentId.size > 0
      ? [{ id: 'obligations' as const, label: `Obligations (${mandatoryByStudentId.size})` }]
      : []),
    { id: 'cham', label: `CHAM (${cohortStats.chamTotal})` },
    { id: 'ald2', label: `Ald2 (${cohortStats.lv2Counts['Ald2'] ?? 0})` },
    { id: 'esp2', label: `Esp2 (${cohortStats.lv2Counts['Esp2'] ?? 0})` },
    { id: 'support', label: `ULIS / AESH (${cohortStats.supportCount})` },
  ];

  // Clean empty-state onboarding
  if (students.length === 0) {
    return (
      <section className="space-y-6">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls,.pdf"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Importer un fichier PDF Pronote, Excel ou CSV"
        />

        <div className="max-w-2xl">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Constituer vos classes simplement
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
            Importez un export Pronote (PDF, Excel ou CSV) ou votre tableau élèves pour construire la structure, équilibrer les divisions et ajuster chaque placement.
          </p>
        </div>

        {importError && (
          <div role="alert" className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {importError}
          </div>
        )}

        {/* Primary Import Dropzone */}
        <div
          data-testid="empty-import-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`bg-white border-2 border-dashed rounded-xl px-6 py-11 text-center transition-colors ${
            isDragging
              ? 'border-indigo-600 bg-indigo-50/40'
              : 'border-slate-300 hover:border-indigo-400'
          }`}
        >
          <div className="mx-auto w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-700">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>

          <h2 className="mt-3.5 font-display text-lg font-bold text-slate-900">
            Déposez votre fichier élèves ou export Pronote ici
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Formats acceptés : <span className="font-medium text-slate-700">.pdf (Pronote)</span>,{' '}
            <span className="font-medium text-slate-700">.xlsx</span>,{' '}
            <span className="font-medium text-slate-700">.xls</span>,{' '}
            <span className="font-medium text-slate-700">.csv</span> — traitement 100 % local sur votre poste.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{isImporting ? 'Importation en cours...' : 'Importer un fichier (PDF / Excel / CSV)'}</span>
            </button>

            <button
              type="button"
              data-testid="open-multi-file-import-btn"
              onClick={() => {
                setImportError('');
                setIsMultiFileModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Layers className="w-4 h-4 text-indigo-700" aria-hidden="true" />
              <span>Importer 3 fichiers (Notes + Options + Affinités)</span>
            </button>

            <button
              type="button"
              onClick={onOpenPrivacy}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Lock className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Reprendre une archive (.repartia)</span>
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-600">
            <button
              type="button"
              onClick={onDownloadTemplate}
              className="inline-flex items-center gap-1.5 hover:text-indigo-700 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Télécharger le modèle Excel</span>
            </button>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => setIsAddingNew(true)}
              className="inline-flex items-center gap-1 hover:text-indigo-700 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>Ajouter un élève manuellement</span>
            </button>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <button
              type="button"
              data-testid="load-synthetic-sample-btn"
              onClick={onResetSample}
              className="font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-4 transition-colors cursor-pointer"
            >
              Ou charger un jeu d’essai fictif 4e (100 élèves)
            </button>
          </div>

          <p className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 max-w-2xl mx-auto">
            Colonnes reconnues automatiquement : Nom, Prénom (ou Élèves Pronote), Sexe, LV2, Options (CHAM, Sciences, LCA, LCE), Rouge, Niveau ou Moy. gén., Vie scolaire (1/2j d'abs., Retards, Punitions, Sanctions), ULIS / AESH, Affinités, À séparer.
          </p>
        </div>

        {/* Concise 4-Step Flow Strip */}
        <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {WORKFLOW_STEPS.map((step) => (
            <div key={step.num} className="px-5 py-4 space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
                  {step.num}.
                </span>
                <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>

        {isAddingNew && (
          <StudentEditModal
            student={null}
            isNew={true}
            allStudents={students}
            classConfigs={classConfigs}
            onClose={() => setIsAddingNew(false)}
            onSave={(updated) => {
              onSaveStudent(updated, true);
              setIsAddingNew(false);
            }}
          />
        )}

        <MultiFileImportModal
          isOpen={isMultiFileModalOpen}
          rougeCriteria={rougeCriteria}
          onClose={() => setIsMultiFileModalOpen(false)}
          onConfirmImport={(unified, label, report) => {
            setImportError('');
            setPronoteNotice(
              `Base unifiée construite : ${unified.length} élèves (${report.resultsMatched} notes · ${report.optionsMatched} options · ${report.affinitiesMatched} affinités).`
            );
            onImportUnifiedStudents(unified, label, report);
          }}
        />
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {/* Page Header & Clean Grouped Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Base élèves
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 truncate">
            {sourceLabel || 'Base locale'} · Cliquez sur un élève pour modifier sa fiche.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.pdf"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Importer un fichier PDF Pronote, Excel ou CSV"
          />
          <input
            ref={pronoteFileInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.pdf"
            onChange={handlePronoteFileChange}
            className="hidden"
            aria-label="Enrichir la base avec un export Pronote PDF, Excel ou CSV"
          />

          {/* Unified Import / Data Menu */}
          <div ref={importMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={isImportMenuOpen}
              aria-haspopup="menu"
              onClick={() => {
                setIsImportMenuOpen((v) => !v);
                setConfirmClear(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span>{isImporting ? 'Importation...' : 'Importer / Base'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </button>

            {isImportMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-20"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>Importer une base (PDF Pronote / Excel / CSV)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-multi-file-import-btn"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    setImportError('');
                    setIsMultiFileModalOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-indigo-800 hover:bg-indigo-50/70 flex items-center gap-2.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                  <span>Importer 3 fichiers (Notes + Options + Affinités)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    pronoteFileInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>Enrichir via Pronote (PDF / Excel / CSV)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    onOpenPrivacy();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-50/70 flex items-center gap-2.5 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Sauvegarder / Ouvrir archive (.repartia)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsImportMenuOpen(false);
                    onDownloadTemplate();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Télécharger le modèle Excel</span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                {!confirmClear ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setConfirmClear(true)}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Vider la base</span>
                  </button>
                ) : (
                  <div className="px-3.5 py-2 bg-red-50 space-y-2">
                    <p className="text-[11px] font-medium text-red-900">
                      Supprimer les {students.length} élèves ?
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsImportMenuOpen(false);
                          setConfirmClear(false);
                          onClearDatabase();
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-700 hover:bg-red-800 rounded cursor-pointer"
                      >
                        Oui, vider
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsAddingNew(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>Ajouter</span>
          </button>

          <button
            type="button"
            onClick={onGoToConfig}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Paramétrer les classes</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {importError && (
        <div role="alert" className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {importError}
        </div>
      )}

      {pronoteNotice && (
        <div
          role="status"
          className="px-4 py-2.5 text-xs sm:text-sm text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg flex items-center justify-between gap-3"
        >
          <span>{pronoteNotice}</span>
          <button
            type="button"
            onClick={() => setPronoteNotice('')}
            aria-label="Fermer le message Pronote"
            className="p-1 text-indigo-500 hover:text-indigo-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Flat KPI Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Effectif</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {cohortStats.total}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {cohortStats.femaleCount} F · {cohortStats.maleCount} G
          </div>
        </div>

        {hasPronoteData ? (
          <>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">Moy. cohorte</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-indigo-800">
                {cohortStats.cohortAverageGrade !== null
                  ? `${cohortStats.cohortAverageGrade.toFixed(2).replace('.', ',')}/20`
                  : '—'}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {cohortStats.gradedCount}/{cohortStats.total} élèves notés
              </div>
            </div>

            <div
              className="px-4 py-3"
              title={`Totaux cohorte : ${cohortStats.totalAbsencesHalfDays} 1/2j d'abs. · ${cohortStats.totalTardies} retards · ${cohortStats.totalPunishments} punitions · ${cohortStats.totalSanctions} sanctions`}
            >
              <div className="text-xs text-slate-500">Moy. vie scolaire / él.</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900 leading-7">
                <span className={cohortStats.totalSanctions > 0 ? 'text-red-700' : ''}>
                  {cohortStats.avgSanctions.toFixed(2).replace('.', ',')} sanc.
                </span>
                {' · '}
                <span className={cohortStats.totalPunishments > 0 ? 'text-amber-800' : ''}>
                  {cohortStats.avgPunishments.toFixed(1).replace('.', ',')} pun.
                </span>
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {cohortStats.avgAbsencesHalfDays.toFixed(1).replace('.', ',')} abs. ·{' '}
                {cohortStats.avgTardies.toFixed(1).replace('.', ',')} ret.
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">LV2</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {cohortStats.lv2Counts['Ald2'] ?? 0} / {cohortStats.lv2Counts['Esp2'] ?? 0}
              </div>
              <div className="text-xs text-slate-500">Ald2 · Esp2</div>
            </div>

            <div className="px-4 py-3">
              <div className="text-xs text-slate-500">CHAM</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {cohortStats.chamTotal}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                {cohortStats.chamByLv2['Ald2'] ?? 0} Ald2 · {cohortStats.chamByLv2['Esp2'] ?? 0} Esp2
              </div>
            </div>
          </>
        )}

        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Comportement Rouge</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-red-700">
            {cohortStats.rougeCount}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {cohortStats.total > 0
              ? `${Math.round((cohortStats.rougeCount / cohortStats.total) * 100)} %`
              : '—'}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Options & dispositifs</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900 leading-7">
            Sci {cohortStats.optionCounts.Sciences} · LCA {cohortStats.optionCounts.LCA} · LCE {cohortStats.optionCounts.LCE}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            {hasPronoteData
              ? `Ald2 ${cohortStats.lv2Counts['Ald2'] ?? 0} · CHAM ${cohortStats.chamTotal}`
              : `${cohortStats.ulisCount} ULIS · ${cohortStats.aeshCount} AESH`}
          </div>
        </div>

        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Séparations & vœux</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {cohortStats.separationPairsCount}
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            paires · {cohortStats.studentsWithWishesCount} avec vœux
          </div>
        </div>
      </div>

      {/* Sub-Navigation inside Base élèves: Liste des élèves vs Obligations */}
      <div
        role="tablist"
        aria-label="Sections de la base élèves"
        data-testid="database-subtabs"
        className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl w-full sm:w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'roster'}
          onClick={() => setSubTab('roster')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'roster'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users
            className={`w-4 h-4 shrink-0 ${subTab === 'roster' ? 'text-indigo-700' : 'text-slate-400'}`}
            aria-hidden="true"
          />
          <span>Liste des élèves</span>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500">
            {students.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'obligations'}
          onClick={() => setSubTab('obligations')}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'obligations'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Link2
            className={`w-4 h-4 shrink-0 ${subTab === 'obligations' ? 'text-indigo-700' : 'text-slate-400'}`}
            aria-hidden="true"
          />
          <span>Obligations (ensemble / séparés)</span>
          <span
            className={`font-mono text-[11px] font-semibold tabular-nums ${
              mandatoryImpossibleCount > 0
                ? 'text-red-700'
                : mandatoryBrokenCount > 0
                  ? 'text-amber-700'
                  : mandatoryStatuses.length > 0
                    ? 'text-indigo-700'
                    : 'text-slate-400'
            }`}
          >
            {mandatoryImpossibleCount > 0
              ? `${mandatoryImpossibleCount} imp.`
              : mandatoryBrokenCount > 0
                ? `${mandatoryBrokenCount} à app.`
                : mandatoryStatuses.length}
          </span>
        </button>
      </div>

      {subTab === 'obligations' ? (
        <MandatoryRulesPanel
          students={students}
          classConfigs={classConfigs}
          mandatoryRules={mandatoryRules}
          isPseudonymized={isPseudonymized}
          pseudoMap={pseudoMap}
          onChangeMandatoryRules={onChangeMandatoryRules}
        />
      ) : (
        <>
      {/* Automatic « Rouge » Criteria Bar (shown when Pronote vie scolaire data is loaded) */}
      {cohortStats.hasVieScolaireData && (
        <div
          data-testid="rouge-criteria-bar"
          className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-slate-700">
              <span className="font-semibold text-red-700">Définition des « Rouge » (Pronote) :</span>
              <span className="font-mono text-slate-800">{activeRougeRuleText}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono font-semibold text-red-700 tabular-nums">
                {cohortStats.rougeCount} élève{cohortStats.rougeCount > 1 ? 's' : ''} Rouge
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsRougeRuleOpen((v) => !v)}
              aria-expanded={isRougeRuleOpen}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>{isRougeRuleOpen ? 'Fermer les seuils' : 'Ajuster les seuils Rouge'}</span>
            </button>
          </div>

          {isRougeRuleOpen && (
            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-end gap-3 text-xs">
              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">Sanctions ≥</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={draftRougeCriteria.minSanctions}
                  onChange={(e) =>
                    setDraftRougeCriteria((prev) => ({
                      ...prev,
                      minSanctions: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                    }))
                  }
                  className="w-20 px-2 py-1 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">Punitions ≥</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={draftRougeCriteria.minPunishments}
                  onChange={(e) =>
                    setDraftRougeCriteria((prev) => ({
                      ...prev,
                      minPunishments: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                    }))
                  }
                  className="w-20 px-2 py-1 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">
                  Retards ≥ <span className="text-slate-400">(0=off)</span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={draftRougeCriteria.minTardies}
                  onChange={(e) =>
                    setDraftRougeCriteria((prev) => ({
                      ...prev,
                      minTardies: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                    }))
                  }
                  className="w-24 px-2 py-1 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] font-medium text-slate-600">
                  Absences ≥ <span className="text-slate-400">(0=off)</span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={draftRougeCriteria.minAbsences}
                  onChange={(e) =>
                    setDraftRougeCriteria((prev) => ({
                      ...prev,
                      minAbsences: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                    }))
                  }
                  className="w-24 px-2 py-1 font-mono text-xs border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 py-1.5 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftRougeCriteria.keepManualRouge}
                  onChange={(e) =>
                    setDraftRougeCriteria((prev) => ({
                      ...prev,
                      keepManualRouge: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-indigo-700"
                />
                <span>Conserver les Rouge déjà cochés</span>
              </label>
              <div className="ml-auto flex items-center gap-2.5">
                <span className="font-mono text-xs text-slate-600 tabular-nums">
                  Aperçu : <strong className="text-red-700">{previewRougeCount}</strong> Rouge
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onApplyRougeCriteria(draftRougeCriteria);
                    setIsRougeRuleOpen(false);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors cursor-pointer"
                >
                  Appliquer
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setQuickFilter(btn.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                quickFilter === btn.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un élève, option, classe..."
            aria-label="Rechercher dans la base élèves"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
          />
        </div>
      </div>

      {/* Data Table (click any row to edit) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-800">
              Aucun élève ne correspond aux filtres sélectionnés.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Modifiez votre recherche ou changez de filtre ci-dessus.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600 whitespace-nowrap">
                  <th className="py-2.5 px-4">Élève</th>
                  <th className="py-2.5 px-3">Classe</th>
                  <th className="py-2.5 px-3">Sexe</th>
                  <th className="py-2.5 px-3">Compt.</th>
                  <th className="py-2.5 px-3">{hasPronoteGrades ? 'Moy. (/20)' : 'Niv.'}</th>
                  {cohortStats.hasVieScolaireData && (
                    <>
                      <th className="py-2.5 px-2.5 text-right" title="Demi-journées d'absence">
                        Abs.
                      </th>
                      <th className="py-2.5 px-2.5 text-right">Retards</th>
                      <th className="py-2.5 px-2.5 text-right">Punitions</th>
                      <th className="py-2.5 px-2.5 text-right">Sanctions</th>
                    </>
                  )}
                  <th className="py-2.5 px-3">LV2</th>
                  <th className="py-2.5 px-3">CHAM & Options</th>
                  <th className="py-2.5 px-3">ULIS / AESH</th>
                  <th className="py-2.5 px-3">Affinités / Obligations</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStudents.map((s) => {
                  const displayName = formatStudentDisplayName(s, isPseudonymized, pseudoMap);
                  const tags = [s.cham ? 'CHAM' : null, ...s.options].filter(Boolean);
                  const wishDisplayNames = isPseudonymized
                    ? s.wishIds
                        .map((id) => {
                          const peer = byId.get(id);
                          return peer ? formatStudentShortName(peer, true, pseudoMap) : null;
                        })
                        .filter(Boolean)
                    : s.wishesRaw;
                  const sepNames = s.separateFromIds
                    .map((id) => {
                      const peer = byId.get(id);
                      return peer ? formatStudentShortName(peer, isPseudonymized, pseudoMap) : null;
                    })
                    .filter(Boolean);
                  const studentObligations = mandatoryByStudentId.get(s.id) ?? [];
                  const obligTogetherNames = studentObligations
                    .filter((o) => o.type === 'together')
                    .map((o) => o.peerName);
                  const obligSeparateNames = studentObligations
                    .filter((o) => o.type === 'separate')
                    .map((o) => o.peerName);
                  const sanc = s.sanctionsCount ?? 0;
                  const pun = s.punishmentsCount ?? 0;
                  const abs = s.absencesHalfDays ?? 0;
                  const ret = s.tardiesCount ?? 0;
                  return (
                    <tr
                      key={s.id}
                      onClick={() => setEditingStudent(s)}
                      className="hover:bg-indigo-50/35 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{displayName}</div>
                        {(s.previousClass || (!isPseudonymized && s.remarks)) && (
                          <div className="text-xs text-slate-500">
                            {s.previousClass ? `Ex ${s.previousClass}` : ''}
                            {s.previousClass && !isPseudonymized && s.remarks ? ' · ' : ''}
                            {!isPseudonymized ? s.remarks : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {s.assignedClass || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-700">{s.gender}</td>
                      <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                        {s.isRouge ? (
                          <span className="font-semibold text-red-700">Rouge</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td
                        className="py-2.5 px-3 font-mono text-xs font-semibold tabular-nums whitespace-nowrap"
                        title={
                          typeof s.averageGrade === 'number'
                            ? `Moyenne : ${s.averageGrade.toFixed(2).replace('.', ',')}/20`
                            : s.averageGrade === null
                              ? 'Absent / Non noté'
                              : `Niveau ${s.level}`
                        }
                      >
                        {typeof s.averageGrade === 'number' ? (
                          <span
                            className={
                              s.averageGrade >= 14
                                ? 'text-emerald-700'
                                : s.averageGrade < 10
                                  ? 'text-red-700'
                                  : 'text-slate-800'
                            }
                          >
                            {s.averageGrade.toFixed(2).replace('.', ',')}
                          </span>
                        ) : s.averageGrade === null ? (
                          <span className="text-slate-400">Abs</span>
                        ) : (
                          <span className="text-slate-700">{s.level}</span>
                        )}
                      </td>
                      {cohortStats.hasVieScolaireData && (
                        <>
                          <td className="py-2.5 px-2.5 font-mono text-xs text-right tabular-nums whitespace-nowrap text-slate-600">
                            {abs > 0 ? abs : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-xs text-right tabular-nums whitespace-nowrap text-slate-600">
                            {ret > 0 ? ret : <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                            {pun > 0 ? (
                              <span
                                className={
                                  rougeCriteria.minPunishments > 0 &&
                                  pun >= rougeCriteria.minPunishments
                                    ? 'font-bold text-amber-800'
                                    : 'font-medium text-slate-700'
                                }
                              >
                                {pun}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                            {sanc > 0 ? (
                              <span className="font-bold text-red-700">{sanc}</span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </>
                      )}
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {s.lv2}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">
                        {tags.length > 0 ? tags.join(' · ') : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                        {s.support || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5 px-3 text-xs max-w-[260px]">
                        {obligTogetherNames.length > 0 && (
                          <div
                            className="font-semibold text-indigo-700 truncate"
                            title={`Obligatoirement ensemble : ${obligTogetherNames.join(', ')}`}
                          >
                            Oblig. ensemble : {obligTogetherNames.join(', ')}
                          </div>
                        )}
                        {obligSeparateNames.length > 0 && (
                          <div
                            className="font-semibold text-red-700 truncate"
                            title={`Obligatoirement séparé : ${obligSeparateNames.join(', ')}`}
                          >
                            Oblig. séparé : {obligSeparateNames.join(', ')}
                          </div>
                        )}
                        {wishDisplayNames.length > 0 && (
                          <div className="text-slate-700 truncate" title={`Affinités : ${wishDisplayNames.join(', ')}`}>
                            Avec : {wishDisplayNames.join(', ')}
                          </div>
                        )}
                        {((!isPseudonymized && s.separationsRaw.length > 0) || sepNames.length > 0) && (
                          <div
                            className="text-red-700 truncate"
                            title={`À séparer : ${!isPseudonymized && s.separationsRaw.length > 0 ? s.separationsRaw.join(', ') : sepNames.join(', ')}`}
                          >
                            Séparer : {!isPseudonymized && s.separationsRaw.length > 0 ? s.separationsRaw.join(', ') : sepNames.join(', ')}
                          </div>
                        )}
                        {obligTogetherNames.length === 0 &&
                          obligSeparateNames.length === 0 &&
                          wishDisplayNames.length === 0 &&
                          (isPseudonymized || s.separationsRaw.length === 0) &&
                          sepNames.length === 0 && <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingStudent(s);
                            }}
                            aria-label={`Modifier ${s.fullName}`}
                            className="p-1.5 text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteStudent(s.id);
                            }}
                            aria-label={`Supprimer ${s.fullName}`}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}

      {(editingStudent || isAddingNew) && (
        <StudentEditModal
          student={editingStudent}
          isNew={isAddingNew}
          allStudents={students}
          classConfigs={classConfigs}
          mandatoryRules={mandatoryRules}
          onChangeMandatoryRules={onChangeMandatoryRules}
          onClose={() => {
            setEditingStudent(null);
            setIsAddingNew(false);
          }}
          onSave={(updated) => {
            onSaveStudent(updated, isAddingNew);
            setEditingStudent(null);
            setIsAddingNew(false);
          }}
        />
      )}

      <MultiFileImportModal
        isOpen={isMultiFileModalOpen}
        rougeCriteria={rougeCriteria}
        onClose={() => setIsMultiFileModalOpen(false)}
        onConfirmImport={(unified, label, report) => {
          setImportError('');
          setPronoteNotice(
            `Base unifiée construite : ${unified.length} élèves (${report.resultsMatched} notes · ${report.optionsMatched} options · ${report.affinitiesMatched} affinités).`
          );
          onImportUnifiedStudents(unified, label, report);
        }}
      />
    </section>
  );
}
