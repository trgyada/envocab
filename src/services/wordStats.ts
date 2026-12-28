import type { Word, WordList } from '../types';

export type WordStatus = 'known' | 'learning' | 'struggling' | 'unseen';

/** Bilinemeyen: yanlış cevaplanan ya da boş bırakılan */
export const missed = (word: Word) => (word.incorrectCount || 0) + (word.blankCount || 0);

/** Kelimenin kaç kez sorulduğu; boş bırakılanlar da dahil */
export const attempts = (word: Word) => (word.correctCount || 0) + (word.incorrectCount || 0) + (word.blankCount || 0);

/**
 * Öğrenildi: en az 2 doğru ve %70 üzeri isabet.
 * Zorlanılan: en az 1 yanlış ya da boş ve %60 altı isabet.
 */
export const getWordStatus = (word: Word): WordStatus => {
  const total = attempts(word);
  if (total === 0) return 'unseen';
  const accuracy = word.correctCount / total;
  if (word.correctCount >= 2 && accuracy >= 0.7) return 'known';
  if (missed(word) > 0 && accuracy < 0.6) return 'struggling';
  return 'learning';
};

export const wordKey = (word: Pick<Word, 'english'>) => word.english.trim().toLowerCase();

/** Aynı kelime birden çok listede olabilir; en çok çalışılmış kopyayı tutar */
export const uniqueWords = (lists: WordList[]): Word[] => {
  const map = new Map<string, Word>();
  lists.forEach((list) =>
    list.words.forEach((word) => {
      const existing = map.get(wordKey(word));
      if (!existing || attempts(word) > attempts(existing)) map.set(wordKey(word), word);
    })
  );
  return Array.from(map.values());
};

export const countStatuses = (words: Word[]) => {
  const counts: Record<WordStatus, number> = { known: 0, learning: 0, struggling: 0, unseen: 0 };
  words.forEach((word) => (counts[getWordStatus(word)] += 1));
  return counts;
};

export const strugglingWords = (words: Word[]) =>
  words
    .filter((word) => getWordStatus(word) === 'struggling')
    .sort((a, b) => missed(b) - missed(a) || a.correctCount - b.correctCount);
