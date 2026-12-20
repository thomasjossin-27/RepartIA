import type {
  AiVigilanceReport,
  ClassMetrics,
  SupportConfig,
  VigilanceItem,
} from '../types/school';

/**
 * 100% local, deterministic arbitration engine replacing external cloud AI diagnostics.
 * Inspects class metrics, vigilance items, and ULIS/AESH settings to produce a concise
 * executive summary and 3 to 4 concrete, prioritized actions with zero network calls.
 */
export function buildLocalVigilanceReport(
  metrics: ClassMetrics[],
  vigilanceItems: VigilanceItem[],
  supportConfig: SupportConfig
): AiVigilanceReport {
  const priorities: AiVigilanceReport['priorities'] = [];

  const mandatoryAlerts = vigilanceItems.filter((v) => v.category === 'mandatory');
  const conflictAlerts = vigilanceItems.filter((v) => v.category === 'conflict');
  const evitableConflicts = conflictAlerts.filter((v) => !v.isStructural);
  const structuralConflicts = conflictAlerts.filter((v) => v.isStructural);
  const optionAlerts = vigilanceItems.filter((v) => v.category === 'incompatibility');
  const balanceAlerts = vigilanceItems.filter(
    (v) =>
      v.category === 'rouge' ||
      v.category === 'discipline' ||
      v.category === 'gender' ||
      v.category === 'size' ||
      v.category === 'level'
  );
  const supportAlerts = vigilanceItems.filter((v) => v.category === 'support');
  const wishAlerts = vigilanceItems.filter((v) => v.category === 'affinity');

  const totalStudents = metrics.reduce((acc, m) => acc + m.total, 0);
  const totalWishes = metrics.reduce((acc, m) => acc + m.wishesTotalStudents, 0);
  const wishesOk = metrics.reduce((acc, m) => acc + m.wishesSatisfiedStudents, 0);
  const wishesPct = totalWishes > 0 ? Math.round((wishesOk / totalWishes) * 100) : 100;

  const validGrades = metrics
    .map((m) => m.averageGrade)
    .filter((v): v is number => v !== null);
  const gradeSpread =
    validGrades.length >= 2
      ? Math.round((Math.max(...validGrades) - Math.min(...validGrades)) * 100) / 100
      : null;

  const rougeCounts = metrics.map((m) => m.rougeCount);
  const rougeSpread =
    rougeCounts.length >= 2 ? Math.max(...rougeCounts) - Math.min(...rougeCounts) : 0;

  const avgPunishments = metrics.map((m) => m.avgPunishments);
  const punSpread =
    avgPunishments.length >= 2
      ? Math.round((Math.max(...avgPunishments) - Math.min(...avgPunishments)) * 10) / 10
      : 0;

  const criticalCount = vigilanceItems.filter((v) => v.severity === 'critical').length;
  const warningCount = vigilanceItems.filter((v) => v.severity === 'warning').length;

  // 1. Mandatory obligations (highest priority)
  if (mandatoryAlerts.length > 0) {
    const impossibleCount = mandatoryAlerts.filter((a) => a.isStructural).length;
    priorities.push({
      title: `Traiter ${mandatoryAlerts.length} obligation${mandatoryAlerts.length > 1 ? 's' : ''} impérative${mandatoryAlerts.length > 1 ? 's' : ''}`,
      detail:
        impossibleCount > 0
          ? `${impossibleCount} obligation${impossibleCount > 1 ? 's sont bloquées' : ' est bloquée'} par l’ouverture actuelle des LV2/options dans les divisions.`
          : 'Une ou plusieurs obligations ensemble/séparés ne sont pas encore respectées dans la répartition actuelle.',
      action:
        impossibleCount > 0
          ? 'Ouvrez la LV2 ou l’option concernée sur une division commune dans Paramètres, puis relancez « Générer ».'
          : 'Relancez « Générer » ou utilisez « Cibler dans les classes » pour déplacer l’élève concerné.',
    });
  }

  // 2. Evitable separation conflicts
  if (evitableConflicts.length > 0) {
    const affectedClasses = Array.from(
      new Set(evitableConflicts.map((c) => c.classId).filter(Boolean))
    );
    priorities.push({
      title: `Résoudre ${evitableConflicts.length} conflit${evitableConflicts.length > 1 ? 's' : ''} évitable${evitableConflicts.length > 1 ? 's' : ''}`,
      detail: `Des élèves à séparer cohabitent encore${affectedClasses.length > 0 ? ` (${affectedClasses.join(', ')})` : ''}, alors qu’au moins une autre division compatible existe.`,
      action:
        'Cliquez sur « Cibler dans les classes » sur chaque conflit évitable et choisissez un échange surligné en vert.',
    });
  }

  // 3. Structural conflicts or option/LV2 incompatibilities
  if (structuralConflicts.length > 0 || optionAlerts.length > 0) {
    const totalStruct = structuralConflicts.length + optionAlerts.length;
    priorities.push({
      title: `Débloquer ${totalStruct} contrainte${totalStruct > 1 ? 's' : ''} de structure`,
      detail:
        structuralConflicts.length > 0
          ? `${structuralConflicts.length} conflit${structuralConflicts.length > 1 ? 's' : ''} structurel${structuralConflicts.length > 1 ? 's' : ''} (deux élèves verrouillés dans la même unique division par leur profil LV2/CHAM/options).`
          : `${optionAlerts.length} élève${optionAlerts.length > 1 ? 's sont placés' : ' est placé'} dans une classe n’ouvrant pas leur LV2 ou option.`,
      action:
        'Dans Paramètres, élargissez une option ou LV2 sur une seconde division (ou arbitrez en conseil de direction si le verrou EDT est figé).',
    });
  }

  // 4. Academic & Vie scolaire / Rouge balance
  const hasBalanceTension =
    (gradeSpread !== null && gradeSpread >= 0.8) ||
    rougeSpread > 1 ||
    punSpread >= 1.0 ||
    balanceAlerts.length > 0;

  if (hasBalanceTension && priorities.length < 4) {
    const details: string[] = [];
    if (gradeSpread !== null && gradeSpread >= 0.8) {
      const sorted = [...metrics]
        .filter((m) => m.averageGrade !== null)
        .sort((a, b) => (b.averageGrade ?? 0) - (a.averageGrade ?? 0));
      const top = sorted[0];
      const low = sorted[sorted.length - 1];
      details.push(
        `écart de moyenne de ${gradeSpread.toFixed(2).replace('.', ',')} pts (${top.className} ${top.averageGrade?.toFixed(2).replace('.', ',')} vs ${low.className} ${low.averageGrade?.toFixed(2).replace('.', ',')})`
      );
    }
    if (rougeSpread > 1) {
      details.push(`écart de ${rougeSpread} élèves « Rouge » entre divisions`);
    }
    if (punSpread >= 1.0) {
      details.push(`écart de ${punSpread.toFixed(1).replace('.', ',')} punitions/élève`);
    }
    priorities.push({
      title: 'Resserrer l’équilibre pédagogique & comportemental',
      detail:
        details.length > 0
          ? `Principaux écarts relevés : ${details.join(' ; ')}.`
          : 'Des écarts d’effectifs, de mixité F/G ou de charge comportementale apparaissent entre divisions.',
      action:
        'Ajustez les seuils cibles dans Paramètres puis régénérez, ou réalisez 1 à 2 échanges ciblés entre la division la plus haute et la plus basse.',
    });
  }

  // 5. ULIS / AESH grouping & capacity
  if (supportAlerts.length > 0 && priorities.length < 4) {
    const aeshClasses = metrics.filter((m) => m.aeshCount > 0).length;
    priorities.push({
      title: 'Optimiser l’accueil ULIS et la mutualisation AESH',
      detail:
        supportConfig.aeshStrategy === 'group'
          ? `Les élèves AESH sont répartis sur ${aeshClasses} division${aeshClasses > 1 ? 's' : ''} (cible : ${supportConfig.aeshPoolCount}) ou dépassent le plafond ULIS/AESH fixé.`
          : 'Un dépassement de capacité ULIS ou AESH par division a été détecté.',
      action:
        'Activez le filtre « ULIS / AESH » dans Classes pour regrouper les élèves AESH sur les classes d’accueil prévues.',
    });
  }

  // 6. Isolated wishes (if slots remain)
  if (wishAlerts.length > 0 && priorities.length < 3) {
    priorities.push({
      title: `Réduire les ${wishAlerts.length} élève${wishAlerts.length > 1 ? 's' : ''} sans affinité`,
      detail: `${wishesPct} % des élèves ayant exprimé un vœu ont au moins un camarade dans leur classe, mais ${wishAlerts.length} reste${wishAlerts.length > 1 ? 'nt' : ''} isolé${wishAlerts.length > 1 ? 's' : ''}.`,
      action:
        'Utilisez le filtre « Vœu non sat. » dans Classes pour repérer un échange neutre qui réunit un élève avec l’un de ses camarades.',
    });
  }

  // Fallback constructive recommendations when everything is clean
  if (priorities.length === 0) {
    priorities.push(
      {
        title: 'Contrôle des contraintes validé',
        detail:
          'Aucun conflit de séparation, aucune incompatibilité LV2/CHAM/options et toutes les obligations impératives sont respectées.',
        action: 'Procédez à une relecture rapide des fiches sensibles avec les professeurs principaux.',
      },
      {
        title: 'Équilibres inter-divisions homogènes',
        detail: `${totalStudents} élèves répartis sur ${metrics.length} divisions avec ${wishesPct} % de vœux satisfaits${gradeSpread !== null ? ` et un écart de moyenne limité à ${gradeSpread.toFixed(2).replace('.', ',')} pts` : ''}.`,
        action: 'Sauvegardez une archive locale chiffrée (.repartia) avant de diffuser la répartition.',
      },
      {
        title: 'Préparation de l’export final',
        detail:
          'Les effectifs, la mixité F/G et la répartition des dispositifs ULIS/AESH sont prêts pour l’export.',
        action: 'Utilisez « Exporter Excel » pour transmettre les listes vers Pronote / SIECLE.',
      }
    );
  }

  const summaryParts: string[] = [];
  if (criticalCount === 0 && warningCount === 0) {
    summaryParts.push(
      `Répartition équilibrée sur ${metrics.length} divisions (${totalStudents} élèves) : aucun point critique ni déséquilibre majeur détecté.`
    );
  } else {
    summaryParts.push(
      `Analyse locale de ${totalStudents} élèves sur ${metrics.length} divisions : ${criticalCount} point${criticalCount > 1 ? 's' : ''} critique${criticalCount > 1 ? 's' : ''} et ${warningCount} alerte${warningCount > 1 ? 's' : ''} d’équilibre identifiés.`
    );
  }
  summaryParts.push(
    `Satisfaction des vœux : ${wishesPct} %${gradeSpread !== null ? ` · Écart de moyenne : ${gradeSpread.toFixed(2).replace('.', ',')} pts` : ''} · Écart « Rouge » : ${rougeSpread}.`
  );

  return {
    summary: summaryParts.join(' '),
    priorities: priorities.slice(0, 4),
  };
}
