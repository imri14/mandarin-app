import type { Progress, Skill } from './types';

export const ALL_SKILLS: Skill[] = ['meaning', 'spelling', 'tone', 'listening', 'grammar'];

/** Never answered right, so it needs its card before it is asked. */
export const isFresh = (p: Progress | undefined): boolean => ALL_SKILLS.every((s) => !p?.skills[s]?.right);
