import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  EyeOff,
  FileDown,
  Lock,
  MonitorDown,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { isEncryptedWorkspaceText } from '../utils/privacy';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PrivacyModalProps {
  isOpen: boolean;
  studentCount: number;
  isPseudonymized: boolean;
  onTogglePseudonymize: () => void;
  onExportEncryptedSession: (passphrase: string) => Promise<void>;
  onImportSessionText: (rawText: string, passphrase?: string) => Promise<void>;
  onClearSession: () => void;
  onClose: () => void;
}

export function PrivacyModal({
  isOpen,
  studentCount,
  isPseudonymized,
  onTogglePseudonymize,
  onExportEncryptedSession,
  onImportSessionText,
  onClearSession,
  onClose,
}: PrivacyModalProps) {
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [exportConfirm, setExportConfirm] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const [exportError, setExportError] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const [pendingImportText, setPendingImportText] = useState<string | null>(null);
  const [pendingImportFilename, setPendingImportFilename] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [importError, setImportError] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  const [confirmWipe, setConfirmWipe] = useState(false);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isDownloadingStandalone, setIsDownloadingStandalone] = useState(false);
  const [standaloneError, setStandaloneError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isInstallable, isInstalled, isIOS, isStandaloneFile, install } = usePWAInstall();

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError('');
    setExportStatus('');
    if (exportPassphrase.trim().length < 4) {
      setExportError('Choisissez un mot de passe d’au moins 4 caractères.');
      return;
    }
    if (exportPassphrase !== exportConfirm) {
      setExportError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setIsExporting(true);
    try {
      await onExportEncryptedSession(exportPassphrase);
      setExportPassphrase('');
      setExportConfirm('');
      setExportStatus('Archive locale chiffrée (.repartia) téléchargée.');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Erreur lors du chiffrement.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportStatus('');
    try {
      const text = await file.text();
      if (isEncryptedWorkspaceText(text)) {
        setPendingImportText(text);
        setPendingImportFilename(file.name);
        setImportPassphrase('');
      } else {
        setIsImporting(true);
        await onImportSessionText(text);
        setImportStatus(`Session restaurée depuis « ${file.name} ».`);
        setPendingImportText(null);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Impossible de lire ce fichier.');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDecryptImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingImportText) return;
    setImportError('');
    setImportStatus('');
    setIsImporting(true);
    try {
      await onImportSessionText(pendingImportText, importPassphrase);
      setImportStatus(`Archive chiffrée « ${pendingImportFilename} » restaurée.`);
      setPendingImportText(null);
      setPendingImportFilename('');
      setImportPassphrase('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Mot de passe incorrect.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleDownloadStandaloneHtml = async () => {
    setStandaloneError('');
    setIsDownloadingStandalone(true);
    try {
      const res = await fetch('./Repartia.html', { credentials: 'include' });
      if (!res.ok) {
        throw new Error(`Impossible de récupérer le fichier autonome (${res.status}).`);
      }
      const html = await res.text();
      if (!html.includes('id="root"') || !html.includes('Répartia')) {
        throw new Error(
          'Votre navigateur bloque le téléchargement dans l’aperçu intégré : ouvrez l’application dans un nouvel onglet (ou depuis GitHub Pages) puis réessayez.'
        );
      }
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Repartia.html';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setStandaloneError(
        err instanceof Error ? err.message : 'Erreur lors du téléchargement de Repartia.html.'
      );
    } finally {
      setIsDownloadingStandalone(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      data-testid="privacy-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl shadow-xl my-8 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="privacy-modal-title" className="font-display text-base font-bold text-slate-900">
                Confidentialité, RGPD & Sauvegarde locale
              </h2>
              <p className="text-xs text-slate-500">
                Traitement 100 % local sur votre poste · Aucune donnée transmise vers Internet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre RGPD"
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto text-xs sm:text-sm">
          {/* Guarantees */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                title: '100 % hors-ligne / local',
                desc: 'Lecture PDF/Excel, propositions de structure, génération des classes et synthèse d’arbitrage s’exécutent uniquement dans votre navigateur.',
              },
              {
                title: 'Zéro transfert externe',
                desc: 'Aucune API distante, aucun cloud tiers, aucune police Google externe et aucun cookie ou traceur publicitaire.',
              },
              {
                title: 'Mémoire limitée à la session',
                desc: 'Les données restent en mémoire vive de l’onglet (sessionStorage) et sont automatiquement effacées à la fermeture du navigateur.',
              },
              {
                title: 'Minimisation des données (Art. 9)',
                desc: 'Seuls les indicateurs fonctionnels (ULIS, AESH) sont conservés : aucune donnée médicale ou pathologie PAI n’est stockée.',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-3.5 bg-emerald-50/50 border border-emerald-200/80 rounded-lg space-y-1"
              >
                <div className="flex items-center gap-1.5 font-semibold text-emerald-950 text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>{item.title}</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>

          {/* Projection Pseudonymization */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-xs sm:text-sm">
                <EyeOff className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
                <span>Mode anonyme pour vidéoprojection</span>
              </div>
              <p className="text-xs text-slate-600">
                Remplace les noms d’élèves par des codes stables (Élève 001, Élève 002…) à l’écran pendant les réunions de constitution.
              </p>
            </div>
            <button
              type="button"
              onClick={onTogglePseudonymize}
              aria-pressed={isPseudonymized}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPseudonymized
                  ? 'bg-indigo-700 text-white border-indigo-700 hover:bg-indigo-800'
                  : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {isPseudonymized ? 'Mode anonyme actif' : 'Activer le mode anonyme'}
            </button>
          </div>

          {/* Offline Desktop Installation (PWA) & Standalone Repartia.html Download */}
          <div className="p-4 bg-indigo-50/50 border border-indigo-200/80 rounded-xl space-y-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold text-indigo-950 text-xs sm:text-sm">
                <MonitorDown className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
                <span>Utiliser hors-ligne & partager avec la direction</span>
              </div>
              <p className="text-xs text-slate-600">
                Installez Répartia comme une application sur votre bureau, ou téléchargez un seul fichier autonome à transmettre par clé USB ou sur le serveur du collège.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isStandaloneFile ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Version locale autonome (Repartia.html) active</span>
                </span>
              ) : (
                <>
                  {isInstalled ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span>Application installée sur ce poste</span>
                    </span>
                  ) : isInstallable ? (
                    <button
                      type="button"
                      data-testid="modal-pwa-install-btn"
                      onClick={install}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <MonitorDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Installer sur ce poste (PWA)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowInstallHelp((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-900 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
                    >
                      <MonitorDown className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                      <span>Comment installer sur le bureau ?</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleDownloadStandaloneHtml}
                    disabled={isDownloadingStandalone}
                    data-testid="download-standalone-html-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
                    <span>
                      {isDownloadingStandalone
                        ? 'Préparation de Repartia.html…'
                        : 'Télécharger la version locale (Repartia.html)'}
                    </span>
                  </button>
                </>
              )}
            </div>

            {standaloneError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {standaloneError}
              </p>
            )}

            {showInstallHelp && !isInstalled && !isStandaloneFile && (
              <p className="text-[11px] text-slate-600 bg-white/90 border border-indigo-100 rounded-lg px-3 py-2 leading-relaxed">
                {isIOS
                  ? 'Sur iPhone / iPad (Safari) : touchez Partager puis « Sur l’écran d’accueil ».'
                  : 'Depuis le lien publié (Chrome ou Edge, hors aperçu intégré) : cliquez sur l’icône d’installation dans la barre d’adresse ou dans le menu du navigateur « Installer Répartia ».'}
              </p>
            )}
          </div>

          {/* Encrypted Local Backup & Restore */}
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200">
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-700 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                    Sauvegarder la session en archive chiffrée (AES-256)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Enregistrez votre travail sur le réseau sécurisé de l’établissement pour le reprendre plus tard sans rien laisser dans le navigateur.
                  </p>
                </div>
              </div>

              {studentCount === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  Importez d’abord une base élèves pour créer une archive chiffrée.
                </p>
              ) : (
                <form onSubmit={handleExport} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="password"
                      value={exportPassphrase}
                      onChange={(e) => {
                        setExportPassphrase(e.target.value);
                        setExportError('');
                      }}
                      placeholder="Mot de passe de chiffrement"
                      aria-label="Mot de passe de chiffrement"
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                    />
                    <input
                      type="password"
                      value={exportConfirm}
                      onChange={(e) => {
                        setExportConfirm(e.target.value);
                        setExportError('');
                      }}
                      placeholder="Confirmer le mot de passe"
                      aria-label="Confirmer le mot de passe"
                      className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="submit"
                      disabled={isExporting}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isExporting ? 'Chiffrement...' : 'Télécharger l’archive (.repartia)'}
                      </span>
                    </button>
                    {exportStatus && (
                      <span className="text-xs font-medium text-emerald-700">{exportStatus}</span>
                    )}
                    {exportError && (
                      <span role="alert" className="text-xs font-medium text-red-700">
                        {exportError}
                      </span>
                    )}
                  </div>
                </form>
              )}
            </div>

            <div className="p-4 space-y-3 bg-slate-50/50">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                    Reprendre une archive sauvegardée (.repartia)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Restaure les élèves, divisions, paramètres EDT et obligations.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".repartia,.json"
                  onChange={handleSelectBackupFile}
                  className="hidden"
                  aria-label="Sélectionner une archive de session .repartia"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isImporting}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  <span>Ouvrir une archive</span>
                </button>
              </div>

              {pendingImportText && (
                <form
                  onSubmit={handleDecryptImport}
                  className="p-3 bg-white border border-indigo-200 rounded-lg space-y-2"
                >
                  <div className="text-xs font-medium text-slate-800">
                    Déchiffrer « {pendingImportFilename} » :
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={importPassphrase}
                      onChange={(e) => {
                        setImportPassphrase(e.target.value);
                        setImportError('');
                      }}
                      placeholder="Saisissez le mot de passe de l’archive"
                      aria-label="Mot de passe de l'archive"
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-700"
                    />
                    <button
                      type="submit"
                      disabled={isImporting}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg cursor-pointer"
                    >
                      Déchiffrer
                    </button>
                  </div>
                </form>
              )}

              {importStatus && (
                <p className="text-xs font-medium text-emerald-700">{importStatus}</p>
              )}
              {importError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {importError}
                </p>
              )}
            </div>
          </div>

          {/* Administrative reminder + 1-click wipe */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-200">
            <p className="text-[11px] text-slate-500 leading-relaxed max-w-md">
              Rappel établissement : inscrivez l’usage de l’outil au registre des traitements du collège (chef d’établissement / DPD académique) et ne conservez pas d’exports nominatifs sur un poste partagé.
            </p>

            {studentCount > 0 && (
              <div className="shrink-0">
                {!confirmWipe ? (
                  <button
                    type="button"
                    data-testid="wipe-session-btn"
                    onClick={() => setConfirmWipe(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Effacer la session</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="confirm-wipe-session-btn"
                      onClick={() => {
                        onClearSession();
                        setConfirmWipe(false);
                        onClose();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
                    >
                      Confirmer l’effacement
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmWipe(false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
