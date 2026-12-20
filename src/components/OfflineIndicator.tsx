import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="offline-indicator"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-slate-900 text-white px-3.5 py-2 text-xs font-medium shadow-lg border border-slate-700"
    >
      <WifiOff className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
      <span>Mode hors-ligne actif — tout fonctionne en local</span>
    </div>
  );
}
