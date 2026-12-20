import type { AcademicLevel, Gender, SchoolOption, Student } from '../types/school';
import { levelFromAverageGrade, resolveAllStudentLinks } from './csvParser';

// 100% synthetic French names (no real students, strictly for testing & demo)
const SYNTHETIC_LAST_NAMES = [
  'MOREAU', 'LAURENT', 'SIMON', 'MICHEL', 'LEFEBVRE', 'LEROY', 'ROUX', 'DAVID', 'BERTRAND', 'MOREL',
  'FOURNIER', 'GIRARD', 'BONNET', 'DUPONT', 'LAMBERT', 'FONTAINE', 'ROUSSEAU', 'VINCENT', 'MULLER', 'LEFEVRE',
  'FAURE', 'ANDRE', 'MERCIER', 'BLANC', 'GUERIN', 'BOYER', 'GARNIER', 'CHEVALIER', 'FRANCOIS', 'LEGRAND',
  'GAUTHIER', 'GARCIA', 'PERRIN', 'ROBIN', 'CLEMENT', 'MORIN', 'NICOLAS', 'HENRY', 'ROUSSEL', 'MATHIEU',
  'GAUTIER', 'MASSON', 'MARCHAND', 'DUVAL', 'DENIS', 'DUMONT', 'MARIE', 'LEMAIRE', 'NOEL', 'MEYER',
  'DUFOUR', 'MEUNIER', 'BRUN', 'BLANCHARD', 'GIRAUD', 'JOLY', 'RIVIERE', 'LUCAS', 'BRUNET', 'GAILLARD',
  'BARBIER', 'ARNAUD', 'MARTINEZ', 'GERARD', 'ROCHE', 'RENARD', 'SCHMITT', 'ROY', 'LEROUX', 'COLIN',
  'VIDAL', 'CARON', 'PICARD', 'ROGER', 'FABRE', 'AUBERT', 'LEMOINE', 'RENAUD', 'DUMAS', 'LACROIX',
  'OLIVIER', 'PHILIPPE', 'BOURGEOIS', 'PIERRE', 'BENOIT', 'REY', 'LECLERC', 'PAYET', 'ROLLAND', 'LECLERCQ',
  'GUILLAUME', 'LECOMTE', 'LOPEZ', 'JEAN', 'DUPUY', 'GUILLOT', 'HUBERT', 'BERGER', 'CARPENTIER', 'SANCHEZ',
];

const FEMALE_FIRST_NAMES = [
  'Camille', 'Léa', 'Chloé', 'Manon', 'Inès', 'Jade', 'Louise', 'Alice', 'Lina', 'Zoé',
  'Emma', 'Mila', 'Sarah', 'Clara', 'Anna', 'Eva', 'Juliette', 'Romane', 'Agathe', 'Elena',
  'Margaux', 'Nora', 'Yasmine', 'Sofia', 'Ambre', 'Jeanne', 'Océane', 'Célia', 'Maëlle', 'Pauline',
  'Lucie', 'Nina', 'Salomé', 'Noémie', 'Apolline', 'Mélissa', 'Victoire', 'Iris', 'Aya', 'Lola',
  'Elsa', 'Héloïse', 'Capucine', 'Thaïs', 'Soline', 'Louna', 'Roxane', 'Anaïs', 'Clémence', 'Alicia',
];

const MALE_FIRST_NAMES = [
  'Lucas', 'Hugo', 'Gabriel', 'Léo', 'Raphaël', 'Arthur', 'Louis', 'Jules', 'Adam', 'Maël',
  'Noah', 'Liam', 'Ethan', 'Nathan', 'Paul', 'Théo', 'Sacha', 'Gabin', 'Enzo', 'Nolan',
  'Tom', 'Malo', 'Victor', 'Martin', 'Antoine', 'Baptiste', 'Clément', 'Maxime', 'Rayan', 'Yanis',
  'Kylian', 'Mathis', 'Axel', 'Robin', 'Samuel', 'Valentin', 'Romain', 'Adrien', 'Eliott', 'Ilyes',
  'Marius', 'Côme', 'Basile', 'Noé', 'Léon', 'Aubin', 'Félix', 'Nino', 'Simon', 'Oscar',
];

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Generates a realistic, 100% fictional 4e cohort (default 100 students) for local testing
 * and demonstration — strictly zero real student data (RGPD-compliant by design).
 */
