import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Word } from '../types';
import { shuffleArray } from '../services/quizEngine';

interface Props {
  words: Word[];
  onWordResult: (word: Word, isCorrect: boolean) => void;
  onComplete: (wrongIds: Set<string>) => void;
}

type Side = 'source' | 'target';

const Matching: React.FC<Props> = ({ words, onWordResult, onComplete }) => {
  const columns = useMemo(() => ({ source: shuffleArray(words), target: shuffleArray(words) }), [words]);
  const [picked, setPicked] = useState<{ side: Side; id: string } | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [clash, setClash] = useState<{ source: string; target: string } | null>(null);
  const wrongRef = useRef(new Set<string>());

  useEffect(() => {
    if (!clash) return;
    const id = window.setTimeout(() => setClash(null), 500);
    return () => window.clearTimeout(id);
  }, [clash]);

  useEffect(() => {
    if (matched.size < words.length) return;
    const id = window.setTimeout(() => onComplete(wrongRef.current), 500);
    return () => window.clearTimeout(id);
  }, [matched]);

  const pick = (side: Side, id: string) => {
    if (clash) return;
    if (!picked || picked.side === side) {
      setPicked(picked?.id === id ? null : { side, id });
      return;
    }
    const pair = side === 'source' ? { source: id, target: picked.id } : { source: picked.id, target: id };
    setPicked(null);
    const word = words.find((w) => w.id === pair.source)!;
    if (pair.source === pair.target) {
      // İlk denemede bilinmeyen kelime doğru sayılmaz
      if (!wrongRef.current.has(word.id)) onWordResult(word, true);
      setMatched(new Set(matched).add(word.id));
      return;
    }
    if (!wrongRef.current.has(word.id)) {
      wrongRef.current.add(word.id);
      onWordResult(word, false);
    }
    setClash(pair);
  };

  const renderColumn = (side: Side) => (
    <div className="match-column">
      {columns[side].map((word) => {
        const state = matched.has(word.id)
          ? 'is-matched'
          : clash?.[side] === word.id
            ? 'is-wrong'
            : picked?.side === side && picked.id === word.id
              ? 'is-picked'
              : '';
        return (
          <button
            key={word.id}
            type="button"
            className={`match-card ${state}`}
            disabled={matched.has(word.id)}
            aria-pressed={state === 'is-picked'}
            onClick={() => pick(side, word.id)}
          >
            {side === 'source' ? word.english : word.turkish}
          </button>
        );
      })}
    </div>
  );

  return (
    <section className="question">
      <p className="question-task">Soldan bir kelime, sağdan anlamını seç. {matched.size}/{words.length} eşleşti.</p>
      <div className="match">{renderColumn('source')}{renderColumn('target')}</div>
    </section>
  );
};

export default Matching;
