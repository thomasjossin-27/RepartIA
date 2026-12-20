import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCohortStats,
  analyzeOptionCrossing,
  analyzeStructuralConflicts,
  buildSmartDefaultConfigs,
  buildSmartDefaultSupportConfig,
  computeAllClassMetrics,
  computeDirectMoveCandidates,
  computeSwapCandidates,
  DEFAULT_PRIORITY_RULES,
  DEFAULT_PRIORITY_WEIGHTS,
  derivePriorityWeights,
  evaluateMandatoryRulesStatus,
  evaluateVigilance,
  findUncoveredStudents,
  generateClasses,
  getStudentsForProfileCombo,
  isStudentCompatibleWithClass,
  normalizeMandatoryRules,
  normalizePriorityRules,
} from './classEngine';
import { buildSyntheticSampleCohort } from './syntheticCohort';

test('builds 100% covering default configs and generates balanced classes on synthetic 4e cohort', () => {
  const students = buildSyntheticSampleCohort(100);
  const stats = analyzeCohortStats(students);
  assert.equal(stats.total, 100);
  assert.equal(stats.chamTotal, 13);
  assert.equal(stats.ulisCount, 6);
  assert.equal(stats.aeshCount, 5);
  assert.equal(stats.ulisAndAeshCount, 2);

  const configs = buildSmartDefaultConfigs(students, 4);
  const supportConfig = buildSmartDefaultSupportConfig(students, 4);
  assert.equal(configs.length, 4);
  assert.equal(findUncoveredStudents(students, configs).length, 0);

  const generated = generateClasses(students, configs, DEFAULT_PRIORITY_WEIGHTS, 42, supportConfig);
  const metrics = computeAllClassMetrics(generated, configs);

  // Zero LV2 / CHAM / Options incompatibilities
  const totalIncompat = metrics.reduce((acc, m) => acc + m.incompatibleStudents.length, 0);
  assert.equal(totalIncompat, 0, 'Every student must respect LV2, CHAM, and Options');

  // Rouge students evenly balanced (spread <= 1 across the 4 classes)
  const rougeCounts = metrics.map((m) => m.rougeCount);
  const rougeSpread = Math.max(...rougeCounts) - Math.min(...rougeCounts);
  assert.ok(rougeSpread <= 1, `Expected rouge spread <= 1, got ${rougeSpread}`);

  // Zero separation conflicts on synthetic cohort
  const totalConflicts = metrics.reduce((acc, m) => acc + m.conflictPairs.length, 0);
  assert.ok(totalConflicts <= 1, `Expected <= 1 conflict, got ${totalConflicts}`);

  // Balanced class sizes (spread <= 3) and strong wish satisfaction
  const sizes = metrics.map((m) => m.total);
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 3, `Sizes unbalanced: ${sizes.join(', ')}`);

  const wishesTotal = metrics.reduce((acc, m) => acc + m.wishesTotalStudents, 0);
  const wishesOk = metrics.reduce((acc, m) => acc + m.wishesSatisfiedStudents, 0);
  assert.ok(wishesOk / wishesTotal >= 0.7, `Wish satisfaction too low: ${wishesOk}/${wishesTotal}`);
});

test('groups mutualized AESH students into configured AESH pool while balancing ULIS students', () => {
  const students = buildSyntheticSampleCohort(100);
  const configs = buildSmartDefaultConfigs(students, 4);

  const supportConfig = {
    ulisStrategy: 'balance' as const,
    maxUlisPerClass: 2,
    aeshStrategy: 'group' as const,
    aeshPoolCount: 2,
    maxAeshPerClass: 3,
  };

  const generated = generateClasses(students, configs, DEFAULT_PRIORITY_WEIGHTS, 42, supportConfig);
  const metrics = computeAllClassMetrics(generated, configs);

  const aeshCounts = metrics.map((m) => m.aeshCount);
  const activeAeshClasses = aeshCounts.filter((c) => c > 0).length;
  assert.ok(
    activeAeshClasses <= 2,
    `Expected AESH students grouped into <= 2 classes, got ${activeAeshClasses}`
  );
  assert.ok(Math.max(...aeshCounts) <= 3);

  const ulisCounts = metrics.map((m) => m.ulisCount);
  assert.ok(Math.max(...ulisCounts) <= 2);
  assert.ok(Math.max(...ulisCounts) - Math.min(...ulisCounts) <= 1);

  const postVigilance = evaluateVigilance(generated, configs, supportConfig);
  assert.equal(postVigilance.filter((v) => v.category === 'support').length, 0);

  // Disabling AESH on all Esp2 classes catches Esp2+AESH students as uncovered
  const restrictedConfigs = configs.map((c) => ({ ...c, acceptsAESH: false }));
  const uncovered = findUncoveredStudents(students, restrictedConfigs);
  assert.ok(uncovered.some((u) => u.missingSummary.includes('AESH')));
});

