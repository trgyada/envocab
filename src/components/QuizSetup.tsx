import React from 'react';
import type { QuizDirection, QuizType, Word, WordList } from '../types';
import type { WordChoice } from '../services/quizEngine';
import { countStatuses } from '../services/wordStats';
import { getStudyLanguageConfig, StudyLanguage } from '../utils/languages';

export interface QuizPrefs {
  type: QuizType;
  count: number;
  direction: QuizDirection;
  choice: WordChoice;
  showExamples: boolean;
  showDefinitions: boolean;
  examMode: boolean;
}

const PREFS_KEY = 'vocab-quiz-prefs';
const DEFAULT_PREFS: QuizPrefs = {
  type: 'multiple-choice',
  count: 20,
  direction: 'mixed',
  choice: 'fresh',
  showExamples: false,
  showDefinitions: false,
  examMode: false,
};

export const loadQuizPrefs = (): QuizPrefs => {
  try {
    const saved = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
    // Cümle kurma yalnızca Almancada var ve Almanca gizli olabilir
    return saved.type === 'sentence-builder' ? { ...saved, type: DEFAULT_PREFS.type } : saved;
  } catch {
    return DEFAULT_PREFS;
  }
};

export const saveQuizPrefs = (prefs: QuizPrefs) => {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Tercih kaydedilemese de quiz çalışır
  }
};

const MATCHING_LIMIT = 8;

export const questionLimit = (prefs: QuizPrefs, available: number) =>
  Math.min(prefs.type === 'matching' ? MATCHING_LIMIT : prefs.count, available);

const COUNTS = [10, 20, 30, 50];

const TYPES: { value: QuizType; label: string; hint: string }[] = [
  { value: 'multiple-choice', label: 'Çoktan seçmeli', hint: 'Dört şıktan doğru anlamı bul' },
  { value: 'write', label: 'Yazma', hint: 'Karşılığını kendin yaz' },
  { value: 'flashcard', label: 'Kart', hint: 'Kartı çevir, bildiğini kendin söyle' },
  { value: 'synonym', label: 'Eş anlamlı', hint: 'Aynı anlama gelen kelimeyi seç' },
  { value: 'matching', label: 'Eşleştirme', hint: 'Sekiz kelimeyi anlamıyla eşleştir' },
];

const CHOICES: { value: WordChoice; label: string; hint: string }[] = [
  { value: 'fresh', label: 'Önce yeni kelimeler', hint: 'Görmediklerin, sonra en eski sorulanlar' },
  { value: 'wrong', label: 'Yanlış yaptıklarım', hint: 'En az bir kez yanlış cevapladıkların' },
  { value: 'random', label: 'Rastgele', hint: 'Geçmişine bakmadan karışık' },
];

interface OptionProps {
  name: string;
  checked: boolean;
  onSelect: () => void;
  label: string;
  hint?: string;
}

const RadioOption: React.FC<OptionProps> = ({ name, checked, onSelect, label, hint }) => (
  <label className="choice">
    <input type="radio" name={name} checked={checked} onChange={onSelect} />
    <span className="choice-bubble" aria-hidden="true" />
    <span className="choice-text"><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
  </label>
);

interface Props {
  lists: WordList[];
  allCount: number;
  pool: Word[];
  selectedListId: string | null;
  onSelectList: (id: string | null) => void;
  focusTitle?: string;
  prefs: QuizPrefs;
  onChange: (change: Partial<QuizPrefs>) => void;
  language: StudyLanguage;
  error: string;
  preparing: boolean;
  onStart: () => void;
}

