import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCohortStats,
  buildSmartDefaultConfigs,
  buildSmartDefaultSupportConfig,
  findUncoveredStudents,
} from './classEngine';
import { buildSyntheticSampleCohort } from './syntheticCohort';
import {
  analyzeTimetableFeasibility,
  buildDefaultTimetableConfig,
  buildDeterministicEdtProposals,
  formatBlockedSlotsSummary,
  serializeTimetableForProposal,
} from './timetableEngine';

test('formats blocked M1-M4 / S1-S4 slots concisely in French', () => {
  const summary = formatBlockedSlotsSummary([
    'lun-S3',
    'lun-S4',
    'mar-S1',
    'mar-S2',
    'mar-S3',
    'mar-S4',
    'jeu-M4',
    'ven-S1',
  ]);
  assert.equal(summary, 'Lun S3,S4 · Mar S1-S4 · Jeu M4 · Ven S1');
});

test('models default collège 4e timetable (CHAM 6h Lun S3-S4/Mar S1-S4, Libre options) and detects collisions', () => {
  const base = buildSyntheticSampleCohort(100);
  // Give 1 CHAM student LCE too so mirror collision detection is exercised
  const students = base.map((s, idx) =>
    idx === 0 ? { ...s, options: [...new Set([...s.options, 'LCE' as const])] } : s
  );
  const stats = analyzeCohortStats(students);
  const timetable = buildDefaultTimetableConfig(stats);
  const supportConfig = buildSmartDefaultSupportConfig(students, 4);

  const byKey = new Map(timetable.subjectConstraints.map((s) => [s.key, s]));
  assert.equal(byKey.get('CHAM')?.hoursPerWeek, 6);
  assert.equal(byKey.get('CHAM')?.barretteMode, 'barrette');
  assert.equal(byKey.get('CHAM')?.maxClasses, 2);
  assert.deepEqual(byKey.get('CHAM')?.blockedSlots, [
    'lun-S3',
    'lun-S4',
    'mar-S1',
    'mar-S2',
    'mar-S3',
    'mar-S4',
  ]);
  assert.equal(byKey.get('Ald2')?.hoursPerWeek, 2.5);
  assert.equal(byKey.get('Ald2')?.barretteMode, 'libre');
  assert.equal(byKey.get('Sciences')?.hoursPerWeek, 1);
  assert.equal(byKey.get('Sciences')?.barretteMode, 'niveau');
  assert.equal(byKey.get('LCA')?.hoursPerWeek, 1);
  assert.equal(byKey.get('LCA')?.barretteMode, 'libre');
  assert.equal(byKey.get('LCE')?.hoursPerWeek, 2);
  assert.equal(byKey.get('LCE')?.barretteMode, 'libre');
  assert.deepEqual(timetable.schoolClosedSlots, ['mer-S1', 'mer-S2', 'mer-S3', 'mer-S4']);

  const configs = buildSmartDefaultConfigs(students, 4);
  const analysis = analyzeTimetableFeasibility(timetable, stats, configs, supportConfig);
  assert.equal(analysis.openSchoolSlots, 36);
  assert.equal(analysis.chamBlockedOpenSlots, 6);
  assert.equal(analysis.chamRemainingSlots, 30);

  // Pin LCE on CHAM slots -> detects slot collision for students combining CHAM + LCE
  const mirroredTimetable = {
    ...timetable,
    subjectConstraints: timetable.subjectConstraints.map((sc) =>
      sc.key === 'LCE'
        ? { ...sc, barretteMode: 'barrette' as const, maxClasses: 2, blockedSlots: ['lun-S4', 'mar-S3'] as typeof sc.blockedSlots }
        : sc
    ),
  };
  const mirrorAnalysis = analyzeTimetableFeasibility(mirroredTimetable, stats, configs, supportConfig);
  assert.ok(
    mirrorAnalysis.slotCollisions.some(
      (c) =>
        ((c.subjectA === 'CHAM' && c.subjectB === 'LCE') ||
          (c.subjectA === 'LCE' && c.subjectB === 'CHAM')) &&
        c.impactedStudentsCount > 0
    )
  );

  // Dispersed structure scores lower & warns about CHAM dispersion
  const dispersedConfigs = configs.map((c) => ({
    ...c,
    hasCHAM: true,
    allowedLV2: ['Ald2', 'Esp2'],
    allowedOptions: ['Sciences', 'LCA', 'LCE'] as typeof c.allowedOptions,
  }));
  const dispersedAnalysis = analyzeTimetableFeasibility(timetable, stats, dispersedConfigs, supportConfig);
  assert.ok(analysis.viabilityScore > dispersedAnalysis.viabilityScore + 10);
  assert.ok(dispersedAnalysis.insights.some((i) => i.severity === 'warning' && i.title.includes('CHAM dispersé')));

  const serialized = serializeTimetableForProposal(
    { ...timetable, customConstraintsText: 'Option Sciences 1h jeudi S1' },
    stats,
    configs,
    supportConfig
  );
  assert.equal(serialized.demiJourneesDispo, 9);
  assert.equal(serialized.creneauxDispoHeures, 36);
  assert.equal(serialized.contraintesLibres, 'Option Sciences 1h jeudi S1');
});

test('detects critical slot overload when CHAM blocked periods leave fewer slots than student weekly load', () => {
  const base = buildSyntheticSampleCohort(100);
  const students = base.map((s, idx) =>
    idx === 0 ? { ...s, options: ['Sciences', 'LCA', 'LCE'] as typeof s.options } : s
  );
  const stats = analyzeCohortStats(students);
  const timetable = buildDefaultTimetableConfig(stats);

  const tightTimetable = {
    ...timetable,
    subjectConstraints: timetable.subjectConstraints.map((sc) =>
      sc.key === 'CHAM'
        ? {
            ...sc,
            blockedSlots: [
              'lun-S1', 'lun-S2', 'lun-S3', 'lun-S4',
              'mar-S1', 'mar-S2', 'mar-S3', 'mar-S4',
              'jeu-M4', 'jeu-S3', 'jeu-S4', 'ven-S1',
            ] as typeof sc.blockedSlots,
          }
        : sc
    ),
  };

  const configs = buildSmartDefaultConfigs(students, 4);
  const analysis = analyzeTimetableFeasibility(tightTimetable, stats, configs);
  assert.equal(analysis.chamRemainingSlots, 24);
  assert.ok(
    analysis.insights.some((i) => i.severity === 'critical' && i.title.includes('Surcharge créneaux'))
  );
});

test('local deterministic EDT structure proposals produce 3 distinct 100%-covering scenarios', () => {
  const students = buildSyntheticSampleCohort(100);
  const stats = analyzeCohortStats(students);
  const timetable = buildDefaultTimetableConfig(stats);
  const supportConfig = buildSmartDefaultSupportConfig(students, 4);

  const proposals = buildDeterministicEdtProposals(stats, 4, '4', timetable, supportConfig);
  assert.equal(proposals.length, 3);

  for (const p of proposals) {
    assert.equal(p.classes.length, 4);
    assert.equal(findUncoveredStudents(students, p.classes).length, 0);
  }

  const s1 = proposals[0].classes;
  assert.ok(s1.filter((c) => c.allowedLV2.includes('Ald2')).length <= 2);
  assert.ok(s1.filter((c) => c.hasCHAM).length <= 2);
  assert.ok(s1.filter((c) => c.acceptsAESH !== false).length <= supportConfig.aeshPoolCount);
});