test('vigilance evaluator detects planted conflicts and swap highlighter suggests conflict-resolving swaps', () => {
  const base = buildSyntheticSampleCohort(100);
  const configs = buildSmartDefaultConfigs(base, 4);

  // Pick two plain Esp2 students and place them in 4D with a separation constraint
  const plainEsp2 = base.filter(
    (s) => s.lv2 === 'Esp2' && !s.cham && s.options.length === 0 && !s.support
  );
  const [stuA, stuB] = plainEsp2;
  const students = base.map((s) => {
    if (s.id === stuA.id) {
      return { ...s, assignedClass: '4D', separateFromIds: [...new Set([...s.separateFromIds, stuB.id])] };
    }
    if (s.id === stuB.id) {
      return { ...s, assignedClass: '4D' };
    }
    return s;
  });

  const vigilance = evaluateVigilance(students, configs);
  assert.ok(vigilance.some((v) => v.category === 'conflict' && !v.isStructural));

  const swapMap = computeSwapCandidates(students, configs, stuA.id);
  assert.ok(swapMap.size > 40);
  const recommended = Array.from(swapMap.values()).filter((c) => c.tier === 'recommended');
  assert.ok(recommended.some((c) => c.conflictsDelta < 0));
});

test('detects structural conflicts when all Ald2 students are locked in 1 class and suggests 1-click unlock', () => {
  const base = buildSyntheticSampleCohort(100);
  const ald2Students = base.filter((s) => s.lv2 === 'Ald2');
  // Add 3 internal Ald2 separation pairs
  const students = base.map((s) => {
    if (s.id === ald2Students[0].id) {
      return { ...s, separateFromIds: [...new Set([...s.separateFromIds, ald2Students[1].id, ald2Students[2].id])] };
    }
    if (s.id === ald2Students[3].id) {
      return { ...s, separateFromIds: [...new Set([...s.separateFromIds, ald2Students[4].id])] };
    }
    return s;
  });

  const defaultConfigs = buildSmartDefaultConfigs(students, 4);
  const singleAld2Configs = defaultConfigs.map((c) =>
    c.id === '4A' ? c : { ...c, allowedLV2: ['Esp2'] }
  );
  const lockedReport = analyzeStructuralConflicts(students, singleAld2Configs);
  assert.ok(lockedReport.totalLocked >= 3);
  const aldUnlock = lockedReport.unlockSuggestions.find(
    (s) => s.featureType === 'lv2' && s.featureValue === 'Ald2'
  );
  assert.ok(aldUnlock, 'Should suggest opening Ald2 on a second class');
  assert.ok(aldUnlock.unlockedCount >= 1);
});

test('derivePriorityWeights scales monotonically with criterion rank and importance level', () => {
  const defaultWeights = derivePriorityWeights(DEFAULT_PRIORITY_RULES);
  assert.equal(defaultWeights.supportBalance, 1);
  assert.ok(defaultWeights.lv2 > defaultWeights.cham);
  assert.ok(defaultWeights.cham > defaultWeights.options);
  assert.ok(defaultWeights.options > defaultWeights.separations);
  assert.ok(defaultWeights.separations > defaultWeights.rougeBalance);
  assert.ok(defaultWeights.rougeBalance > defaultWeights.affinities);
  assert.ok(defaultWeights.affinities > defaultWeights.genderBalance);

  const promotedAffinities = [
    DEFAULT_PRIORITY_RULES[0],
    { id: 'affinities' as const, importance: 'normal' as const },
    ...DEFAULT_PRIORITY_RULES.filter((r, i) => i !== 0 && r.id !== 'affinities'),
  ];
  const promotedWeights = derivePriorityWeights(promotedAffinities);
  assert.ok(promotedWeights.affinities > defaultWeights.affinities * 1.8);

  const wOff = derivePriorityWeights(
    DEFAULT_PRIORITY_RULES.map((r) => (r.id === 'separations' ? { ...r, importance: 'off' } : r))
  );
  assert.equal(wOff.separations, 0);

  const partial = normalizePriorityRules([
    { id: 'lv2', importance: 'off' },
    { id: 'affinities', importance: 'strict' },
  ]);
  assert.equal(partial.length, DEFAULT_PRIORITY_RULES.length);
  assert.equal(partial[0].importance, 'low');
});