const QuizSetup: React.FC<Props> = ({
  lists, allCount, pool, selectedListId, onSelectList, focusTitle, prefs, onChange, language, error, preparing, onStart,
}) => {
  const source = getStudyLanguageConfig(language).sourceLabel;
  const counts = countStatuses(pool);
  const types =
    language === 'de'
      ? [...TYPES, { value: 'sentence-builder' as const, label: 'Cümle kurma', hint: 'Karışık sözcükleri sırala' }]
      : TYPES;
  const questionCount = questionLimit(prefs, pool.length);
  const usesDirection = ['multiple-choice', 'write', 'flashcard'].includes(prefs.type);
  const isMultipleChoice = prefs.type === 'multiple-choice';

  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        onStart();
      }}
    >
      <h1>Setini ayarla</h1>

      <div className="setup-row">
        <h2 id="setup-source">Kelimeler</h2>
        <div>
          <select
            aria-labelledby="setup-source"
            value={focusTitle ? 'focus' : selectedListId ?? 'all'}
            onChange={(e) => onSelectList(e.target.value === 'all' ? null : e.target.value)}
          >
            {focusTitle && <option value="focus">{focusTitle} ({pool.length})</option>}
            <option value="all">Tüm kelimeler ({allCount})</option>
            {lists.map((list) => (
              <option key={list.id} value={list.id}>{list.title} ({list.words.length})</option>
            ))}
          </select>
          <p className="muted">
            {counts.unseen > 0 ? `${counts.unseen} yeni kelime var.` : 'Bu kaynaktaki bütün kelimeleri gördün.'}
          </p>
        </div>
      </div>

      {!focusTitle && (
        <fieldset className="setup-row">
          <legend>Hangileri sorulsun?</legend>
          <div className="choices">
            {CHOICES.map((item) => (
              <RadioOption
                key={item.value}
                name="choice"
                label={item.label}
                hint={item.hint}
                checked={prefs.choice === item.value}
                onSelect={() => onChange({ choice: item.value })}
              />
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="setup-row">
        <legend>Soru tipi</legend>
        <div className="choices">
          {types.map((item) => (
            <RadioOption
              key={item.value}
              name="type"
              label={item.label}
              hint={item.hint}
              checked={prefs.type === item.value}
              onSelect={() => onChange({ type: item.value })}
            />
          ))}
        </div>
      </fieldset>

      {prefs.type !== 'matching' && (
        <fieldset className="setup-row">
          <legend>Soru sayısı</legend>
          <div className="segments">
            {COUNTS.map((count) => (
              <label key={count}>
                <input type="radio" name="count" checked={prefs.count === count} onChange={() => onChange({ count })} />
                <span>{count}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {usesDirection && (
        <fieldset className="setup-row">
          <legend>Yön</legend>
          <div className="segments">
            {([['mixed', 'Karışık'], ['en-to-tr', `${source} → Türkçe`], ['tr-to-en', `Türkçe → ${source}`]] as const).map(
              ([value, label]) => (
                <label key={value}>
                  <input
                    type="radio"
                    name="direction"
                    checked={prefs.direction === value}
                    onChange={() => onChange({ direction: value })}
                  />
                  <span>{label}</span>
                </label>
              )
            )}
          </div>
        </fieldset>
      )}

      {isMultipleChoice && (
        <fieldset className="setup-row">
          <legend>Yardım</legend>
          <div className="checks">
            <label>
              <input
                type="checkbox"
                checked={prefs.showExamples && !prefs.examMode}
                disabled={prefs.examMode}
                onChange={(e) => onChange({ showExamples: e.target.checked })}
              />
              Örnek cümle göster
            </label>
            <label>
              <input
                type="checkbox"
                checked={prefs.showDefinitions && !prefs.examMode}
                disabled={prefs.examMode}
                onChange={(e) => onChange({ showDefinitions: e.target.checked })}
              />
              {source} tanım göster
            </label>
            <label>
              <input type="checkbox" checked={prefs.examMode} onChange={(e) => onChange({ examMode: e.target.checked })} />
              Sınav gibi çöz, doğru cevapları en sonda göster
            </label>
          </div>
        </fieldset>
      )}

      {error && <p className="note is-error" role="alert">{error}</p>}
      <div className="setup-start">
        <button type="submit" className="btn btn-accent btn-lg" disabled={preparing || pool.length === 0}>
          {preparing ? 'Cümleler hazırlanıyor…' : `${questionCount} soruyla başla`}
        </button>
      </div>
    </form>
  );
};

export default QuizSetup;
