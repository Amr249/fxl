import 'server-only';

// How many questions an employee has left today. On the Claude API there is no shared free allowance any more, so only
// each employee's own daily limit counts (DAILY_LIMIT in ./repo.ts). It starts again at midnight Saudi time = 5 AM China time.

export type AssistantUsage = { left: number; total: number };
/** Questions left today for one employee. */
export function answersLeft(asked: number, ownLimit: number): AssistantUsage {
  return { total: ownLimit, left: Math.max(0, ownLimit - asked) };
}
