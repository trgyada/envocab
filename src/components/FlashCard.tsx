import React, { useState } from 'react';
import type { QuizQuestion, Word } from '../types';
import type { StudyLanguage } from '../utils/languages';
import SpeakButton from './SpeakButton';

interface Props {
  question: QuizQuestion;
  language: StudyLanguage;
  onAnswer: (isCorrect: boolean, word: Word, userAnswer: string) => void;
}

const FlashCard: React.FC<Props> = ({ question, language, onAnswer }) => {
  const [open, setOpen] = useState(false);
  const { word } = question;

  return (
    <section className="question">
      <div className="headword">
        <h1>{question.question}</h1>
        <SpeakButton text={question.question} language={question.direction === 'tr-to-en' ? 'tr' : language} />
      </div>
      {open ? (
        <>
          <div className="reveal">
            <p className="reveal-answer">{question.correctAnswer}</p>
            {word.synonyms && word.synonyms.length > 0 && <p className="muted">Eş anlamlı: {word.synonyms.join(', ')}</p>}
            {word.exampleSentence && <p className="example-text">{word.exampleSentence}</p>}
          </div>
          <div className="quiz-next is-pair">
            <button type="button" className="btn btn-lg" onClick={() => onAnswer(false, word, 'Bilemedim')}>Bilemedim</button>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onAnswer(true, word, question.correctAnswer)}>
              Bildim
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">Karşılığını aklından söyle, sonra kontrol et.</p>
          <div className="quiz-next">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setOpen(true)} autoFocus>Cevabı göster</button>
          </div>
        </>
      )}
    </section>
  );
};

export default FlashCard;