export function buildSyntheticSampleCohort(count = 100): Student[] {
  const rand = seededRandom(202604);
  const classNames = ['4A', '4B', '4C', '4D'];
  const prevClasses = ['5A', '5B', '5C', '5D'];

  const students: Student[] = [];
  let femaleIdx = 0;
  let maleIdx = 0;

  for (let i = 0; i < count; i++) {
    const gender: Gender = i % 2 === 0 ? 'F' : 'M';
    const lastName = SYNTHETIC_LAST_NAMES[i % SYNTHETIC_LAST_NAMES.length];
    const firstName =
      gender === 'F'
        ? FEMALE_FIRST_NAMES[femaleIdx++ % FEMALE_FIRST_NAMES.length]
        : MALE_FIRST_NAMES[maleIdx++ % MALE_FIRST_NAMES.length];
    const fullName = `${lastName} ${firstName}`;

    // Realistic distribution: 18 Ald2, 82 Esp2
    const isAld2 = i < 18;
    const lv2 = isAld2 ? 'Ald2' : 'Esp2';

    // 13 CHAM students (8 Ald2 + 5 Esp2)
    const cham = (i >= 0 && i < 8) || (i >= 18 && i < 23);

    // Options: Sciences (~19), LCA (~17), LCE (~14), with a few dual-option profiles
    const options: SchoolOption[] = [];
    if (i % 5 === 1 && options.length < 2) options.push('Sciences');
    if (isAld2 && i % 3 === 0) options.push('LCA');
    else if (!isAld2 && i >= 24 && i < 36) options.push('LCA');
    if (!cham && i >= 40 && i < 54) options.push('LCE');

    // ULIS (6) and AESH (5, 2 overlapping with ULIS)
    let support = '';
    if (i === 25 || i === 33) support = 'ULIS + AESH';
    else if (i === 55 || i === 62 || i === 71 || i === 82) support = 'ULIS';
    else if (i === 44 || i === 68 || i === 91) support = 'AESH';

    // Realistic grades centered around 13.0 with spread [7.2, 19.3]
    const rawGrade =
      (cham ? 14.4 : 11.4) +
      (rand() + rand() - 1) * 4.6 +
      (support.includes('ULIS') ? -2.2 : 0);
    const averageGrade = Math.round(Math.min(19.4, Math.max(6.8, rawGrade)) * 100) / 100;
    const level: AcademicLevel = levelFromAverageGrade(averageGrade);

    // Vie scolaire & Rouge profiles (~14 Rouge students)
    const isHardBehavior =
      i === 19 ||
      i === 27 ||
      i === 34 ||
      i === 41 ||
      i === 48 ||
      i === 53 ||
      i === 60 ||
      i === 66 ||
      i === 73 ||
      i === 79 ||
      i === 84 ||
      i === 89 ||
      i === 94 ||
      i === 98;

    const sanctionsCount = isHardBehavior ? (i % 3 === 0 ? 2 : 1) : 0;
    const punishmentsCount = isHardBehavior
      ? 4 + Math.floor(rand() * 8)
      : Math.floor(rand() * 3);
    const absencesHalfDays = isHardBehavior
      ? 6 + Math.floor(rand() * 20)
      : Math.floor(rand() * 8);
    const tardiesCount = isHardBehavior
      ? 3 + Math.floor(rand() * 14)
      : Math.floor(rand() * 5);

    let assignedClass: string;
    if (isAld2 && cham) {
      assignedClass = '4A';
    } else if (isAld2) {
      assignedClass = i % 2 === 0 ? '4A' : '4B';
    } else if (cham) {
      assignedClass = '4C';
    } else if (options.includes('LCE')) {
      assignedClass = i % 2 === 0 ? '4B' : '4C';
    } else if (options.includes('LCA')) {
      assignedClass = i % 3 === 0 ? '4A' : '4D';
    } else {
      assignedClass = classNames[i % classNames.length];
    }
    const previousClass = prevClasses[(i * 3 + 1) % prevClasses.length];

    students.push({
      id: `syn-${String(i + 1).padStart(3, '0')}`,
      assignedClass,
      initialClass: assignedClass,
      lastName,
      firstName,
      fullName,
      gender,
      isRouge: isHardBehavior,
      level,
      lv2,
      cham,
      options,
      support,
      previousClass,
      wishesRaw: [],
      wishIds: [],
      separationsRaw: [],
      separateFromIds: [],
      remarks: '',
      averageGrade,
      absencesHalfDays,
      tardiesCount,
      punishmentsCount,
      sanctionsCount,
    });
  }

  // Add realistic affinity wishes (~72% of students have 1-2 wishes)
  for (let i = 0; i < students.length; i++) {
    if (i % 4 === 3) continue; // ~25% without wishes
    const peer1 = students[(i + 1) % students.length];
    const peer2 = students[(i + 4) % students.length];
    const wishes: string[] = [peer1.fullName];
    if (i % 3 === 0 && peer2.id !== students[i].id) {
      wishes.push(peer2.fullName);
    }
    students[i].wishesRaw = wishes;
  }

  // Add realistic separation constraints (14 pairs across the cohort)
  const separationPairs: Array<[number, number]> = [
    [2, 5],
    [19, 27],
    [27, 34],
    [34, 41],
    [41, 48],
    [48, 53],
    [53, 60],
    [60, 66],
    [66, 73],
    [73, 79],
    [79, 84],
    [84, 89],
    [89, 94],
    [20, 22],
  ];

  for (const [idxA, idxB] of separationPairs) {
    if (idxA < students.length && idxB < students.length) {
      students[idxA].separationsRaw.push(students[idxB].fullName);
    }
  }

  return resolveAllStudentLinks(students);
}

/**
 * Generates a synthetic semicolon CSV matching the classic Répartia table structure
 * (for unit tests without any real student PII).
 */
export function buildSyntheticCsvText(count = 100): string {
  const students = buildSyntheticSampleCohort(count);
  const header = [
    'Classe',
    'Nom',
    'Prénom',
    'Sexe',
    'Rouge',
    'Niveau',
    'LV2',
    'CHAM',
    'Option 1',
    'Option 2',
    'ULIS / AESH',
    'Division précédente',
    'Même classe que',
    'Pas même classe que',
    'Remarques',
  ].join(';');

  const lines = students.map((s) =>
    [
      s.assignedClass,
      s.lastName,
      s.firstName,
      s.gender,
      s.isRouge ? 'Rouge' : '',
      s.level,
      s.lv2,
      s.cham ? 'CHAM' : '',
      s.options[0] ?? '',
      s.options[1] ?? '',
      s.support,
      s.previousClass,
      s.wishesRaw.join(', '),
      s.separationsRaw.join(', '),
      s.remarks,
    ].join(';')
  );

  return [header, ...lines].join('\n');
}
