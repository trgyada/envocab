import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CircleHelp, GalleryVerticalEnd, Keyboard, Languages, Link2, Repeat2 } from 'lucide-react';
import MultipleChoice from '../components/MultipleChoice';
import Matching from '../components/Matching';
import SentenceBuilder from '../components/SentenceBuilder';
import TypeAnswer from '../components/TypeAnswer';
import {
  calculateScore,
  generateQuiz,
  selectWordsForReview,
  selectWordsSimple,
  shuffleArray,
  prioritizeUnseenWords,
  selectBalancedMix,
  QuestionSourceTag
} from '../services/quizEngine';
import { estimateQualityFromResponse } from '../services/sm2Algorithm';
import { useCardStore } from '../stores/cardStore';
import { useReviewSessionStore } from '../stores/reviewSessionStore';
import { useUserProgressStore } from '../stores/userProgressStore';
import { useWordListStore } from '../stores/wordListStore';
import { QuizQuestion, QuizType, Word } from '../types';
import {
  GERMAN_EXAMPLE_LEVEL_OPTIONS,
  GermanExampleLevel,
  getExampleModelLabel,
  isStoredExampleCurrent,
} from '../utils/exampleGeneration';
import { useGermanExampleLevel } from '../hooks/useGermanExampleLevel';
import {
  AppLanguageCode,
  DEFAULT_STUDY_LANGUAGE,
  getDirectionLabel,
  getStudyLanguageConfig,
} from '../utils/languages';

type QuizPhase = 'select-list' | 'select-type' | 'quiz';

const Timer: React.FC<{ startTime: Date | null }> = ({ startTime }) => {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!startTime) return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startTime.getTime()) / 1000)), 1000);
    return () => clearInterval(id);
  }, [startTime]);
  const minutes = Math.floor(elapsed / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (elapsed % 60).toString().padStart(2, '0');
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 16px',
        background: 'rgba(255, 152, 0, 0.15)',
        borderRadius: '20px',
        fontWeight: 600
      }}
    >
      Süre {minutes}:{seconds}
    </div>
  );
};





type ExampleState = {
  sentence?: string;
  translation?: string;
  loading?: boolean;
  error?: string;
  lang?: AppLanguageCode;
  level?: GermanExampleLevel;
};

const getStoredExample = (word: Word, lang: AppLanguageCode, germanLevel: GermanExampleLevel) => {
  if (isStoredExampleCurrent(word.exampleSentence, word.exampleLang, word.exampleModel, lang, germanLevel)) {
    return {
      sentence: word.exampleSentence,
      translation: word.exampleTranslation,
      lang,
      level: lang === 'de' ? germanLevel : undefined,
    };
  }
  return null;
};

const getExampleStateKey = (
  wordId: string,
  direction: string,
  language: AppLanguageCode,
  germanLevel: GermanExampleLevel
) => `${wordId}-${direction}-${language === 'de' ? germanLevel : 'default'}`;

