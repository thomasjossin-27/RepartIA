import { Download, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import type { ActiveTab } from '../types/school';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  studentCount: number;
  criticalCount: number;
  isPseudonymized: boolean;
  onTogglePseudonymize: () => void;
  onOpenPrivacy: () => void;
  onExportExcel: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  studentCount,
  criticalCount,
  isPseudonymized,
  onTogglePseudonymize,
  onOpenPrivacy,
  onExportExcel,
}: TopBarProps) {
  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'database', label: 'Base' },
    { id: 'config', label: 'Paramètres' },
    { id: 'board', label: 'Classes' },
    {
      id: 'vigilance',
      label: criticalCount > 0 ? `Vigilance (${criticalCount})` : 'Vigilance',
    },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab(studentCount === 0 ? 'database' : 'board')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 rounded"
        >
          Répartia
        </button>

        {/* Zone 2: 4 clean single-line text navigation links */}
        <nav
          aria-label="Navigation principale"
          className="hidden md:flex items-center gap-6 h-full"
        >
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 ${
                  isActive
                    ? 'border-indigo-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Privacy controls + primary export action */}
        <div className="flex items-center gap-2 shrink-0">
          {studentCount > 0 && (
            <button
              type="button"
              data-testid="toggle-pseudonymize-btn"
              onClick={onTogglePseudonymize}
              aria-pressed={isPseudonymized}
              title={
                isPseudonymized
                  ? 'Afficher les noms réels des élèves'
                  : 'Masquer les noms des élèves (vidéoprojection)'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPseudonymized
                  ? 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {isPseudonymized ? (
                <EyeOff className="w-3.5 h-3.5 text-indigo-700" aria-hidden="true" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              )}
              <span className="hidden lg:inline">
                {isPseudonymized ? 'Noms masqués' : 'Mode anonyme'}
              </span>
            </button>
          )}

          <PWAInstallButton />

          <button
            type="button"
            data-testid="open-privacy-modal-btn"
            onClick={onOpenPrivacy}
            title="Confidentialité, RGPD, installation hors-ligne et sauvegarde chiffrée"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-50/80 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            <span className="hidden sm:inline">RGPD</span>
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            disabled={studentCount === 0}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Exporter Excel</span>
          </button>
        </div>
      </div>

      {/* Compact single-row nav for mobile fitting all 4 tabs without clipping */}
      <nav
        aria-label="Navigation mobile"
        className="flex md:hidden items-center justify-between px-4 border-t border-slate-100 h-10 bg-white"
      >
        {(
          [
            { id: 'database' as ActiveTab, label: 'Base' },
            { id: 'config' as ActiveTab, label: 'Paramètres' },
            { id: 'board' as ActiveTab, label: 'Classes' },
            {
              id: 'vigilance' as ActiveTab,
              label: criticalCount > 0 ? `Vigilance (${criticalCount})` : 'Vigilance',
            },
          ]
        ).map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`h-full inline-flex items-center text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                isActive
                  ? 'border-indigo-700 text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
