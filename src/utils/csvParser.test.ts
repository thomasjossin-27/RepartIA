import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergePronoteMatrixIntoStudents,
  parseCsvToStudents,
  resolveNameToStudentId,
} from './csvParser';
import { buildSyntheticCsvText } from './syntheticCohort';

test('parses synthetic 100-student CSV with normalized fields, options, and links', () => {
  const csvText = buildSyntheticCsvText(100);
  const students = parseCsvToStudents(csvText);

  assert.equal(students.length, 100);
  assert.ok(students.some((s) => s.lv2 === 'Ald2'));
  assert.ok(students.some((s) => s.lv2 === 'Esp2'));
  assert.ok(students.some((s) => s.cham));
  assert.ok(students.some((s) => s.isRouge));
  assert.ok(students.some((s) => s.support.includes('ULIS')));
  assert.ok(students.some((s) => s.support.includes('AESH')));
  assert.ok(students.some((s) => s.wishIds.length > 0));
  assert.ok(students.some((s) => s.separateFromIds.length > 0));
});

test('parses quoted levels, remark separations ("PAS AVEC ..."), and resolves French nicknames/accents', () => {
  const csv = [
    'Classe;Nom;Prénom;Sexe;Rouge;Niveau;LV2;CHAM;Option 1;Option 2;Option 3;ULIS / AESH;Division précédente;Même classe que;Pas même classe que;Remarques',
    '4A;MOREAU;Camille;F;;"""+""";Ald2;CHAM;Sciences;LCA;LCE;;5A;Léo;Lucas;PAS AVEC LUCAS !',
    '4A;DUPONT;Lucas;M;Rouge;"""-""";Esp2;;;;;AESH;5B;;;',
    '4B;LAURENT;Léo;M;;"""=""";Esp2;;;;;;5C;Camille;;PAS AVEC LUCAS !',
    '4C;SIMON;Chloé;F;;"""+""";Ald2;;LCE;;;;5D;Camille M;;',
  ].join('\n');

  const students = parseCsvToStudents(csv);
  assert.equal(students.length, 4);

  const camille = students.find((s) => s.lastName === 'MOREAU')!;
  const lucas = students.find((s) => s.lastName === 'DUPONT')!;
  const leo = students.find((s) => s.lastName === 'LAURENT')!;
  const chloe = students.find((s) => s.lastName === 'SIMON')!;

  assert.equal(camille.level, '+');
  assert.equal(camille.cham, true);
  assert.deepEqual(camille.options, ['Sciences', 'LCA', 'LCE']);
  assert.ok(camille.separateFromIds.includes(lucas.id));
  assert.ok(leo.separateFromIds.includes(lucas.id), 'Remark "PAS AVEC LUCAS !" must resolve to Lucas');
  assert.equal(lucas.isRouge, true);
  assert.equal(lucas.level, '-');
  assert.equal(lucas.support, 'AESH');

  assert.equal(resolveNameToStudentId('Camille M', students), camille.id);
  assert.equal(resolveNameToStudentId('Chloe', students), chloe.id);
  assert.equal(resolveNameToStudentId('Leo', students), leo.id);
});

test('parses custom CSV with title banner above headers, combined Options column, and AESH mutualisé', () => {
  const customCsv = [
    'Export Collège — Liste élèves 4e fictive;;;;;;;',
    'Nom;Prénom;Genre;LV2;Options;Comportement;Dispositif;À séparer',
    'DUPONT;Clara;Fille;Allemand;CHAM, Sciences, Latin;Normal;;MARTIN Léo',
    'MARTIN;Léo;Garçon;Espagnol;Euro;Rouge;AESH mutualisé;',
    'BERNARD;Inès;F;Esp2;Sciences;Normal;ULIS + AESH;',
  ].join('\n');

  const students = parseCsvToStudents(customCsv);
  assert.equal(students.length, 3);

  const clara = students.find((s) => s.lastName === 'DUPONT')!;
  const leo = students.find((s) => s.lastName === 'MARTIN')!;
  const ines = students.find((s) => s.lastName === 'BERNARD')!;

  assert.equal(clara.gender, 'F');
  assert.equal(clara.lv2, 'Ald2');
  assert.equal(clara.cham, true);
  assert.deepEqual(clara.options, ['Sciences', 'LCA']);
  assert.equal(clara.assignedClass, '');
  assert.ok(clara.separateFromIds.includes(leo.id));

  assert.equal(leo.gender, 'M');
  assert.equal(leo.lv2, 'Esp2');
  assert.deepEqual(leo.options, ['LCE']);
  assert.equal(leo.isRouge, true);
  assert.equal(leo.support, 'AESH mutualisé');

  assert.equal(ines.support, 'ULIS + AESH');
  assert.deepEqual(ines.options, ['Sciences']);
});

