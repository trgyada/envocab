import { QuizDirection, QuizQuestion, QuizType, Word } from '../types';
import { createId } from '../utils/id';
import { attempts, getWordStatus, missed } from './wordStats';

/** Fisher-Yates */
export const shuffleArray = <T>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

export const calculateScore = (correct: number, total: number): number =>
  total === 0 ? 0 : Math.round((correct / total) * 100);

// ==========================================
// KELİME SEÇİMİ
// ==========================================

/** fresh: önce hiç görülmeyenler · wrong: yanlış yapılan ve boş bırakılanlar · random: rastgele */
export type WordChoice = 'fresh' | 'wrong' | 'random';

const REVIEW_SHARE = 0.2;
const REVIEW_COOLDOWN_MS = 20 * 60 * 60 * 1000;

const lastSeen = (word: Word) => {
  const time = word.lastPracticed ? new Date(word.lastPracticed).getTime() : 0;
  return Number.isNaN(time) ? 0 : time;
};

/**
 * "fresh" seçiminde aynı kelimeler üst üste gelmez:
 * 1. Hiç görülmemiş kelimeler (en fazla %20'si, son 20 saatte sorulmamış zorlanılan kelimelere ayrılır)
 * 2. Yeni kelime bitince en uzun süredir sorulmayan kelimeler, sırayla
 */
export const pickQuizWords = (words: Word[], limit: number, choice: WordChoice, now = Date.now()): Word[] => {
  const shuffled = shuffleArray(words);
  if (choice === 'random') return shuffled.slice(0, limit);

  const oldestFirst = shuffled.filter((w) => attempts(w) > 0).sort((a, b) => lastSeen(a) - lastSeen(b));
  if (choice === 'wrong') {
    return shuffleArray(oldestFirst.filter((w) => missed(w) > 0).slice(0, limit));
  }

  const unseen = shuffled.filter((w) => attempts(w) === 0);
  const reviewCount = unseen.length > 0 ? Math.floor(limit * REVIEW_SHARE) : 0;
  const review = oldestFirst
    .filter((w) => getWordStatus(w) === 'struggling' && now - lastSeen(w) >= REVIEW_COOLDOWN_MS)
    .slice(0, reviewCount);
  const picked = new Set([...review, ...unseen.slice(0, limit - review.length)]);
  for (const word of oldestFirst) {
    if (picked.size >= limit) break;
    picked.add(word);
  }
  return shuffleArray(Array.from(picked));
};

// ==========================================
// SORU ÜRETİMİ
// ==========================================

const normalizeOption = (value: string) => value.toLowerCase().trim();

const pickUniqueOptions = (pool: string[], used: Set<string>, needed: number) => {
  const picked: string[] = [];
  for (const option of shuffleArray(pool)) {
    if (picked.length >= needed) break;
    const normalized = normalizeOption(option);
    if (!normalized || used.has(normalized)) continue;
    used.add(normalized);
    picked.push(option.trim());
  }
  return picked;
};

const resolveDirection = (direction: QuizDirection, index: number): 'en-to-tr' | 'tr-to-en' =>
  direction === 'mixed' ? (index % 2 === 0 ? 'en-to-tr' : 'tr-to-en') : direction;

const baseQuestion = (word: Word, direction: 'en-to-tr' | 'tr-to-en') => ({
  id: createId(),
  word,
  question: direction === 'en-to-tr' ? word.english : word.turkish,
  correctAnswer: direction === 'en-to-tr' ? word.turkish : word.english,
  direction,
});

const multipleChoiceQuestion = (word: Word, pool: Word[], direction: 'en-to-tr' | 'tr-to-en'): QuizQuestion => {
  const base = baseQuestion(word, direction);
  const length = base.correctAnswer.length;
  const tiers: string[][] = [[], [], [], []];
  pool.forEach((other) => {
    if (other.id === word.id) return;
    const option = direction === 'en-to-tr' ? other.turkish : other.english;
    const samePos = Boolean(word.partOfSpeech) && other.partOfSpeech === word.partOfSpeech;
    const closeLength = Math.abs(option.length - length) <= 2;
    // Aynı tür + benzer uzunluk > aynı tür > benzer uzunluk > diğerleri
    tiers[samePos ? (closeLength ? 0 : 1) : closeLength ? 2 : 3].push(option);
  });
  const used = new Set([normalizeOption(base.correctAnswer)]);
  const wrong: string[] = [];
  tiers.forEach((tier) => wrong.push(...pickUniqueOptions(tier, used, 3 - wrong.length)));
  return { ...base, questionType: 'multiple-choice', options: shuffleArray([base.correctAnswer, ...wrong]) };
};

/** Kelimenin kendisi dışındaki eş anlamlıları */
export const usableSynonyms = (word: Word) =>
  (word.synonyms || []).map((s) => s.trim()).filter((s) => s && normalizeOption(s) !== normalizeOption(word.english));

const synonymQuestion = (word: Word, pool: Word[]): QuizQuestion => {
  const synonyms = usableSynonyms(word);
  const correctAnswer = synonyms[Math.floor(Math.random() * synonyms.length)];
  // Kelimenin diğer eş anlamlıları yanlış şık olmasın
  const used = new Set([word.english, ...synonyms].map(normalizeOption));
  const others = pool.filter((w) => w.id !== word.id);
  const wrong = pickUniqueOptions(others.flatMap((w) => w.synonyms || []), used, 3);
  wrong.push(...pickUniqueOptions(others.map((w) => w.english), used, 3 - wrong.length));
  return {
    id: createId(),
    word,
    questionType: 'synonym',
    question: word.english,
    options: shuffleArray([correctAnswer, ...wrong]),
    correctAnswer,
    direction: 'en-to-tr',
  };
};

export const generateQuiz = (
  words: Word[],
  type: QuizType,
  direction: QuizDirection,
  optionPool: Word[] = words
): QuizQuestion[] => {
  switch (type) {
    case 'synonym':
      return words.filter((w) => usableSynonyms(w).length > 0).map((w) => synonymQuestion(w, optionPool));
    case 'write':
    case 'flashcard':
      return words.map((w, i) => ({ ...baseQuestion(w, resolveDirection(direction, i)), questionType: type }));
    case 'multiple-choice':
      return words.map((w, i) => multipleChoiceQuestion(w, optionPool, resolveDirection(direction, i)));
    default:
      return [];
  }
};

// ==========================================
// YAZILI CEVAP KONTROLÜ
// ==========================================

const editDistance = (a: string, b: string) => {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
};

/** Virgülle ayrılmış anlamlardan herhangi birini kabul eder; uzun kelimede tek harf hatasını hoş görür */
export const checkWrittenAnswer = (answer: string, correct: string, language: string): 'exact' | 'typo' | null => {
  const normalize = (value: string) =>
    value
      .toLocaleLowerCase(language)
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[.!?'"’]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const given = normalize(answer);
  if (!given) return null;
  const accepted = [normalize(correct), ...correct.split(/[,;/]/).map(normalize)].filter(Boolean);
  if (accepted.includes(given)) return 'exact';
  return accepted.some((option) => option.length >= 5 && editDistance(given, option) === 1) ? 'typo' : null;
};
