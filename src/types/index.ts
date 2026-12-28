import type { StudyLanguage } from '../utils/languages';

// ==========================================
// TEMEL TİPLER
// ==========================================

// Kelime türleri
export type PartOfSpeech = 'n' | 'v' | 'adj' | 'adv' | 'prep' | 'conj' | 'pron' | 'interj' | 'det' | 'phr' | '';

// CEFR Dil Seviyeleri
export type CEFRLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

// Kelime çifti - Excel'den gelen veri yapısı
export interface Word {
  id: string;
  english: string;
  turkish: string;
  partOfSpeech?: PartOfSpeech; // Kelime türü: n=noun, v=verb, adj=adjective vb.
  mastery: number; // 0-100 arası öğrenme seviyesi
  correctCount: number;
  incorrectCount: number;
  blankCount?: number; // "Bilmiyorum" denen soru sayısı; yanlışa eklenmez
  lastPracticed?: Date;
  exampleSentence?: string;
  exampleTranslation?: string;
  exampleLang?: StudyLanguage | 'tr';
  exampleUpdatedAt?: Date;
  exampleModel?: string;
  englishDefinition?: string; // İngilizce tanım (EN→EN)
  synonyms?: string[];
  difficultyLevel?: CEFRLevel; // Kelimenin zorluğu (A1-C2)
  frequencyRank?: number; // Corpus frekans sıralaması
  tags?: string[]; // Etiketler: "Business", "IT", "Academic" vb.
}

// Kelime listesi
export interface WordList {
  id: string;
  title: string;
  description?: string;
  language?: StudyLanguage;
  words: Word[];
  createdAt: Date;
  updatedAt: Date;
}

// Quiz soru yönü
export type QuizDirection = 'en-to-tr' | 'tr-to-en' | 'mixed';

// Quiz sorusu
export interface QuizQuestion {
  id: string;
  word: Word;
  questionType: 'multiple-choice' | 'matching' | 'flashcard' | 'write' | 'synonym' | 'sentence-builder';
  question: string;
  options?: string[];
  correctAnswer: string;
  userAnswer?: string;
  isCorrect?: boolean;
  direction?: 'en-to-tr' | 'tr-to-en'; // Bu sorunun yönü (karışık modda her soru için farklı olabilir)
}

// Quiz tipleri
export type QuizType = 'multiple-choice' | 'matching' | 'flashcard' | 'write' | 'synonym' | 'sentence-builder';

// Quiz sonucu
export interface QuizResult {
  id: string;
  wordListId: string;
  wordListTitle: string;
  language?: StudyLanguage;
  quizType: QuizType;
  totalQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  blankAnswers?: number; // Boşların yanlış sayıldığı eski setlerde yoktur
  score: number; // Yüzde
  duration: number; // Saniye
  completedAt: Date;
}

/** Bir sette verilen cevap; "Bilmiyorum" için isBlank true olur */
export interface AnswerRecord {
  word: Word;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  isBlank?: boolean;
}
