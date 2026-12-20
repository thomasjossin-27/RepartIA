import type { Student } from '../types/school';

export const SESSION_STORAGE_KEY = 'repartia_session_v1';
export const LEGACY_LOCAL_STORAGE_KEY = 'repartia_workspace_v2';

export interface EncryptedWorkspaceEnvelope {
  format: 'repartia-encrypted-v1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

const PBKDF2_ITERATIONS = 250000;

/**
 * Removes any legacy plaintext workspace left in localStorage from previous versions.
 */
export function purgeLegacyLocalStorage(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

export function loadSessionWorkspace<T>(): T | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveSessionWorkspace<T>(payload: T): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota / private browsing errors gracefully
  }
}

export function clearSessionWorkspace(): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  purgeLegacyLocalStorage();
}

/**
 * Builds a deterministic pseudonym map (`Élève 001`, `Élève 002`, ...) keyed by student ID
 * so codes remain stable across class swaps and tabs during screen-projected meetings.
 */
export function buildPseudonymMap(students: Student[]): Map<string, string> {
  const sorted = [...students].sort((a, b) => a.id.localeCompare(b.id));
  const map = new Map<string, string>();
  const width = Math.max(3, String(sorted.length).length);
  sorted.forEach((student, index) => {
    map.set(student.id, `Élève ${String(index + 1).padStart(width, '0')}`);
  });
  return map;
}

export function formatStudentDisplayName(
  student: Pick<Student, 'id' | 'fullName'>,
  isPseudonymized: boolean,
  pseudoMap?: Map<string, string>
): string {
  if (!isPseudonymized) return student.fullName;
  return pseudoMap?.get(student.id) ?? 'Élève';
}

export function formatStudentShortName(
  student: Pick<Student, 'id' | 'firstName' | 'lastName' | 'fullName'>,
  isPseudonymized: boolean,
  pseudoMap?: Map<string, string>
): string {
  if (!isPseudonymized) return student.firstName || student.lastName || student.fullName;
  return pseudoMap?.get(student.id) ?? 'Élève';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Replaces student full names appearing inside generated alert texts when pseudonymization is enabled.
 */
export function anonymizeAlertText(
  text: string,
  students: Student[],
  isPseudonymized: boolean,
  pseudoMap: Map<string, string>
): string {
  if (!isPseudonymized || !text) return text;
  let masked = text;
  // Sort longest names first so multi-part names are replaced cleanly before shorter substrings
  const ordered = [...students].sort((a, b) => b.fullName.length - a.fullName.length);
  for (const s of ordered) {
    if (!s.fullName) continue;
    const code = pseudoMap.get(s.id) ?? 'Élève';
    if (masked.includes(s.fullName)) {
      masked = masked.replace(new RegExp(escapeRegExp(s.fullName), 'g'), code);
    }
  }
  return masked;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Le chiffrement local (Web Crypto API) est indisponible dans ce navigateur.');
  }
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts a workspace object locally with AES-256-GCM + PBKDF2-SHA256 for safe offline storage
 * on a school network drive or USB key.
 */
export async function encryptWorkspaceFile(payload: unknown, passphrase: string): Promise<string> {
  const trimmed = passphrase.trim();
  if (trimmed.length < 4) {
    throw new Error('Veuillez saisir un mot de passe d’au moins 4 caractères.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(trimmed, salt, PBKDF2_ITERATIONS);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    encoded
  );

  const envelope: EncryptedWorkspaceEnvelope = {
    format: 'repartia-encrypted-v1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encryptedBuf)),
  };
  return JSON.stringify(envelope, null, 2);
}

export function isEncryptedWorkspaceText(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as Partial<EncryptedWorkspaceEnvelope>;
    return (
      parsed?.format === 'repartia-encrypted-v1' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ciphertext === 'string'
    );
  } catch {
    return false;
  }
}

/**
 * Decrypts an encrypted `.repartia` file or parses a plain `.repartia.json` backup.
 */
export async function decryptWorkspaceFile<T>(
  rawText: string,
  passphrase?: string
): Promise<{ data: T; wasEncrypted: boolean }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Fichier de session invalide ou endommagé.');
  }

  const maybeEnvelope = parsed as Partial<EncryptedWorkspaceEnvelope>;
  if (maybeEnvelope?.format === 'repartia-encrypted-v1') {
    if (!passphrase || !passphrase.trim()) {
      throw new Error('Ce fichier est chiffré. Veuillez saisir le mot de passe.');
    }
    try {
      const salt = fromBase64(maybeEnvelope.salt ?? '');
      const iv = fromBase64(maybeEnvelope.iv ?? '');
      const ciphertext = fromBase64(maybeEnvelope.ciphertext ?? '');
      const iterations =
        typeof maybeEnvelope.iterations === 'number' && maybeEnvelope.iterations >= 100000
          ? maybeEnvelope.iterations
          : PBKDF2_ITERATIONS;
      const key = await deriveAesKey(passphrase.trim(), salt, iterations);
      const decryptedBuf = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as unknown as BufferSource },
        key,
        ciphertext as unknown as BufferSource
      );
      const decoded = new TextDecoder().decode(decryptedBuf);
      return { data: JSON.parse(decoded) as T, wasEncrypted: true };
    } catch {
      throw new Error('Mot de passe incorrect ou fichier chiffré endommagé.');
    }
  }

  return { data: parsed as T, wasEncrypted: false };
}

export function triggerLocalJsonDownload(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
