import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { RougeCriteria, Student } from '../types/school';
import {
  buildUnifiedStudentsFromSources,
  parseAffinitiesSourceMatrix,
  parseOptionsSourceMatrix,
  parseResultsSourceMatrix,
  readAnyFileBufferToMatrix,
  type AffinitiesRecord,
  type ImportSourceKind,
  type MultiFileConcordanceReport,
  type OptionsRecord,
  type ParsedSourceSummary,
  type ResultsRecord,
} from '../utils/multiFileMerge';

interface MultiFileImportModalProps {
  isOpen: boolean;
  rougeCriteria: RougeCriteria;
  onClose: () => void;
  onConfirmImport: (
    students: Student[],
    sourceLabel: string,
    report: MultiFileConcordanceReport
  ) => void;
}

interface SlotMeta {
  kind: ImportSourceKind;
  step: string;
  title: string;
  subtitle: string;
  example: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SLOTS: SlotMeta[] = [
  {
    kind: 'results',
    step: '1',
    title: 'Notes & vie scolaire',
    subtitle: 'Moy. gén., absences, retards, punitions, sanctions et calcul des Rouge',
    example: 'Ex. export Pronote Résultats (.pdf, .xlsx, .csv)',
    icon: BarChart3,
  },
  {
    kind: 'options',
    step: '2',
    title: 'Options & LV2',
    subtitle: 'LV2 (Ald2 / Esp2), CHAM, Sciences (SEF), LCA, LCE, ULIS',
    example: 'Ex. export Pronote Options / Groupes (.pdf, .xlsx, .csv)',
    icon: BookOpen,
  },
  {
    kind: 'affinities',
    step: '3',
    title: 'Affinités & séparations',
    subtitle: 'Vœux de camarades, à séparer, sexe F/G, AESH, remarques',
    example: 'Ex. tableau vœux / TEST_CONSTI (.pdf, .xlsx, .csv)',
    icon: Users,
  },
];

export function MultiFileImportModal({
  isOpen,
  rougeCriteria,
  onClose,
  onConfirmImport,
}: MultiFileImportModalProps) {
  const [resultsSource, setResultsSource] = useState<ParsedSourceSummary<ResultsRecord> | null>(null);
  const [optionsSource, setOptionsSource] = useState<ParsedSourceSummary<OptionsRecord> | null>(null);
  const [affinitiesSource, setAffinitiesSource] =
    useState<ParsedSourceSummary<AffinitiesRecord> | null>(null);
  const [loadingKind, setLoadingKind] = useState<ImportSourceKind | null>(null);
  const [dragKind, setDragKind] = useState<ImportSourceKind | null>(null);
  const [slotErrors, setSlotErrors] = useState<Partial<Record<ImportSourceKind, string>>>({});
  const [includeExtraStudents, setIncludeExtraStudents] = useState(false);
  const [showUnmatchedDetails, setShowUnmatchedDetails] = useState(false);

  const resultsInputRef = useRef<HTMLInputElement | null>(null);
  const optionsInputRef = useRef<HTMLInputElement | null>(null);
  const affinitiesInputRef = useRef<HTMLInputElement | null>(null);

  const inputRefs: Record<ImportSourceKind, React.RefObject<HTMLInputElement | null>> = {
    results: resultsInputRef,
    options: optionsInputRef,
    affinities: affinitiesInputRef,
  };

  const previewBuild = useMemo(() => {
    if (!resultsSource && !optionsSource && !affinitiesSource) return null;
    try {
      return buildUnifiedStudentsFromSources({
        results: resultsSource,
        options: optionsSource,
        affinities: affinitiesSource,
        rougeCriteria,
        includeExtraStudents,
      });
    } catch {
      return null;
    }
  }, [resultsSource, optionsSource, affinitiesSource, rougeCriteria, includeExtraStudents]);

  if (!isOpen) return null;

  const getSummaryForKind = (kind: ImportSourceKind) => {
    if (kind === 'results') return resultsSource;
    if (kind === 'options') return optionsSource;
    return affinitiesSource;
  };

  const clearKind = (kind: ImportSourceKind) => {
    setSlotErrors((prev) => ({ ...prev, [kind]: undefined }));
    if (kind === 'results') setResultsSource(null);
    else if (kind === 'options') setOptionsSource(null);
    else setAffinitiesSource(null);
  };

  const processFileForKind = async (kind: ImportSourceKind, file: File) => {
    setSlotErrors((prev) => ({ ...prev, [kind]: undefined }));
    setLoadingKind(kind);
    try {
      const buffer = await file.arrayBuffer();
      const matrix = await readAnyFileBufferToMatrix(buffer, file.name);
      if (kind === 'results') {
        const parsed = parseResultsSourceMatrix(matrix, file.name);
        if (parsed.records.length === 0) {
          throw new Error('Aucun élève détecté dans ce fichier Notes & vie scolaire.');
        }
        setResultsSource(parsed);
      } else if (kind === 'options') {
        const parsed = parseOptionsSourceMatrix(matrix, file.name);
        if (parsed.records.length === 0) {
          throw new Error('Aucun élève détecté dans ce fichier Options & LV2.');
        }
        setOptionsSource(parsed);
      } else {
        const parsed = parseAffinitiesSourceMatrix(matrix, file.name);
        if (parsed.records.length === 0) {
          throw new Error('Aucun élève détecté dans ce fichier Affinités & séparations.');
        }
        setAffinitiesSource(parsed);
      }
    } catch (err) {
      setSlotErrors((prev) => ({
        ...prev,
        [kind]: err instanceof Error ? err.message : 'Erreur lors de la lecture du fichier.',
      }));
    } finally {
      setLoadingKind(null);
    }
  };

  const loadedCount =
    (resultsSource ? 1 : 0) + (optionsSource ? 1 : 0) + (affinitiesSource ? 1 : 0);

  const report = previewBuild?.report ?? null;
  const totalUnmatched = report
    ? report.unmatchedInResults.length +
      report.unmatchedInOptions.length +
      report.unmatchedInAffinities.length
    : 0;

  const anchorLabel =
    report?.anchorSource === 'results'
      ? 'Notes & vie scolaire'
      : report?.anchorSource === 'options'
        ? 'Options & LV2'
        : 'Affinités & séparations';

  const handleConfirm = () => {
    if (!previewBuild) return;
    const names = [resultsSource?.fileName, optionsSource?.fileName, affinitiesSource?.fileName]
      .filter((n): n is string => Boolean(n));
    const label =
      names.length > 1
        ? `Fusion ${names.length} fichiers (${names.join(' + ')})`
        : names[0] ?? 'Import multi-fichiers';
    onConfirmImport(previewBuild.students, label, previewBuild.report);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="multi-import-title"
      data-testid="multi-file-import-modal"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-4xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0 mt-0.5">
              <Layers className="w-4 h-4 text-indigo-700" aria-hidden="true" />
            </div>
            <div>
              <h2 id="multi-import-title" className="text-base font-bold text-slate-900">
                Construire la base depuis 3 fichiers distincts
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Déposez vos fichiers (PDF Pronote, Excel ou CSV) dans n’importe quel ordre : la concordance par Nom et Prénom est calculée automatiquement.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* 3 Source Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {SLOTS.map((slot) => {
              const Icon = slot.icon;
              const summary = getSummaryForKind(slot.kind);
              const errMsg = slotErrors[slot.kind];
              const isLoading = loadingKind === slot.kind;
              const isDrag = dragKind === slot.kind;

              return (
                <div
                  key={slot.kind}
                  data-testid={`multi-slot-${slot.kind}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragKind(slot.kind);
                  }}
                  onDragLeave={() => setDragKind(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragKind(null);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void processFileForKind(slot.kind, file);
                  }}
                  className={`rounded-xl border p-4 flex flex-col justify-between transition-colors ${
                    summary
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : isDrag
                        ? 'border-indigo-500 bg-indigo-50/50 border-dashed'
                        : 'border-slate-200 bg-slate-50/40 hover:border-slate-300'
                  }`}
                >
                  <input
                    ref={inputRefs[slot.kind]}
                    data-testid={`multi-input-${slot.kind}`}
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void processFileForKind(slot.kind, file);
                    }}
                  />

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-100/80 w-5 h-5 rounded flex items-center justify-center shrink-0">
                          {slot.step}
                        </span>
                        <Icon className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {slot.title}
                        </h3>
                      </div>
                      {summary && (
                        <button
                          type="button"
                          onClick={() => clearKind(slot.kind)}
                          title="Retirer ce fichier"
                          className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{slot.subtitle}</p>
                    <p className="text-[11px] text-slate-400">{slot.example}</p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200/70">
                    {summary ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate" title={summary.fileName}>
                            {summary.fileName}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-emerald-900/90 leading-snug">
                          {summary.highlights}
                        </p>
                        {summary.warnings.map((w, idx) => (
                          <p key={idx} className="text-[11px] text-slate-600">
                            {w}
                          </p>
                        ))}
                        <button
                          type="button"
                          onClick={() => inputRefs[slot.kind].current?.click()}
                          className="text-[11px] font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-2 cursor-pointer"
                        >
                          Remplacer le fichier
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => inputRefs[slot.kind].current?.click()}
                        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-indigo-50 hover:text-indigo-800 hover:border-indigo-300 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isLoading ? 'Analyse en cours...' : 'Choisir ou déposer'}</span>
                      </button>
                    )}

                    {errMsg && (
                      <div className="mt-2 flex items-start gap-1.5 text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{errMsg}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Concordance Report */}
          {report && (
            <div
              data-testid="multi-concordance-report"
              className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Bilan de concordance — {report.totalUnified} élèves dans la base unifiée
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Liste de référence : <span className="font-semibold text-slate-800">{anchorLabel}</span>
                    {report.gradedCount > 0 ? ` · ${report.gradedCount} élèves notés` : ''}
                    {report.autoRougeCount > 0 ? ` · ${report.autoRougeCount} Rouge` : ''}
                    {report.wishesStudentsCount > 0
                      ? ` · ${report.wishesStudentsCount} avec vœux`
                      : ''}
                    {report.separationsStudentsCount > 0
                      ? ` · ${report.separationsStudentsCount} avec séparations`
                      : ''}
                  </p>
                </div>

                {loadedCount > 1 && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeExtraStudents}
                      onChange={(e) => setIncludeExtraStudents(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                    />
                    <span>Inclure aussi les élèves hors liste de référence</span>
                  </label>
                )}
              </div>

              {/* Per-source match bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {resultsSource && (
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-600">Notes & vie scol.</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {report.resultsMatched}/{report.resultsTotal}
                    </span>
                  </div>
                )}
                {optionsSource && (
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-600">Options & LV2</span>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {report.optionsMatched}/{report.optionsTotal}
                    </span>
                  </div>
                )}
                {affinitiesSource && (
                  <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-600">Affinités & sép.</span>
                    <span className="font-mono font-bold text-indigo-700 tabular-nums">
                      {report.affinitiesMatched}/{report.affinitiesTotal}
                    </span>
                  </div>
                )}
              </div>

              {/* Active mid-year arrivals from Options automatically included */}
              {report.activeOptionsAddedNames.length > 0 && (
                <div
                  data-testid="multi-active-arrivals-note"
                  className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs text-emerald-900"
                >
                  <span className="font-semibold">
                    +{report.activeOptionsAddedNames.length} nouvel
                    {report.activeOptionsAddedNames.length > 1 ? 'aux' : ''} arrivant
                    {report.activeOptionsAddedNames.length > 1 ? 's' : ''} actif
                    {report.activeOptionsAddedNames.length > 1 ? 's' : ''} issu
                    {report.activeOptionsAddedNames.length > 1 ? 's' : ''} d’Options inclus
                    automatiquement :{' '}
                  </span>
                  <span className="text-emerald-800">
                    {report.activeOptionsAddedNames.join(', ')}
                  </span>
                </div>
              )}

              {/* Unmatched details collapsible */}
              {totalUnmatched > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowUnmatchedDetails((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 hover:text-amber-950 cursor-pointer"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {totalUnmatched} élève{totalUnmatched > 1 ? 's' : ''} présent
                      {totalUnmatched > 1 ? 's' : ''} uniquement dans un fichier secondaire (hors liste de référence)
                    </span>
                    {showUnmatchedDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {showUnmatchedDetails && (
                    <div className="mt-2 bg-white border border-amber-200 rounded-lg p-3 space-y-2 text-xs">
                      {report.unmatchedInOptions.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-800">
                            Uniquement dans Options ({report.unmatchedInOptions.length}) :{' '}
                          </span>
                          <span className="text-slate-600">
                            {report.unmatchedInOptions.join(', ')}
                          </span>
                        </div>
                      )}
                      {report.unmatchedInAffinities.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-800">
                            Uniquement dans Affinités ({report.unmatchedInAffinities.length}) :{' '}
                          </span>
                          <span className="text-slate-600">
                            {report.unmatchedInAffinities.join(', ')}
                          </span>
                        </div>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Il s’agit généralement d’élèves arrivés en cours d’année ou ayant quitté l’établissement. Cochez « Inclure aussi les élèves hors liste de référence » si vous souhaitez les ajouter à la base.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            {loadedCount === 0
              ? 'Déposez 1, 2 ou 3 fichiers pour démarrer la concordance.'
              : `${loadedCount}/3 fichier${loadedCount > 1 ? 's' : ''} chargé${loadedCount > 1 ? 's' : ''}.`}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              data-testid="multi-apply-btn"
              disabled={!previewBuild}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {previewBuild
                  ? `Construire la base unifiée (${previewBuild.students.length} élèves)`
                  : 'Construire la base unifiée'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
