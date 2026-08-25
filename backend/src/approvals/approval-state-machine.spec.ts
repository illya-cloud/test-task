import { canTransition, isTerminal } from './approval-state-machine';

describe('approval state machine', () => {
  it('allows PENDING to move to APPROVED or REJECTED', () => {
    expect(canTransition('PENDING', 'APPROVED')).toBe(true);
    expect(canTransition('PENDING', 'REJECTED')).toBe(true);
  });

  it('does not allow PENDING to move to itself', () => {
    expect(canTransition('PENDING', 'PENDING')).toBe(false);
  });

  it('treats APPROVED and REJECTED as terminal — no further transitions', () => {
    expect(canTransition('APPROVED', 'REJECTED')).toBe(false);
    expect(canTransition('APPROVED', 'PENDING')).toBe(false);
    expect(canTransition('REJECTED', 'APPROVED')).toBe(false);
    expect(canTransition('REJECTED', 'PENDING')).toBe(false);
  });

  it('reports terminal states correctly', () => {
    expect(isTerminal('PENDING')).toBe(false);
    expect(isTerminal('APPROVED')).toBe(true);
    expect(isTerminal('REJECTED')).toBe(true);
  });
});