test('parses direct Pronote export CSV (Moy. gén., Abs, vie scolaire, summary row skipped)', () => {
  const pronoteCsv = [
    "Classes;Élèves;Né(e) le;Régimes;Moy. gén.;Notes >= Moy;Notes < Moy;1/2j d'abs.;Retards;Punitions;Sanctions",
    '4A;MARTIN Hugo;29/03/2011;EXTERNE LIBRE;Abs;-;-;85;-;-;-',
    '4A;LEFEBVRE Camille;25/06/2013;DEMI-PENSIONNAIRE;18,87;46;2;-;-;-;-',
    '4B;DURAND Paul Henri;22/07/2013;DEMI-PENSIONNAIRE;9,17;6;27;36;5;14;1',
    '4C;PETIT Noah;16/05/2013;EXTERNE LIBRE;-;-;-;16;-;-;-',
    '4 classes;101 élèves;;;13,03;2 133;1 793;928;745;171;19',
  ].join('\n');

  const students = parseCsvToStudents(pronoteCsv);
  assert.equal(students.length, 4, 'Summary row "4 classes / 101 élèves" must be skipped');

  const hugo = students.find((s) => s.lastName === 'MARTIN')!;
  assert.equal(hugo.averageGrade, null);
  assert.equal(hugo.absencesHalfDays, 85);
  assert.equal(hugo.sanctionsCount, 0);

  const camille = students.find((s) => s.lastName === 'LEFEBVRE')!;
  assert.equal(camille.averageGrade, 18.87);
  assert.equal(camille.level, '+');

  const paul = students.find((s) => s.lastName === 'DURAND')!;
  assert.equal(paul.firstName, 'Paul Henri');
  assert.equal(paul.averageGrade, 9.17);
  assert.equal(paul.level, '-');
  assert.equal(paul.punishmentsCount, 14);
  assert.equal(paul.sanctionsCount, 1);

  const noah = students.find((s) => s.lastName === 'PETIT')!;
  assert.equal(noah.averageGrade, null);
  assert.equal(noah.absencesHalfDays, 16);
});

test('merges Pronote matrix into existing synthetic cohort while preserving options, CHAM, wishes, and adding new arrivals', () => {
  const existing = parseCsvToStudents(buildSyntheticCsvText(40));
  const firstCham = existing.find((s) => s.cham)!;
  const secondStu = existing[5];

  const pronoteMatrix = [
    ['Classes', 'Élèves', 'Moy. gén.', "1/2j d'abs.", 'Retards', 'Punitions', 'Sanctions'],
    [firstCham.assignedClass, firstCham.fullName, '18,45', '-', '-', '-', '-'],
    [secondStu.assignedClass, secondStu.fullName, '9,15', '12', '4', '8', '1'],
    ['4B', 'NOUVEAU ARRIVANT Sacha', '11,50', '3', '1', '-', '-'],
    ['4 classes', '41 élèves', '13,03', '200', '100', '40', '5'],
  ];

  const merged = mergePronoteMatrixIntoStudents(existing, pronoteMatrix);
  assert.equal(merged.hasGrades, true);
  assert.equal(merged.hasVieScolaire, true);
  assert.equal(merged.matchedCount, 2);
  assert.equal(merged.addedCount, 1);

  const updatedCham = merged.students.find((s) => s.id === firstCham.id)!;
  assert.equal(updatedCham.averageGrade, 18.45);
  assert.equal(updatedCham.cham, true, 'Existing CHAM flag must be preserved');

  const newArrival = merged.students.find((s) => s.lastName === 'NOUVEAU ARRIVANT');
  assert.ok(newArrival, 'Active mid-year arrival from Pronote must be added');
  assert.equal(newArrival.assignedClass, '4B');
  assert.equal(newArrival.averageGrade, 11.5);
});
