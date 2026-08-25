export type ConversationStatus =
  | 'ACTIVE'
  | 'AWAITING_APPROVAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'MAX_TURNS_EXCEEDED';

const ALLOWED_TRANSITIONS: Record<ConversationStatus, ConversationStatus[]> = {
  ACTIVE: [
    'ACTIVE',
    'AWAITING_APPROVAL',
    'COMPLETED',
    'FAILED',
    'MAX_TURNS_EXCEEDED',
  ],
  AWAITING_APPROVAL: ['ACTIVE', 'FAILED'],
  COMPLETED: [],
  FAILED: [],
  MAX_TURNS_EXCEEDED: [],
};

export function canTransition(
  from: ConversationStatus,
  to: ConversationStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}
