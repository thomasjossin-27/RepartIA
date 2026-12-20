import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Info,
  Play,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  AiVigilanceReport,
  ClassConfig,
  MandatoryRule,
  Student,
  SupportConfig,
  VigilanceItem,
  VigilanceSeverity,
} from '../types/school';
import { computeAllClassMetrics, evaluateVigilance } from '../utils/classEngine';
import { buildLocalVigilanceReport } from '../utils/localDiagnostic';
import { anonymizeAlertText } from '../utils/privacy';

interface VigilanceViewProps {
  students: Student[];
  classConfigs: ClassConfig[];
  supportConfig: SupportConfig;
  mandatoryRules: MandatoryRule[];
  isPseudonymized: boolean;
  pseudoMap: Map<string, string>;
  onInspectStudentInBoard: (studentId: string) => void;
  onGoToDatabase: () => void;
  onGoToConfig: () => void;
  onGenerateClasses: () => void;
}

export function VigilanceView({
  students,
  classConfigs,
  supportConfig,
  mandatoryRules,
  isPseudonymized,
  pseudoMap,
  onInspectStudentInBoard,
  onGoToDatabase,
  onGoToConfig,
  onGenerateClasses,
}: VigilanceViewProps) {
  const [severityFilter, setSeverityFilter] = useState<'all' | VigilanceSeverity>('all');
  const [localReport, setLocalReport] = useState<AiVigilanceReport | null>(null);

  const metrics = useMemo(
    () => computeAllClassMetrics(students, classConfigs),
    [students, classConfigs]
  );

  const vigilanceItems = useMemo(
    () => evaluateVigilance(students, classConfigs, supportConfig, mandatoryRules),
    [students, classConfigs, supportConfig, mandatoryRules]
  );

  const counts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let info = 0;
    let structuralConflicts = 0;
    let evitableConflicts = 0;
    for (const item of vigilanceItems) {
      if (item.severity === 'critical') critical++;
      else if (item.severity === 'warning') warning++;
      else info++;
      if (item.category === 'conflict') {
        if (item.isStructural) structuralConflicts++;
        else evitableConflicts++;
      }
    }
    return { critical, warning, info, structuralConflicts, evitableConflicts };
  }, [vigilanceItems]);

  const filteredItems = useMemo(() => {
    if (severityFilter === 'all') return vigilanceItems;
    return vigilanceItems.filter((item) => item.severity === severityFilter);
  }, [vigilanceItems, severityFilter]);

  const wishSatisfactionPct = useMemo(() => {
    const total = metrics.reduce((acc, m) => acc + m.wishesTotalStudents, 0);
    const ok = metrics.reduce((acc, m) => acc + m.wishesSatisfiedStudents, 0);
    return total > 0 ? Math.round((ok / total) * 100) : 100;
  }, [metrics]);

  const hasAnyGrades = useMemo(
    () => metrics.some((m) => m.averageGrade !== null),
    [metrics]
  );

  const hasAnyVieScolaire = useMemo(
    () =>
      students.some(
        (s) =>
          s.sanctionsCount !== undefined ||
          s.punishmentsCount !== undefined ||
          s.absencesHalfDays !== undefined ||
          s.tardiesCount !== undefined
      ),
    [students]
  );

  const handleBuildLocalReport = () => {
    const report = buildLocalVigilanceReport(metrics, vigilanceItems, supportConfig);
    setLocalReport(report);
  };

  const renderSeverityLabel = (item: VigilanceItem) => {
    if (item.severity === 'critical') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Critique</span>
        </span>
      );
    }
    if (item.severity === 'warning') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Vigilance</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
        <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Affinité</span>
      </span>
    );
  };

  const hasAnyAssigned = useMemo(
    () => students.some((s) => Boolean(s.assignedClass)),
    [students]
  );

  if (students.length === 0) {
    return (
      <section className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Points de vigilance & Équilibres
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Importez d'abord votre fichier élèves et générez les classes pour analyser les points de vigilance.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center space-y-4">
          <p className="text-sm font-medium text-slate-800">
            Aucune donnée disponible pour l'analyse de vigilance.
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
            Points de vigilance & Équilibres
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Générez d'abord une répartition des {students.length} élèves pour consulter les alertes par division.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center space-y-4">
          <p className="text-sm font-semibold text-slate-900">
            Les classes ne sont pas encore générées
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
    <section className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Vigilance & Équilibres
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Repérez les points à ajuster puis cliquez sur « Cibler » pour les traiter dans Classes.
          </p>
        </div>

        <button
          type="button"
          data-testid="local-vigilance-report-btn"
          onClick={handleBuildLocalReport}
          disabled={students.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>Synthèse d’arbitrage</span>
        </button>
      </div>

      {/* Flat Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Points critiques</div>
          <div
            className={`mt-0.5 font-mono text-2xl font-semibold tabular-nums ${
              counts.critical > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {counts.critical}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {counts.structuralConflicts > 0 || counts.evitableConflicts > 0
              ? `${counts.evitableConflicts} évitable${counts.evitableConflicts > 1 ? 's' : ''} · ${counts.structuralConflicts} structurel${counts.structuralConflicts > 1 ? 's' : ''}`
              : 'Conflits & contraintes LV2/options'}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Alertes d'équilibre</div>
          <div
            className={`mt-0.5 font-mono text-2xl font-semibold tabular-nums ${
              counts.warning > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {counts.warning}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            Rouge, moyennes, vie scol., F/G, ULIS/AESH
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Vœux non satisfaits</div>
          <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {counts.info}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">Élèves sans camarade demandé</div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500">Satisfaction des vœux</div>
          <div className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-indigo-700">
            {wishSatisfactionPct} %
          </div>
          <div className="mt-0.5 text-xs text-slate-500">Au moins 1 vœu respecté</div>
        </div>
      </div>

      {/* Local Arbitration Diagnostic Output (100% offline / local) */}
      {localReport && (
        <div
          data-testid="local-vigilance-report"
          className="bg-white border border-indigo-200 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Recommandations d’arbitrage (analyse locale)
            </h2>
            <p className="mt-1 text-sm text-slate-700">{localReport.summary}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            {localReport.priorities.map((p, idx) => (
              <div key={idx} className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                <div className="text-sm font-semibold text-slate-900">{p.title}</div>
                <p className="text-xs text-slate-600 leading-relaxed">{p.detail}</p>
                <p className="text-xs font-medium text-indigo-700 pt-1">Action : {p.action}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Comparative Class Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            Tableau comparatif des divisions
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                <th className="py-2.5 px-4">Classe</th>
                <th className="py-2.5 px-3 text-right">Effectif</th>
                <th className="py-2.5 px-3 text-right">F / G</th>
                <th className="py-2.5 px-3 text-right">Rouge</th>
                {hasAnyGrades ? (
                  <th className="py-2.5 px-3 text-right">Moy. théor.</th>
                ) : (
                  <th className="py-2.5 px-3 text-right">Niveaux (+ / = / -)</th>
                )}
                {hasAnyVieScolaire && (
                  <>
                    <th className="py-2.5 px-2.5 text-right" title="Moyenne de 1/2 journées d'absence par élève">
                      Moy. abs.
                    </th>
                    <th className="py-2.5 px-2.5 text-right" title="Moyenne de retards par élève">
                      Moy. ret.
                    </th>
                    <th className="py-2.5 px-2.5 text-right" title="Moyenne de punitions par élève">
                      Moy. pun.
                    </th>
                    <th className="py-2.5 px-2.5 text-right" title="Moyenne de sanctions par élève">
                      Moy. sanc.
                    </th>
                  </>
                )}
                <th className="py-2.5 px-3 text-right">Ald2 / Esp2</th>
                <th className="py-2.5 px-3 text-right">CHAM</th>
                <th className="py-2.5 px-3 text-right">Sci · LCA · LCE</th>
                <th className="py-2.5 px-3 text-right">ULIS/AESH</th>
                <th className="py-2.5 px-4 text-right">Conflits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-xs tabular-nums whitespace-nowrap">
              {metrics.map((m) => (
                <tr key={m.classId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-sans font-semibold text-sm text-slate-900">
                    {m.className}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-semibold ${
                      m.total > m.maxSize ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {m.total}/{m.maxSize}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700">
                    {m.femaleCount}F/{m.maleCount}G
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-red-700">
                    {m.rougeCount}
                  </td>
                  {hasAnyGrades ? (
                    <td
                      className="py-2.5 px-3 text-right font-semibold text-indigo-800"
                      title={
                        m.averageGrade !== null
                          ? `Moyenne théorique calculée sur ${m.gradedCount} élèves notés`
                          : 'Aucun élève noté'
                      }
                    >
                      {m.averageGrade !== null
                        ? `${m.averageGrade.toFixed(2).replace('.', ',')}`
                        : '—'}
                    </td>
                  ) : (
                    <td className="py-2.5 px-3 text-right text-slate-700">
                      {m.levelPlus} / {m.levelEqual} / {m.levelMinus}
                    </td>
                  )}
                  {hasAnyVieScolaire && (
                    <>
                      <td
                        className="py-2.5 px-2.5 text-right text-slate-600"
                        title={`Total classe : ${m.absencesHalfDays} demi-journées d'absence`}
                      >
                        {m.avgAbsencesHalfDays.toFixed(1).replace('.', ',')}
                      </td>
                      <td
                        className="py-2.5 px-2.5 text-right text-slate-600"
                        title={`Total classe : ${m.tardiesCount} retards`}
                      >
                        {m.avgTardies.toFixed(1).replace('.', ',')}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right ${
                          m.punishmentsCount > 0 ? 'font-semibold text-amber-800' : 'text-slate-500'
                        }`}
                        title={`Total classe : ${m.punishmentsCount} punitions`}
                      >
                        {m.avgPunishments.toFixed(1).replace('.', ',')}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right ${
                          m.sanctionsCount > 0 ? 'font-bold text-red-700' : 'text-slate-500'
                        }`}
                        title={`Total classe : ${m.sanctionsCount} sanctions`}
                      >
                        {m.avgSanctions.toFixed(2).replace('.', ',')}
                      </td>
                    </>
                  )}
                  <td className="py-2.5 px-3 text-right text-slate-700">
                    {m.lv2Breakdown['Ald2'] ?? 0} / {m.lv2Breakdown['Esp2'] ?? 0}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-700">{m.chamCount}</td>
                  <td className="py-2.5 px-3 text-right text-slate-700">
                    {m.optionCounts.Sciences} · {m.optionCounts.LCA} · {m.optionCounts.LCE}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span
                      className={
                        m.ulisCount > supportConfig.maxUlisPerClass
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-700'
                      }
                    >
                      {m.ulisCount} U
                    </span>
                    <span className="text-slate-300 mx-1">·</span>
                    <span
                      className={
                        m.aeshCount > supportConfig.maxAeshPerClass
                          ? 'text-amber-700 font-semibold'
                          : m.aeshCount > 0
                            ? 'text-teal-700 font-semibold'
                            : 'text-slate-400'
                      }
                    >
                      {m.aeshCount} A
                    </span>
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-semibold ${
                      m.conflictPairs.length > 0 ? 'text-red-700' : 'text-emerald-700'
                    }`}
                  >
                    {m.conflictPairs.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Categorized Vigilance Points */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Détail des alertes ({filteredItems.length})
            </h2>
            {(counts.structuralConflicts > 0 || counts.evitableConflicts > 0) && (
              <p className="text-xs text-slate-500 mt-0.5">
                <strong className="font-medium text-amber-800">Structurel</strong> : à débloquer dans Paramètres ·{' '}
                <strong className="font-medium text-red-700">Évitable</strong> : à régler par échange dans Classes.
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {[
              { id: 'all' as const, label: `Tous (${vigilanceItems.length})` },
              { id: 'critical' as const, label: `Critiques (${counts.critical})` },
              { id: 'warning' as const, label: `Vigilance (${counts.warning})` },
              { id: 'info' as const, label: `Affinités (${counts.info})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSeverityFilter(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  severityFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-emerald-700 font-medium">
            Aucun point de vigilance dans cette catégorie.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/80"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {renderSeverityLabel(item)}
                    {item.category === 'mandatory' && (
                      <span className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap bg-indigo-50 text-indigo-900 border-indigo-300">
                        Obligation
                      </span>
                    )}
                    {item.category === 'conflict' && (
                      <span
                        className={`font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                          item.isStructural
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-red-50 text-red-800 border-red-200'
                        }`}
                      >
                        {item.isStructural ? 'Structurel' : 'Évitable'}
                      </span>
                    )}
                    <span className="text-sm font-semibold text-slate-900">
                      {anonymizeAlertText(item.title, students, isPseudonymized, pseudoMap)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {anonymizeAlertText(item.description, students, isPseudonymized, pseudoMap)}
                  </p>
                </div>

                {(item.studentIds.length > 0 || item.isStructural) && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                    {item.isStructural && (
                      <button
                        type="button"
                        onClick={onGoToConfig}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ajuster dans Paramètres</span>
                      </button>
                    )}
                    {item.studentIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onInspectStudentInBoard(item.studentIds[0])}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Cibler dans les classes</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
