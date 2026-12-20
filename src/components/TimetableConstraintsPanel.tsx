import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  BarretteMode,
  ClassConfig,
  CohortStats,
  DayId,
  DaySlotKey,
  PeriodSlotId,
  SubjectTimetableConstraint,
  SupportConfig,
  TimetableConfig,
} from '../types/school';
import {
  AFTERNOON_SLOTS,
  analyzeTimetableFeasibility,
  buildDefaultTimetableConfig,
  formatBlockedSlotsSummary,
  MORNING_SLOTS,
  SCHOOL_DAYS,
} from '../utils/timetableEngine';

interface TimetableConstraintsPanelProps {
  timetableConfig: TimetableConfig;
  cohortStats: CohortStats;
  classConfigs: ClassConfig[];
  supportConfig?: SupportConfig;
  onChangeTimetable: (next: TimetableConfig) => void;
}

const SCHOOL_CLOSED_TARGET = '__school_closed__';

export function TimetableConstraintsPanel({
  timetableConfig,
  cohortStats,
  classConfigs,
  supportConfig,
  onChangeTimetable,
}: TimetableConstraintsPanelProps) {
  const [activeTargetKey, setActiveTargetKey] = useState<string>(
    timetableConfig.subjectConstraints[0]?.key ?? 'CHAM'
  );
  const [newSubjectLabel, setNewSubjectLabel] = useState('');
  const [newSubjectHours, setNewSubjectHours] = useState('1');
  const [isAddingSubject, setIsAddingSubject] = useState(false);

  const analysis = useMemo(
    () => analyzeTimetableFeasibility(timetableConfig, cohortStats, classConfigs, supportConfig),
    [timetableConfig, cohortStats, classConfigs, supportConfig]
  );

  const closedSet = useMemo(
    () => new Set<DaySlotKey>(timetableConfig.schoolClosedSlots),
    [timetableConfig.schoolClosedSlots]
  );

  const activeSubject = useMemo(
    () => timetableConfig.subjectConstraints.find((s) => s.key === activeTargetKey) ?? null,
    [timetableConfig.subjectConstraints, activeTargetKey]
  );

  const activeSlotSet = useMemo(() => {
    if (activeTargetKey === SCHOOL_CLOSED_TARGET) return closedSet;
    return new Set<DaySlotKey>(activeSubject?.blockedSlots ?? []);
  }, [activeTargetKey, closedSet, activeSubject]);

  // Map each slot to ALL other teachings occupying it (for mirror & collision visibility)
  const otherBlockersBySlot = useMemo(() => {
    const map = new Map<DaySlotKey, string[]>();
    for (const sc of timetableConfig.subjectConstraints) {
      if (sc.key === activeTargetKey) continue;
      for (const slot of sc.blockedSlots) {
        const list = map.get(slot) ?? [];
        list.push(sc.key);
        map.set(slot, list);
      }
    }
    return map;
  }, [timetableConfig.subjectConstraints, activeTargetKey]);

  const getCohortCountForKey = (key: string): number | null => {
    if (key === 'CHAM') return cohortStats.chamTotal;
    if (key in cohortStats.lv2Counts) return cohortStats.lv2Counts[key] ?? 0;
    if (key === 'Sciences' || key === 'LCA' || key === 'LCE') {
      return cohortStats.optionCounts[key] ?? 0;
    }
    return null;
  };

  const handleHalfDaysChange = (val: number) => {
    const clamped = Math.max(4, Math.min(10, Math.round(val * 2) / 2));
    const suggestedSlots = Math.round(clamped * 4);
    onChangeTimetable({
      ...timetableConfig,
      halfDaysPerWeek: clamped,
      slotsPerWeek: suggestedSlots,
    });
  };

  const handleSlotsChange = (val: number) => {
    const clamped = Math.max(12, Math.min(48, Math.round(val)));
    onChangeTimetable({
      ...timetableConfig,
      slotsPerWeek: clamped,
    });
  };

  const handleBaseHoursChange = (val: number) => {
    const clamped = Math.max(15, Math.min(36, Math.round(val * 2) / 2));
    onChangeTimetable({
      ...timetableConfig,
      baseCurriculumHours: clamped,
    });
  };

  const updateSubjectField = (
    key: string,
    patch: Partial<SubjectTimetableConstraint>
  ) => {
    onChangeTimetable({
      ...timetableConfig,
      subjectConstraints: timetableConfig.subjectConstraints.map((sc) =>
        sc.key === key ? { ...sc, ...patch } : sc
      ),
    });
  };

  const toggleSlot = (slot: DaySlotKey) => {
    if (activeTargetKey === SCHOOL_CLOSED_TARGET) {
      const exists = closedSet.has(slot);
      const nextClosed = exists
        ? timetableConfig.schoolClosedSlots.filter((s) => s !== slot)
        : [...timetableConfig.schoolClosedSlots, slot];
      onChangeTimetable({
        ...timetableConfig,
        schoolClosedSlots: nextClosed,
      });
      return;
    }

    if (!activeSubject) return;
    if (closedSet.has(slot)) return;

    const exists = activeSubject.blockedSlots.includes(slot);
    const nextSlots = exists
      ? activeSubject.blockedSlots.filter((s) => s !== slot)
      : [...activeSubject.blockedSlots, slot];

    const computedHalfDays = Math.round((nextSlots.length / 4) * 2) / 2;
    updateSubjectField(activeSubject.key, {
      blockedSlots: nextSlots,
      halfDaysRequired:
        activeSubject.category === 'cham' ? computedHalfDays : activeSubject.halfDaysRequired,
    });
  };

  const toggleHalfDayBlock = (dayId: DayId, periodList: PeriodSlotId[]) => {
    const targetSlots = periodList
      .map((p) => `${dayId}-${p}` as DaySlotKey)
      .filter((s) => activeTargetKey === SCHOOL_CLOSED_TARGET || !closedSet.has(s));

    if (targetSlots.length === 0) return;

    const allSelected = targetSlots.every((s) => activeSlotSet.has(s));

    if (activeTargetKey === SCHOOL_CLOSED_TARGET) {
      const nextSet = new Set(timetableConfig.schoolClosedSlots);
      for (const s of targetSlots) {
        if (allSelected) nextSet.delete(s);
        else nextSet.add(s);
      }
      onChangeTimetable({
        ...timetableConfig,
        schoolClosedSlots: Array.from(nextSet),
      });
      return;
    }

    if (!activeSubject) return;
    const nextSet = new Set(activeSubject.blockedSlots);
    for (const s of targetSlots) {
      if (allSelected) nextSet.delete(s);
      else nextSet.add(s);
    }
    const nextSlots = Array.from(nextSet);
    updateSubjectField(activeSubject.key, {
      blockedSlots: nextSlots,
      halfDaysRequired:
        activeSubject.category === 'cham'
          ? Math.round((nextSlots.length / 4) * 2) / 2
          : activeSubject.halfDaysRequired,
    });
  };

  const clearActiveTargetSlots = () => {
    if (activeTargetKey === SCHOOL_CLOSED_TARGET) {
      onChangeTimetable({ ...timetableConfig, schoolClosedSlots: [] });
      return;
    }
    if (!activeSubject) return;
    updateSubjectField(activeSubject.key, { blockedSlots: [], halfDaysRequired: 0 });
  };

  const handleAddCustomSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newSubjectLabel.trim();
    if (!label) return;
    const key = label.replace(/\s+/g, '_').slice(0, 24);
    if (timetableConfig.subjectConstraints.some((sc) => sc.key.toLowerCase() === key.toLowerCase())) {
      return;
    }
    const hours = Math.max(0.5, Math.min(20, Number(newSubjectHours) || 1));
    const nextConstraint: SubjectTimetableConstraint = {
      key,
      label,
      category: 'custom',
      hoursPerWeek: hours,
      halfDaysRequired: 0,
      blockedSlots: [],
      barretteMode: 'barrette',
      maxClasses: 2,
    };
    onChangeTimetable({
      ...timetableConfig,
      subjectConstraints: [...timetableConfig.subjectConstraints, nextConstraint],
    });
    setActiveTargetKey(key);
    setNewSubjectLabel('');
    setNewSubjectHours('1');
    setIsAddingSubject(false);
  };

  const handleDeleteCustomSubject = (key: string) => {
    const nextList = timetableConfig.subjectConstraints.filter((sc) => sc.key !== key);
    onChangeTimetable({
      ...timetableConfig,
      subjectConstraints: nextList,
    });
    if (activeTargetKey === key) {
      setActiveTargetKey(nextList[0]?.key ?? SCHOOL_CLOSED_TARGET);
    }
  };

  const handleResetDefaults = () => {
    const fresh = buildDefaultTimetableConfig(cohortStats);
    onChangeTimetable(fresh);
    setActiveTargetKey('CHAM');
  };

  const scoreTone =
    analysis.viabilityScore >= 80
      ? 'text-emerald-700'
      : analysis.viabilityScore >= 60
        ? 'text-amber-700'
        : 'text-red-700';

  return (
    <div
      data-testid="timetable-constraints-panel"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <CalendarClock className="w-5 h-5 text-indigo-700 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Contraintes d'emploi du temps & barrettes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Renseignez la capacité hebdomadaire, les barrettes et les créneaux bloqués (M1–M4 / S1–S4).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-center"
          title="Appliquer le modèle collège type (9 demi-j. / 36h / barrettes & quinzaine A/B)"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Modèle collège type</span>
        </button>
      </div>

      {/* 1. Flat School Weekly Capacity Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/50">
        <div className="px-5 py-3.5 space-y-1">
          <label htmlFor="edt-half-days" className="block text-xs font-medium text-slate-600">
            Demi-journées / sem.
          </label>
          <div className="flex items-center gap-2">
            <input
              id="edt-half-days"
              type="number"
              min={4}
              max={10}
              step={0.5}
              value={timetableConfig.halfDaysPerWeek}
              onChange={(e) => handleHalfDaysChange(Number(e.target.value))}
              className="w-18 px-2 py-1 font-mono text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
            />
            <span className="text-xs text-slate-500">défaut : 9</span>
          </div>
        </div>

        <div className="px-5 py-3.5 space-y-1">
          <label htmlFor="edt-slots-week" className="block text-xs font-medium text-slate-600">
            Créneaux dispo / sem.
          </label>
          <div className="flex items-center gap-2">
            <input
              id="edt-slots-week"
              type="number"
              min={12}
              max={48}
              step={1}
              value={timetableConfig.slotsPerWeek}
              onChange={(e) => handleSlotsChange(Number(e.target.value))}
              className="w-18 px-2 py-1 font-mono text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
            />
            <span className="text-xs text-slate-500">heures (36h)</span>
          </div>
        </div>

        <div className="px-5 py-3.5 space-y-1">
          <label htmlFor="edt-base-hours" className="block text-xs font-medium text-slate-600">
            Tronc commun élève
          </label>
          <div className="flex items-center gap-2">
            <input
              id="edt-base-hours"
              type="number"
              min={15}
              max={36}
              step={0.5}
              value={timetableConfig.baseCurriculumHours}
              onChange={(e) => handleBaseHoursChange(Number(e.target.value))}
              className="w-18 px-2 py-1 font-mono text-sm font-semibold tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
            />
            <span className="text-xs text-slate-500">h / sem.</span>
          </div>
        </div>

        <div className="px-5 py-3.5 flex flex-col justify-between space-y-1">
          <span className="block text-xs font-medium text-slate-600">Alternance Semaine A / B</span>
          <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer py-1">
            <input
              type="checkbox"
              checked={timetableConfig.supportsQuinzaineAB !== false}
              onChange={(e) =>
                onChangeTimetable({
                  ...timetableConfig,
                  supportsQuinzaineAB: e.target.checked,
                })
              }
              className="rounded border-slate-300 text-indigo-700"
            />
            <span>Quinzaine active (LV2 2,5h…)</span>
          </label>
        </div>
      </div>

      <div className="p-5 space-y-6">

        {/* 2. Hours, Barrette Mode, Max Classes & Blocked Slots per Teaching */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Barrettes & volumes horaires par dispositif
            </h3>
            <button
              type="button"
              onClick={() => setIsAddingSubject((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ajouter un enseignement</span>
            </button>
          </div>

          {isAddingSubject && (
            <form
              onSubmit={handleAddCustomSubject}
              className="flex flex-wrap items-end gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg"
            >
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Intitulé (ex. Section Sportive, Chorale, Expression libre…)
                </label>
                <input
                  type="text"
                  value={newSubjectLabel}
                  onChange={(e) => setNewSubjectLabel(e.target.value)}
                  placeholder="Chorale"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                />
              </div>
              <div className="w-24">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Heures / sem.
                </label>
                <input
                  type="number"
                  min={0.5}
                  max={20}
                  step={0.5}
                  value={newSubjectHours}
                  onChange={(e) => setNewSubjectHours(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-indigo-700"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-md cursor-pointer"
              >
                Ajouter
              </button>
            </form>
          )}

          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold whitespace-nowrap">
                  <th className="py-2 px-3">Enseignement</th>
                  <th className="py-2 px-2 text-right">Dem.</th>
                  <th className="py-2 px-2 text-right">H / sem.</th>
                  <th className="py-2 px-2">Mode EDT</th>
                  <th className="py-2 px-2 text-right">Max cl.</th>
                  <th className="py-2 px-2.5">Créneaux ciblés / figés</th>
                  <th className="py-2 px-3 text-right">Grille</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {timetableConfig.subjectConstraints.map((sc) => {
                  const count = getCohortCountForKey(sc.key);
                  const isTargeted = activeTargetKey === sc.key;
                  const mode: BarretteMode =
                    sc.barretteMode ??
                    (sc.key === 'Sciences' ? 'niveau' : sc.key === 'Esp2' ? 'libre' : 'barrette');
                  const maxCl = sc.maxClasses ?? (mode === 'barrette' ? 2 : Math.max(4, classConfigs.length));

                  return (
                    <tr
                      key={sc.key}
                      className={isTargeted ? 'bg-indigo-50/50' : 'hover:bg-slate-50/70'}
                    >
                      <td className="py-2 px-3 font-medium text-slate-900">
                        <div className="whitespace-nowrap">{sc.label}</div>
                        {sc.note && (
                          <div className="text-[10.5px] text-slate-500 font-normal truncate max-w-[230px]" title={sc.note}>
                            {sc.note}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {count !== null ? count : '—'}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={24}
                          step={0.5}
                          aria-label={`Heures par semaine pour ${sc.label}`}
                          value={sc.hoursPerWeek}
                          onChange={(e) =>
                            updateSubjectField(sc.key, {
                              hoursPerWeek: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-14 px-1.5 py-1 text-right font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-indigo-700"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          aria-label={`Mode EDT pour ${sc.label}`}
                          value={mode}
                          onChange={(e) => {
                            const nextMode = e.target.value as BarretteMode;
                            updateSubjectField(sc.key, {
                              barretteMode: nextMode,
                              maxClasses:
                                nextMode === 'barrette'
                                  ? Math.min(sc.maxClasses ?? 2, 2)
                                  : Math.max(4, classConfigs.length),
                            });
                          }}
                          className="px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded focus:outline-none focus:border-indigo-700"
                        >
                          <option value="barrette">Barrette</option>
                          <option value="niveau">Niveau (toutes)</option>
                          <option value="libre">Libre</option>
                        </select>
                      </td>
                      <td className="py-2 px-2 text-right">
                        {mode === 'barrette' ? (
                          <input
                            type="number"
                            min={1}
                            max={8}
                            aria-label={`Nombre maximal de classes en barrette pour ${sc.label}`}
                            value={maxCl}
                            onChange={(e) =>
                              updateSubjectField(sc.key, {
                                maxClasses: Math.max(1, Math.min(8, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-12 px-1.5 py-1 text-right font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-indigo-700"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400 font-mono">Toutes</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 text-slate-600">
                        <span
                          className={
                            sc.blockedSlots.length > 0
                              ? 'font-mono text-[11px] font-medium text-amber-800'
                              : 'text-slate-400 text-[11px]'
                          }
                        >
                          {formatBlockedSlotsSummary(sc.blockedSlots)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveTargetKey(sc.key)}
                            className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                              isTargeted
                                ? 'bg-indigo-700 text-white border-indigo-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-indigo-400'
                            }`}
                          >
                            {isTargeted ? 'Ciblé' : 'Cibler'}
                          </button>
                          {sc.category === 'custom' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomSubject(sc.key)}
                              aria-label={`Supprimer ${sc.label}`}
                              className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. Interactive M1-M4 / S1-S4 Weekly Slot Grid */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Grille des créneaux (Matin M1–M4 · Après-midi S1–S4)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cliquez sur un créneau ou une demi-journée pour figer{' '}
                <strong className="font-semibold text-slate-800">
                  {activeTargetKey === SCHOOL_CLOSED_TARGET
                    ? 'les fermetures du collège'
                    : activeSubject?.label}
                </strong>
                .
              </p>
            </div>

            <button
              type="button"
              onClick={clearActiveTargetSlots}
              className="text-xs font-medium text-slate-500 hover:text-red-700 transition-colors cursor-pointer self-start sm:self-center whitespace-nowrap"
            >
              Effacer les créneaux sélectionnés
            </button>
          </div>

          {/* Target selector tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {timetableConfig.subjectConstraints.map((sc) => {
              const active = activeTargetKey === sc.key;
              return (
                <button
                  key={sc.key}
                  type="button"
                  onClick={() => setActiveTargetKey(sc.key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {sc.key}
                  {sc.blockedSlots.length > 0 ? ` (${sc.blockedSlots.length})` : ''}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveTargetKey(SCHOOL_CLOSED_TARGET)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                activeTargetKey === SCHOOL_CLOSED_TARGET
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200/70'
              }`}
            >
              Fermetures collège ({timetableConfig.schoolClosedSlots.length})
            </button>
          </div>

          {/* Weekly Slot Grid */}
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-center border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-3 text-left w-24">Jour</th>
                  <th colSpan={4} className="py-1.5 px-2 border-l border-slate-200 text-slate-700">
                    Matin (M1 – M4)
                  </th>
                  <th colSpan={4} className="py-1.5 px-2 border-l border-slate-200 text-slate-700">
                    Après-midi (S1 – S4)
                  </th>
                  <th className="py-1.5 px-2 border-l border-slate-200 text-[11px] text-slate-500">
                    Demi-journée
                  </th>
                </tr>
                <tr className="bg-slate-50/60 border-b border-slate-200 font-mono text-[11px] text-slate-500">
                  <th className="py-1 px-3 text-left font-sans font-normal">Créneau</th>
                  {MORNING_SLOTS.map((p, idx) => (
                    <th
                      key={p}
                      className={`py-1 px-1.5 ${idx === 0 ? 'border-l border-slate-200' : ''}`}
                    >
                      {p}
                    </th>
                  ))}
                  {AFTERNOON_SLOTS.map((p, idx) => (
                    <th
                      key={p}
                      className={`py-1 px-1.5 ${idx === 0 ? 'border-l border-slate-200' : ''}`}
                    >
                      {p}
                    </th>
                  ))}
                  <th className="py-1 px-2 border-l border-slate-200 font-sans font-normal">
                    Raccourci
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {SCHOOL_DAYS.map((day) => {
                  const renderSlotCell = (period: PeriodSlotId, hasLeftBorder: boolean) => {
                    const slotKey: DaySlotKey = `${day.id}-${period}`;
                    const isClosed = closedSet.has(slotKey);
                    const isSelected = activeSlotSet.has(slotKey);
                    const otherBlockers = otherBlockersBySlot.get(slotKey) ?? [];
                    const isEditingClosed = activeTargetKey === SCHOOL_CLOSED_TARGET;

                    let cellStyle =
                      'bg-white hover:bg-indigo-50 text-slate-400 border-transparent';
                    let cellLabel = '·';

                    const shortKey = (k: string) =>
                      k === 'Sciences' ? 'Sci' : k.slice(0, 4);

                    if (isEditingClosed) {
                      if (isClosed) {
                        cellStyle = 'bg-slate-700 text-white font-semibold hover:bg-slate-800';
                        cellLabel = 'Fermé';
                      } else {
                        cellStyle = 'bg-white text-slate-400 hover:bg-slate-100';
                        cellLabel = 'Ouvert';
                      }
                    } else if (isClosed) {
                      cellStyle = 'bg-slate-100 text-slate-400 cursor-not-allowed';
                      cellLabel = 'Fermé';
                    } else if (isSelected) {
                      const hasOverlap = otherBlockers.length > 0;
                      cellStyle =
                        activeTargetKey === 'CHAM'
                          ? hasOverlap
                            ? 'bg-amber-100 text-amber-950 font-semibold hover:bg-amber-200/80 ring-1 ring-inset ring-amber-500'
                            : 'bg-amber-100 text-amber-900 font-semibold hover:bg-amber-200/80 ring-1 ring-inset ring-amber-400'
                          : 'bg-indigo-100 text-indigo-900 font-semibold hover:bg-indigo-200/80 ring-1 ring-inset ring-indigo-400';
                      cellLabel = hasOverlap
                        ? `${shortKey(activeTargetKey)}+`
                        : shortKey(activeTargetKey);
                    } else if (otherBlockers.length > 0) {
                      cellStyle = 'bg-slate-50/90 text-slate-500 hover:bg-indigo-50';
                      cellLabel =
                        otherBlockers.length > 1
                          ? `${shortKey(otherBlockers[0])}+`
                          : shortKey(otherBlockers[0]);
                    }

                    const slotTitle = isClosed
                      ? `${day.label} ${period} : Collège fermé`
                      : otherBlockers.length > 0 && isSelected
                        ? `${day.label} ${period} : ${activeTargetKey} partagé avec ${otherBlockers.join(', ')}`
                        : otherBlockers.length > 0
                          ? `${day.label} ${period} : occupé par ${otherBlockers.join(', ')}`
                          : `${day.label} ${period}`;

                    return (
                      <td
                        key={slotKey}
                        className={`p-1 ${hasLeftBorder ? 'border-l border-slate-200' : ''}`}
                      >
                        <button
                          type="button"
                          disabled={!isEditingClosed && isClosed}
                          aria-pressed={isSelected}
                          aria-label={`${day.label} ${period} pour ${
                            isEditingClosed ? 'fermeture collège' : activeSubject?.label
                          }`}
                          title={slotTitle}
                          data-testid={`slot-${slotKey}`}
                          onClick={() => toggleSlot(slotKey)}
                          className={`w-full min-w-[44px] py-1.5 px-1 rounded text-[11px] font-mono transition-colors ${
                            !isEditingClosed && isClosed ? 'cursor-not-allowed' : 'cursor-pointer'
                          } ${cellStyle}`}
                        >
                          {cellLabel}
                        </button>
                      </td>
                    );
                  };

                  return (
                    <tr key={day.id}>
                      <td className="py-1.5 px-3 text-left font-medium text-slate-800 whitespace-nowrap">
                        {day.label}
                      </td>
                      {MORNING_SLOTS.map((p, idx) => renderSlotCell(p, idx === 0))}
                      {AFTERNOON_SLOTS.map((p, idx) => renderSlotCell(p, idx === 0))}
                      <td className="py-1.5 px-2 border-l border-slate-200 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleHalfDayBlock(day.id, MORNING_SLOTS)}
                            className="px-1.5 py-1 text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                            title={`Bloquer / libérer tout le ${day.label} matin (M1–M4)`}
                          >
                            Matin
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleHalfDayBlock(day.id, AFTERNOON_SLOTS)}
                            className="px-1.5 py-1 text-[10px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                            title={`Bloquer / libérer tout le ${day.label} après-midi (S1–S4)`}
                          >
                            Après-midi
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Free-text EDT Constraints */}
        <div>
          <label
            htmlFor="edt-custom-constraints"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Précisions et contraintes spécifiques pour l'emploi du temps
          </label>
          <textarea
            id="edt-custom-constraints"
            rows={3}
            value={timetableConfig.customConstraintsText}
            onChange={(e) =>
              onChangeTimetable({
                ...timetableConfig,
                customConstraintsText: e.target.value,
              })
            }
            placeholder="Ex. : Orchestre CHAM tous niveaux vendredi S1. LCE aligné sur 2 classes en miroir des créneaux CHAM. Pôles AESH mutualisés sur 4A/4B et pôles ULIS sur 4C/4D..."
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700 resize-y"
          />
        </div>

        {/* 5. Live EDT Viability Score, Per-Class Free Margin & Active Barrettes */}
        {classConfigs.length > 0 && (
          <div
            data-testid="edt-viability-summary"
            className="space-y-3 pt-3 border-t border-slate-200"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800">
                Anticipation EDT sur la structure actuelle (marges horaires & barrettes)
              </div>
              <div className="font-mono text-xs tabular-nums text-slate-600">
                Indice de viabilité EDT :{' '}
                <strong className={`text-sm font-bold ${scoreTone}`}>
                  {analysis.viabilityScore}/100
                </strong>
              </div>
            </div>

            {/* Per-Class Timetable Load Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {analysis.classLoads.map((cl) => {
                const marginStyle =
                  cl.status === 'sature'
                    ? 'text-red-700 font-semibold'
                    : cl.status === 'tendu'
                      ? 'text-amber-700 font-semibold'
                      : 'text-emerald-700 font-semibold';
                return (
                  <div
                    key={cl.classId}
                    className="border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/60 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1 font-mono tabular-nums">
                      <span className="font-bold text-slate-900">{cl.className}</span>
                      <span className={marginStyle}>
                        {cl.freeSlots >= 0 ? `${cl.freeSlots} cr. libres` : `${cl.freeSlots} cr.`}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 truncate" title={cl.barretteLabels.join(' · ')}>
                      {cl.barretteLabels.length > 0
                        ? cl.barretteLabels.join(' · ')
                        : 'Classe tampon souple'}
                    </div>
                    {cl.mirroredSavedSlots > 0 && (
                      <div className="text-[10.5px] font-medium text-indigo-700">
                        +{cl.mirroredSavedSlots} cr. économisés (miroir CHAM)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Active Barrettes Summary Strip */}
            {analysis.barrettes.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">
                  Barrettes détectées sur la structure actuelle
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  {analysis.barrettes.map((b) => (
                    <div
                      key={b.key}
                      className="flex items-baseline justify-between gap-2 tabular-nums"
                    >
                      <span className="text-slate-700 truncate">
                        <strong className="font-semibold text-slate-900">{b.label}</strong>{' '}
                        <span className="text-slate-500">
                          ({b.hoursPerWeek}h{b.hasQuinzaineAB ? ' A/B' : ''})
                        </span>
                      </span>
                      <span
                        className={`font-mono text-[11px] whitespace-nowrap shrink-0 ${
                          b.isOverDispersed ? 'text-amber-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {b.classNames.length > 0 ? b.classNames.join(' + ') : 'Aucune'}
                        {b.isOverDispersed ? ` (max ${b.maxClasses})` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 6. Live Deterministic EDT Anticipation Diagnostics */}
        {analysis.insights.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              Points de vigilance & leviers EDT détectés
            </div>
            <div className="space-y-2">
              {analysis.insights.map((insight, idx) => (
                <div
                  key={idx}
                  className={`flex items-start gap-2.5 px-3 py-2.5 rounded-lg border text-xs ${
                    insight.severity === 'critical'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : insight.severity === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  }`}
                >
                  {insight.severity === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        insight.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <div className="font-semibold">{insight.title}</div>
                    <div className="opacity-90 mt-0.5 leading-relaxed">{insight.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
