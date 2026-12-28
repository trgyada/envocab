import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import FlashCard from '../components/FlashCard';
import Matching from '../components/Matching';
import MultipleChoice from '../components/MultipleChoice';
import QuizSetup, { loadQuizPrefs, questionLimit, QuizPrefs, saveQuizPrefs } from '../components/QuizSetup';
import SentenceBuilder from '../components/SentenceBuilder';
import TypeAnswer from '../components/TypeAnswer';
import { useGermanExampleLevel } from '../hooks/useGermanExampleLevel';
import { calculateScore, generateQuiz, pickQuizWords, shuffleArray, usableSynonyms } from '../services/quizEngine';
import { uniqueWords, wordKey } from '../services/wordStats';
import { useUserProgressStore } from '../stores/userProgressStore';
import { useWordListStore } from '../stores/wordListStore';
import type { AnswerRecord, QuizQuestion, Word } from '../types';
import { AI_ENABLED } from '../utils/ai';
import { getExampleModelLabel, isStoredExampleCurrent } from '../utils/exampleGeneration';
import { DEFAULT_STUDY_LANGUAGE } from '../utils/languages';
import type { ResultsState } from './Results';

interface QuizLocationState {
  quick?: boolean;
  focus?: { title: string; wordIds: string[] };
}

export interface LoadState {
  text?: string;
  translation?: string;
  loading?: boolean;
  error?: string;
}

const SENTENCE_BATCH = 20;

const RETRY_DELAYS_MS = [1000, 2500];

const postJson = async (url: string, body: unknown, fallbackError: string) => {
  const send = () =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  let response = await send();
  // Yapay zekâ servisi yoğunken geçici olarak 503 döner; kısa aralıklarla yeniden dene
  for (const delay of RETRY_DELAYS_MS) {
    if (![502, 503, 504].includes(response.status)) break;
    await new Promise((resolve) => window.setTimeout(resolve, delay));
    response = await send();
  }
  const data = await response.json().catch(() => null);
  if (response.status === 503) throw new Error('Yapay zekâ servisi şu an yoğun. Biraz sonra tekrar dene.');
  if (String(data?.error).includes('GEMINI_API_KEY')) {
    throw new Error('Bu adreste yapay zekâ anahtarı (GEMINI_API_KEY) tanımlı değil.');
  }
  if (response.status === 429) throw new Error('Günlük üretim sınırı doldu. Biraz sonra tekrar dene.');
  if (!response.ok || !data) throw new Error(fallbackError);
  return data;
};

const Timer: React.FC<{ startedAt: number }> = ({ startedAt }) => {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <span className="quiz-timer" aria-label="Geçen süre">
      {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}
    </span>
  );
};

