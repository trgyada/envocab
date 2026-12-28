import React, { useState } from 'react';
import type { QuizQuestion, Word } from '../types';
import { checkWrittenAnswer } from '../services/quizEngine';
import { useWordListStore } from '../stores/wordListStore';
import { DEFAULT_STUDY_LANGUAGE, getStudyLanguageConfig } from '../utils/languages';
import { AI_ENABLED } from '../utils/ai';
import SpeakButton from './SpeakButton';

interface Props {
  question: QuizQuestion;
  onAnswer: (isCorrect: boolean, word: Word, userAnswer: string) => void;
}

type Verdict = 'exact' | 'typo' | 'synonym' | 'wrong' | 'blank';

const VERDICT_TEXT: Record<Verdict, string> = {
  exact: 'Doğru.',
  typo: 'Doğru, küçük bir yazım hatasıyla.',
  synonym: 'Doğru, eş anlamlısını yazdın.',
  wrong: 'Yanlış.',
  blank: 'Boş bıraktın.',
};

const TypeAnswer: React.FC<Props> = ({ question, onAnswer }) => {
  const activeLanguage = useWordListStore((state) => state.activeLanguage);
  const language = activeLanguage || DEFAULT_STUDY_LANGUAGE;
  const [value, setValue] = useState('');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [checking, setChecking] = useState(false);
  const { word, correctAnswer } = question;
  const toTurkish = question.direction !== 'tr-to-en';
  const answerLanguage = toTurkish ? 'tr' : language;

  const conclude = (result: Verdict, answer: string) => {
    setVerdict(result);
    onAnswer(result !== 'wrong' && result !== 'blank', word, answer);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const answer = value.trim();
    if (!answer || checking || verdict) return;
    const local = checkWrittenAnswer(answer, correctAnswer, answerLanguage);
    if (local) return conclude(local, answer);
    if (!toTurkish && word.synonyms?.some((s) => checkWrittenAnswer(answer, s, language) === 'exact')) {
      return conclude('synonym', answer);
    }
    if (!AI_ENABLED) return conclude('wrong', answer);
    // Listede olmayan bir karşılık olabilir; servise sor, ulaşılamazsa yerel karar geçerli
    setChecking(true);
    let accepted = false;
    try {
      const response = await fetch('/api/validate-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: question.question, correct: correctAnswer, user: answer, lang: answerLanguage }),
      });
      const data = response.ok ? await response.json() : null;
      accepted = Boolean(data?.accepted && data.score >= 60);
    } catch {
      accepted = false;
    }
    setChecking(false);
    conclude(accepted ? 'synonym' : 'wrong', answer);
  };

  return (
    <section className="question">
      <p className="question-task">
        {toTurkish ? 'Türkçesini yaz' : `${getStudyLanguageConfig(language).sourceLabel} karşılığını yaz`}
      </p>
      <div className="headword">
        <h1>{question.question}</h1>
        <SpeakButton text={question.question} language={toTurkish ? language : 'tr'} />
      </div>
      <form className="write" onSubmit={submit}>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Cevabın"
          placeholder="Cevabını yaz"
          autoFocus
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={Boolean(verdict)}
          lang={answerLanguage}
        />
        {!verdict && (
          <button className="btn btn-primary" disabled={checking || !value.trim()}>
            {checking ? 'Bakılıyor…' : 'Kontrol et'}
          </button>
        )}
      </form>
      {!verdict && !checking && (
        <button type="button" className="link skip" onClick={() => conclude('blank', '')}>Bilmiyorum, cevabı göster</button>
      )}
      {verdict && (
        <p className={`feedback ${verdict === 'wrong' || verdict === 'blank' ? `is-${verdict}` : 'is-correct'}`} role="status">
          <strong>{VERDICT_TEXT[verdict]}</strong> {verdict !== 'exact' && `Listedeki karşılığı: ${correctAnswer}`}
        </p>
      )}
    </section>
  );
};

export default TypeAnswer;
