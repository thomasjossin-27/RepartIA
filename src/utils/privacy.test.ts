import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmartDefaultConfigs,
  buildSmartDefaultSupportConfig,
  computeAllClassMetrics,
  DEFAULT_PRIORITY_WEIGHTS,
  evaluateVigilance,
  generateClasses,
} from './classEngine';
import { buildLocalVigilanceReport } from './localDiagnostic';
import {
  anonymizeAlertText,
  buildPseudonymMap,
  decryptWorkspaceFile,
  encryptWorkspaceFile,
  formatStudentDisplayName,
  isEncryptedWorkspaceText,
} from './privacy';
import { buildSyntheticSampleCohort } from './syntheticCohort';

test('pseudonymization generates stable codes and masks names across alerts', () => {
  const students = buildSyntheticSampleCohort(12);
  const map = buildPseudonymMap(students);

  assert.equal(map.size, 12);
  const first = students[0];
  const second = students[1];
  assert.equal(formatStudentDisplayName(first, false, map), first.fullName);
  assert.equal(formatStudentDisplayName(first, true, map), 'Élève 001');

  const sampleAlert = `Conflit actif entre ${first.fullName} et ${second.fullName} en 4A.`;
  const masked = anonymizeAlertText(sampleAlert, students, true, map);
  assert.ok(!masked.includes(first.fullName));
  assert.ok(!masked.includes(second.fullName));
  assert.ok(masked.includes('Élève 001'));
  assert.ok(masked.includes('Élève 002'));
});

test('encryptWorkspaceFile and decryptWorkspaceFile perform AES-256-GCM roundtrip and reject wrong passwords', async () => {
  const payload = {
    sourceLabel: 'Test local chiffré',
    students: buildSyntheticSampleCohort(10),
  };

  const encrypted = await encryptWorkspaceFile(payload, 'College2026!');
  assert.equal(isEncryptedWorkspaceText(encrypted), true);
  assert.ok(!encrypted.includes('MOREAU'), 'Ciphertext must not leak plaintext student names');

  const decrypted = await decryptWorkspaceFile<typeof payload>(encrypted, 'College2026!');
  assert.equal(decrypted.wasEncrypted, true);
  assert.equal(decrypted.data.sourceLabel, 'Test local chiffré');
  assert.equal(decrypted.data.students.length, 10);

  await assert.rejects(
    () => decryptWorkspaceFile(encrypted, 'MauvaisMotDePasse'),
    /Mot de passe incorrect/
  );

  // Plain JSON fallback still parses cleanly
  const plain = JSON.stringify(payload);
  assert.equal(isEncryptedWorkspaceText(plain), false);
  const loadedPlain = await decryptWorkspaceFile<typeof payload>(plain);
  assert.equal(loadedPlain.wasEncrypted, false);
  assert.equal(loadedPlain.data.students.length, 10);
});

test('buildLocalVigilanceReport produces structured French executive summary and priorities 100% locally', () => {
  const students = buildSyntheticSampleCohort(100);
  const configs = buildSmartDefaultConfigs(students, 4);
  const supportConfig = buildSmartDefaultSupportConfig(students, 4);
  const generated = generateClasses(students, configs, DEFAULT_PRIORITY_WEIGHTS, 42, supportConfig);
  const metrics = computeAllClassMetrics(generated, configs);
  const vigilance = evaluateVigilance(generated, configs, supportConfig);

  const report = buildLocalVigilanceReport(metrics, vigilance, supportConfig);
  assert.ok(report.summary.length > 20);
  assert.ok(report.priorities.length >= 1 && report.priorities.length <= 4);
  for (const p of report.priorities) {
    assert.ok(p.title.length > 0);
    assert.ok(p.detail.length > 0);
    assert.ok(p.action.length > 0);
  }
});
