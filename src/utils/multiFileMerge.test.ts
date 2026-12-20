import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedStudentsFromSources,
  parseAffinitiesSourceMatrix,
  parseOptionsSourceMatrix,
  parseResultsSourceMatrix,
} from './multiFileMerge';
import {
  analyzeCohortStats,
  buildSmartDefaultConfigs,
  buildSmartDefaultSupportConfig,
  computeAllClassMetrics,
  DEFAULT_BALANCE_TARGETS,
  DEFAULT_PRIORITY_RULES,
  derivePriorityWeights,
  generateClasses,
} from './classEngine';
import { buildSyntheticSampleCohort } from './syntheticCohort';

test('reconciles 3 synthetic sources (Résultats + Options + Affinités), handles mid-year arrivals & Sortie rows, and generates balanced classes', () => {
  const base = buildSyntheticSampleCohort(60);

  // Build synthetic Results matrix (first 58 students, leaving 2 active mid-year arrivals only in Options)
  const resultsMatrix: string[][] = [
    ['Classes', 'Élèves', 'Né(e) le', 'Moy. gén.', "1/2j d'abs.", 'Retards', 'Punitions', 'Sanctions'],
    ...base.slice(0, 58).map((s, idx) => [
      s.assignedClass,
      s.fullName,
      `${String((idx % 28) + 1).padStart(2, '0')}/05/2013`,
      idx === 0 ? 'Abs' : String(s.averageGrade ?? 12.5).replace('.', ','),
      String(s.absencesHalfDays ?? 0),
      String(s.tardiesCount ?? 0),
      String(s.punishmentsCount ?? 0),
      String(s.sanctionsCount ?? 0),
    ]),
  ];

  // Build synthetic Options matrix (all 60 active + 1 departed Sortie row + 1 class-switch duplicate)
  const optionsMatrix: string[][] = [
    ['Élève', 'Né(e) le', 'Groupes', "Projet d'accompagnement", 'Entrée', 'Sortie', 'Option 1', 'Option 2', 'Option 3'],
    ...base.map((s, idx) => {
      const groups: string[] = [`${s.assignedClass} Gp1`];
      if (s.cham) groups.push('4° CHAM');
      if (s.options.includes('Sciences')) groups.push('4SEF');
      if (s.options.includes('LCA')) groups.push('4LCA');
      if (s.options.includes('LCE')) groups.push('4LCE');
      return [
        s.fullName,
        `${String((idx % 28) + 1).padStart(2, '0')}/05/2013`,
        groups.join(', '),
        s.support.includes('ULIS') ? 'PPS - Médical, ULIS' : '',
        idx >= 58 ? '16/12/2026' : '01/09/2026',
        '',
        'ANGLAIS LV1',
        s.lv2 === 'Ald2' ? 'ALLEMAND LV2' : 'ESPAGNOL LV2',
        s.options.includes('LCA') ? 'LCA LATIN' : '',
      ];
    }),
    // Departed student (must be skipped)
    ['PARTI ANCIEN Tom', '12/12/2012', '4B ESP, 4B Gp2', '', '01/09/2026', '04/10/2026', 'ANGLAIS LV1', 'ESPAGNOL LV2', ''],
  ];

  // Build synthetic Affinities matrix (first 40 students + 2 extra unmatched students)
  const affinitiesMatrix: string[][] = [
    ['Classe', 'Nom', 'Prénom', 'Sexe', 'ULIS / AESH', 'Même classe que', 'Pas même classe que', 'Remarques'],
    ...base.slice(0, 40).map((s) => [
      s.assignedClass,
      s.lastName,
      s.firstName,
      s.gender,
      s.support,
      s.wishesRaw.join(', '),
      s.separationsRaw.join(', '),
      '',
    ]),
    ['4A', 'EXTERNE', 'Alice', 'F', '', '', '', ''],
    ['4B', 'EXTERNE', 'Théo', 'M', '', '', '', ''],
  ];

  const pRes = parseResultsSourceMatrix(resultsMatrix, 'Resultats_fictifs.pdf');
  const pOpt = parseOptionsSourceMatrix(optionsMatrix, 'Options_fictives.pdf');
  const pAff = parseAffinitiesSourceMatrix(affinitiesMatrix, 'Affinites_fictives.pdf');

  assert.equal(pRes.records.length, 58);
  assert.equal(pOpt.records.length, 61);
  assert.equal(pAff.records.length, 42);
  assert.equal(pRes.records.filter((r) => r.birthDate.length > 0).length, 58);
  assert.equal(pOpt.records.filter((r) => r.birthDate.length > 0).length, 61);

  const built = buildUnifiedStudentsFromSources({
    results: pRes,
    options: pOpt,
    affinities: pAff,
    includeExtraStudents: false,
  });

  // 58 Results + 2 active mid-year Options arrivals auto-included = 60 (departed row skipped!)
  assert.equal(built.report.anchorSource, 'results');
  assert.equal(built.report.totalUnified, 60);
  assert.equal(built.report.resultsMatched, 58);
  assert.equal(built.report.optionsMatched, 60);
  assert.equal(built.report.activeOptionsAddedNames.length, 2);
  assert.equal(built.report.affinitiesMatched, 40);
  assert.equal(built.report.unmatchedInAffinities.length, 2);
  assert.ok(!built.students.some((s) => s.lastName.includes('PARTI')));

  // Verify no medical PAI/PPS strings leak into student support field (only functional ULIS/AESH)
  for (const s of built.students) {
    assert.ok(!/médical|pai|pps|mdph/i.test(s.support), `Unexpected medical info in support: ${s.support}`);
  }

  // Generate balanced classes from unified base
  const stats = analyzeCohortStats(built.students);
  assert.equal(stats.total, 60);
  const configs = buildSmartDefaultConfigs(built.students, 3);
  const supportCfg = buildSmartDefaultSupportConfig(built.students, 3);
  const weights = derivePriorityWeights(DEFAULT_PRIORITY_RULES);
  const generated = generateClasses(
    built.students,
    configs,
    weights,
    42,
    supportCfg,
    DEFAULT_BALANCE_TARGETS
  );
  const metrics = computeAllClassMetrics(generated, configs);
  assert.equal(metrics.reduce((acc, m) => acc + m.incompatibleStudents.length, 0), 0);

  const grades = metrics.map((m) => m.averageGrade ?? 0);
  assert.ok(Math.max(...grades) - Math.min(...grades) <= 0.6);

  // Including extra students appends the 2 Affinities-only records
  const withExtras = buildUnifiedStudentsFromSources({
    results: pRes,
    options: pOpt,
    affinities: pAff,
    includeExtraStudents: true,
  });
  assert.equal(withExtras.students.length, 62);
  assert.equal(withExtras.report.extraIncludedCount, 2);

  // 2-file partial import (Options + Affinities without Results) skips departed Sortie rows
  const twoFile = buildUnifiedStudentsFromSources({
    options: pOpt,
    affinities: pAff,
  });
  assert.equal(twoFile.report.anchorSource, 'options');
  assert.equal(twoFile.report.departedSkippedCount, 1);
  assert.equal(twoFile.report.totalUnified, 60);
});
