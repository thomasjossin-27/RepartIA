import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Link2,
  Plus,
  Search,
  Trash2,
  Unlink2,
  X,
} from 'lucide-react';
import type {
  ClassConfig,
  MandatoryRule,
  MandatoryRuleType,
  Student,
} from '../types/school';
import { evaluateMandatoryRulesStatus, isStudentCompatibleWithClass } from '../utils/classEngine';
import { formatStudentDisplayName, formatStudentShortName } from '../utils/privacy';

interface MandatoryRulesPanelProps {
  students: Student[];
  classConfigs: ClassConfig[];
  mandatoryRules: MandatoryRule[];
  isPseudonymized?: boolean;
  pseudoMap?: Map<string, string>;
  onChangeMandatoryRules: (next: MandatoryRule[]) => void;
}

function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatStudentProfile(s: Student): string {
  const parts = [s.lv2, s.cham ? 'CHAM' : null, ...s.options].filter(Boolean);
  return parts.join(' · ');
}

interface StudentComboboxProps {
  id: string;
  label: string;
  students: Student[];
  selectedId: string;
  excludedId?: string;
  isPseudonymized?: boolean;
  pseudoMap?: Map<string, string>;
  onSelect: (studentId: string) => void;
}

function StudentCombobox({
  id,
  label,
  students,
  selectedId,
  excludedId,
  isPseudonymized = false,
  pseudoMap,
  onSelect,
}: StudentComboboxProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<number | null>(null);

  const selected = useMemo(
    () => students.find((s) => s.id === selectedId) ?? null,
    [students, selectedId]
  );

  const filtered = useMemo(() => {
    const q = normalizeQuery(query);
    return students
      .filter((s) => s.id !== excludedId)
      .filter((s) => {
        if (!q) return true;
        const displayName = formatStudentDisplayName(s, isPseudonymized, pseudoMap);
        const hay = normalizeQuery(
          `${displayName} ${isPseudonymized ? '' : `${s.lastName} ${s.firstName}`} ${s.assignedClass} ${s.lv2}`
        );
        return hay.includes(q);
      })
      .slice(0, 12);
  }, [students, excludedId, query, isPseudonymized, pseudoMap]);

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 mb-1">
        {label}
      </label>

      {selected ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-indigo-50/70 border border-indigo-200 rounded-lg text-sm">
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 truncate">
              {formatStudentDisplayName(selected, isPseudonymized, pseudoMap)}
            </div>
            <div className="text-[11px] font-mono text-slate-600 truncate">
              {selected.assignedClass || '—'} · {formatStudentProfile(selected)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelect('');
              setQuery('');
            }}
            aria-label={`Effacer ${label}`}
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-white rounded transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id={id}
            type="text"
            value={query}
            placeholder="Rechercher un élève (nom, prénom…)"
            onFocus={() => {
              if (blurTimer.current) window.clearTimeout(blurTimer.current);
              setOpen(true);
            }}
            onBlur={() => {
              blurTimer.current = window.setTimeout(() => setOpen(false), 150);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            className="w-full pl-8 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
          />

          {open && (
            <div
              role="listbox"
              aria-label={`Suggestions pour ${label}`}
              className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg divide-y divide-slate-100"
            >
              {filtered.length === 0 ? (
                <div className="px-3 py-2.5 text-xs text-slate-500">Aucun élève trouvé.</div>
              ) : (
                filtered.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelect(s.id);
                      setQuery('');
                      setOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-indigo-50/70 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {formatStudentDisplayName(s, isPseudonymized, pseudoMap)}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 shrink-0">
                      {s.assignedClass || '—'} · {formatStudentProfile(s)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MandatoryRulesPanel({
  students,
  classConfigs,
  mandatoryRules,
  isPseudonymized = false,
  pseudoMap,
  onChangeMandatoryRules,
}: MandatoryRulesPanelProps) {
  const [ruleType, setRuleType] = useState<MandatoryRuleType>('together');
  const [studentAId, setStudentAId] = useState('');
  const [studentBId, setStudentBId] = useState('');
  const [reason, setReason] = useState('');

  const sortedStudents = useMemo(
    () =>
      [...students].sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, 'fr')
      ),
    [students]
  );

  const statuses = useMemo(
    () => evaluateMandatoryRulesStatus(mandatoryRules, students, classConfigs),
    [mandatoryRules, students, classConfigs]
  );

  const previewFeasibility = useMemo(() => {
    if (!studentAId || !studentBId || studentAId === studentBId) return null;
    const sA = students.find((s) => s.id === studentAId);
    const sB = students.find((s) => s.id === studentBId);
    if (!sA || !sB) return null;

    const compatA = classConfigs.filter((c) => isStudentCompatibleWithClass(sA, c).compatible);
    const compatB = classConfigs.filter((c) => isStudentCompatibleWithClass(sB, c).compatible);
    const compatBSet = new Set(compatB.map((c) => c.id));
    const shared = compatA.filter((c) => compatBSet.has(c.id));

    if (ruleType === 'together') {
      if (classConfigs.length > 0 && shared.length === 0) {
        return {
          ok: false,
          message: `Aucune classe actuelle ne peut réunir ${formatStudentShortName(sA, isPseudonymized, pseudoMap)} (${formatStudentProfile(sA)}) et ${formatStudentShortName(sB, isPseudonymized, pseudoMap)} (${formatStudentProfile(sB)}). Vous pourrez quand même l'enregistrer puis ajuster la structure.`,
        };
      }
      return {
        ok: true,
        message: `Divisions communes possibles : ${shared.map((c) => c.name).join(', ')}.`,
      };
    }

    if (
      classConfigs.length > 0 &&
      compatA.length === 1 &&
      compatB.length === 1 &&
      compatA[0].id === compatB[0].id
    ) {
      return {
        ok: false,
        message: `Actuellement verrouillés tous deux en ${compatA[0].name} par la structure. Ouvrez une option/LV2 dans une autre classe pour permettre la séparation.`,
      };
    }
    return {
      ok: true,
      message: `Séparation possible sur la structure actuelle.`,
    };
  }, [studentAId, studentBId, ruleType, students, classConfigs, isPseudonymized, pseudoMap]);

  const existingPairRule = useMemo(() => {
    if (!studentAId || !studentBId) return null;
    const key = [studentAId, studentBId].sort().join('::');
    return (
      mandatoryRules.find((r) => [r.studentAId, r.studentBId].sort().join('::') === key) ?? null
    );
  }, [mandatoryRules, studentAId, studentBId]);

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentAId || !studentBId || studentAId === studentBId) return;

    const pairKey = [studentAId, studentBId].sort().join('::');
    const nextRule: MandatoryRule = {
      id: existingPairRule?.id ?? `mandatory-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: ruleType,
      studentAId,
      studentBId,
      reason: reason.trim() || undefined,
    };

    const filtered = mandatoryRules.filter(
      (r) => [r.studentAId, r.studentBId].sort().join('::') !== pairKey
    );
    onChangeMandatoryRules([nextRule, ...filtered]);
    setStudentAId('');
    setStudentBId('');
    setReason('');
  };

  const handleToggleType = (ruleId: string) => {
    onChangeMandatoryRules(
      mandatoryRules.map((r) =>
        r.id === ruleId ? { ...r, type: r.type === 'together' ? 'separate' : 'together' } : r
      )
    );
  };

  const handleDeleteRule = (ruleId: string) => {
    onChangeMandatoryRules(mandatoryRules.filter((r) => r.id !== ruleId));
  };

  const summary = useMemo(() => {
    let together = 0;
    let separate = 0;
    let satisfied = 0;
    let impossible = 0;
    for (const st of statuses) {
      if (st.rule.type === 'together') together++;
      else separate++;
      if (!st.possible) impossible++;
      else if (st.satisfied) satisfied++;
    }
    return { together, separate, satisfied, impossible, pending: statuses.length - satisfied - impossible };
  }, [statuses]);

  return (
    <div
      data-testid="mandatory-rules-panel"
      className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start"
    >
      <div className="xl:col-span-8 space-y-5">
        {/* Creation form */}
        <form
          onSubmit={handleAddRule}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Ajouter une obligation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Imposez que deux élèves soient obligatoirement réunis ou séparés lors de la génération.
              </p>
            </div>

            <div
              role="group"
              aria-label="Type d'obligation"
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start sm:self-center"
            >
              <button
                type="button"
                aria-pressed={ruleType === 'together'}
                onClick={() => setRuleType('together')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  ruleType === 'together'
                    ? 'bg-indigo-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Obligatoirement ensemble</span>
              </button>
              <button
                type="button"
                aria-pressed={ruleType === 'separate'}
                onClick={() => setRuleType('separate')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  ruleType === 'separate'
                    ? 'bg-red-700 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Unlink2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Obligatoirement séparés</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <StudentCombobox
              id="mandatory-student-a"
              label="Élève 1"
              students={sortedStudents}
              selectedId={studentAId}
              excludedId={studentBId}
              isPseudonymized={isPseudonymized}
              pseudoMap={pseudoMap}
              onSelect={setStudentAId}
            />
            <StudentCombobox
              id="mandatory-student-b"
              label="Élève 2"
              students={sortedStudents}
              selectedId={studentBId}
              excludedId={studentAId}
              isPseudonymized={isPseudonymized}
              pseudoMap={pseudoMap}
              onSelect={setStudentBId}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label
                htmlFor="mandatory-reason"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Motif (facultatif)
              </label>
              <input
                id="mandatory-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex. Jumeaux, conseil de classe, vie scolaire…"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>

            <button
              type="submit"
              disabled={!studentAId || !studentBId || studentAId === studentBId}
              className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed ${
                ruleType === 'together'
                  ? 'bg-indigo-700 hover:bg-indigo-800'
                  : 'bg-red-700 hover:bg-red-800'
              }`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{existingPairRule ? 'Mettre à jour' : "Ajouter l'obligation"}</span>
            </button>
          </div>

          {previewFeasibility && (
            <div
              className={`px-3.5 py-2.5 rounded-lg text-xs flex items-start gap-2 border ${
                previewFeasibility.ok
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {previewFeasibility.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{previewFeasibility.message}</span>
            </div>
          )}
        </form>

        {/* Active obligations list */}
        <div
          data-testid="mandatory-rules-list"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Obligations enregistrées ({statuses.length})
            </h3>
            {statuses.length > 0 && (
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {summary.together} ensemble · {summary.separate} séparé{summary.separate > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {statuses.length === 0 ? (
            <div className="px-5 py-8 text-center text-sm text-slate-500">
              Aucune obligation définie pour le moment. Utilisez le formulaire ci-dessus pour lier ou séparer deux élèves en priorité absolue.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {statuses.map((st) => {
                const isTogether = st.rule.type === 'together';
                return (
                  <li key={st.rule.id} className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleToggleType(st.rule.id)}
                          title="Cliquer pour basculer entre Ensemble et Séparés"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border shrink-0 cursor-pointer transition-colors ${
                            isTogether
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                              : 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                          }`}
                        >
                          {isTogether ? (
                            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Unlink2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isTogether ? 'Ensemble' : 'Séparés'}</span>
                        </button>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                            <span className="font-semibold text-slate-900">
                              {formatStudentDisplayName(st.studentA, isPseudonymized, pseudoMap)}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              ({st.classA || '—'} · {st.studentA.lv2})
                            </span>
                            <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="font-semibold text-slate-900">
                              {formatStudentDisplayName(st.studentB, isPseudonymized, pseudoMap)}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              ({st.classB || '—'} · {st.studentB.lv2})
                            </span>
                          </div>

                          {st.rule.reason && (
                            <div className="text-xs text-slate-600">Motif : {st.rule.reason}</div>
                          )}

                          {!st.possible && st.impossibleReason && (
                            <div className="text-xs text-red-700 font-medium">
                              {st.impossibleReason}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between md:justify-end gap-3 pl-24 md:pl-0 shrink-0">
                        <div className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                          {!st.possible ? (
                            <span className="text-red-700">Impossible</span>
                          ) : st.satisfied ? (
                            <span className="text-emerald-700">
                              {isTogether
                                ? `Respectée (${st.classA})`
                                : `Respectée (${st.classA} / ${st.classB})`}
                            </span>
                          ) : (
                            <span className="text-amber-700">À appliquer</span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteRule(st.rule.id)}
                          aria-label={`Supprimer l'obligation entre ${formatStudentDisplayName(st.studentA, isPseudonymized, pseudoMap)} et ${formatStudentDisplayName(st.studentB, isPseudonymized, pseudoMap)}`}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">
            Priorité absolue
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Contrairement aux simples vœux d’affinité, une obligation prime sur les moyennes, la vie scolaire, la mixité et les autres vœux, tout en respectant les LV2, CHAM et options.
          </p>
        </div>

        <dl className="space-y-2.5 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center justify-between">
            <dt className="text-slate-600">Obligations respectées</dt>
            <dd className="font-mono font-semibold text-emerald-700 tabular-nums">
              {summary.satisfied} / {statuses.length}
            </dd>
          </div>
          {summary.pending > 0 && (
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">À appliquer (cliquez Générer)</dt>
              <dd className="font-mono font-semibold text-amber-700 tabular-nums">
                {summary.pending}
              </dd>
            </div>
          )}
          {summary.impossible > 0 && (
            <div className="flex items-center justify-between">
              <dt className="text-slate-600">Bloquées par la structure</dt>
              <dd className="font-mono font-semibold text-red-700 tabular-nums">
                {summary.impossible}
              </dd>
            </div>
          )}
        </dl>
      </aside>
    </div>
  );
}
