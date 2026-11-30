import { useEffect, useState } from 'react';
import { useApp } from './store/useApp';
import { Header } from './components/Header';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { DbInspector } from './components/DbInspector';
import { AshaPortal } from './portals/AshaPortal';
import { DoctorPortal } from './portals/DoctorPortal';
import { OfficialsPortal } from './portals/OfficialsPortal';
import { PharmaPortal } from './portals/PharmaPortal';

export default function App() {
  const { role, dbState, dbError, boot, inspectorOpen, setInspectorOpen } = useApp();

  useEffect(() => {
    void boot();
  }, [boot]);

  // If opening takes unusually long, say why it usually happens instead of spinning silently.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (dbState !== 'loading') {
      setSlow(false);
      return;
    }
    const id = setTimeout(() => setSlow(true), 15000);
    return () => clearTimeout(id);
  }, [dbState]);

  const languageCode = useApp((s) => s.languageCode);
  useEffect(() => {
    // Screen readers pick pronunciation from <html lang>. Layout stays LTR; RTL scripts render via the bidi algorithm.
    document.documentElement.lang = languageCode;
  }, [languageCode]);

  return (
    <div className="min-h-screen pb-24">
      <Header />
      <main className="mx-auto max-w-7xl px-4 py-6">
        {dbState === 'loading' && (
          <p className="rounded-lg bg-surface-raised p-6 text-ink-soft" role="status">
            Opening local DuckDB on this device…
            {slow && (
              <span className="mt-2 block text-sm text-watch">
                This is taking longer than usual. The database file can be open in only one tab at a time: close any
                other ASHAMitra tab or window (including other browsers on this computer using the same address), then
                reload this page. If it still hangs, open the browser console (F12) and share the first red error.
              </span>
            )}
          </p>
        )}
        {dbState === 'error' && (
          <div className="rounded-lg border border-critical bg-critical-bg p-6 text-critical" role="alert">
            <strong>Could not open the local database.</strong>
            <p className="mt-1 text-sm">{dbError}</p>
          </div>
        )}
        {dbState === 'ready' && (
          <>
            {role === 'asha' && <AshaPortal />}
            {role === 'doctor' && <DoctorPortal />}
            {role === 'officials' && <OfficialsPortal />}
            {role === 'pharma' && <PharmaPortal />}
          </>
        )}
      </main>
      <TelemetryDrawer />
      {inspectorOpen && dbState === 'ready' && <DbInspector onClose={() => setInspectorOpen(false)} />}
    </div>
  );
}
