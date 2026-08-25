import { useCallback, useEffect, useState } from 'react';
import { listPendingApprovals, type PendingApproval } from '../api';
import { ApprovalCard } from './ApprovalCard';

const POLL_INTERVAL_MS = 2000;

export function ApprovalList() {
  const [approvals, setApprovals] = useState<PendingApproval[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    listPendingApprovals()
      .then(setApprovals)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to load approvals');
      });
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const handleResolved = (id: string) => {
    setApprovals((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <div>
      <h2 className="text-sm font-semibold text-slate-700">
        Pending approvals {approvals.length > 0 && `(${approvals.length})`}
      </h2>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      {approvals.length === 0 && !error && (
        <p className="mt-2 text-sm text-slate-400">
          Nothing waiting on a human right now.
        </p>
      )}
      <ul className="mt-2 flex flex-col gap-3">
        {approvals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            onResolved={handleResolved}
          />
        ))}
      </ul>
    </div>
  );
}
