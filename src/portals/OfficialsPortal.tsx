import { useState } from 'react';
import { OfficialDashboard } from './officials/OfficialDashboard';
import { OperatorWorkspace } from './officials/OperatorWorkspace';

type Tab = 'official' | 'operator';

export function OfficialsPortal() {
  const [tab, setTab] = useState<Tab>('official');
  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-surface-sunk" role="tablist" aria-label="Officials and operators">
        {(
          [
            ['official', '3A · Government Official dashboard'],
            ['operator', '3B · Data Entry Operator workspace'],
          ] as const
        ).map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px rounded-t border px-4 py-2 text-sm font-semibold ${
              tab === id ? 'border-surface-sunk border-b-surface bg-surface text-ink' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
      {tab === 'official' ? <OfficialDashboard /> : <OperatorWorkspace />}
    </div>
  );
}
