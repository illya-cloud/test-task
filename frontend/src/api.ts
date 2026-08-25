const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:3000';

export type ConversationStatus =
  | 'ACTIVE'
  | 'AWAITING_APPROVAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'MAX_TURNS_EXCEEDED';

export interface Conversation {
  id: string;
  status: ConversationStatus;
  messagesJson: string;
  pendingTurnJson: string | null;
  finalText: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PendingApproval {
  id: string;
  conversationId: string;
  toolUseId: string;
  toolName: string;
  toolInputJson: string;
  status: ApprovalStatus;
  resultJson: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new Error(
      body?.message ?? `Request failed with ${response.status}`,
    );
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function startConversation(message: string): Promise<Conversation> {
  return request<Conversation>('/conversations', {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export function getConversation(id: string): Promise<Conversation> {
  return request<Conversation>(`/conversations/${id}`);
}

export function listPendingApprovals(): Promise<PendingApproval[]> {
  return request<PendingApproval[]>('/approvals');
}

export function approveAction(id: string): Promise<PendingApproval> {
  return request<PendingApproval>(`/approvals/${id}/approve`, {
    method: 'POST',
  });
}

export function rejectAction(id: string): Promise<PendingApproval> {
  return request<PendingApproval>(`/approvals/${id}/reject`, {
    method: 'POST',
  });
}

export function subscribeToConversation(
  id: string,
  onUpdate: (conversation: Conversation) => void,
): () => void {
  const source = new EventSource(`${API_BASE}/conversations/${id}/stream`);
  source.onmessage = (event) => {
    onUpdate(JSON.parse(event.data as string) as Conversation);
  };
  return () => source.close();
}
