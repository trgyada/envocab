import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StatusBar from '../components/StatusBar';
import { currentStreak, dailyStats, filterByDays, statsByType, summarize } from '../services/studyStats';
import { countStatuses, strugglingWords, uniqueWords } from '../services/wordStats';
import { useUserProgressStore } from '../stores/userProgressStore';
import { useWordListStore } from '../stores/wordListStore';
import { DEFAULT_STUDY_LANGUAGE } from '../utils/languages';
import { formatDuration } from './Results';

const PERIODS = [
  { days: 7, label: 'Son 7 gün' },
  { days: 30, label: 'Son 30 gün' },
  { days: null, label: 'Tümü' },
] as const;

const Analytics: React.FC = () => {
  const { quizResults, resetResults } = useUserProgressStore();
  const wordLists = useWordListStore((state) => state.wordLists);
  const activeLanguage = useWordListStore((state) => state.activeLanguage);
  const [period, setPeriod] = useState<number | null>(30);

  const results = useMemo(
    () => quizResults.filter((r) => (r.language || DEFAULT_STUDY_LANGUAGE) === activeLanguage),
    [quizResults, activeLanguage]
  );
  const inPeriod = useMemo(() => filterByDays(results, period), [results, period]);
  const summary = useMemo(() => summarize(inPeriod), [inPeriod]);
  const chartDays = period === 7 ? 7 : 30;
  const days = useMemo(() => dailyStats(results, chartDays), [results, chartDays]);
  const types = useMemo(() => statsByType(inPeriod), [inPeriod]);
  const streak = useMemo(() => currentStreak(results), [results]);
  const words = useMemo(() => uniqueWords(wordLists), [wordLists]);
  const counts = useMemo(() => countStatuses(words), [words]);
  const hard = useMemo(() => strugglingWords(words), [words]);
  const maxQuestions = Math.max(...days.map((d) => d.questions), 1);
  const history = [...inPeriod].reverse().slice(0, 10);

  const formatDay = (date: Date) => date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });

  return (
    <>
      <div className="page-head">
        <h1>İstatistik</h1>
        <div className="segments" role="group" aria-label="Dönem">
          {PERIODS.map((item) => (
            <label key={item.label}>
              <input type="radio" name="period" checked={period === item.days} onChange={() => setPeriod(item.days)} />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
      </div>

      <dl className="figures">
        <div><dt>Doğru cevap oranı</dt><dd>{summary.accuracy === null ? '–' : `%${summary.accuracy}`}</dd></div>
        <div><dt>Çözülen soru</dt><dd>{summary.questions}</dd></div>
        <div><dt>Çalışma süresi</dt><dd>{summary.minutes} dk</dd></div>
        <div><dt>Ara vermeden</dt><dd>{streak} gün</dd></div>
      </dl>

      <section>
        <div className="section-head"><h2>Günlük soru sayısı</h2><span className="muted">Son {chartDays} gün</span></div>
        {days.some((d) => d.questions > 0) ? (
          <>
            <div className={`bars ${chartDays === 7 ? 'is-wide' : ''}`}>
              <span className="bars-max">{maxQuestions}</span>
              {days.map((day) => {
                const accuracy = day.questions ? Math.round((day.correct / day.questions) * 100) : 0;
                const text = day.questions
                  ? `${formatDay(day.date)}: ${day.questions} soru, %${accuracy} doğru`
                  : `${formatDay(day.date)}: çalışılmadı`;
                return (
                  <div key={day.key} className="bar" tabIndex={0} role="img" aria-label={text} data-tip={text}>
                    <i style={{ height: `${(day.questions / maxQuestions) * 100}%` }} />
                  </div>
                );
              })}
            </div>
            <div className="bars-axis"><span>{formatDay(days[0].date)}</span><span>Bugün</span></div>
          </>
        ) : (
          <p className="muted">Bu dönemde soru çözmedin. İlk setinden sonra günlük çalışman burada görünür.</p>
        )}
      </section>

      <section>
        <div className="section-head"><h2>Kelimelerin durumu</h2><span className="muted">{words.length} kelime</span></div>
        <StatusBar counts={counts} legend />
        <p className="muted">
          Öğrenildi: en az 2 doğru ve %70 üstü isabet. Zorlanılan: yanlışın ya da boşun var ve isabetin %60’ın altında.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Liste</th><th>Kelime</th><th>Öğrenildi</th><th>Çalışılıyor</th><th>Zorlanılan</th><th>Görülmedi</th></tr>
            </thead>
            <tbody>
              {wordLists.map((list) => {
                const c = countStatuses(list.words);
                return (
                  <tr key={list.id}>
                    <td>{list.title}</td><td>{list.words.length}</td><td>{c.known}</td><td>{c.learning}</td><td>{c.struggling}</td><td>{c.unseen}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="split is-even">
        <section>
          <div className="section-head">
            <h2>En çok zorlandıkların</h2>
            {hard.length > 0 && (
              <Link
                to="/quiz"
                className="link"
                state={{ focus: { title: 'Zorlandıkların', wordIds: hard.map((w) => w.id) } }}
              >
                Bunları çalış
              </Link>
            )}
          </div>
          {hard.length > 0 ? (
            <ul className="word-pairs">
              {hard.slice(0, 10).map((word) => (
                <li key={word.id}>
                  <strong>{word.english}</strong>
                  <span>{word.turkish}</span>
                  <em>{word.incorrectCount} yanlış, {word.blankCount || 0} boş, {word.correctCount} doğru</em>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Şu an zorlandığın kelime yok.</p>
          )}
        </section>

        <section>
          <div className="section-head"><h2>Soru tipine göre</h2></div>
          {types.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Tip</th><th>Soru</th><th>Doğru</th></tr></thead>
                <tbody>
                  {types.map((item) => (
                    <tr key={item.type}><td>{item.label}</td><td>{item.questions}</td><td>%{item.accuracy}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Bu dönemde set çözmedin.</p>
          )}
        </section>
      </div>

      {history.length > 0 && (
        <section>
          <div className="section-head"><h2>Son setler</h2></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Set</th><th>Tarih</th><th>Süre</th><th>Doğru</th><th>Boş</th></tr></thead>
              <tbody>
                {history.map((result) => (
                  <tr key={result.id}>
                    <td>{result.wordListTitle}</td>
                    <td>{new Date(result.completedAt).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</td>
                    <td>{formatDuration(result.duration)}</td>
                    <td>{result.correctAnswers}/{result.totalQuestions}</td>
                    <td>{result.blankAnswers ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="link is-danger"
            onClick={() => {
              if (window.confirm('Set geçmişin silinsin mi? Kelimelerin doğru ve yanlış sayıları kalır. Bu işlem geri alınamaz.')) {
                resetResults();
              }
            }}
          >
            Set geçmişini sil
          </button>
        </section>
      )}
    </>
  );
};

export default Analytics;
