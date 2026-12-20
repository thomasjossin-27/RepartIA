import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Link2, Plus, Trash2, Unlink2, X } from 'lucide-react';
import type {
  AcademicLevel,
  ClassConfig,
  Gender,
  MandatoryRule,
  MandatoryRuleType,
  SchoolOption,
  Student,
} from '../types/school';
import { ALL_SCHOOL_OPTIONS } from '../utils/classEngine';
import {
  levelFromAverageGrade,
  parseFrenchCounter,
  parseFrenchGrade,
  resolveNameToStudentId,
  splitNameList,
} from '../utils/csvParser';

interface StudentEditModalProps {
  student: Student | null;
  isNew: boolean;
  allStudents: Student[];
  classConfigs: ClassConfig[];
  mandatoryRules?: MandatoryRule[];
  onChangeMandatoryRules?: (rules: MandatoryRule[]) => void;
  onClose: () => void;
  onSave: (updated: Student) => void;
}

export function StudentEditModal({
  student,
  isNew,
  allStudents,
  classConfigs,
  mandatoryRules = [],
  onChangeMandatoryRules,
  onClose,
  onSave,
}: StudentEditModalProps) {
  const [lastName, setLastName] = useState(student?.lastName ?? '');
  const [firstName, setFirstName] = useState(student?.firstName ?? '');
  const [assignedClass, setAssignedClass] = useState(
    student?.assignedClass ?? classConfigs[0]?.id ?? ''
  );
  const [gender, setGender] = useState<Gender>(student?.gender ?? 'F');
  const [isRouge, setIsRouge] = useState(student?.isRouge ?? false);
  const [level, setLevel] = useState<AcademicLevel>(student?.level ?? '=');
  const [lv2, setLv2] = useState(student?.lv2 ?? 'Esp2');
  const [cham, setCham] = useState(student?.cham ?? false);
  const [options, setOptions] = useState<SchoolOption[]>(student?.options ?? []);
  const [support, setSupport] = useState(student?.support ?? '');
  const [previousClass, setPreviousClass] = useState(student?.previousClass ?? '');
  const [wishesText, setWishesText] = useState(student?.wishesRaw.join(', ') ?? '');
  const [separationsText, setSeparationsText] = useState(student?.separationsRaw.join(', ') ?? '');
  const [remarks, setRemarks] = useState(student?.remarks ?? '');
  const [avgGradeText, setAvgGradeText] = useState(
    student?.averageGrade !== undefined && student?.averageGrade !== null
      ? student.averageGrade.toString().replace('.', ',')
      : ''
  );
  const [sanctionsText, setSanctionsText] = useState(
    student?.sanctionsCount !== undefined ? String(student.sanctionsCount) : ''
  );
  const [punishmentsText, setPunishmentsText] = useState(
    student?.punishmentsCount !== undefined ? String(student.punishmentsCount) : ''
  );
  const [absencesText, setAbsencesText] = useState(
    student?.absencesHalfDays !== undefined ? String(student.absencesHalfDays) : ''
  );
  const [tardiesText, setTardiesText] = useState(
    student?.tardiesCount !== undefined ? String(student.tardiesCount) : ''
  );
  const [newObligType, setNewObligType] = useState<MandatoryRuleType>('together');
  const [newObligPeerId, setNewObligPeerId] = useState('');
  const [newObligReason, setNewObligReason] = useState('');
  const [error, setError] = useState('');

  const studentObligations = useMemo(() => {
    if (!student) return [];
    const byId = new Map(allStudents.map((s) => [s.id, s]));
    return mandatoryRules
      .filter((r) => r.studentAId === student.id || r.studentBId === student.id)
      .map((rule) => {
        const peerId = rule.studentAId === student.id ? rule.studentBId : rule.studentAId;
        const peer = byId.get(peerId);
        return peer ? { rule, peer } : null;
      })
      .filter((x): x is { rule: MandatoryRule; peer: Student } => x !== null);
  }, [student, allStudents, mandatoryRules]);

  const availableObligPeers = useMemo(() => {
    if (!student) return [];
    return [...allStudents]
      .filter((s) => s.id !== student.id)
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName, 'fr') ||
          a.firstName.localeCompare(b.firstName, 'fr')
      );
  }, [student, allStudents]);

  const handleAddObligationForStudent = () => {
    if (!student || !onChangeMandatoryRules || !newObligPeerId) return;
    const filtered = mandatoryRules.filter(
      (r) =>
        !(
          (r.studentAId === student.id && r.studentBId === newObligPeerId) ||
          (r.studentAId === newObligPeerId && r.studentBId === student.id)
        )
    );
    const nextRule: MandatoryRule = {
      id: `mrule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: newObligType,
      studentAId: student.id,
      studentBId: newObligPeerId,
      ...(newObligReason.trim() ? { reason: newObligReason.trim() } : {}),
    };
    onChangeMandatoryRules([nextRule, ...filtered]);
    setNewObligPeerId('');
    setNewObligReason('');
  };

  const handleDeleteObligationForStudent = (ruleId: string) => {
    if (!onChangeMandatoryRules) return;
    onChangeMandatoryRules(mandatoryRules.filter((r) => r.id !== ruleId));
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const toggleOption = (opt: SchoolOption) => {
    setOptions((prev) =>
      prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]
    );
  };

  const swapOptions = (indexA: number, indexB: number) => {
    setOptions((prev) => {
      if (indexA < 0 || indexB >= prev.length) return prev;
      const next = [...prev];
      [next[indexA], next[indexB]] = [next[indexB], next[indexA]];
      return next;
    });
  };

  const previewResolve = (raw: string) => {
    const tokens = splitNameList(raw);
    return tokens.map((token) => {
      const id = resolveNameToStudentId(token, allStudents, student?.id);
      const matched = id ? allStudents.find((s) => s.id === id) : null;
      return { token, matchedName: matched?.fullName ?? null };
    });
  };

  const wishMatches = previewResolve(wishesText);
  const sepMatches = previewResolve(separationsText);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLast = lastName.trim();
    const trimmedFirst = firstName.trim();
    if (!trimmedLast && !trimmedFirst) {
      setError('Veuillez saisir au moins un nom ou un prénom.');
      return;
    }
    const fullName = `${trimmedLast.toUpperCase()} ${trimmedFirst}`.trim();

    const parsedGrade = avgGradeText.trim() ? parseFrenchGrade(avgGradeText) : undefined;
    const hasVieScolaireInput =
      sanctionsText.trim() !== '' ||
      punishmentsText.trim() !== '' ||
      absencesText.trim() !== '' ||
      tardiesText.trim() !== '';

    const updated: Student = {
      id: student?.id ?? `stu-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      assignedClass,
      initialClass: student?.initialClass ?? assignedClass,
      lastName: trimmedLast.toUpperCase(),
      firstName: trimmedFirst,
      fullName,
      gender,
      isRouge,
      level: parsedGrade !== undefined && parsedGrade !== null ? levelFromAverageGrade(parsedGrade) : level,
      lv2: lv2.trim() || 'Esp2',
      cham,
      options: options.filter((o) => ALL_SCHOOL_OPTIONS.includes(o)),
      support: support.trim(),
      previousClass: previousClass.trim(),
      wishesRaw: splitNameList(wishesText),
      wishIds: [],
      separationsRaw: splitNameList(separationsText),
      separateFromIds: [],
      remarks: remarks.trim(),
      ...(avgGradeText.trim()
        ? { averageGrade: parsedGrade ?? null }
        : student?.averageGrade !== undefined
          ? { averageGrade: null }
          : {}),
      ...(hasVieScolaireInput
        ? {
            sanctionsCount: parseFrenchCounter(sanctionsText),
            punishmentsCount: parseFrenchCounter(punishmentsText),
            absencesHalfDays: parseFrenchCounter(absencesText),
            tardiesCount: parseFrenchCounter(tardiesText),
          }
        : {}),
    };

    onSave(updated);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="student-modal-title" className="font-display text-lg font-bold text-slate-900">
            {isNew ? 'Ajouter un élève' : `Modifier ${student?.fullName}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="stu-lastname" className="block text-xs font-medium text-slate-700 mb-1">
                Nom
              </label>
              <input
                id="stu-lastname"
                type="text"
                value={lastName}
                onChange={(e) => {
                  setLastName(e.target.value);
                  setError('');
                }}
                placeholder="ex. MARTIN"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>

            <div>
              <label htmlFor="stu-firstname" className="block text-xs font-medium text-slate-700 mb-1">
                Prénom
              </label>
              <input
                id="stu-firstname"
                type="text"
                value={firstName}
                onChange={(e) => {
                  setFirstName(e.target.value);
                  setError('');
                }}
                placeholder="ex. Léa"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="stu-class" className="block text-xs font-medium text-slate-700 mb-1">
                Classe affectée
              </label>
              <select
                id="stu-class"
                value={assignedClass}
                onChange={(e) => setAssignedClass(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-700"
              >
                <option value="">Non affecté</option>
                {classConfigs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="stu-gender" className="block text-xs font-medium text-slate-700 mb-1">
                Sexe
              </label>
              <select
                id="stu-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-700"
              >
                <option value="F">Fille (F)</option>
                <option value="M">Garçon (M)</option>
              </select>
            </div>

            <div>
              <label htmlFor="stu-level" className="block text-xs font-medium text-slate-700 mb-1">
                Niveau scolaire
              </label>
              <select
                id="stu-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as AcademicLevel)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-700"
              >
                <option value="+">+ (Solide)</option>
                <option value="=">= (Moyen)</option>
                <option value="-">- (Fragile)</option>
              </select>
            </div>

            <div>
              <label htmlFor="stu-lv2" className="block text-xs font-medium text-slate-700 mb-1">
                LV2
              </label>
              <select
                id="stu-lv2"
                value={lv2}
                onChange={(e) => setLv2(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-700"
              >
                <option value="Esp2">Esp2 (Espagnol)</option>
                <option value="Ald2">Ald2 (Allemand)</option>
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              Résultats & Vie scolaire (Pronote — optionnel)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label htmlFor="stu-avg-grade" className="block text-[11px] text-slate-500 mb-1">
                  Moy. gén. (/20)
                </label>
                <input
                  id="stu-avg-grade"
                  type="text"
                  value={avgGradeText}
                  onChange={(e) => setAvgGradeText(e.target.value)}
                  placeholder="ex. 13,45"
                  className="w-full px-2.5 py-1.5 font-mono text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>
              <div>
                <label htmlFor="stu-sanctions" className="block text-[11px] text-slate-500 mb-1">
                  Sanctions
                </label>
                <input
                  id="stu-sanctions"
                  type="number"
                  min={0}
                  value={sanctionsText}
                  onChange={(e) => setSanctionsText(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 font-mono text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>
              <div>
                <label htmlFor="stu-punishments" className="block text-[11px] text-slate-500 mb-1">
                  Punitions
                </label>
                <input
                  id="stu-punishments"
                  type="number"
                  min={0}
                  value={punishmentsText}
                  onChange={(e) => setPunishmentsText(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 font-mono text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>
              <div>
                <label htmlFor="stu-absences" className="block text-[11px] text-slate-500 mb-1">
                  1/2j d'abs.
                </label>
                <input
                  id="stu-absences"
                  type="number"
                  min={0}
                  value={absencesText}
                  onChange={(e) => setAbsencesText(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 font-mono text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>
              <div>
                <label htmlFor="stu-tardies" className="block text-[11px] text-slate-500 mb-1">
                  Retards
                </label>
                <input
                  id="stu-tardies"
                  type="number"
                  min={0}
                  value={tardiesText}
                  onChange={(e) => setTardiesText(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 font-mono text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-slate-100">
            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Dispositifs & Options
              </span>
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cham}
                    onChange={(e) => setCham(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-700"
                  />
                  <span>CHAM</span>
                </label>

                {ALL_SCHOOL_OPTIONS.map((opt) => (
                  <label key={opt} className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.includes(opt)}
                      onChange={() => toggleOption(opt)}
                      className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-700"
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
              {options.length >= 2 && (
                <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500">
                    Ordre de priorité : 1 = Obligation · 2 = Probable · 3 = Si possible
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {options.map((opt, idx) => (
                      <div key={opt} className="inline-flex items-center gap-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border ${
                            idx === 0
                              ? 'bg-indigo-700 text-white border-indigo-700'
                              : idx === 1
                                ? 'bg-indigo-50 text-indigo-900 border-indigo-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          <span className="font-mono text-[10px] opacity-80">{idx + 1}.</span>
                          <span>{opt}</span>
                        </span>
                        {idx < options.length - 1 && (
                          <button
                            type="button"
                            onClick={() => swapOptions(idx, idx + 1)}
                            aria-label={`Inverser option ${idx + 1} (${opt}) et option ${idx + 2} (${options[idx + 1]})`}
                            title="Inverser la priorité"
                            className="p-1 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded transition-colors cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Comportement (« Rouge »)
              </span>
              <label className="inline-flex items-center gap-2 text-sm font-medium text-red-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRouge}
                  onChange={(e) => setIsRouge(e.target.checked)}
                  className="rounded border-red-300 text-red-700 focus:ring-red-700"
                />
                <span>Élève à comportement problématique (« Rouge »)</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="stu-support" className="block text-xs font-medium text-slate-700 mb-1">
                ULIS / AESH / UPE2A
              </label>
              <input
                id="stu-support"
                type="text"
                value={support}
                onChange={(e) => setSupport(e.target.value)}
                placeholder="ex. ULIS, AESH, ULIS AESH, UPE2A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>

            <div>
              <label htmlFor="stu-prev" className="block text-xs font-medium text-slate-700 mb-1">
                Division précédente
              </label>
              <input
                id="stu-prev"
                type="text"
                value={previousClass}
                onChange={(e) => setPreviousClass(e.target.value)}
                placeholder="ex. 5A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
            </div>
          </div>

          <div className="space-y-4 pt-1 border-t border-slate-100">
            <div>
              <label htmlFor="stu-wishes" className="block text-xs font-medium text-slate-700 mb-1">
                Affinités / Même classe que (séparés par des virgules)
              </label>
              <input
                id="stu-wishes"
                type="text"
                value={wishesText}
                onChange={(e) => setWishesText(e.target.value)}
                placeholder="ex. Marwa, Leena, Aynur"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
              {wishMatches.length > 0 && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Correspondances :{' '}
                  {wishMatches.map((m, idx) => (
                    <span key={idx} className={m.matchedName ? 'text-emerald-700' : 'text-amber-700'}>
                      {m.matchedName ? `${m.token} → ${m.matchedName}` : `${m.token} (non trouvé)`}
                      {idx < wishMatches.length - 1 ? ' · ' : ''}
                    </span>
                  ))}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="stu-seps" className="block text-xs font-medium text-slate-700 mb-1">
                Élèves à séparer / Pas même classe que (séparés par des virgules)
              </label>
              <input
                id="stu-seps"
                type="text"
                value={separationsText}
                onChange={(e) => setSeparationsText(e.target.value)}
                placeholder="ex. Lorenzo, Clément"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
              {sepMatches.length > 0 && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Correspondances :{' '}
                  {sepMatches.map((m, idx) => (
                    <span key={idx} className={m.matchedName ? 'text-red-700' : 'text-amber-700'}>
                      {m.matchedName ? `${m.token} → ${m.matchedName}` : `${m.token} (non trouvé)`}
                      {idx < sepMatches.length - 1 ? ' · ' : ''}
                    </span>
                  ))}
                </p>
              )}
            </div>

            {!isNew && student && onChangeMandatoryRules && (
              <div
                data-testid="student-modal-obligations"
                className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Obligations impératives (ensemble / séparés)
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Priorité absolue lors de la génération
                  </span>
                </div>

                {studentObligations.length > 0 && (
                  <div className="space-y-1.5">
                    {studentObligations.map(({ rule, peer }) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-semibold ${
                              rule.type === 'together'
                                ? 'bg-indigo-50 text-indigo-800'
                                : 'bg-red-50 text-red-800'
                            }`}
                          >
                            {rule.type === 'together' ? (
                              <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Unlink2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                            )}
                            <span>{rule.type === 'together' ? 'Ensemble avec' : 'Séparé de'}</span>
                          </span>
                          <span className="font-semibold text-slate-900">{peer.fullName}</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            ({peer.lv2}{peer.cham ? ' · CHAM' : ''})
                          </span>
                          {rule.reason && (
                            <span className="text-slate-500">· {rule.reason}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteObligationForStudent(rule.id)}
                          aria-label={`Supprimer l'obligation avec ${peer.fullName}`}
                          className="p-1 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    aria-label="Type d'obligation"
                    value={newObligType}
                    onChange={(e) => setNewObligType(e.target.value as MandatoryRuleType)}
                    className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                  >
                    <option value="together">Obligatoirement ensemble</option>
                    <option value="separate">Obligatoirement séparés</option>
                  </select>
                  <select
                    aria-label="Autre élève pour l'obligation"
                    value={newObligPeerId}
                    onChange={(e) => setNewObligPeerId(e.target.value)}
                    className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                  >
                    <option value="">Choisir un élève…</option>
                    {availableObligPeers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.lastName} {p.firstName} ({p.lv2}
                        {p.cham ? ' · CHAM' : ''})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddObligationForStudent}
                    disabled={!newObligPeerId}
                    className="sm:col-span-3 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ajouter</span>
                  </button>
                </div>
                {newObligPeerId && (
                  <input
                    type="text"
                    value={newObligReason}
                    onChange={(e) => setNewObligReason(e.target.value)}
                    placeholder="Motif facultatif (ex. Jumeaux, conseil de classe, vie scolaire…)"
                    aria-label="Motif de l'obligation"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                  />
                )}
              </div>
            )}

            <div>
              <label htmlFor="stu-remarks" className="block text-xs font-medium text-slate-700 mb-1">
                Remarques (ex. « PAS AVEC ANIS ! » détecté automatiquement comme séparation)
              </label>
              <input
                id="stu-remarks"
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Notes pédagogiques ou consignes de placement"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                RGPD : ne saisissez aucune donnée médicale, de santé ou familiale sensible dans ce champ.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors cursor-pointer"
            >
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
