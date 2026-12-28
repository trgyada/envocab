import type { QuizResult, QuizType } from '../types';

export const QUIZ_TYPE_LABELS: Record<QuizType, string> = {
  'multiple-choice': 'Çoktan seçmeli',
  flashcard: 'Kart',
  matching: 'Eşleştirme',
  write: 'Yazma',
  synonym: 'Eş anlamlı',
  'sentence-builder': 'Cümle kurma',
};

export interface DayStat {
  key: string;
  date: Date;
  questions: number;
  correct: number;
}

export const dayKey = (value: Date | string) => {
  const date = new Date(value);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
};

const daysAgo = (count: number, now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - count);

export const filterByDays = (results: QuizResult[], days: number | null, now = new Date()) =>
  days === null ? results : results.filter((r) => new Date(r.completedAt) >= daysAgo(days - 1, now));

export const summarize = (results: QuizResult[]) => {
  const questions = results.reduce((sum, r) => sum + r.totalQuestions, 0);
  const correct = results.reduce((sum, r) => sum + r.correctAnswers, 0);
  return {
    quizzes: results.length,
    questions,
    correct,
    accuracy: questions ? Math.round((correct / questions) * 100) : null,
    minutes: Math.round(results.reduce((sum, r) => sum + (r.duration || 0), 0) / 60),
  };
};

export const dailyStats = (results: QuizResult[], days: number, now = new Date()): DayStat[] => {
  const list: DayStat[] = Array.from({ length: days }, (_, i) => {
    const date = daysAgo(days - 1 - i, now);
    return { key: dayKey(date), date, questions: 0, correct: 0 };
  });
  const map = new Map(list.map((day) => [day.key, day]));
  results.forEach((r) => {
    const day = map.get(dayKey(r.completedAt));
    if (!day) return;
    day.questions += r.totalQuestions;
    day.correct += r.correctAnswers;
  });
  return list;
};

/** Bugün henüz çalışılmadıysa seri dünden sayılır */
export const currentStreak = (results: QuizResult[], now = new Date()) => {
  const keys = new Set(results.map((r) => dayKey(r.completedAt)));
  let offset = keys.has(dayKey(now)) ? 0 : 1;
  let streak = 0;
  while (keys.has(dayKey(daysAgo(offset, now)))) {
    streak += 1;
    offset += 1;
  }
  return streak;
};

export const statsByType = (results: QuizResult[]) => {
  const groups = new Map<QuizType, QuizResult[]>();
  results.forEach((r) => groups.set(r.quizType, [...(groups.get(r.quizType) || []), r]));
  return Array.from(groups, ([type, items]) => ({
    type,
    label: QUIZ_TYPE_LABELS[type] ?? 'Quiz',
    ...summarize(items),
  })).sort((a, b) => b.questions - a.questions);
};
