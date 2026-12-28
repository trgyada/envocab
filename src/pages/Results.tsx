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
  const wrong = answers.filter((a) => !a.isCorrect);

  return (
    <div className="narrow">
      <section className="score">
        <p className="score-value">{correct}<span>/{answers.length}</span></p>
        <div>
          <h1>{wrong.length === 0 ? 'Hepsi doğru.' : `${wrong.length} kelime tekrar istiyor.`}</h1>
          <p className="muted">
            {title}, {QUIZ_TYPE_LABELS[quizType].toLocaleLowerCase('tr')}. %{calculateScore(correct, answers.length)} isabet, {formatDuration(duration)}.
          </p>
        </div>
      </section>

      <ol className="sheet" aria-label="Cevap özeti">
        {answers.map((answer, index) => (
          <li
            key={index}
            className={answer.isCorrect ? 'is-correct' : 'is-wrong'}
            title={`${answer.word.english}: ${answer.isCorrect ? 'doğru' : 'yanlış'}`}
          >
            {index + 1}<span className="sr-only">{answer.isCorrect ? ' doğru' : ' yanlış'}</span>
          </li>
        ))}
      </ol>

      <div className="actions">
        {wrong.length > 0 && (
          <Link
            to="/quiz"
            state={{ focus: { title: 'Son setteki yanlışların', wordIds: wrong.map((a) => a.word.id) } }}
            className="btn btn-accent"
          >
            Yanlışlarımı tekrar çöz
          </Link>
        )}
        <Link to="/quiz" state={{ quick: true }} className={`btn ${wrong.length ? '' : 'btn-accent'}`}>Yeni set</Link>
        <Link to="/" className="btn">Bugün sayfasına dön</Link>
      </div>

      <section>
        <div className="section-head"><h2>Cevapların</h2></div>
        <ul className="rows">
          {[...wrong, ...answers.filter((a) => a.isCorrect)].map((answer, index) => (
            <li key={index} className="answer-row">
              <span className={`mark ${answer.isCorrect ? 'is-correct' : 'is-wrong'}`} aria-hidden="true">
                {answer.isCorrect ? '✓' : '✕'}
              </span>
              <div>
                <strong>{answer.word.english}</strong>
                <span>{answer.word.turkish}</span>
              </div>
              {!answer.isCorrect && (
                <span className="answer-given">{answer.userAnswer ? `Cevabın: ${answer.userAnswer}` : 'Bilmiyorum dedin'}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default Results;