const Quiz: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { wordLists, selectedListId, selectWordList, recordAnswer, updateWordExample, activeLanguage } =
    useWordListStore();
  const addQuizResult = useUserProgressStore((state) => state.addQuizResult);
  const studyLanguage = activeLanguage || DEFAULT_STUDY_LANGUAGE;
  const [germanLevel] = useGermanExampleLevel();

  const locationState = location.state as QuizLocationState | null;
  const [focus, setFocus] = useState(locationState?.focus ?? null);
  const [prefs, setPrefs] = useState<QuizPrefs>(loadQuizPrefs);
  const [setupError, setSetupError] = useState('');
  const [preparing, setPreparing] = useState(false);

  const [session, setSession] = useState<{ questions: QuizQuestion[]; words: Word[]; startedAt: number } | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const answeredRef = useRef(new Set<string>());
  const quickStartedRef = useRef(false);

  const [examples, setExamples] = useState<Record<string, LoadState>>({});
  const [definitions, setDefinitions] = useState<Record<string, LoadState>>({});

  const selectedList = wordLists.find((list) => list.id === selectedListId) ?? null;
  const allWords = useMemo(() => uniqueWords(wordLists), [wordLists]);
  const pool = useMemo(() => {
    if (!focus) return selectedList ? selectedList.words : allWords;
    const ids = new Set(focus.wordIds);
    return uniqueWords(wordLists.map((list) => ({ ...list, words: list.words.filter((w) => ids.has(w.id)) })));
  }, [focus, selectedList, allWords, wordLists]);
  const title = focus?.title ?? selectedList?.title ?? 'Tüm kelimeler';

  // Menüden tekrar gelindiğinde önceki odaklı set takılı kalmasın
  useEffect(() => {
    setFocus(locationState?.focus ?? null);
  }, [location.key]);

  const updatePrefs = (change: Partial<QuizPrefs>) => {
    setSetupError('');
    setPrefs((current) => {
      const next = { ...current, ...change };
      saveQuizPrefs(next);
      return next;
    });
  };

  const isStored = useCallback(
    (word: Word) =>
      isStoredExampleCurrent(word.exampleSentence, word.exampleLang, word.exampleModel, studyLanguage, germanLevel),
    [studyLanguage, germanLevel]
  );

  const buildSentenceQuestions = async (words: Word[]): Promise<QuizQuestion[]> => {
    const ready = new Map<string, { sentence: string; translation: string }>();
    words.forEach((word) => {
      if (isStored(word) && word.exampleSentence && word.exampleTranslation) {
        ready.set(word.id, { sentence: word.exampleSentence, translation: word.exampleTranslation });
      }
    });
    const missing = AI_ENABLED ? words.filter((word) => !ready.has(word.id)) : [];
    for (let offset = 0; offset < missing.length; offset += SENTENCE_BATCH) {
      const batch = missing.slice(offset, offset + SENTENCE_BATCH);
      try {
        const data = await postJson(
          '/api/sentence-exercises',
          { level: germanLevel, words: batch.map((w) => ({ id: w.id, word: w.english, meaning: w.turkish })) },
          'Cümleler hazırlanamadı.'
        );
        (data.exercises || []).forEach((item: { id?: string; sentence?: string; translation?: string }) => {
          const sentence = item.sentence?.trim();
          const translation = item.translation?.trim();
          if (!item.id || !sentence || !translation) return;
          ready.set(item.id, { sentence, translation });
          updateWordExample(item.id, {
            sentence,
            translation,
            lang: 'de',
            model: getExampleModelLabel('de', germanLevel),
            updatedAt: new Date(),
          });
        });
      } catch (err) {
        if (ready.size === 0) throw err;
      }
    }
    return words.flatMap((word) => {
      const item = ready.get(word.id);
      return item
        ? [{
            id: `sentence-${word.id}`,
            word,
            questionType: 'sentence-builder' as const,
            question: item.translation,
            correctAnswer: item.sentence,
            direction: 'tr-to-en' as const,
          }]
        : [];
    });
  };

  const startQuiz = async (choice = prefs.choice) => {
    const { type, direction } = prefs;
    const candidates = type === 'synonym' ? pool.filter((w) => usableSynonyms(w).length > 0) : pool;
    const limit = questionLimit(prefs, candidates.length);
    const words = focus ? shuffleArray(candidates).slice(0, limit) : pickQuizWords(candidates, limit, choice);
    if (words.length === 0) {
      setSetupError(
        type === 'synonym'
          ? 'Bu kaynakta eş anlamlısı olan kelime yok. Başka bir liste veya soru tipi seç.'
          : 'Bu kaynakta henüz yanlış yaptığın ya da boş bıraktığın kelime yok. "Önce yeni kelimeler" ile devam edebilirsin.'
      );
      return;
    }

    let questions: QuizQuestion[] = [];
    if (type === 'sentence-builder') {
      setPreparing(true);
      try {
        questions = await buildSentenceQuestions(words);
        if (questions.length === 0) throw new Error('Bu kelimeler için cümle hazırlanamadı.');
      } catch (err) {
        setSetupError((err as Error).message);
        return;
      } finally {
        setPreparing(false);
      }
    } else if (type !== 'matching') {
      // Yanlış şıklar bütün kelimelerden gelir; küçük setlerde şıklar tekrar etmez
      questions = generateQuiz(words, type, direction, uniqueWords([...wordLists, { ...wordLists[0], words }]));
    }

    answeredRef.current.clear();
    setSetupError('');
    setExamples({});
    setDefinitions({});
    setAnswers([]);
    setIndex(0);
    setSession({ questions, words, startedAt: Date.now() });
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    if (!locationState?.quick || quickStartedRef.current || allWords.length === 0) return;
    quickStartedRef.current = true;
    startQuiz('fresh');
  }, [locationState?.quick, allWords.length]);

  useEffect(() => {
    document.body.classList.toggle('in-quiz', Boolean(session));
    return () => document.body.classList.remove('in-quiz');
  }, [session]);

  const finish = (records: AnswerRecord[]) => {
    if (!session) return;
    if (records.length === 0) {
      setSession(null);
      return;
    }
    const correct = records.filter((record) => record.isCorrect).length;
    const blank = records.filter((record) => record.isBlank).length;
    const duration = Math.round((Date.now() - session.startedAt) / 1000);
    addQuizResult({
      wordListId: focus ? 'focus' : selectedListId || 'all',
      wordListTitle: title,
      language: studyLanguage,
      quizType: prefs.type,
      totalQuestions: records.length,
      correctAnswers: correct,
      incorrectAnswers: records.length - correct - blank,
      blankAnswers: blank,
      score: calculateScore(correct, records.length),
      duration,
    });
    const state: ResultsState = { answers: records, quizType: prefs.type, duration, title };
    navigate('/results', { state, replace: true });
  };

  const question = session?.questions[index];

  const handleAnswer = (isCorrect: boolean, word: Word, userAnswer: string) => {
    if (!question || answeredRef.current.has(question.id)) return;
    answeredRef.current.add(question.id);
    // "Bilmiyorum" boş cevap gönderir; yanlışa eklenmez
    const isBlank = !isCorrect && !userAnswer;
    recordAnswer(word, isCorrect, isBlank);
    const next = [...answers, { word, userAnswer, correctAnswer: question.correctAnswer, isCorrect, isBlank }];
    setAnswers(next);
    if (prefs.type === 'flashcard') advance(next);
  };

  const advance = (records: AnswerRecord[]) => {
    if (!session) return;
    if (index >= session.questions.length - 1) finish(records);
    else setIndex(index + 1);
  };

  const hasAnswered = answers.length > index;
  const examMode = prefs.examMode && prefs.type === 'multiple-choice';

  // Test modunda işaretlenen soru geri bildirim göstermeden geçer
  useEffect(() => {
    if (!examMode || !hasAnswered || !session) return;
    const id = window.setTimeout(() => advance(answers), 300);
    return () => window.clearTimeout(id);
  }, [examMode, hasAnswered]);

  useEffect(() => {
    if (!session || examMode || !hasAnswered) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || (event.target as HTMLElement).closest('button, a, [role="dialog"]')) return;
      event.preventDefault();
      advance(answers);
    };
    // Cevabı gönderen Enter aynı anda sonraki soruya geçirmesin
    const id = window.setTimeout(() => window.addEventListener('keydown', onKey), 250);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [session, examMode, hasAnswered, index]);

  const helpEnabled = question?.questionType === 'multiple-choice' && !examMode;
  // Türkçeden sorulunca örnek ve tanım cevabı ele verir; cevaptan sonra gösterilir
  const canShowHelp = helpEnabled && (question.direction === 'en-to-tr' || hasAnswered);

  const loadExample = async (word: Word, force = false) => {
    if (!force && isStored(word)) {
      setExamples((map) => ({ ...map, [word.id]: { text: word.exampleSentence, translation: word.exampleTranslation } }));
      return;
    }
    if (!AI_ENABLED) {
      setExamples((map) => ({ ...map, [word.id]: { error: 'Bu kelimenin kayıtlı örnek cümlesi yok.' } }));
      return;
    }
    setExamples((map) => ({ ...map, [word.id]: { ...map[word.id], loading: true, error: undefined } }));
    try {
      const data = await postJson(
        '/api/example',
        { word: word.english, lang: studyLanguage, level: studyLanguage === 'de' ? germanLevel : undefined },
        'Örnek cümle getirilemedi.'
      );
      setExamples((map) => ({ ...map, [word.id]: { text: data.sentence, translation: data.translation } }));
      updateWordExample(word.id, {
        sentence: data.sentence,
        translation: data.translation,
        lang: studyLanguage,
        model: getExampleModelLabel(studyLanguage, germanLevel),
        updatedAt: new Date(),
      });
    } catch (err) {
      setExamples((map) => ({ ...map, [word.id]: { ...map[word.id], loading: false, error: (err as Error).message } }));
    }
  };

  const loadDefinition = async (word: Word) => {
    if (word.englishDefinition) {
      setDefinitions((map) => ({ ...map, [word.id]: { text: word.englishDefinition } }));
      return;
    }
    if (!AI_ENABLED) {
      setDefinitions((map) => ({ ...map, [word.id]: { error: 'Bu kelimenin kayıtlı tanımı yok.' } }));
      return;
    }
    setDefinitions((map) => ({ ...map, [word.id]: { loading: true } }));
    try {
      const data = await postJson('/api/definition', { word: word.english, language: studyLanguage }, 'Tanım getirilemedi.');
      setDefinitions((map) => ({ ...map, [word.id]: { text: data.definition } }));
    } catch (err) {
      setDefinitions((map) => ({ ...map, [word.id]: { error: (err as Error).message } }));
    }
  };

  useEffect(() => {
    if (!question || !helpEnabled) return;
    if (prefs.showExamples && !examples[question.word.id]) loadExample(question.word);
    if (prefs.showDefinitions && !definitions[question.word.id]) loadDefinition(question.word);
  }, [question?.id, helpEnabled]);

  // Şıkların anlamı bütün kelimelerden bulunur
  const meanings = useMemo(() => {
    const map = new Map<string, string>();
    allWords.forEach((word) => {
      map.set(word.turkish.trim().toLowerCase(), word.english);
      map.set(wordKey(word), word.turkish);
    });
    return map;
  }, [allWords]);

  if (allWords.length === 0) {
    return (
      <section className="empty">
        <h1>Çalışacak kelime yok</h1>
        <p>Önce bir kelime listesi ekle, sonra buradan soru çözmeye başla.</p>
        <Link to="/word-lists" className="btn btn-accent">Liste ekle</Link>
      </section>
    );
  }

  if (!session) {
    return (
      <QuizSetup
        lists={wordLists}
        allCount={allWords.length}
        pool={pool}
        selectedListId={selectedList?.id ?? null}
        onSelectList={(id) => {
          setFocus(null);
          setSetupError('');
          selectWordList(id);
        }}
        focusTitle={focus?.title}
        prefs={prefs}
        onChange={updatePrefs}
        language={studyLanguage}
        error={setupError}
        preparing={preparing}
        onStart={() => startQuiz()}
      />
    );
  }

  const exit = () => {
    if (answers.length === 0 || window.confirm('Setten çıkılsın mı? Verdiğin cevaplar kelimelere işlendi, ama set sonucu kaydedilmez.')) {
      setSession(null);
    }
  };

  if (prefs.type === 'matching') {
    return (
      <div className="quiz">
        <div className="quiz-bar">
          <button type="button" className="icon-btn" onClick={() => setSession(null)} aria-label="Setten çık"><X size={20} /></button>
          <span className="quiz-count">Eşleştirme</span>
          <Timer startedAt={session.startedAt} />
        </div>
        <Matching
          words={session.words}
          onWordResult={recordAnswer}
          onComplete={(wrongIds) =>
            finish(
              session.words.map((word) => ({
                word,
                userAnswer: wrongIds.has(word.id) ? 'ilk denemede yanlış' : word.turkish,
                correctAnswer: word.turkish,
                isCorrect: !wrongIds.has(word.id),
              }))
            )
          }
        />
      </div>
    );
  }

  if (!question) return null;
  const total = session.questions.length;
  const isLast = index >= total - 1;

  return (
    <div className="quiz">
      <div className="quiz-bar">
        <button type="button" className="icon-btn" onClick={exit} aria-label="Setten çık"><X size={20} /></button>
        <span className="quiz-count">Soru {index + 1}<span>/{total}</span></span>
        <Timer startedAt={session.startedAt} />
        {answers.length > 0 && (
          <button type="button" className="link" onClick={() => finish(answers)}>Bitir</button>
        )}
      </div>
      <ol className={`quiz-track ${total > 30 ? 'is-dense' : ''}`} aria-hidden="true">
        {session.questions.map((item, i) => {
          const answer = answers[i];
          const state = answer ? (answer.isBlank ? 'is-blank' : examMode || answer.isCorrect ? 'is-correct' : 'is-wrong') : i === index ? 'is-now' : '';
          return <li key={item.id} className={state} />;
        })}
      </ol>

      {question.questionType === 'flashcard' && (
        <FlashCard key={question.id} question={question} language={studyLanguage} onAnswer={handleAnswer} />
      )}
      {question.questionType === 'write' && (
        <TypeAnswer key={question.id} question={question} onAnswer={handleAnswer} />
      )}
      {question.questionType === 'sentence-builder' && (
        <SentenceBuilder key={question.id} question={question} onAnswer={handleAnswer} />
      )}
      {(question.questionType === 'multiple-choice' || question.questionType === 'synonym') && (
        <MultipleChoice
          key={question.id}
          question={question}
          onAnswer={handleAnswer}
          examMode={examMode}
          optionMeaning={
            question.questionType === 'multiple-choice' ? (o) => meanings.get(o.trim().toLowerCase()) ?? '' : undefined
          }
          example={canShowHelp && prefs.showExamples ? examples[question.word.id] ?? {} : undefined}
          onRefreshExample={() => loadExample(question.word, true)}
          definition={canShowHelp && prefs.showDefinitions ? definitions[question.word.id] ?? {} : undefined}
        />
      )}

      {hasAnswered && !examMode && (
        <div className="quiz-next">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => advance(answers)}>
            {isLast ? 'Sonucu gör' : 'Sonraki soru'}
          </button>
        </div>
      )}
    </div>
  );
};

export default Quiz;