const Quiz: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { wordLists, selectedListId, selectWordList, updateWordMastery, updateWordExample, activeLanguage } = useWordListStore();
  const studyLanguage = activeLanguage || DEFAULT_STUDY_LANGUAGE;
  const languageConfig = getStudyLanguageConfig(studyLanguage);
  const [germanExampleLevel, setGermanExampleLevel] = useGermanExampleLevel();
  const { addQuizResult } = useUserProgressStore();
  const { cards, cardStates, createCardsFromWords, getCardByWordId, updateCardState } = useCardStore();
  const { startSession, endSession, addReviewLog, incrementCorrect, incrementIncorrect, incrementReviewed } =
    useReviewSessionStore();

  const locationState = (location.state as { dueWordIds?: string[]; mode?: string } | null) || null;
  const requestedDueWordIds = locationState?.mode === 'due-review' ? locationState.dueWordIds : undefined;
  const [dueReviewDismissed, setDueReviewDismissed] = useState(false);
  // Analytics'ten gelen sıra korunur: en çok gecikmiş kelime önce
  const dueReviewWords = React.useMemo(() => {
    if (!requestedDueWordIds || dueReviewDismissed) return [];
    const wordMap = new Map(wordLists.flatMap((l) => l.words).map((w) => [w.id, w]));
    return requestedDueWordIds.map((id) => wordMap.get(id)).filter((w): w is Word => !!w);
  }, [requestedDueWordIds, dueReviewDismissed, wordLists]);
  const isDueReviewMode = dueReviewWords.length > 0;

  const [phase, setPhase] = useState<QuizPhase>('select-list');
  const [quizType, setQuizType] = useState<QuizType>('multiple-choice');
  const [quizDirection, setQuizDirection] = useState<'en-to-tr' | 'tr-to-en' | 'mixed'>('mixed');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answerSheet, setAnswerSheet] = useState<
    { word: Word; userAnswer: string; correctAnswer: string; isCorrect: boolean }[]
  >([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongWords, setWrongWords] = useState<Word[]>([]);
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [questionCount, setQuestionCount] = useState(10);
  const [onlyDifficultWords, setOnlyDifficultWords] = useState(false);
  const [useSM2Selection, setUseSM2Selection] = useState(true);
  const [showExamples, setShowExamples] = useState(false);
  const [showDefinitions, setShowDefinitions] = useState(false);
  const [exampleMap, setExampleMap] = useState<Record<string, ExampleState>>({});
  const [definitionMap, setDefinitionMap] = useState<
    Record<string, { text?: string; loading?: boolean; error?: string }>
  >({});
  const [sentencePreparation, setSentencePreparation] = useState<{
    current: number;
    total: number;
    error?: string;
  } | null>(null);
  const sourceTagMapRef = useRef<Map<string, QuestionSourceTag>>(new Map());
  const [hasAnswered, setHasAnswered] = useState(false);
  const [examMode, setExamMode] = useState(false);
  const allDifficultWords = React.useMemo(() => {
    const map = new Map<string, Word>();
    const unknown = wordLists.find((l) => l.id === 'unknown');
    wordLists
      .filter((l) => l.id !== 'unknown')
      .forEach((l) =>
        l.words
          .filter((w) => w.incorrectCount > 0)
          .forEach((w) => {
            if (!map.has(w.id)) map.set(w.id, w);
          })
      );
    unknown?.words.forEach((w) => {
      if (!map.has(w.id)) map.set(w.id, w);
    });
    return Array.from(map.values());
  }, [wordLists]);

  const [flashcardWords, setFlashcardWords] = useState<Word[]>([]);
  const [currentFlashcardIndex, setCurrentFlashcardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [flashcardDirection, setFlashcardDirection] = useState<'en-to-tr' | 'tr-to-en'>('en-to-tr');

  const questionStartTimeRef = useRef<number>(0);
  const totalQuestionsRef = useRef(0);
  const quizStartedRef = useRef(false);
  const flashcardTimerRef = useRef<number | null>(null);

  const selectedList = wordLists.find((l) => l.id === selectedListId);
  const difficultWords =
    selectedList?.words.filter((w) => w.incorrectCount > 0 || (w.correctCount > 0 && w.mastery < 50)) || [];

  useEffect(() => {
    if (selectedListId && !selectedList) {
      // seçili liste bulunamadıysa yeniden seçim ekranına dön
      setPhase('select-list');
      selectWordList(null);
    }
  }, [selectedListId, selectedList, selectWordList]);

  useEffect(() => {
    // Quiz sırasında her cevap wordLists'i değiştirir; ayar ekranına geri dönme
    if (!isDueReviewMode || quizStartedRef.current) return;
    if (!selectedList?.words.length) {
      const owner = wordLists.find((l) => l.words.some((w) => w.id === dueReviewWords[0].id));
      if (owner) selectWordList(owner.id);
    }
    setPhase('select-type');
  }, [isDueReviewMode, dueReviewWords, selectWordList, selectedList, wordLists]);

  useEffect(() => {
    if (!quizStartedRef.current && selectedListId && wordLists.find((l) => l.id === selectedListId)) {
      setPhase('select-type');
    }
  }, [selectedListId, wordLists]);

  useEffect(() => {
    if (selectedList && selectedList.words.length > 0) {
      createCardsFromWords(selectedList.words);
    }
  }, [selectedList, createCardsFromWords]);

  useEffect(() => {
    if (isDueReviewMode) {
      setQuestionCount(dueReviewWords.length);
      return;
    }
    if (!selectedList?.words.length) return;
    const maxQuestions = selectedList.words.length;
    const minQuestions = Math.min(5, maxQuestions);
    setQuestionCount((current) => Math.min(maxQuestions, Math.max(minQuestions, current)));
  }, [selectedList?.id, selectedList?.words.length, isDueReviewMode, dueReviewWords.length]);

  useEffect(() => {
    if (quizType === 'synonym') {
      setQuizDirection('en-to-tr');
    } else if (quizType === 'sentence-builder') {
      setQuizDirection('tr-to-en');
    }
    setSentencePreparation(null);
  }, [quizType]);

  useEffect(() => {
    if (quizType !== 'multiple-choice' && examMode) {
      setExamMode(false);
    }
  }, [quizType, examMode]);

  // Test modunda örnek cümle zorla kapalı
  useEffect(() => {
    if (examMode) setShowExamples(false);
  }, [examMode]);

  useEffect(() => {
    if (!showExamples) return;
    if (quizType !== 'multiple-choice') return;
    if (questions.length === 0) return;
    if (currentIndex >= questions.length) return;
    const q = questions[currentIndex];
    const dir = (q.direction as string) || 'en-to-tr';
    if (dir === 'tr-to-en') return; // TR -> EN ise örnek cümle alma
    const lang: AppLanguageCode = dir === 'tr-to-en' ? 'tr' : studyLanguage;
    const key = getExampleStateKey(q.word.id, dir, lang, germanExampleLevel);
    const stored = getStoredExample(q.word, lang, germanExampleLevel);
    if (stored?.sentence) {
      setExampleMap((prev) => ({
        ...prev,
        [key]: { ...stored, loading: false, error: undefined, lang },
      }));
      return;
    }
    const existing = exampleMap[key];
    if (existing?.sentence || existing?.loading) return;
    // fire and forget
    setExampleMap((prev) => ({ ...prev, [key]: { ...prev[key], loading: true, error: undefined } }));
    fetch('/api/example', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        word: lang === 'tr' ? q.word.turkish : q.word.english,
        lang,
        level: lang === 'de' ? germanExampleLevel : undefined,
      })
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          if (res.status === 429) {
            throw new Error('429: Rate limit aşıldı, lütfen biraz sonra tekrar dene.');
          }
          throw new Error(data?.error || 'Örnek alınamadı');
        }
        setExampleMap((prev) => ({
          ...prev,
          [key]: {
            sentence: data.sentence,
            translation: data.translation,
            loading: false,
            lang,
            level: lang === 'de' ? germanExampleLevel : undefined,
          }
        }));
        updateWordExample(q.word.id, {
          sentence: data.sentence,
          translation: data.translation,
          lang,
          model: getExampleModelLabel(lang, germanExampleLevel),
          updatedAt: new Date(),
        });
      })
      .catch((err) => {
        setExampleMap((prev) => ({
          ...prev,
          [key]: { loading: false, error: err instanceof Error ? err.message : 'Örnek alınamadı' }
        }));
      });
  }, [showExamples, questions, currentIndex, updateWordExample, studyLanguage, germanExampleLevel]);

  // Definition otomatik yükleme (showDefinitions açıksa ve soru yönü en->tr ise)
  useEffect(() => {
    if (!showDefinitions) return;
    if (quizType !== 'multiple-choice') return;
    if (questions.length === 0) return;
    if (currentIndex >= questions.length) return;
    const q = questions[currentIndex];
    // Soru yönü tr->en ise definition yükleme (İngilizce tanım sadece İngilizce soru için mantıklı)
    const direction = (q.direction as string) || 'en-to-tr';
    if (direction === 'tr-to-en') return;
    
    const defKey = q.word.id;
    const existing = definitionMap[defKey];
    if (existing?.text || existing?.loading) return;
    
    // Excel'den gelen englishDefinition varsa onu kullan (API'ye gitme)
    if (q.word.englishDefinition) {
      setDefinitionMap((prev) => ({
        ...prev,
        [defKey]: { text: q.word.englishDefinition, loading: false }
      }));
      return;
    }
    
    // API'den definition al
    setDefinitionMap((prev) => ({ ...prev, [defKey]: { ...prev[defKey], loading: true, error: undefined } }));
    fetch('/api/definition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word: q.word.english, language: studyLanguage })
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Tanım alınamadı');
        }
        setDefinitionMap((prev) => ({
          ...prev,
          [defKey]: { text: data.definition, loading: false }
        }));
      })
      .catch((err) => {
        setDefinitionMap((prev) => ({
          ...prev,
          [defKey]: { loading: false, error: err instanceof Error ? err.message : 'Tanım alınamadı' }
        }));
      });
  }, [showDefinitions, questions, currentIndex, studyLanguage]);


  useEffect(() => {
    setHasAnswered(false);
  }, [currentIndex, questions]);

  const getOptionMeaning = (option: string) => {
    const list = selectedList;
    if (!list) return '';
    const lower = option.trim().toLowerCase();
    const matchTr = list.words.find((w) => w.turkish.trim().toLowerCase() === lower);
    if (matchTr) return matchTr.english;
    const matchEn = list.words.find((w) => w.english.trim().toLowerCase() === lower);
    if (matchEn) return matchEn.turkish;
    return '';
  };

  const prepareSentenceQuestions = async (words: Word[]): Promise<QuizQuestion[]> => {
    const prepared = new Map<string, { sentence: string; translation: string }>();
    const missing: Word[] = [];

    words.forEach((word) => {
      const stored = getStoredExample(word, 'de', germanExampleLevel);
      if (stored?.sentence && stored.translation) {
        prepared.set(word.id, { sentence: stored.sentence, translation: stored.translation });
      } else {
        missing.push(word);
      }
    });

    if (missing.length > 0) {
      for (let offset = 0; offset < missing.length; offset += 20) {
        const batch = missing.slice(offset, offset + 20);
        try {
          const response = await fetch('/api/sentence-exercises', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              level: germanExampleLevel,
              words: batch.map((word) => ({ id: word.id, word: word.english, meaning: word.turkish })),
            }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data?.error || 'Cümleler hazırlanamadı.');
          const exercises = Array.isArray(data?.exercises) ? data.exercises : [];
          exercises.forEach((exercise: { id?: string; sentence?: string; translation?: string }) => {
            if (!exercise.id || !exercise.sentence?.trim() || !exercise.translation?.trim()) return;
            const sentence = exercise.sentence.trim();
            const translation = exercise.translation.trim();
            prepared.set(exercise.id, { sentence, translation });
            updateWordExample(exercise.id, {
              sentence,
              translation,
              lang: 'de',
              model: getExampleModelLabel('de', germanExampleLevel),
              updatedAt: new Date(),
            });
          });
          setSentencePreparation({ current: Math.min(words.length, prepared.size), total: words.length });
        } catch (error) {
          if (prepared.size === 0) throw error;
        }
      }
    }

    return words.flatMap((word, index) => {
      const exercise = prepared.get(word.id);
      if (!exercise) return [];
      return [{
        id: `sentence-builder-${word.id}-${index}-${Date.now()}`,
        word,
        questionType: 'sentence-builder' as const,
        question: exercise.translation,
        correctAnswer: exercise.sentence,
        direction: 'tr-to-en' as const,
      }];
    });
  };

  const startQuiz = async () => {
    if (!selectedList || !selectedList.words.length) {
      setPhase('select-list');
      return;
    }
    if (examMode) setShowExamples(false);
    let wordsToUse: Word[];

    if (isDueReviewMode) {
      wordsToUse = dueReviewWords.slice(0, questionCount);
    } else if (onlyDifficultWords) {
      wordsToUse = quizType === 'sentence-builder'
        ? difficultWords
        : (allDifficultWords.length > 0 ? allDifficultWords : difficultWords);
    } else if (useSM2Selection && cards.length > 0) {
      wordsToUse = selectWordsForReview(selectedList.words, cardStates, cards, {
        limit: questionCount,
        newCardLimit: Math.ceil(questionCount / 3),
        shuffle: true
      });
    } else {
      wordsToUse = selectWordsSimple(selectedList.words, { limit: questionCount, prioritizeDifficult: true });
    }

    if (quizType === 'synonym') {
      const eligible = wordsToUse.filter((w) => (w.synonyms || []).length > 0);
      if (eligible.length === 0) {
        window.alert('Bu listede eş anlamlı bulunamadı. Önce eş anlamlıları üretmelisin.');
        return;
      }
      wordsToUse = eligible;
    }

    // Dengeli dağılım: %20 en az sorulan, %20 yanlış yapılan, %60 rastgele
    const balanced = selectBalancedMix(wordsToUse, Math.min(questionCount, wordsToUse.length));
    const sourceMap = new Map<string, QuestionSourceTag>();
    balanced.forEach((b) => sourceMap.set(b.word.id, b.source));
    sourceTagMapRef.current = sourceMap;
    const wordsOnly = balanced.map((b) => b.word);

    const count = Math.min(questionCount, wordsOnly.length);

    if (quizType === 'sentence-builder') {
      setSentencePreparation({ current: 0, total: count });
      try {
        const generated = await prepareSentenceQuestions(wordsOnly.slice(0, count));
        if (generated.length === 0) throw new Error('Bu kelimeler için cümle hazırlanamadı.');
        quizStartedRef.current = true;
        startSession(selectedListId || '', generated.length);
        setStartTime(new Date());
        questionStartTimeRef.current = Date.now();
        setCorrectCount(0);
        setWrongWords([]);
        setExampleMap({});
        setDefinitionMap({});
        setCurrentIndex(0);
        setAnswerSheet([]);
        setQuestions(generated);
        totalQuestionsRef.current = generated.length;
        setSentencePreparation(null);
        setPhase('quiz');
      } catch (error) {
        setSentencePreparation({
          current: 0,
          total: count,
          error: error instanceof Error ? error.message : 'Cümleler hazırlanamadı.',
        });
      }
      return;
    }

    quizStartedRef.current = true;
    startSession(selectedListId || '', count);
    setStartTime(new Date());
    questionStartTimeRef.current = Date.now();
    setCorrectCount(0);
    setWrongWords([]);
    setExampleMap({});
    setDefinitionMap({});
    sourceTagMapRef.current = new Map();
    clearFlashcardTimer();
    setCurrentIndex(0);
    setAnswerSheet([]);
    totalQuestionsRef.current = count;

    if (quizType === 'matching') {
      setFlashcardWords(wordsToUse.slice(0, 8));
      setPhase('quiz');
      return;
    }

    if (quizType === 'flashcard') {
      setFlashcardWords(wordsToUse.slice(0, count));
      setCurrentFlashcardIndex(0);
      setIsFlipped(false);
      setFlashcardDirection(Math.random() < 0.5 ? 'en-to-tr' : 'tr-to-en');
      setPhase('quiz');
      return;
    }

    // Şık havuzu: tüm liste + başka listelerden gelen (zor/tekrar) kelimeler
    const allWordsPool = Array.from(
      new Map([...selectedList.words, ...wordsToUse].map((w) => [w.id, w])).values()
    );
    const generated = generateQuiz(wordsOnly, quizType, count, quizDirection, allWordsPool).map((q) => ({
      ...q,
      sourceTag: sourceMap.get(q.word.id)
    })) as any;
    setQuestions(generated);
    totalQuestionsRef.current = generated.length;
    setPhase('quiz');
  };

  const clearFlashcardTimer = () => {
    if (flashcardTimerRef.current !== null) window.clearTimeout(flashcardTimerRef.current);
    flashcardTimerRef.current = null;
  };

  // Zor/tekrar kelimeleri başka listeden gelebilir; ilerlemeyi kelimenin kendi listesine yaz
  const recordMastery = (wordId: string, isCorrect: boolean) => {
    const owner = [selectedList, ...wordLists].find((l) => l?.words.some((w) => w.id === wordId));
    if (owner) updateWordMastery(owner.id, wordId, isCorrect);
  };

  const finishQuiz = (finalCorrect: number, finalTotal: number, finalWrong: Word[]) => {
    clearFlashcardTimer();
    const endTime = new Date();
    const duration = startTime ? Math.round((endTime.getTime() - startTime.getTime()) / 1000) : 0;
    quizStartedRef.current = false;
    endSession();
    addQuizResult({
      sessionId: crypto.randomUUID(),
      wordListId: selectedListId || '',
      wordListTitle: isDueReviewMode ? 'Tekrar zamanı gelenler' : selectedList?.title || '',
      language: studyLanguage,
      quizType,
      totalQuestions: finalTotal,
      correctAnswers: finalCorrect,
      incorrectAnswers: finalTotal - finalCorrect,
      score: calculateScore(finalCorrect, finalTotal),
      duration,
      wrongWords: finalWrong
    });
    navigate('/results', {
      state: {
        score: calculateScore(finalCorrect, finalTotal),
        correct: finalCorrect,
        total: finalTotal,
        wrongWords: finalWrong,
        quizType,
        duration,
        answerSheet,
        examMode
      }
    });
  };

  const handleFinishEarly = () => {
    const total = totalQuestionsRef.current || questions.length || flashcardWords.length || 0;
    const effectiveTotal = Math.max(currentIndex + 1, total);
    finishQuiz(correctCount, effectiveTotal, wrongWords);
  };

  const updateSM2CardState = (word: Word, isCorrect: boolean, responseTimeMs: number) => {
    const card = getCardByWordId(word.id);
    if (!card) return;
    const quality = estimateQualityFromResponse(responseTimeMs, isCorrect);
    updateCardState(card.id, quality, responseTimeMs);
    addReviewLog({
      cardId: card.id,
      wordId: word.id,
      responseTimeMs,
      quality,
      questionType: quizType,
      wasCorrect: isCorrect
    });
    incrementReviewed();
    if (isCorrect) incrementCorrect();
    else incrementIncorrect();
  };

  const handleAnswer = (
    isCorrect: boolean,
    word: Word,
    userAnswer: string,
    direction: 'en-to-tr' | 'tr-to-en' | undefined
  ) => {
    const responseTimeMs = Date.now() - questionStartTimeRef.current;
    recordMastery(word.id, isCorrect);
    updateSM2CardState(word, isCorrect, responseTimeMs);

    const newCorrect = isCorrect ? correctCount + 1 : correctCount;
    const newWrong = isCorrect ? wrongWords : [...wrongWords, word];
    setCorrectCount(newCorrect);
    setWrongWords(newWrong);
    const currentQuestion = questions[currentIndex];
    const correctAnswer = currentQuestion?.correctAnswer || (direction === 'tr-to-en' ? word.english : word.turkish);
    setAnswerSheet((prev) => [
      ...prev,
      { word, userAnswer, correctAnswer, isCorrect }
    ]);
    setHasAnswered(true);
  };

  const handleFlashcardAnswer = (knew: boolean) => {
    // Sonraki karta geçiş beklenirken aynı kart ikinci kez cevaplanmasın
    if (flashcardTimerRef.current !== null) return;
    const currentWord = flashcardWords[currentFlashcardIndex];
    const totalCards = flashcardWords.length;
    const responseTimeMs = Date.now() - questionStartTimeRef.current;
    recordMastery(currentWord.id, knew);
    updateSM2CardState(currentWord, knew, responseTimeMs);

    const newCorrect = knew ? correctCount + 1 : correctCount;
    const newWrong = knew ? wrongWords : [...wrongWords, currentWord];
    setCorrectCount(newCorrect);
    setWrongWords(newWrong);
    setIsFlipped(false);

    const isLastCard = currentFlashcardIndex >= totalCards - 1;
    if (isLastCard) {
      flashcardTimerRef.current = window.setTimeout(() => finishQuiz(newCorrect, totalCards, newWrong), 1000);
    } else {
      flashcardTimerRef.current = window.setTimeout(() => {
        flashcardTimerRef.current = null;
        setCurrentFlashcardIndex((prev) => prev + 1);
        setFlashcardDirection(Math.random() < 0.5 ? 'en-to-tr' : 'tr-to-en');
        questionStartTimeRef.current = Date.now();
      }, 1000);
    }
  };

  const handleMatchingWordResult = (wordId: string, isCorrect: boolean) => {
    const word = [...flashcardWords, ...(selectedList?.words || [])].find((w) => w.id === wordId);
    if (!word) return;
    const responseTimeMs = Date.now() - questionStartTimeRef.current;
    updateSM2CardState(word, isCorrect, responseTimeMs);
    questionStartTimeRef.current = Date.now();
  };

  const handleMatchingComplete = (correct: number, total: number, wrong: Word[]) => {
    finishQuiz(correct, total, wrong);
  };

  const goNextQuestion = (force = false) => {
    if (!force && !hasAnswered) return;
    const isLast = currentIndex >= questions.length - 1;
    if (isLast) {
      const total = totalQuestionsRef.current || questions.length;
      finishQuiz(correctCount, total, wrongWords);
    } else {
      setCurrentIndex((prev) => prev + 1);
      questionStartTimeRef.current = Date.now();
      setHasAnswered(false);
    }
  };

  // Test modunda (sadece çoktan seçmeli) cevaplandıktan sonra otomatik geç
  useEffect(() => {
    if (examMode && quizType === 'multiple-choice' && hasAnswered) {
      const id = setTimeout(() => goNextQuestion(true), 300);
      return () => clearTimeout(id);
    }
  }, [examMode, quizType, hasAnswered]);

  const handleExitQuiz = () => {
    if (window.confirm('Quizden çıkmak istiyor musun? İlerlemen kaybolacak.')) {
      quizStartedRef.current = false;
      clearFlashcardTimer();
      endSession();
      setPhase('select-type');
      setCurrentIndex(0);
      setCorrectCount(0);
      setWrongWords([]);
      setStartTime(null);
    }
  };

  // select list
  if (phase === 'select-list') {
    return (
      <div className="quiz-container">
        <h1 style={{ marginBottom: '30px', textAlign: 'center' }}>Liste Seç</h1>
        {wordLists.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">📂</div>
            <p>Henüz kelime listesi yok.</p>
            <button className="btn btn-primary" onClick={() => navigate('/word-lists')} style={{ marginTop: '20px' }}>
              Liste Yükle
            </button>
          </div>
        ) : (
          <div className="wordlist-grid">
            {wordLists.map((list) => (
              <button
                key={list.id}
                type="button"
                className={`wordlist-card quiz-list-card ${selectedListId === list.id ? 'selected' : ''}`}
                onClick={() => {
                  selectWordList(list.id);
                  setPhase('select-type');
                }}
                aria-pressed={selectedListId === list.id}
              >
                <h3>{list.title}</h3>
                <p>{list.words.length} kelime</p>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // select type/settings
  if (phase === 'select-type') {
    const maxQuestions = (isDueReviewMode ? dueReviewWords.length : selectedList?.words.length) || 10;
    const minQuestions = Math.min(5, maxQuestions);
    const boundedQuestionCount = Math.min(maxQuestions, Math.max(minQuestions, questionCount));
    const directionDisabled = quizType === 'synonym' || quizType === 'sentence-builder';
    const multipleChoiceSettingsEnabled = quizType === 'multiple-choice' && !examMode;
    const isPreparingSentenceQuiz = Boolean(
      sentencePreparation && !sentencePreparation.error && sentencePreparation.current < sentencePreparation.total
    );
    const hasDifficultWords = quizType === 'sentence-builder'
      ? difficultWords.length > 0
      : allDifficultWords.length > 0 || difficultWords.length > 0;
    return (
      <div className="quiz-container">
        <h1 style={{ marginBottom: '10px', textAlign: 'center' }}>Quiz Ayarları</h1>
        <p style={{ textAlign: 'center', color: 'var(--text-secondary)', marginBottom: '30px' }}>
          {isDueReviewMode
            ? `Tekrar zamanı gelenler - ${dueReviewWords.length} kelime`
            : `${selectedList?.title} - ${selectedList?.words.length} kelime`}
        </p>

        <div style={{ maxWidth: '520px', margin: '0 auto' }}>
          <div style={{ marginBottom: '30px' }}>
            <label style={{ display: 'block', marginBottom: '10px', fontWeight: '600' }}>
              Soru Sayısı: {boundedQuestionCount}
            </label>
            <input
              type="range"
              min={minQuestions}
              max={maxQuestions}
              value={boundedQuestionCount}
              onChange={(e) => setQuestionCount(parseInt(e.target.value))}
              style={{ width: '100%' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              <span>{minQuestions}</span>
              <span>{maxQuestions}</span>
            </div>
          </div>

          <div style={{ marginBottom: '30px' }}>
            <label style={{ display: 'block', marginBottom: '15px', fontWeight: '600' }}>Quiz Tipi Seç</label>
            <div className="quiz-type-grid">
              {[
                { type: 'multiple-choice' as QuizType, icon: CircleHelp, label: 'Çoktan Seçmeli' },
                { type: 'flashcard' as QuizType, icon: GalleryVerticalEnd, label: 'Flashcard' },
                { type: 'matching' as QuizType, icon: Link2, label: 'Eşleşme' },
                { type: 'write' as QuizType, icon: Keyboard, label: 'Yazarak Cevap' },
                { type: 'synonym' as QuizType, icon: Repeat2, label: 'Eş Anlamlı' },
                ...(studyLanguage === 'de'
                  ? [{ type: 'sentence-builder' as QuizType, icon: Languages, label: 'Cümle Kurma' }]
                  : [])
              ].map(({ type, icon: Icon, label }) => (
                <button
                  key={type}
                  type="button"
                  className={`quiz-type-card ${quizType === type ? 'selected' : ''}`}
                  onClick={() => setQuizType(type)}
                  aria-pressed={quizType === type}
                >
                  <span className="quiz-type-icon" aria-hidden="true"><Icon size={26} /></span>
                  <span className="quiz-type-label">{label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="quiz-setting-row quiz-setting-row-compact"
              onClick={() => setExamMode((value) => !value)}
              disabled={quizType !== 'multiple-choice'}
              aria-pressed={examMode}
            >
              <span className={`toggle-shell ${examMode ? 'enabled' : 'disabled'}`} aria-hidden="true">
                <span className="toggle-knob" />
              </span>
              <span className="quiz-setting-description">Test modu: geri bildirim gizli, sonuç tablosu açık</span>
            </button>
          </div>

          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', marginBottom: '12px', fontWeight: '600' }}>Soru yönü</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
              {[
                { value: 'mixed' as const, label: getDirectionLabel(studyLanguage, 'mixed') },
                { value: 'en-to-tr' as const, label: getDirectionLabel(studyLanguage, 'en-to-tr') },
                { value: 'tr-to-en' as const, label: getDirectionLabel(studyLanguage, 'tr-to-en') }
              ].map((item) => (
                <button
                  key={item.value}
                  onClick={() => {
                    if (directionDisabled) return;
                    setQuizDirection(item.value);
                  }}
                  className={`btn ${quizDirection === item.value ? 'btn-primary' : 'btn-outline'}`}
                  disabled={directionDisabled}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    cursor: directionDisabled ? 'not-allowed' : 'pointer',
                    opacity: directionDisabled ? 0.5 : 1
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="quiz-setting-row"
            disabled={!multipleChoiceSettingsEnabled}
            aria-pressed={showExamples}
            onClick={() => setShowExamples((value) => !value)}
          >
            <span className="quiz-setting-copy">
              <strong>Örnek cümle (Gemini)</strong>
              <span className="quiz-setting-description">
                Quiz başlamadan örnek cümleler hazırlanır; çeviri yanıt sonrasında gösterilir.
              </span>
            </span>
            <span className={`toggle-shell ${showExamples && multipleChoiceSettingsEnabled ? 'enabled' : 'disabled'}`} aria-hidden="true">
              <span className="toggle-knob" />
            </span>
          </button>

          {studyLanguage === 'de' && (
            <fieldset
              className="example-level-fieldset"
              disabled={(quizType !== 'multiple-choice' && quizType !== 'sentence-builder') || examMode}
            >
              <legend>Almanca örnek cümle seviyesi</legend>
              <div className="example-level-segments">
                {GERMAN_EXAMPLE_LEVEL_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={germanExampleLevel === option.id ? 'active' : ''}
                    onClick={() => setGermanExampleLevel(option.id)}
                    aria-pressed={germanExampleLevel === option.id}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <p>
                {GERMAN_EXAMPLE_LEVEL_OPTIONS.find((option) => option.id === germanExampleLevel)?.description}
              </p>
            </fieldset>
          )}

          <button
            type="button"
            className="quiz-setting-row"
            disabled={!multipleChoiceSettingsEnabled}
            aria-pressed={showDefinitions}
            onClick={() => setShowDefinitions((value) => !value)}
          >
            <span className="quiz-setting-copy">
              <strong>
                {languageConfig.flag} {languageConfig.definitionLabel}
              </strong>
              <span className="quiz-setting-description">
                Kelimenin {languageConfig.sourceLabel} açıklamasını göster.
              </span>
            </span>
            <span className={`toggle-shell ${showDefinitions && multipleChoiceSettingsEnabled ? 'enabled' : 'disabled'}`} aria-hidden="true">
              <span className="toggle-knob" />
            </span>
          </button>

          <button
            type="button"
            className={`quiz-setting-row quiz-setting-difficult ${onlyDifficultWords ? 'is-active' : ''}`}
            onClick={() => setOnlyDifficultWords((value) => !value)}
            disabled={!hasDifficultWords || isDueReviewMode}
            aria-pressed={onlyDifficultWords}
          >
            <span className="quiz-setting-copy">
              <strong>Zor Kelimeler</strong>
              <span className="quiz-setting-description">
                Sadece daha önce hata yapılan kelimeler ({allDifficultWords.length} kelime)
              </span>
            </span>
            <span className={`toggle-shell ${onlyDifficultWords ? 'enabled' : 'disabled'}`} aria-hidden="true">
              <span className="toggle-knob" />
            </span>
          </button>

          <button
            className="btn btn-primary btn-lg"
            onClick={startQuiz}
            style={{ width: '100%', marginTop: '20px' }}
            disabled={
              isPreparingSentenceQuiz ||
              (onlyDifficultWords && !hasDifficultWords)
            }
          >
            {isPreparingSentenceQuiz ? 'Cümleler hazırlanıyor...' : "Quiz'i Başlat"}
          </button>

          {sentencePreparation?.error && (
            <div className="example-error" style={{ marginTop: '10px' }} role="alert">
              {sentencePreparation.error}
            </div>
          )}

          <button
            className="btn btn-outline"
            onClick={() => {
              quizStartedRef.current = false;
              setDueReviewDismissed(true);
              selectWordList(null);
              setPhase('select-list');
            }}
            style={{ width: '100%', marginTop: '12px' }}
          >
            Farklı Liste Seç
          </button>
        </div>
      </div>
    );
  }

  // quiz phase
  if (phase === 'quiz' && selectedList) {
    if (quizType === 'matching') {
      const wordsForMatching =
        flashcardWords.length > 0 ? flashcardWords : (onlyDifficultWords ? difficultWords : selectedList.words).slice(0, 8);
      return (
        <Matching
          words={wordsForMatching}
          onComplete={handleMatchingComplete}
          onExit={handleExitQuiz}
          onWordResult={(wordId, isCorrect) => {
            recordMastery(wordId, isCorrect);
            handleMatchingWordResult(wordId, isCorrect);
          }}
        />
      );
    }

    if (quizType === 'flashcard' && flashcardWords.length > 0) {
      const currentWord = flashcardWords[currentFlashcardIndex];
      const remaining = flashcardWords.length - currentFlashcardIndex;
      return (
        <div className="quiz-container">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <button className="quiz-exit-btn" onClick={handleExitQuiz} title="Quizden çık">
              ✖
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleFinishEarly}>
              Testi Bitir
            </button>
          </div>

          <div className="quiz-header">
            <div className="quiz-progress">
              <div className="quiz-progress-bar" style={{ width: `${((currentFlashcardIndex + 1) / flashcardWords.length) * 100}%` }} />
            </div>
            <Timer startTime={startTime} />
          </div>

          <div style={{ textAlign: 'center', marginBottom: '10px', color: 'var(--text-secondary)' }}>
            Kart {currentFlashcardIndex + 1} / {flashcardWords.length} · Kalan: {remaining}
          </div>

          <div className="flashcard-container">
            <div className={`flashcard ${isFlipped ? 'flipped' : ''}`} onClick={() => setIsFlipped(!isFlipped)}>
              <div className="flashcard-front">
                <span className="flashcard-label">{flashcardDirection === 'en-to-tr' ? languageConfig.sourceLabel : 'Türkçe'}</span>
                <span>{flashcardDirection === 'en-to-tr' ? currentWord.english : currentWord.turkish}</span>
              </div>
              <div className="flashcard-back">
                <span className="flashcard-label">{flashcardDirection === 'en-to-tr' ? 'Türkçe' : languageConfig.sourceLabel}</span>
                <span>{flashcardDirection === 'en-to-tr' ? currentWord.turkish : currentWord.english}</span>
              </div>
            </div>

            {!isFlipped && <p className="flashcard-tip">Kartı çevirmek için tıkla</p>}
            {isFlipped && (
              <div className="flashcard-controls">
                <button className="btn btn-danger" onClick={() => handleFlashcardAnswer(false)}>
                  Bilmedim
                </button>
                <button className="btn btn-secondary" onClick={() => handleFlashcardAnswer(true)}>
                  Bildim
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '30px', marginTop: '30px', fontSize: '1.05rem' }}>
            <div style={{ color: 'var(--success)' }}>Doğru: {correctCount}</div>
            <div style={{ color: 'var(--danger)' }}>Yanlış: {wrongWords.length}</div>
          </div>
        </div>
      );
    }

    if (quizType === 'write' && questions.length > 0 && currentIndex < questions.length) {
      const currentQuestion = questions[currentIndex];
      return (
        <div className="quiz-container">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <button className="quiz-exit-btn" onClick={handleExitQuiz} title="Quizden cik">
              X
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleFinishEarly}>
              Testi Bitir
            </button>
          </div>

          <div className="quiz-header">
            <div className="quiz-progress">
              <div className="quiz-progress-bar" style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }} />
            </div>
            <Timer startTime={startTime} />
          </div>

          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <span className="quiz-counter">
              Soru {currentIndex + 1} / {questions.length}
            </span>
          </div>

          <TypeAnswer
            key={currentQuestion.id}
            question={currentQuestion}
            onAnswer={(isCorrect, word, userAnswer, direction) => {
              handleAnswer(isCorrect, word, userAnswer, direction);
            }}
          />

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px' }}>
            <button
              className="btn btn-primary"
              onClick={() => goNextQuestion()}
              disabled={!hasAnswered}
            >
              {currentIndex >= questions.length - 1 ? 'Bitir' : 'Sonraki Soru'}
            </button>
          </div>

          {!examMode && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                gap: '30px',
                marginTop: '20px',
                fontSize: '1rem',
              }}
            >
              <div style={{ color: 'var(--success)' }}>Doğru: {correctCount}</div>
              <div style={{ color: 'var(--danger)' }}>Yanlış: {wrongWords.length}</div>
            </div>
          )}
        </div>
      );
    }

    if (quizType === 'sentence-builder' && questions.length > 0 && currentIndex < questions.length) {
      const currentQuestion = questions[currentIndex];
      return (
        <div className="quiz-container sentence-builder-page">
          <div className="quiz-top-actions">
            <button className="quiz-exit-btn" onClick={handleExitQuiz} title="Quizden çık" aria-label="Quizden çık">
              ✖
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleFinishEarly}>Testi Bitir</button>
          </div>

          <div className="quiz-header">
            <div className="quiz-progress">
              <div className="quiz-progress-bar" style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }} />
            </div>
            <Timer startTime={startTime} />
          </div>

          <div className="sentence-builder-meta">
            <span className="quiz-counter">Cümle {currentIndex + 1} / {questions.length}</span>
            <span className="example-level-badge">{germanExampleLevel.toUpperCase()}</span>
          </div>

          <SentenceBuilder
            key={currentQuestion.id}
            question={currentQuestion}
            onAnswer={(isCorrect, word, userAnswer, direction) => {
              handleAnswer(isCorrect, word, userAnswer, direction);
            }}
          />

          <div className="sentence-builder-next">
            <button className="btn btn-primary" onClick={() => goNextQuestion()} disabled={!hasAnswered}>
              {currentIndex >= questions.length - 1 ? 'Bitir' : 'Sonraki Cümle'}
            </button>
          </div>

          <div className="sentence-builder-score">
            <span>Doğru: {correctCount}</span>
            <span>Yanlış: {wrongWords.length}</span>
          </div>
        </div>
      );
    }

    // multiple choice
    if (questions.length > 0 && currentIndex < questions.length) {
      const currentQuestion = questions[currentIndex];
      const isSynonymQuestion = currentQuestion.questionType === 'synonym';
      const dir = (currentQuestion.direction as string) || 'en-to-tr';
      const exampleLanguage: AppLanguageCode = dir === 'tr-to-en' ? 'tr' : studyLanguage;
      const exampleKey = getExampleStateKey(
        currentQuestion.word.id,
        dir,
        exampleLanguage,
        germanExampleLevel
      );
      const exampleState = exampleMap[exampleKey];
      const allowExample = showExamples && !examMode && dir !== 'tr-to-en' && !isSynonymQuestion;

      const requestExample = async (force = false) => {
        if (!showExamples || dir === 'tr-to-en') return;
        const lang: AppLanguageCode = dir === 'tr-to-en' ? 'tr' : studyLanguage;
        const stored = getStoredExample(currentQuestion.word, lang, germanExampleLevel);
        if (stored?.sentence && !force) {
          setExampleMap((prev) => ({
            ...prev,
            [exampleKey]: { ...stored, loading: false, error: undefined, lang },
          }));
          return;
        }
        if (exampleState?.loading) return;
        setExampleMap((prev) => ({ ...prev, [exampleKey]: { ...prev[exampleKey], loading: true, error: undefined } }));
        try {
          const res = await fetch('/api/example', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              word: lang === 'tr' ? currentQuestion.word.turkish : currentQuestion.word.english,
              lang,
              level: lang === 'de' ? germanExampleLevel : undefined,
            })
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data?.error || 'İstek başarısız');
          }
          setExampleMap((prev) => ({
            ...prev,
            [exampleKey]: {
              sentence: data.sentence,
              translation: data.translation,
              loading: false,
              lang,
              level: lang === 'de' ? germanExampleLevel : undefined,
            }
          }));
          updateWordExample(currentQuestion.word.id, {
            sentence: data.sentence,
            translation: data.translation,
            lang,
            model: getExampleModelLabel(lang, germanExampleLevel),
            updatedAt: new Date(),
          });
        } catch (err) {
          setExampleMap((prev) => ({
            ...prev,
            [exampleKey]: { loading: false, error: err instanceof Error ? err.message : 'Örnek cümle alınamadı.' }
          }));
        }
      };

      const defKey = currentQuestion.word.id;
      const defState = definitionMap[defKey];
      // İngilizce tanım sadece en->tr yönünde gösterilsin
      const allowDefinition = showDefinitions && !examMode && dir === 'en-to-tr' && !isSynonymQuestion;

      return (
        <div className="quiz-container">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
            <button className="quiz-exit-btn" onClick={handleExitQuiz} title="Quizden çık">
              ✖
            </button>
            <button className="btn btn-outline btn-sm" onClick={handleFinishEarly}>
              Testi Bitir
            </button>
          </div>

          <div className="quiz-header">
            <div className="quiz-progress">
              <div className="quiz-progress-bar" style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }} />
            </div>
            <Timer startTime={startTime} />
          </div>

          <div style={{ textAlign: 'center', marginBottom: '20px' }}>
            <span className="quiz-counter">
              Soru {currentIndex + 1} / {questions.length}
            </span>
          </div>

          <MultipleChoice
            key={currentQuestion.id}
            question={currentQuestion}
            onAnswer={(isCorrect, word, userAnswer, direction) => handleAnswer(isCorrect, word, userAnswer, direction)}
            optionMeaning={!isSynonymQuestion ? getOptionMeaning : undefined}
            example={allowExample ? exampleState : undefined}
            onRequestExample={
              allowExample ? (force?: boolean) => requestExample(force ?? false) : undefined
            }
            germanExampleLevel={studyLanguage === 'de' && allowExample ? germanExampleLevel : undefined}
            onGermanExampleLevelChange={
              studyLanguage === 'de' && allowExample ? setGermanExampleLevel : undefined
            }
            definition={allowDefinition ? defState : undefined}
            debugInfo={allowExample ? exampleState?.error || null : null}
            examMode={examMode}
          />

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px' }}>
            <button
              className="btn btn-primary"
              onClick={() => goNextQuestion()}
              disabled={examMode || !hasAnswered}
              style={examMode ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
            >
              {currentIndex >= questions.length - 1 ? 'Bitir' : 'Sonraki Soru'}
            </button>
          </div>

          {!examMode && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                gap: '30px',
                marginTop: '20px',
                fontSize: '1rem'
              }}
            >
              <div style={{ color: 'var(--success)' }}>Doğru: {correctCount}</div>
              <div style={{ color: 'var(--danger)' }}>Yanlış: {wrongWords.length}</div>
            </div>
          )}
        </div>
      );
    }
  }

  return null;
};

export default Quiz;