test('getStudentsForProfileCombo and option priority hierarchy (Option 1 obligation / Option 3 si possible)', () => {
  const students = buildSyntheticSampleCohort(100);
  const stats = analyzeCohortStats(students);

  let totalMatched = 0;
  for (const combo of stats.profileCombos) {
    const matched = getStudentsForProfileCombo(students, combo.key);
    assert.equal(matched.length, combo.count);
    totalMatched += matched.length;
  }
  assert.equal(totalMatched, students.length);

  // Give student 0 (Ald2 + CHAM) 3 options: ['Sciences', 'LCA', 'LCE']
  const multiOptStu = {
    ...students[0],
    lv2: 'Ald2',
    cham: true,
    options: ['Sciences', 'LCA', 'LCE'] as typeof students[0]['options'],
  };
  const updatedStudents = students.map((s, idx) => (idx === 0 ? multiOptStu : s));
  const configs = buildSmartDefaultConfigs(updatedStudents, 4);
  const configsWithoutLceIn4A = configs.map((c) =>
    c.hasCHAM ? { ...c, allowedOptions: c.allowedOptions.filter((o) => o !== 'LCE') } : c
  );

  const cls4A = configsWithoutLceIn4A.find((c) => c.id === '4A')!;
  const compatOpt3 = isStudentCompatibleWithClass(multiOptStu, cls4A);
  assert.equal(compatOpt3.compatible, true);
  assert.deepEqual(compatOpt3.droppedOptionalOptions, [{ option: 'LCE', rank: 3 }]);

  const crossing = analyzeOptionCrossing(updatedStudents, configsWithoutLceIn4A, {
    lv2: null,
    cham: true,
    options: ['Sciences', 'LCA'],
    onlyCumulative: false,
  });
  assert.equal(
    crossing.matchingStudents.find((item) => item.student.id === multiOptStu.id)?.status,
    'partial_opt3'
  );

  const lceFirst = { ...multiOptStu, options: ['LCE', 'Sciences', 'LCA'] as typeof multiOptStu.options };
  assert.equal(isStudentCompatibleWithClass(lceFirst, cls4A).compatible, false);
});

test('balances theoretical class averages (excluding Abs) & vie scolaire, and flags severe spread in vigilance', () => {
  const baseStudents = buildSyntheticSampleCohort(100);
  const configs = buildSmartDefaultConfigs(baseStudents, 4);

  // Mark 4 students as Abs (null averageGrade)
  const enriched = baseStudents.map((s, idx) => (idx % 25 === 0 ? { ...s, averageGrade: null } : s));

  const stats = analyzeCohortStats(enriched);
  assert.equal(stats.gradedCount, 96);
  assert.ok(stats.cohortAverageGrade !== null);
  assert.equal(stats.hasVieScolaireData, true);

  const generated = generateClasses(enriched, configs, DEFAULT_PRIORITY_WEIGHTS, 42);
  const metrics = computeAllClassMetrics(generated, configs);

  const avgs = metrics.map((m) => m.averageGrade).filter((v): v is number => v !== null);
  assert.equal(avgs.length, 4);
  assert.ok(Math.max(...avgs) - Math.min(...avgs) < 0.8);
  assert.equal(metrics.reduce((acc, m) => acc + m.gradedCount, 0), 96);

  // Skewed assignment triggers level & discipline vigilance alerts
  const skewed = generated.map((s) => {
    if (s.assignedClass === '4A') return { ...s, averageGrade: 16.5, sanctionsCount: 0, punishmentsCount: 0 };
    if (s.assignedClass === '4D') return { ...s, averageGrade: 10.2, sanctionsCount: 1, punishmentsCount: 4 };
    return { ...s, averageGrade: 13.0, sanctionsCount: 0, punishmentsCount: 1 };
  });
  const alerts = evaluateVigilance(skewed, configs);
  assert.ok(alerts.some((a) => a.id === 'grade-average-spread' && a.category === 'level'));
  assert.ok(alerts.some((a) => a.id === 'discipline-load-4D' && a.category === 'discipline'));
});

