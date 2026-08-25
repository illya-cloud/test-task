import { useState } from 'react';
import { approveAction, rejectAction } from '../api';
import type { PendingApproval } from '../api';

interface Props {
  approval: PendingApproval;
  onResolved: (id: string) => void;
}

function formatInput(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json) as unknown, null, 2);
  } catch {
    return json;
  }
}

export function ApprovalCard({ approval, onResolved }: Props) {
  const [pending, setPending] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resolve = async (
    action: 'approve' | 'reject',
    handler: () => Promise<unknown>,
  ) => {
    setPending(action);
    setError(null);
    try {
      await handler();
      onResolved(approval.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve');
    } finally {
      setPending(null);
    }
  };

  return (
    <li className="rounded-lg border border-amber-200 bg-amber-50 p-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-sm font-semibold text-amber-900">
          {approval.toolName}
        </span>
        <span className="font-mono text-xs text-slate-400">
          {approval.conversationId}
        </span>
      </div>
      <pre className="mt-2 overflow-x-auto rounded bg-white p-2 text-xs text-slate-700">
        {formatInput(approval.toolInputJson)}
      </pre>
      <div className="mt-3 flex items-center gap-2">
        <ApproveButton
          disabled={pending !== null}
          loading={pending === 'approve'}
          onClick={() => void resolve('approve', () => approveAction(approval.id))}
        />
        <RejectButton
          disabled={pending !== null}
          loading={pending === 'reject'}
          onClick={() => void resolve('reject', () => rejectAction(approval.id))}
        />
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
    </li>
  );
}

function ApproveButton({
  disabled,
  loading,
  onClick,
}: {
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? 'Approving…' : 'Approve'}
    </button>
  );
}

function RejectButton({
  disabled,
  loading,
  onClick,
}: {
  disabled: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {loading ? 'Rejecting…' : 'Reject'}
    </button>
  );
}
