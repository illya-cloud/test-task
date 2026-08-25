import { useEffect, useState } from 'react';
import {
  type Conversation,
  getConversation,
  subscribeToConversation,
} from '../api';

interface Props {
  conversationId: string;
}

const STATUS_STYLES: Record<Conversation['status'], string> = {
  ACTIVE: 'bg-blue-100 text-blue-800',
  AWAITING_APPROVAL: 'bg-amber-100 text-amber-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  FAILED: 'bg-red-100 text-red-800',
  MAX_TURNS_EXCEEDED: 'bg-red-100 text-red-800',
};

export function ConversationView({ conversationId }: Props) {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getConversation(conversationId)
      .then((c) => {
        if (!cancelled) setConversation(c);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load conversation');
        }
      });

    const unsubscribe = subscribeToConversation(conversationId, (c) => {
      if (!cancelled) setConversation(c);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [conversationId]);

  if (error) {
    return <p className="text-sm text-red-600">{error}</p>;
  }

  if (!conversation) {
    return <p className="text-sm text-slate-500">Loading conversation…</p>;
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs text-slate-400">
          {conversation.id}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[conversation.status]}`}
        >
          {conversation.status}
        </span>
      </div>
      {conversation.finalText && (
        <p className="mt-3 text-sm text-slate-800">{conversation.finalText}</p>
      )}
      {conversation.status === 'AWAITING_APPROVAL' && (
        <p className="mt-3 text-sm text-amber-700">
          Waiting on a pending approval — see the list below.
        </p>
      )}
    </div>
  );
}
