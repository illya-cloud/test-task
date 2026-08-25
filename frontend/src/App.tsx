import { useState } from 'react';
import { ConversationForm } from './components/ConversationForm';
import { ConversationView } from './components/ConversationView';
import { ApprovalList } from './components/ApprovalList';

export default function App() {
  const [conversationIds, setConversationIds] = useState<string[]>([]);

  const handleStarted = (id: string) => {
    setConversationIds((prev) => [id, ...prev]);
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">
          Foxtly Approval Gate
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Start a conversation with the Executor agent. High-impact actions
          stop for your approval before they run.
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <ConversationForm onStarted={handleStarted} />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <ApprovalList />
      </section>

      {conversationIds.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-700">
            Conversations
          </h2>
          <div className="flex flex-col gap-3">
            {conversationIds.map((id) => (
              <ConversationView key={id} conversationId={id} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
