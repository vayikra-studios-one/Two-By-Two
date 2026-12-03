import type { LevelData, Question } from '../core/types';
import questionsJson from './questions.json';

// Levels are loaded in filename order (01-…, 02-…).
const levelModules = import.meta.glob<LevelData>('./levels/*.json', { eager: true, import: 'default' });

export const LEVELS: readonly LevelData[] = Object.keys(levelModules)
  .sort()
  .map((k) => levelModules[k]!);

export const QUESTIONS: readonly Question[] = questionsJson as Question[];
