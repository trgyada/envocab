import * as XLSX from 'xlsx';
import { Word, WordList } from '../types';

/** Excel'in "Kelimeler" sayfasındaki bir satır */
export interface ExcelWordRow {
  list: string;
  english: string;
  turkish: string;
  tags: string[];
  exampleSentence: string;
  exampleTranslation: string;
  definition: string;
}

// "İ".toLowerCase() sonrasında kalan birleşik noktayı da temizler
const normalize = (value: unknown) =>
  String(value ?? '').toLowerCase().replace(/\u0307/g, '').replace(/\s+/g, ' ').trim();

const text = (value: unknown) => String(value ?? '').trim();

/** İlk satırında İngilizce ve Türkçe başlıkları olan ilk sayfayı okur; sütun sırası önemsizdir */
export const readUpdateRows = (data: ArrayBuffer): ExcelWordRow[] => {
  const workbook = XLSX.read(new Uint8Array(data), { type: 'array' });
  for (const name of workbook.SheetNames) {
    const rows: unknown[][] = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '' });
    const headers = (rows[0] || []).map(normalize);
    const column = (...names: string[]) => headers.findIndex((header) => names.includes(header));
    const english = column('ingilizce', 'english');
    const turkish = column('türkçe', 'turkish');
    if (english < 0 || turkish < 0) continue;

    const list = column('liste');
    const tags = column('etiketler');
    const sentence = column('örnek cümle');
    const translation = column('örnek çeviri');
    const definition = column('ingilizce tanım', 'tanım');
    const cell = (row: unknown[], index: number) => (index < 0 ? '' : text(row[index]));

    return rows
      .slice(1)
      .map((row) => ({
        list: cell(row, list),
        english: cell(row, english),
        turkish: cell(row, turkish),
        tags: cell(row, tags).split(',').map((tag) => tag.trim()).filter(Boolean),
        exampleSentence: cell(row, sentence),
        exampleTranslation: cell(row, translation),
        definition: cell(row, definition),
      }))
      .filter((row) => row.english);
  }
  return [];
};

/** Yalnızca boş alanları doldurur; eklenecek bir şey yoksa aynı nesneyi döndürür */
const fillWord = (word: Word, row: ExcelWordRow, list: WordList): Word => {
  const next = { ...word };
  let changed = false;

  if (!word.exampleSentence?.trim() && row.exampleSentence) {
    next.exampleSentence = row.exampleSentence;
    next.exampleTranslation = row.exampleTranslation || undefined;
    next.exampleLang = list.language || 'en';
    changed = true;
  } else if (!word.exampleTranslation?.trim() && row.exampleTranslation && word.exampleSentence === row.exampleSentence) {
    next.exampleTranslation = row.exampleTranslation;
    changed = true;
  }
  if (!word.englishDefinition?.trim() && row.definition) {
    next.englishDefinition = row.definition;
    changed = true;
  }
  const existing = word.tags || [];
  const missingTags = row.tags.filter((tag) => !existing.includes(tag));
  if (missingTags.length > 0) {
    next.tags = [...existing, ...missingTags];
    changed = true;
  }
  return changed ? next : word;
};

/**
 * Kelimeleri önce aynı listedeki, sonra aynı Türkçeli, en son yalnızca İngilizcesi aynı satırla eşleştirir.
 * Böylece iki listede farklı anlamla geçen kelimeler birbirinin cümlesini almaz.
 */
export const fillFromRows = (lists: WordList[], rows: ExcelWordRow[]) => {
  const index = new Map<string, ExcelWordRow>();
  const add = (key: string, row: ExcelWordRow) => {
    if (!index.has(key)) index.set(key, row);
  };
  rows.forEach((row) => {
    const english = normalize(row.english);
    add(`liste|${normalize(row.list)}|${english}`, row);
    add(`anlam|${normalize(row.turkish)}|${english}`, row);
    add(`kelime|${english}`, row);
  });

  let updatedWords = 0;
  let notFound = 0;
  const changedLists: WordList[] = [];
  lists.forEach((list) => {
    let listChanged = false;
    const words = list.words.map((word) => {
      const english = normalize(word.english);
      const row =
        index.get(`liste|${normalize(list.title)}|${english}`) ||
        index.get(`anlam|${normalize(word.turkish)}|${english}`) ||
        index.get(`kelime|${english}`);
      if (!row) {
        notFound += 1;
        return word;
      }
      const next = fillWord(word, row, list);
      if (next !== word) {
        updatedWords += 1;
        listChanged = true;
      }
      return next;
    });
    if (listChanged) changedLists.push({ ...list, words, updatedAt: new Date() });
  });
  return { changedLists, updatedWords, notFound };
};
