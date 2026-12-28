import React, { useEffect, useRef, useState } from 'react';
import type { PartOfSpeech, QuizQuestion, Word } from '../types';
import { useWordListStore } from '../stores/wordListStore';
import { DEFAULT_STUDY_LANGUAGE, getStudyLanguageConfig } from '../utils/languages';
import { AI_ENABLED } from '../utils/ai';
import SelectableText from './SelectableText';
import SpeakButton from './SpeakButton';

interface HelpState {
  text?: string;
  translation?: string;
  loading?: boolean;
  error?: string;
}

interface Props {
  question: QuizQuestion;
  onAnswer: (isCorrect: boolean, word: Word, userAnswer: string) => void;
  optionMeaning?: (option: string) => string;
  example?: HelpState;
  onRefreshExample: () => void;
  definition?: HelpState;
  examMode: boolean;
}

export const POS_LABELS: Record<PartOfSpeech, string> = {
  n: 'isim', v: 'fiil', adj: 'sıfat', adv: 'zarf', prep: 'edat', conj: 'bağlaç',
  pron: 'zamir', interj: 'ünlem', det: 'belirteç', phr: 'deyim', '': '',
};

const translate = async (text: string, from: string) => {
  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, from, to: 'tr' }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.translation) throw new Error('Çeviri getirilemedi. Biraz sonra tekrar dene.');
  return data.translation as string;
};

const MultipleChoice: React.FC<Props> = ({
  question, onAnswer, optionMeaning, example, onRefreshExample, definition, examMode,
}) => {
  const [selected, setSelected] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ word: string; translation?: string; error?: string } | null>(null);
  const { addUnknownWord, wordLists, activeLanguage } = useWordListStore();
  const language = activeLanguage || DEFAULT_STUDY_LANGUAGE;
  const source = getStudyLanguageConfig(language).sourceLabel;
  const isSynonym = question.questionType === 'synonym';
  const toTurkish = question.direction !== 'tr-to-en';
  const { word, options = [], correctAnswer } = question;
  const answered = selected !== null;
  const showResult = answered && !examMode;
  const isRight = selected === correctAnswer;
  const isBlank = selected === '';
  const feedbackRef = useRef<HTMLParagraphElement>(null);

  // Küçük ekranda doğru cevap "Sonraki soru" düğmesinin altında kalmasın
  useEffect(() => {
    if (showResult) feedbackRef.current?.scrollIntoView({ block: 'nearest' });
  }, [showResult]);

  const answer = (option: string) => {
    if (answered) return;
    setSelected(option);
    onAnswer(option === correctAnswer, word, option);
  };

  useEffect(() => {
    if (answered) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const position = 'abcd'.includes(key) ? 'abcd'.indexOf(key) : '1234'.indexOf(key);
      if (key.length === 1 && options[position]) answer(options[position]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, question.id]);

  const openLookup = async (text: string) => {
    setLookup({ word: text });
    try {
      const translation = await translate(text, language);
      setLookup((current) => (current?.word === text ? { word: text, translation } : current));
    } catch (err) {
      setLookup((current) => (current?.word === text ? { word: text, error: (err as Error).message } : current));
    }
  };

  const isAlreadySaved = (text: string) =>
    wordLists.some((l) => l.id === 'unknown' && l.words.some((w) => w.english.toLowerCase() === text.toLowerCase()));

  const help = (
    <>
      {definition && (
        <p className="help-line">
          {definition.loading ? 'Tanım getiriliyor…' : definition.error || definition.text}
        </p>
      )}
      {example && (
        <div className="help-line">
          {example.loading && 'Örnek cümle getiriliyor…'}
          {!example.loading && example.error && <span>{example.error} </span>}
          {!example.loading && example.text && (
            <p className="example-text">
              <SelectableText text={example.text} onWordClick={AI_ENABLED ? openLookup : undefined} />
            </p>
          )}
          {/* Şıkların üstündeyken çeviri araya girip şıkları kaydırmasın; o zaman sonucun altında gösterilir */}
          {showResult && !toTurkish && example.translation && <p className="muted">{example.translation}</p>}
          {AI_ENABLED && !example.loading && (example.text || example.error) && (
            <button type="button" className="link" onClick={onRefreshExample}>
              {example.error ? 'Tekrar dene' : 'Başka cümle getir'}
            </button>
          )}
        </div>
      )}
    </>
  );

  return (
    <section className="question">
      <p className="question-task">
        {isSynonym ? 'Eş anlamlısını seç' : toTurkish ? 'Türkçesini seç' : `${source} karşılığını seç`}
      </p>
      <div className="headword">
        <h1>{question.question}</h1>
        {toTurkish && word.partOfSpeech && <span className="pos">{POS_LABELS[word.partOfSpeech]}</span>}
        <SpeakButton text={question.question} language={toTurkish ? language : 'tr'} />
      </div>

      {toTurkish && help}

      <div className="options">
        {options.map((option, index) => {
          let state = '';
          if (showResult && option === correctAnswer) state = 'is-correct';
          else if (showResult && option === selected) state = 'is-wrong';
          else if (examMode && option === selected) state = 'is-correct';
          return (
            <button
              key={option}
              type="button"
              className={`option ${state}`}
              onClick={() => answer(option)}
              disabled={answered}
            >
              <span className="option-bubble" aria-hidden="true">{'ABCD'[index]}</span>
              <span className="option-text">{option}</span>
              {showResult && optionMeaning && <span className="option-meaning">{optionMeaning(option)}</span>}
            </button>
          );
        })}
      </div>

      {!answered && (
        <button type="button" className="link skip" onClick={() => answer('')}>Bilmiyorum, cevabı göster</button>
      )}
      {showResult && (
        <p ref={feedbackRef} className={`feedback ${isRight ? 'is-correct' : isBlank ? 'is-blank' : 'is-wrong'}`} role="status">
          <strong>{isRight ? 'Doğru.' : isBlank ? 'Boş bıraktın.' : 'Yanlış.'}</strong>{' '}
          {isRight ? '' : `Doğrusu: ${correctAnswer}. `}
          {!isSynonym && word.synonyms && word.synonyms.length > 0 && (
            <span className="muted">Eş anlamlı: {word.synonyms.slice(0, 3).join(', ')}</span>
          )}
          {toTurkish && example?.translation && (
            <span className="muted example-translation">Cümlenin çevirisi: {example.translation}</span>
          )}
        </p>
      )}

      {!toTurkish && help}

      {lookup && (
        <div className="dialog-backdrop" onClick={() => setLookup(null)}>
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={lookup.word}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.key === 'Escape' && setLookup(null)}
          >
            <h2>{lookup.word}</h2>
            <p>{lookup.error || lookup.translation || 'Çevriliyor…'}</p>
            <div className="actions">
              {isAlreadySaved(lookup.word) ? (
                <span className="muted">Bilinmeyenler listende var.</span>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!lookup.translation}
                  onClick={() => {
                    addUnknownWord({ english: lookup.word, turkish: lookup.translation!, source: 'example' });
                    setLookup(null);
                  }}
                >
                  Bilinmeyenlere ekle
                </button>
              )}
              <button type="button" className="btn" onClick={() => setLookup(null)} autoFocus>Kapat</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default MultipleChoice;
