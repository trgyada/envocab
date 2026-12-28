import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { QUIZ_TYPE_LABELS } from '../services/studyStats';
import { calculateScore } from '../services/quizEngine';
import type { AnswerRecord, QuizType } from '../types';

export interface ResultsState {
  answers: AnswerRecord[];
  quizType: QuizType;
  duration: number;
  title: string;
}

export const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} dk ${seconds % 60} sn` : `${seconds} sn`;
};

const outcomeOf = (answer: AnswerRecord) => (answer.isCorrect ? 'correct' : answer.isBlank ? 'blank' : 'wrong');
const OUTCOME_LABELS = { correct: 'doğru', wrong: 'yanlış', blank: 'boş' };
const OUTCOME_MARKS = { correct: '✓', wrong: '✕', blank: '–' };

const Results: React.FC = () => {
  const state = useLocation().state as ResultsState | null;

  if (!state?.answers) {
    return (
      <section className="empty">
        <h1>Gösterilecek sonuç yok</h1>
        <p>Bir set bitirince sonucun burada görünür.</p>
        <Link to="/quiz" className="btn btn-accent">Çalışmaya başla</Link>
      </section>
    );
  }

  const { answers, quizType, duration, title } = state;
  const correct = answers.filter((a) => a.isCorrect).length;
  const wrong = answers.filter((a) => outcomeOf(a) === 'wrong');
  const blank = answers.filter((a) => outcomeOf(a) === 'blank');
  const missed = [...wrong, ...blank];
  const retryLabel = blank.length === 0 ? 'Yanlışlarımı tekrar çöz' : wrong.length === 0 ? 'Boşlarımı tekrar çöz' : 'Yanlış ve boşları tekrar çöz';

  return (
    <div className="narrow">
      <section className="score">
        <p className="score-value">{correct}<span>/{answers.length}</span></p>
        <div>
          <h1>{missed.length === 0 ? 'Hepsi doğru.' : `${missed.length} kelime tekrar istiyor.`}</h1>
          <p>{correct} doğru, {wrong.length} yanlış, {blank.length} boş</p>
          <p className="muted">
            {title}, {QUIZ_TYPE_LABELS[quizType].toLocaleLowerCase('tr')}. %{calculateScore(correct, answers.length)} doğru, {formatDuration(duration)}.
          </p>
        </div>
      </section>

      <ol className="sheet" aria-label="Cevap özeti">
        {answers.map((answer, index) => (
          <li
            key={index}
            className={`is-${outcomeOf(answer)}`}
            title={`${answer.word.english}: ${OUTCOME_LABELS[outcomeOf(answer)]}`}
          >
            {index + 1}<span className="sr-only">{` ${OUTCOME_LABELS[outcomeOf(answer)]}`}</span>
          </li>
        ))}
      </ol>

      <div className="actions">
        {missed.length > 0 && (
          <Link
            to="/quiz"
            state={{ focus: { title: 'Son sette bilemediklerin', wordIds: missed.map((a) => a.word.id) } }}
            className="btn btn-accent"
          >
            {retryLabel}
          </Link>
        )}
        <Link to="/quiz" state={{ quick: true }} className={`btn ${missed.length ? '' : 'btn-accent'}`}>Yeni set</Link>
        <Link to="/" className="btn">Bugün sayfasına dön</Link>
      </div>

      <section>
        <div className="section-head"><h2>Cevapların</h2></div>
        <ul className="rows">
          {[...missed, ...answers.filter((a) => a.isCorrect)].map((answer, index) => (
            <li key={index} className="answer-row">
              <span className={`mark is-${outcomeOf(answer)}`} aria-hidden="true">
                {OUTCOME_MARKS[outcomeOf(answer)]}
              </span>
              <div>
                <strong>{answer.word.english}</strong>
                <span>{answer.word.turkish}</span>
              </div>
              {!answer.isCorrect && (
                <span className="answer-given">{answer.isBlank ? 'Boş' : `Cevabın: ${answer.userAnswer}`}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default Results;
