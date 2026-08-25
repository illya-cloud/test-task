export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

const ALLOWED_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: [],
};

export function canTransition(
  from: ApprovalStatus,
  to: ApprovalStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isTerminal(status: ApprovalStatus): boolean {
  return ALLOWED_TRANSITIONS[status].length === 0;
}
