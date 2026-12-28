import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { loadQuizPrefs, questionLimit } from '../components/QuizSetup';
import StatusBar from '../components/StatusBar';
import { currentStreak, dailyStats } from '../services/studyStats';
import { countStatuses, strugglingWords, uniqueWords } from '../services/wordStats';
import { useUserProgressStore } from '../stores/userProgressStore';
import { useWordListStore } from '../stores/wordListStore';
import { DEFAULT_STUDY_LANGUAGE } from '../utils/languages';

const Home: React.FC = () => {
  const wordLists = useWordListStore((state) => state.wordLists);
  const activeLanguage = useWordListStore((state) => state.activeLanguage);
  const selectWordList = useWordListStore((state) => state.selectWordList);
  const quizResults = useUserProgressStore((state) => state.quizResults);

  const words = useMemo(() => uniqueWords(wordLists), [wordLists]);
  const counts = useMemo(() => countStatuses(words), [words]);
  const hard = useMemo(() => strugglingWords(words), [words]);
  const results = useMemo(
    () => quizResults.filter((r) => (r.language || DEFAULT_STUDY_LANGUAGE) === activeLanguage),
    [quizResults, activeLanguage]
  );
  const week = useMemo(() => dailyStats(results, 7), [results]);
  const today = week[week.length - 1];
  const streak = useMemo(() => currentStreak(results), [results]);

  if (words.length === 0) {
    return (
      <section className="empty">
        <h1>İlk listeni ekle</h1>
        <p>Excel veya CSV dosyanın ilk sütununda İngilizce, ikinci sütununda Türkçe olsun. Gerisini uygulama halleder.</p>
        <Link to="/word-lists" className="btn btn-accent">Liste ekle</Link>
      </section>
    );
  }

  const seen = words.length - counts.unseen;
  const seenPercent = Math.floor((seen / words.length) * 100);

  return (
    <>
      <section className="today">
        <div className="today-main">
          <h1>{counts.unseen > 0 ? `${counts.unseen} kelimeyi henüz görmedin.` : 'Bütün kelimeleri gördün.'}</h1>
          <p>
            {counts.unseen > 0
              ? 'Yeni set önce bunlardan gelir, araya zorlandığın birkaç kelime karışır.'
              : 'Yeni set en uzun süredir sorulmayan kelimelerden gelir.'}
          </p>
          <div className="actions">
            <Link
              to="/quiz"
              state={{ quick: true }}
              className="btn btn-accent btn-lg"
              onClick={() => selectWordList(null)}
            >
              {questionLimit(loadQuizPrefs(), words.length)} soruluk sete başla
            </Link>
            <Link to="/quiz" className="btn btn-ghost-light btn-lg">Seti kendim ayarlayayım</Link>
          </div>
        </div>
        <figure className="coverage">
          <div className="coverage-grid" role="img" aria-label={`Kelimelerin yüzde ${seenPercent} kadarını gördün`}>
            {Array.from({ length: 100 }, (_, i) => <i key={i} className={i < seenPercent ? 'is-marked' : ''} />)}
          </div>
          <figcaption>{words.length} kelimenin {seen} tanesini gördün</figcaption>
        </figure>
      </section>

      <div className="split">
        <section>
          <div className="section-head">
            <h2>Listelerin</h2>
            <Link to="/word-lists" className="link">Listeleri düzenle</Link>
          </div>
          <ul className="rows">
            {wordLists.map((list) => {
              const listCounts = countStatuses(list.words);
              return (
                <li key={list.id} className="list-row">
                  <div className="list-row-name">
                    <strong>{list.title}</strong>
                    <span>{list.words.length} kelime{listCounts.unseen > 0 ? `, ${listCounts.unseen} yeni` : ''}</span>
                  </div>
                  <StatusBar counts={listCounts} />
                  <Link to="/quiz" className="btn btn-sm" onClick={() => selectWordList(list.id)}>Çalış</Link>
                </li>
              );
            })}
          </ul>
        </section>

        <aside>
          <section>
            <div className="section-head"><h2>Bu hafta</h2></div>
            <ol className="week">
              {week.map((day) => (
                <li key={day.key} className={day.questions > 0 ? 'is-marked' : ''}>
                  <i aria-hidden="true">{day.date.toLocaleDateString('tr-TR', { weekday: 'narrow' })}</i>
                  <span>{day.questions}</span>
                  <span className="sr-only">
                    soru, {day.date.toLocaleDateString('tr-TR', { weekday: 'long' })}
                  </span>
                </li>
              ))}
            </ol>
            <p className="muted">
              {today.questions > 0 ? `Bugün ${today.questions} soru cevapladın.` : 'Bugün henüz soru çözmedin.'}
              {streak > 1 && ` ${streak} gündür ara vermedin.`}
            </p>
          </section>

          {hard.length > 0 && (
            <section>
              <div className="section-head"><h2>Zorlandıkların</h2></div>
              <ul className="word-pairs">
                {hard.slice(0, 5).map((word) => (
                  <li key={word.id}><strong>{word.english}</strong><span>{word.turkish}</span></li>
                ))}
              </ul>
              <Link
                to="/quiz"
                state={{ focus: { title: 'Zorlandıkların', wordIds: hard.map((w) => w.id) } }}
                className="btn btn-block"
              >
                {hard.length} kelimeyi çalış
              </Link>
            </section>
          )}
        </aside>
      </div>
    </>
  );
};

export default Home;