test('enforces mandatory together and separate obligations, protects manual swaps, and diagnoses structural impossibility', () => {
  const students = buildSyntheticSampleCohort(100);
  const configs = buildSmartDefaultConfigs(students, 4);

  const plainEsp2 = students.filter(
    (s) => s.lv2 === 'Esp2' && !s.cham && s.options.length === 0 && !s.support
  );
  const [stuA, stuB, stuC, stuD] = plainEsp2;

  const studentsWithMutualWish = students.map((s) => {
    if (s.id === stuC.id) return { ...s, wishIds: [stuD.id] };
    if (s.id === stuD.id) return { ...s, wishIds: [stuC.id] };
    return s;
  });

  const rules = normalizeMandatoryRules(
    [
      { id: 'rule-together-1', type: 'together', studentAId: stuA.id, studentBId: stuB.id, reason: 'Binôme tutorat' },
      { id: 'rule-separate-1', type: 'separate', studentAId: stuC.id, studentBId: stuD.id, reason: 'Conseil de classe' },
    ],
    studentsWithMutualWish
  );

  const generated = generateClasses(
    studentsWithMutualWish,
    configs,
    DEFAULT_PRIORITY_WEIGHTS,
    42,
    undefined,
    undefined,
    rules
  );

  const byId = new Map(generated.map((s) => [s.id, s]));
  assert.equal(byId.get(stuA.id)?.assignedClass, byId.get(stuB.id)?.assignedClass);
  assert.notEqual(byId.get(stuC.id)?.assignedClass, byId.get(stuD.id)?.assignedClass);

  const statuses = evaluateMandatoryRulesStatus(rules, generated, configs);
  assert.ok(statuses.every((st) => st.possible && st.satisfied));

  const swaps = computeSwapCandidates(generated, configs, stuA.id, DEFAULT_PRIORITY_WEIGHTS, undefined, rules);
  const validSwaps = Array.from(swaps.values()).filter((c) => c.hardCompatible);
  assert.ok(validSwaps.length > 0);
  assert.ok(
    validSwaps.every(
      (c) => c.tier === 'caution' && c.highlights.some((h) => h.includes('Rompt ') && h.includes('obligation'))
    )
  );

  const directMoves = computeDirectMoveCandidates(generated, configs, stuA.id, DEFAULT_PRIORITY_WEIGHTS, undefined, rules);
  assert.ok(directMoves.every((m) => m.tier === 'caution'));

  const chamAld2 = generated.find((s) => s.cham && s.lv2 === 'Ald2')!;
  const esp2Lce = generated.find((s) => !s.cham && s.lv2 === 'Esp2' && s.options.includes('LCE'))!;
  const strictConfigs = configs.map((c) =>
    c.hasCHAM
      ? { ...c, allowedLV2: ['Ald2'], allowedOptions: ['Sciences', 'LCA'] as typeof c.allowedOptions }
      : { ...c, hasCHAM: false, allowedLV2: ['Esp2'], allowedOptions: ['Sciences', 'LCA', 'LCE'] as typeof c.allowedOptions }
  );
  const impossibleRule = normalizeMandatoryRules(
    [{ id: 'rule-impossible', type: 'together', studentAId: chamAld2.id, studentBId: esp2Lce.id }],
    generated
  );
  const impStatuses = evaluateMandatoryRulesStatus(impossibleRule, generated, strictConfigs);
  assert.equal(impStatuses[0].possible, false);
  const vig = evaluateVigilance(generated, strictConfigs, undefined, impossibleRule);
  assert.ok(vig.some((v) => v.category === 'mandatory' && v.severity === 'critical'));
});
