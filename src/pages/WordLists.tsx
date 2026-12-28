import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { useWordListStore } from '../stores/wordListStore';
import SpeakButton from '../components/SpeakButton';
import StatusBar, { STATUS_LABELS } from '../components/StatusBar';
import { attempts, countStatuses, getWordStatus } from '../services/wordStats';
import { Word } from '../types';
import {
  GERMAN_EXAMPLE_LEVEL_OPTIONS,
  getExampleModelLabel,
  isStoredExampleCurrent,
} from '../utils/exampleGeneration';
import { AI_ENABLED } from '../utils/ai';
import { DEFAULT_STUDY_LANGUAGE, getStudyLanguageConfig } from '../utils/languages';
import { useGermanExampleLevel } from '../hooks/useGermanExampleLevel';

type ViewMode = 'lists' | 'detail' | 'add-manual';

const WordLists: React.FC = () => {
  const {
    wordLists,
    addWordList,
    removeWordList,
    selectWordList,
    addWordToList,
    removeWordFromList,
    updateWord,
    updateWordsSynonyms,
    updateListTitle,
    hydrateFromCloud,
    replaceLists,
    activeLanguage
  } = useWordListStore();
  const navigate = useNavigate();
  const studyList = (id: string) => {
    selectWordList(id);
    navigate('/quiz');
  };
  const studyLanguage = activeLanguage || DEFAULT_STUDY_LANGUAGE;
  const languageConfig = getStudyLanguageConfig(studyLanguage);
  const [germanExampleLevel, setGermanExampleLevel] = useGermanExampleLevel();
  const definitionPluralLabel = `${languageConfig.definitionLabel}ları`;

  const listsWithoutUnknown = React.useMemo(() => wordLists.filter((l) => l.id !== 'unknown'), [wordLists]);

  const allWrong = new Map<string, Word>();
  listsWithoutUnknown.forEach((l) => {
    l.words
      .filter((w) => w.incorrectCount > 0)
      .forEach((w) => {
        if (!allWrong.has(w.id)) allWrong.set(w.id, w);
      });
  });
  const wrongWords = Array.from(allWrong.values());
  const unknownList = wordLists.find((l) => l.id === 'unknown');
  const combinedUnknown = React.useMemo(() => {
    const map = new Map<string, Word>();
    wrongWords.forEach((w) => map.set(w.english.trim().toLowerCase(), w));
    if (unknownList) {
      unknownList.words.forEach((w) => {
        if (!map.has(w.english.trim().toLowerCase())) map.set(w.english.trim().toLowerCase(), w);
      });
    }
    return Array.from(map.values());
  }, [wrongWords, unknownList]);

  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('lists');
  const [viewingListId, setViewingListId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [manualListName, setManualListName] = useState('');
  const [manualWords, setManualWords] = useState<{ english: string; turkish: string }[]>([{ english: '', turkish: '' }]);
  const [manualTargetListId, setManualTargetListId] = useState<'new' | string>('new');

  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editEnglish, setEditEnglish] = useState('');
  const [editTurkish, setEditTurkish] = useState('');
  const [editSynonyms, setEditSynonyms] = useState('');
  const [editExampleSentence, setEditExampleSentence] = useState('');
  const [editExampleTranslation, setEditExampleTranslation] = useState('');
  const [editEnglishDefinition, setEditEnglishDefinition] = useState('');
  const [isGeneratingSynonyms, setIsGeneratingSynonyms] = useState(false);
  const [synonymProgress, setSynonymProgress] = useState<{ current: number; total: number } | null>(null);
  const [synonymError, setSynonymError] = useState<string | null>(null);
  const [isGeneratingExamples, setIsGeneratingExamples] = useState(false);
  const [exampleProgress, setExampleProgress] = useState<{ current: number; total: number } | null>(null);
  const [exampleError, setExampleError] = useState<string | null>(null);
  const [generatingExampleId, setGeneratingExampleId] = useState<string | null>(null);
  const [isGeneratingDefinitions, setIsGeneratingDefinitions] = useState(false);
  const [definitionProgress, setDefinitionProgress] = useState<{ current: number; total: number } | null>(null);
  const [definitionError, setDefinitionError] = useState<string | null>(null);
  const [generatingDefinitionId, setGeneratingDefinitionId] = useState<string | null>(null);
  const [translatingWordId, setTranslatingWordId] = useState<string | null>(null);
  const [isTranslatingAll, setIsTranslatingAll] = useState(false);
  const [translateProgress, setTranslateProgress] = useState<{ current: number; total: number } | null>(null);

  const [editingTitle, setEditingTitle] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [duplicateReport, setDuplicateReport] = useState<
    { word: string; occurrences: { listId: string; listTitle: string; wordId: string }[] }[]
  >([]);
  const [isScanning, setIsScanning] = useState(false);
  const [mergeSelection, setMergeSelection] = useState<string[]>([]);
  const [mergeName, setMergeName] = useState('Birleşik Liste');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const viewingList = wordLists.find((l) => l.id === viewingListId);

  const normalizedQuery = searchQuery.toLowerCase();
  const filteredWords =
    viewingList?.words.filter(
      (word) =>
        word.english.toLowerCase().includes(normalizedQuery) ||
        word.turkish.toLowerCase().includes(normalizedQuery) ||
        (word.synonyms || []).some((syn) => syn.toLowerCase().includes(normalizedQuery))
    ) || [];

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Excel kütüphanesi büyük; yalnızca gerektiğinde indirilir
    const { parseExcelFile, isValidExcelFile } = await import('../services/excelParser');
    if (!isValidExcelFile(file)) {
      setMessage({ text: 'Lütfen geçerli bir Excel veya CSV dosyası seçin.', type: 'error' });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    const result = await parseExcelFile(file);

    if (result.success) {
      const title = file.name.replace(/\.[^/.]+$/, '');
      addWordList(title, result.words);
      setMessage({
        text: `"${title}" listesi ${result.words.length} kelimeyle eklendi.`,
        type: 'success'
      });
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } else {
      setMessage({ text: result.error || 'Dosya yüklenirken hata oluştu.', type: 'error' });
    }

    setIsLoading(false);
  };

  const handleExcelUpdate = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setIsUpdating(true);
    setMessage(null);
    try {
      const { readUpdateRows, fillFromRows } = await import('../services/excelUpdate');
      const rows = readUpdateRows(await file.arrayBuffer());
      if (rows.length === 0) {
        setMessage({ text: 'Bu dosyada İngilizce ve Türkçe başlıkları olan bir sayfa bulamadım.', type: 'error' });
        return;
      }
      // Başka cihazda biriken doğru/yanlış sayıları ezilmesin diye önce buluttaki son hal alınır
      if (!(await hydrateFromCloud(studyLanguage))) {
        setMessage({ text: 'Buluta ulaşılamadı, hiçbir şey değiştirilmedi. Bağlantını kontrol edip yeniden dene.', type: 'error' });
        return;
      }
      const result = fillFromRows(useWordListStore.getState().wordLists, rows);
      const missing = result.notFound ? ` ${result.notFound} kelime dosyada yoktu.` : '';
      if (result.updatedWords === 0) {
        setMessage({ text: `Eklenecek yeni bilgi yok, listelerin zaten güncel.${missing}`, type: 'success' });
        return;
      }
      const unsaved = await replaceLists(result.changedLists);
      setMessage(
        unsaved
          ? { text: `${result.updatedWords} kelime tamamlandı ama ${unsaved} liste buluta kaydedilemedi. Siteyi yeniden açınca tekrar denenecek.`, type: 'error' }
          : { text: `${result.changedLists.length} listede ${result.updatedWords} kelimenin eksikleri tamamlandı. Doğru ve yanlış sayıların aynı kaldı.${missing}`, type: 'success' }
      );
    } catch (error) {
      console.error('Excel update failed', error);
      setMessage({ text: 'Dosya okunamadı. Geçerli bir Excel dosyası seç.', type: 'error' });
    } finally {
      input.value = '';
      setIsUpdating(false);
    }
  };

  const handleRemoveList = (id: string, title: string) => {
    if (window.confirm(`"${title}" listesini silmek istediğine emin misin?`)) {
      removeWordList(id);
      setMessage({ text: `"${title}" silindi.`, type: 'success' });
      if (viewingListId === id) {
        setViewMode('lists');
        setViewingListId(null);
      }
    }
  };

  const addManualWordRow = () => setManualWords([...manualWords, { english: '', turkish: '' }]);
  const removeManualWordRow = (index: number) => {
    if (manualWords.length > 1) setManualWords(manualWords.filter((_, i) => i !== index));
  };
  const updateManualWord = (index: number, field: 'english' | 'turkish', value: string) => {
    const updated = [...manualWords];
    updated[index][field] = value;
    setManualWords(updated);
  };

  const normalizeSynonymsInput = (value: string) => {
    const items = value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const unique = Array.from(new Set(items.map((s) => s.toLowerCase())))
      .map((lower) => items.find((s) => s.toLowerCase() === lower) as string)
      .filter(Boolean);
    return unique.slice(0, 4);
  };

  const normalizeSynonymList = (items: string[]) => normalizeSynonymsInput(items.join(', '));

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const RATE_LIMIT = {
    perRequestMs: 2200,
    batchSize: 5,
    batchPauseMs: 4000,
    retryFallbackMs: 15000,
  };

  const requestExample = async (english: string) => {
    const attempt = async () => {
      const res = await fetch('/api/example', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: english,
          lang: studyLanguage,
          level: studyLanguage === 'de' ? germanExampleLevel : undefined,
        })
      });
      const data = await res.json();
      return { res, data };
    };

    let { res, data } = await attempt();
    if (res.status === 429) {
      const waitMs = Number(data?.retryAfterMs) || RATE_LIMIT.retryFallbackMs;
      await sleep(waitMs);
      ({ res, data } = await attempt());
    }
    if (!res.ok) throw new Error(data?.error || 'Örnek cümle alınamadı');

    let sentence = (data.sentence || '').trim();
    let translation = (data.translation || '').trim();
    if (!sentence) {
      ({ res, data } = await attempt());
      if (!res.ok) throw new Error(data?.error || 'Örnek cümle alınamadı');
      sentence = (data.sentence || '').trim();
      translation = (data.translation || '').trim();
    }
    if (!sentence) throw new Error('Örnek cümle alınamadı');
    return { sentence, translation };
  };

  const requestDefinition = async (english: string) => {
    const attempt = async () => {
      const res = await fetch('/api/definition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: english, language: studyLanguage })
      });
      const data = await res.json();
      return { res, data };
    };

    let { res, data } = await attempt();
    if (res.status === 429) {
      const waitMs = Number(data?.retryAfterMs) || RATE_LIMIT.retryFallbackMs;
      await sleep(waitMs);
      ({ res, data } = await attempt());
    }
    if (!res.ok) throw new Error(data?.error || 'Tanım alınamadı');

    let definition = (data.definition || '').trim();
    if (!definition) {
      ({ res, data } = await attempt());
      if (!res.ok) throw new Error(data?.error || 'Tanım alınamadı');
      definition = (data.definition || '').trim();
    }
    if (!definition) throw new Error('Tanım alınamadı');
    return definition;
  };

  const requestTranslation = async (english: string) => {
    const attempt = async () => {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: english, from: studyLanguage, to: 'tr' })
      });
      const data = await res.json();
      return { res, data };
    };

    let { res, data } = await attempt();
    if (res.status === 429) {
      const waitMs = Number(data?.retryAfterMs) || RATE_LIMIT.retryFallbackMs;
      await sleep(waitMs);
      ({ res, data } = await attempt());
    }
    if (!res.ok) throw new Error(data?.error || 'Çeviri alınamadı');
    const translation = (data.translation || '').trim();
    if (!translation) throw new Error('Çeviri alınamadı');
    return translation;
  };

  const requestSynonyms = async (english: string, count: number) => {
    const attempt = async () => {
      const res = await fetch('/api/synonyms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: english, count, language: studyLanguage })
      });
      const data = await res.json();
      return { res, data };
    };

    let { res, data } = await attempt();
    if (res.status === 429) {
      const waitMs = Number(data?.retryAfterMs) || RATE_LIMIT.retryFallbackMs;
      await sleep(waitMs);
      ({ res, data } = await attempt());
    }
    if (!res.ok) throw new Error(data?.error || 'Eş anlamlı alınamadı');
    return Array.isArray(data?.synonyms) ? data.synonyms : [];
  };

  const handleCreateManualList = () => {
    const validWords = manualWords.filter((w) => w.english.trim() && w.turkish.trim());
    if (validWords.length === 0) {
      setMessage({ text: 'En az bir kelime eklemelisin.', type: 'error' });
      return;
    }

    if (manualTargetListId === 'new') {
      if (!manualListName.trim()) {
        setMessage({ text: 'Lütfen liste adını gir.', type: 'error' });
        return;
      }
      addWordList(manualListName.trim(), validWords);
      setMessage({ text: `"${manualListName}" oluşturuldu! ${validWords.length} kelime eklendi.`, type: 'success' });
      setManualListName('');
      setManualWords([{ english: '', turkish: '' }]);
      setViewMode('lists');
      return;
    }

    const targetList = wordLists.find((l) => l.id === manualTargetListId);
    if (!targetList) {
      setMessage({ text: 'Hedef liste bulunamadı.', type: 'error' });
      return;
    }

    const existingEnglish = new Set(targetList.words.map((w) => w.english.toLowerCase()));
    let added = 0;
    let skipped = 0;
    validWords.forEach((w) => {
      const key = w.english.toLowerCase();
      if (existingEnglish.has(key)) {
        skipped++;
        return;
      }
      existingEnglish.add(key);
      addWordToList(targetList.id, w.english.trim(), w.turkish.trim());
      added++;
    });

    setMessage({
      text: `${targetList.title} listesine ${added} kelime eklendi${skipped ? `, ${skipped} tekrar atlandı` : ''}.`,
      type: added > 0 ? 'success' : 'error'
    });
    setManualWords([{ english: '', turkish: '' }]);
    if (added > 0) setViewMode('lists');
  };

  const handleAddWordToList = () => {
    if (!viewingListId || !viewingList) return;
    const { english, turkish } = manualWords[0];
    const en = english.trim();
    const tr = turkish.trim();
    if (!en || !tr) {
      setMessage({ text: `${languageConfig.sourceLabel} ve Türkçe alanlarını doldurun.`, type: 'error' });
      return;
    }
    const isDuplicate = viewingList.words.some((w) => w.english.toLowerCase() === en.toLowerCase());
    if (isDuplicate) {
      setMessage({ text: 'Bu kelime zaten listede var.', type: 'error' });
      return;
    }
    addWordToList(viewingListId, en, tr);
    setMessage({ text: 'Kelime eklendi!', type: 'success' });
    setManualWords([{ english: '', turkish: '' }]);
  };

  const handleTranslateWord = async (word: Word) => {
    if (!viewingListId) return;
    const english = word.english.trim();
    if (!english) {
      setMessage({ text: `Çevirmek için ${languageConfig.sourceLabel} kelime gerekli.`, type: 'error' });
      return;
    }
    if (translatingWordId === word.id) return;
    setTranslatingWordId(word.id);
    try {
      const translation = await requestTranslation(english);
      updateWord(viewingListId, word.id, { english: word.english, turkish: translation });
      setMessage({ text: 'Türkçe çeviri güncellendi.', type: 'success' });
    } catch (err: any) {
      setMessage({ text: err?.message || 'Çeviri alınamadı.', type: 'error' });
    } finally {
      setTranslatingWordId(null);
    }
  };

  const handleTranslateAll = async () => {
    if (!viewingListId || !viewingList) return;
    if (isTranslatingAll) return;
    const confirmed = window.confirm(
      'Tüm Türkçe çeviriler Gemini ile yeniden oluşturulacak. Mevcut çeviriler üzerine yazılır. Devam edilsin mi?'
    );
    if (!confirmed) return;

    const total = viewingList.words.length;
    if (total === 0) return;

    setIsTranslatingAll(true);
    setTranslateProgress({ current: 0, total });
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < viewingList.words.length; i++) {
      const word = viewingList.words[i];
      setTranslateProgress({ current: i + 1, total });

      try {
        const translation = await requestTranslation(word.english);
        updateWord(viewingListId, word.id, { english: word.english, turkish: translation });
        successCount += 1;
      } catch {
        failCount += 1;
      }

      if (i < total - 1) {
        await sleep(RATE_LIMIT.perRequestMs);
        if ((i + 1) % RATE_LIMIT.batchSize === 0) {
          await sleep(RATE_LIMIT.batchPauseMs);
        }
      }
    }

    setTranslateProgress(null);
    setIsTranslatingAll(false);
    setMessage({
      text: `Toplu çeviri tamamlandı. Başarılı: ${successCount}, Hatalı: ${failCount}.`,
      type: failCount > 0 ? 'error' : 'success'
    });
  };

  const startEditWord = (word: Word) => {
    setEditingWordId(word.id);
    setEditEnglish(word.english);
    setEditTurkish(word.turkish);
    setEditSynonyms((word.synonyms || []).join(', '));
    setEditExampleSentence(word.exampleSentence || '');
    setEditExampleTranslation(word.exampleTranslation || '');
    setEditEnglishDefinition(word.englishDefinition || '');
  };
  const saveEditWord = () => {
    if (!viewingListId || !editingWordId) return;
    const normalizedSynonyms = normalizeSynonymsInput(editSynonyms);
    updateWord(viewingListId, editingWordId, {
      english: editEnglish.trim(),
      turkish: editTurkish.trim(),
      synonyms: normalizedSynonyms,
      exampleSentence: editExampleSentence.trim(),
      exampleTranslation: editExampleTranslation.trim(),
      englishDefinition: editEnglishDefinition.trim()
    });
    setEditingWordId(null);
    setEditSynonyms('');
    setEditExampleSentence('');
    setEditExampleTranslation('');
    setEditEnglishDefinition('');
    setMessage({ text: 'Kelime güncellendi!', type: 'success' });
  };
  const cancelEdit = () => {
    setEditingWordId(null);
    setEditSynonyms('');
    setEditExampleSentence('');
    setEditExampleTranslation('');
    setEditEnglishDefinition('');
  };

  const handleExportWords = async (title: string, words: Word[]) => {
    const XLSX = await import('xlsx');
    const safeTitle = title.trim().replace(/[<>:"/\\|?*]+/g, '') || 'liste';
    const data = [
      [languageConfig.sourceLabel, 'Türkçe', 'Örnek Cümle', 'Örnek Çeviri', languageConfig.definitionLabel, 'Eş Anlamlılar'],
      ...words.map((w) => [
        w.english,
        w.turkish,
        w.exampleSentence || '',
        w.exampleTranslation || '',
        w.englishDefinition || '',
        (w.synonyms || []).join(', ')
      ]),
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Kelimeler');
    XLSX.writeFile(workbook, `${safeTitle}.xlsx`);
    setMessage({ text: `"${title}" Excel olarak indirildi.`, type: 'success' });
  };

  const handleExportList = (list: typeof wordLists[0]) => handleExportWords(list.title, list.words);

  const handleShareList = (list: typeof wordLists[0]) => {
    const text = list.words.map((w) => `${w.english} - ${w.turkish}`).join('\n');
    navigator.clipboard.writeText(text);
    setMessage({ text: 'Liste panoya kopyalandı.', type: 'success' });
  };

  const scanDuplicates = () => {
    setIsScanning(true);
    const map = new Map<string, { listId: string; listTitle: string; wordId: string }[]>();
    wordLists.forEach((list) => {
      if (list.id === 'unknown') return; // bilinmeyenler tarama dışı
      list.words.forEach((w) => {
        const key = w.english.trim().toLowerCase();
        if (!key) return;
        const arr = map.get(key) || [];
        arr.push({ listId: list.id, listTitle: list.title, wordId: w.id });
        map.set(key, arr);
      });
    });
    const dup = Array.from(map.entries())
      .filter(([, occ]) => occ.length > 1)
      .map(([word, occurrences]) => ({ word, occurrences }));
    setDuplicateReport(dup);
    setIsScanning(false);
    setMessage(
      dup.length > 0
        ? { text: `Toplam ${dup.length} kelime birden fazla listede bulundu.`, type: 'success' }
        : { text: 'Tekrar eden kelime bulunamadı.', type: 'success' }
    );
  };

  const cleanDuplicatesKeepLargest = () => {
    if (duplicateReport.length === 0) return;
    // en büyük listeyi bul
    const keepList = wordLists.reduce((acc, curr) => (acc && acc.words.length >= curr.words.length ? acc : curr));
    if (!keepList) return;
    duplicateReport.forEach((dup) => {
      dup.occurrences.forEach((occ) => {
        if (occ.listId !== keepList.id) {
          removeWordFromList(occ.listId, occ.wordId);
        }
      });
    });
    scanDuplicates();
  };


  const toggleMergeSelection = (id: string) => {
    setMergeSelection((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleMergeLists = () => {
    const selected = wordLists.filter((l) => mergeSelection.includes(l.id));
    if (selected.length < 2) {
      setMessage({ text: 'En az iki liste seçmelisin.', type: 'error' });
      return;
    }
    const mergedMap = new Map<string, { english: string; turkish: string }>();
    selected.forEach((list) => {
      list.words.forEach((w) => {
        const key = w.english.trim().toLowerCase();
        if (!key) return;
        if (!mergedMap.has(key)) {
          mergedMap.set(key, { english: w.english, turkish: w.turkish });
        }
      });
    });
    const mergedWords = Array.from(mergedMap.values());
    const title = mergeName.trim() || 'Birleşik Liste';
    addWordList(title, mergedWords);
    setMessage({
      text: `"${title}" oluşturuldu. ${selected.length} liste birleştirildi, ${mergedWords.length} benzersiz kelime eklendi.`,
      type: 'success',
    });
    setMergeSelection([]);
    setMergeName('Birleşik Liste');
  };

  const handleGenerateSynonyms = async () => {
    if (!viewingListId || !viewingList) return;
    if (isGeneratingSynonyms) return;

    const targets = viewingList.words.filter((w) => !w.synonyms || w.synonyms.length < 4);
    if (targets.length === 0) {
      setMessage({ text: 'Bu listedeki tüm kelimelerin eş anlamlıları mevcut.', type: 'success' });
      return;
    }

    setIsGeneratingSynonyms(true);
    setSynonymError(null);
    setSynonymProgress({ current: 0, total: targets.length });

    let pending: { wordId: string; synonyms: string[] }[] = [];

    for (let i = 0; i < targets.length; i++) {
      const word = targets[i];
      setSynonymProgress({ current: i + 1, total: targets.length });

      try {
        const rawSynonyms = await requestSynonyms(word.english, 4);
        const synonyms = normalizeSynonymList(rawSynonyms);
        if (synonyms.length) {
          pending.push({ wordId: word.id, synonyms });
        }
      } catch (err: any) {
        setSynonymError(err?.message || 'Eş anlamlı alınamadı');
      }

      if (pending.length >= 10) {
        updateWordsSynonyms(viewingListId, pending);
        pending = [];
      }

      if (i < targets.length - 1) {
        await sleep(RATE_LIMIT.perRequestMs);
        if ((i + 1) % RATE_LIMIT.batchSize === 0) {
          await sleep(RATE_LIMIT.batchPauseMs);
        }
      }
    }

    if (pending.length) updateWordsSynonyms(viewingListId, pending);
    setSynonymProgress(null);
    setIsGeneratingSynonyms(false);
    setMessage({ text: 'Eş anlamlılar güncellendi.', type: 'success' });
  };

  const handleGenerateExampleForWord = async (word: Word) => {
    if (!viewingListId) return;
    if (generatingExampleId === word.id) return;
    setGeneratingExampleId(word.id);
    setExampleError(null);
    try {
      const result = await requestExample(word.english);
      updateWord(viewingListId, word.id, {
        english: word.english,
        turkish: word.turkish,
        exampleSentence: result.sentence,
        exampleTranslation: result.translation,
        exampleLang: studyLanguage,
        exampleModel: getExampleModelLabel(studyLanguage, germanExampleLevel),
        exampleUpdatedAt: new Date()
      });
    } catch (err: any) {
      setExampleError(err?.message || 'Örnek cümle alınamadı');
    } finally {
      setGeneratingExampleId(null);
    }
  };

  const handleGenerateDefinitionForWord = async (word: Word) => {
    if (!viewingListId) return;
    if (generatingDefinitionId === word.id) return;
    setGeneratingDefinitionId(word.id);
    setDefinitionError(null);
    try {
      const definition = await requestDefinition(word.english);
      updateWord(viewingListId, word.id, {
        english: word.english,
        turkish: word.turkish,
        englishDefinition: definition
      });
    } catch (err: any) {
      setDefinitionError(err?.message || 'Tanım alınamadı');
    } finally {
      setGeneratingDefinitionId(null);
    }
  };

  const handleGenerateExamples = async () => {
    if (!viewingListId || !viewingList) return;
    if (isGeneratingExamples) return;

    const targets = viewingList.words.filter(
      (w) => !isStoredExampleCurrent(
        w.exampleSentence,
        w.exampleLang,
        w.exampleModel,
        studyLanguage,
        germanExampleLevel
      )
    );
    if (targets.length === 0) {
      setMessage({ text: 'Bu listedeki tüm örnek cümleler mevcut.', type: 'success' });
      return;
    }

    setIsGeneratingExamples(true);
    setExampleError(null);
    setExampleProgress({ current: 0, total: targets.length });

    for (let i = 0; i < targets.length; i++) {
      const word = targets[i];
      setExampleProgress({ current: i + 1, total: targets.length });
      try {
        const result = await requestExample(word.english);
        updateWord(viewingListId, word.id, {
          english: word.english,
          turkish: word.turkish,
          exampleSentence: result.sentence,
          exampleTranslation: result.translation,
          exampleLang: studyLanguage,
          exampleModel: getExampleModelLabel(studyLanguage, germanExampleLevel),
          exampleUpdatedAt: new Date()
        });
      } catch (err: any) {
        setExampleError(err?.message || 'Örnek cümle alınamadı');
      }

      if (i < targets.length - 1) {
        await sleep(RATE_LIMIT.perRequestMs);
        if ((i + 1) % RATE_LIMIT.batchSize === 0) {
          await sleep(RATE_LIMIT.batchPauseMs);
        }
      }
    }

    setExampleProgress(null);
    setIsGeneratingExamples(false);
    setMessage({
      text: `Örnek cümleler${studyLanguage === 'de' ? ` (${germanExampleLevel.toUpperCase()})` : ''} güncellendi.`,
      type: 'success',
    });
  };

  const handleGenerateDefinitions = async () => {
    if (!viewingListId || !viewingList) return;
    if (isGeneratingDefinitions) return;

    const targets = viewingList.words.filter((w) => !(w.englishDefinition || '').trim());
    if (targets.length === 0) {
      setMessage({ text: `Bu listedeki tüm ${definitionPluralLabel} mevcut.`, type: 'success' });
      return;
    }

    setIsGeneratingDefinitions(true);
    setDefinitionError(null);
    setDefinitionProgress({ current: 0, total: targets.length });

    for (let i = 0; i < targets.length; i++) {
      const word = targets[i];
      setDefinitionProgress({ current: i + 1, total: targets.length });
      try {
        const definition = await requestDefinition(word.english);
        updateWord(viewingListId, word.id, {
          english: word.english,
          turkish: word.turkish,
          englishDefinition: definition
        });
      } catch (err: any) {
        setDefinitionError(err?.message || 'Tanım alınamadı');
      }

      if (i < targets.length - 1) {
        await sleep(RATE_LIMIT.perRequestMs);
        if ((i + 1) % RATE_LIMIT.batchSize === 0) {
          await sleep(RATE_LIMIT.batchPauseMs);
        }
      }
    }

    setDefinitionProgress(null);
    setIsGeneratingDefinitions(false);
    setMessage({ text: `${definitionPluralLabel} güncellendi.`, type: 'success' });
  };

  const messageBox = message && (
    <p className={`note ${message.type === 'error' ? 'is-error' : 'is-success'}`} role="status">{message.text}</p>
  );

  if (viewMode === 'add-manual') {
    const filled = manualWords.filter((w) => w.english.trim() && w.turkish.trim()).length;
    return (
      <div className="narrow">
        <button type="button" className="link back" onClick={() => setViewMode('lists')}>← Listeler</button>
        <h1>Elle kelime ekle</h1>
        <div className="form-grid">
          <label className="field">
            <span>Nereye eklensin?</span>
            <select value={manualTargetListId} onChange={(e) => setManualTargetListId(e.target.value)}>
              <option value="new">Yeni liste</option>
              {listsWithoutUnknown.map((l) => (
                <option key={l.id} value={l.id}>{l.title} ({l.words.length})</option>
              ))}
            </select>
          </label>
          {manualTargetListId === 'new' && (
            <label className="field">
              <span>Listenin adı</span>
              <input value={manualListName} onChange={(e) => setManualListName(e.target.value)} />
            </label>
          )}
        </div>
        <div className="manual-rows">
          {manualWords.map((word, index) => (
            <div key={index} className="manual-row">
              <input
                value={word.english}
                onChange={(e) => updateManualWord(index, 'english', e.target.value)}
                placeholder={languageConfig.sourceLabel}
                aria-label={`${index + 1}. kelime, ${languageConfig.sourceLabel}`}
              />
              <input
                value={word.turkish}
                onChange={(e) => updateManualWord(index, 'turkish', e.target.value)}
                placeholder="Türkçe"
                aria-label={`${index + 1}. kelime, Türkçe`}
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => removeManualWordRow(index)}
                disabled={manualWords.length === 1}
                aria-label="Satırı sil"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="link" onClick={addManualWordRow}>Satır ekle</button>
        {messageBox}
        <div className="actions">
          <button type="button" className="btn btn-accent" onClick={handleCreateManualList}>
            {filled > 0 ? `${filled} kelimeyi kaydet` : 'Kaydet'}
          </button>
        </div>
      </div>
    );
  }

  if (viewMode === 'detail' && viewingList) {
    const progress = [
      synonymProgress && `Eş anlamlılar üretiliyor: ${synonymProgress.current}/${synonymProgress.total}`,
      translateProgress && `Türkçeler yenileniyor: ${translateProgress.current}/${translateProgress.total}`,
      exampleProgress && `Örnek cümleler üretiliyor: ${exampleProgress.current}/${exampleProgress.total}`,
      definitionProgress && `Tanımlar üretiliyor: ${definitionProgress.current}/${definitionProgress.total}`,
    ].filter(Boolean);
    const errors = [synonymError, exampleError, definitionError].filter(Boolean);
    return (
      <>
        <button
          type="button"
          className="link back"
          onClick={() => {
            setViewMode('lists');
            setViewingListId(null);
            setSearchQuery('');
            setMessage(null);
          }}
        >
          ← Listeler
        </button>
        <div className="page-head">
          {editingTitle ? (
            <form
              className="title-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTitle.trim()) return;
                updateListTitle(viewingList.id, newTitle.trim());
                setEditingTitle(false);
              }}
            >
              <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} aria-label="Liste adı" autoFocus />
              <button className="btn btn-primary">Kaydet</button>
              <button type="button" className="btn" onClick={() => setEditingTitle(false)}>Vazgeç</button>
            </form>
          ) : (
            <h1>{viewingList.title}</h1>
          )}
          <div className="actions">
            <button type="button" className="btn btn-accent" onClick={() => studyList(viewingList.id)}>Bu listeyi çalış</button>
            <button type="button" className="btn" onClick={() => handleExportList(viewingList)}>Excel indir</button>
          </div>
        </div>
        <StatusBar counts={countStatuses(viewingList.words)} legend />

        <details className="tools">
          <summary>Liste araçları</summary>
          <div className="actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setNewTitle(viewingList.title);
                setEditingTitle(true);
              }}
            >
              Adını değiştir
            </button>
            <button type="button" className="btn btn-sm" onClick={() => handleShareList(viewingList)}>Panoya kopyala</button>
            {AI_ENABLED && (
              <>
                <button type="button" className="btn btn-sm" onClick={handleGenerateSynonyms} disabled={isGeneratingSynonyms}>
                  Eksik eş anlamlıları üret
                </button>
                <button type="button" className="btn btn-sm" onClick={handleGenerateExamples} disabled={isGeneratingExamples}>
                  Eksik örnek cümleleri üret
                </button>
                <button type="button" className="btn btn-sm" onClick={handleGenerateDefinitions} disabled={isGeneratingDefinitions}>
                  Eksik tanımları üret
                </button>
                <button type="button" className="btn btn-sm" onClick={handleTranslateAll} disabled={isTranslatingAll}>
                  Türkçeleri yeniden çevir
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-sm is-danger"
              onClick={() => handleRemoveList(viewingList.id, viewingList.title)}
            >
              Listeyi sil
            </button>
          </div>
          {studyLanguage === 'de' && (
            <label className="field">
              <span>Örnek cümle seviyesi</span>
              <select value={germanExampleLevel} onChange={(e) => setGermanExampleLevel(e.target.value as 'a1-a2' | 'a2-b1')}>
                {GERMAN_EXAMPLE_LEVEL_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
          )}
        </details>

        {progress.map((text) => <p key={String(text)} className="note" role="status">{text}</p>)}
        {errors.map((text) => <p key={String(text)} className="note is-error" role="alert">{text}</p>)}
        {messageBox}

        <form
          className="add-word"
          onSubmit={(e) => {
            e.preventDefault();
            handleAddWordToList();
          }}
        >
          <input
            value={manualWords[0]?.english || ''}
            onChange={(e) => updateManualWord(0, 'english', e.target.value)}
            placeholder="Yeni kelime"
            aria-label="Yeni kelime"
          />
          <input
            value={manualWords[0]?.turkish || ''}
            onChange={(e) => updateManualWord(0, 'turkish', e.target.value)}
            placeholder="Türkçesi"
            aria-label="Yeni kelimenin Türkçesi"
          />
          <button className="btn">Ekle</button>
        </form>

        <div className="section-head">
          <h2>{filteredWords.length} kelime</h2>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Listede ara"
            aria-label="Listede ara"
          />
        </div>

        {filteredWords.length === 0 ? (
          <p className="muted">{searchQuery ? `"${searchQuery}" bu listede yok.` : 'Bu listede henüz kelime yok.'}</p>
        ) : (
          <ul className="entries">
            {filteredWords.map((word) =>
              editingWordId === word.id ? (
                <li key={word.id} className="entry-edit">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveEditWord();
                    }}
                  >
                    <label className="field"><span>{languageConfig.sourceLabel}</span>
                      <input value={editEnglish} onChange={(e) => setEditEnglish(e.target.value)} required autoFocus />
                    </label>
                    <label className="field"><span>Türkçe</span>
                      <input value={editTurkish} onChange={(e) => setEditTurkish(e.target.value)} required />
                    </label>
                    <label className="field is-wide"><span>Eş anlamlılar, virgülle ayır</span>
                      <input value={editSynonyms} onChange={(e) => setEditSynonyms(e.target.value)} />
                    </label>
                    <label className="field"><span>Örnek cümle</span>
                      <textarea rows={2} value={editExampleSentence} onChange={(e) => setEditExampleSentence(e.target.value)} />
                    </label>
                    <label className="field"><span>Örnek cümlenin çevirisi</span>
                      <textarea rows={2} value={editExampleTranslation} onChange={(e) => setEditExampleTranslation(e.target.value)} />
                    </label>
                    <label className="field is-wide"><span>{languageConfig.definitionLabel}</span>
                      <textarea rows={2} value={editEnglishDefinition} onChange={(e) => setEditEnglishDefinition(e.target.value)} />
                    </label>
                    <div className="actions is-wide">
                      <button className="btn btn-primary">Kaydet</button>
                      <button type="button" className="btn" onClick={cancelEdit}>Vazgeç</button>
                    </div>
                  </form>
                </li>
              ) : (
                <li key={word.id}>
                  <details className="entry">
                    <summary>
                      <span className={`status-dot is-${getWordStatus(word)}`} title={STATUS_LABELS[getWordStatus(word)]} />
                      <strong>{word.english}</strong>
                      <span className="entry-turkish">{word.turkish}</span>
                      <span className="entry-synonyms">{word.synonyms?.join(', ')}</span>
                    </summary>
                    <div className="entry-body">
                      {word.synonyms && word.synonyms.length > 0 && (
                        <p className="entry-synonyms-full">Eş anlamlı: {word.synonyms.join(', ')}</p>
                      )}
                      {word.englishDefinition && <p>{word.englishDefinition}</p>}
                      {word.exampleSentence && (
                        <p className="example-text">
                          {word.exampleSentence}
                          {word.exampleTranslation && <span className="muted">{word.exampleTranslation}</span>}
                        </p>
                      )}
                      {word.tags && word.tags.length > 0 && <p className="muted">Etiketler: {word.tags.join(', ')}</p>}
                      <p className="muted">
                        {attempts(word) > 0
                          ? `${word.correctCount} doğru, ${word.incorrectCount} yanlış, ${word.blankCount || 0} boş`
                          : 'Henüz sorulmadı'}
                      </p>
                      <div className="actions">
                        <SpeakButton text={word.english} language={studyLanguage} />
                        <button type="button" className="link" onClick={() => startEditWord(word)}>Düzenle</button>
                        {AI_ENABLED && (
                          <>
                            <button
                              type="button"
                              className="link"
                              onClick={() => handleTranslateWord(word)}
                              disabled={translatingWordId === word.id}
                            >
                              {translatingWordId === word.id ? 'Çevriliyor…' : 'Türkçesini yenile'}
                            </button>
                            <button
                              type="button"
                              className="link"
                              onClick={() => handleGenerateExampleForWord(word)}
                              disabled={generatingExampleId === word.id || isGeneratingExamples}
                            >
                              {generatingExampleId === word.id ? 'Üretiliyor…' : 'Örnek cümle üret'}
                            </button>
                            <button
                              type="button"
                              className="link"
                              onClick={() => handleGenerateDefinitionForWord(word)}
                              disabled={generatingDefinitionId === word.id || isGeneratingDefinitions}
                            >
                              {generatingDefinitionId === word.id ? 'Üretiliyor…' : 'Tanım üret'}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="link is-danger"
                          onClick={() => {
                            if (window.confirm(`"${word.english}" bu listeden silinsin mi?`)) {
                              removeWordFromList(viewingList.id, word.id);
                            }
                          }}
                        >
                          Sil
                        </button>
                      </div>
                    </div>
                  </details>
                </li>
              )
            )}
          </ul>
        )}
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>Listeler</h1>
        <div className="actions">
          <input
            ref={fileInputRef}
            type="file"
            id="file-upload"
            className="sr-only"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            disabled={isLoading}
          />
          <label htmlFor="file-upload" className="btn btn-accent">{isLoading ? 'Yükleniyor…' : 'Dosya yükle'}</label>
          <button type="button" className="btn" onClick={() => setViewMode('add-manual')}>Elle ekle</button>
          {wordLists.length > 0 && (
            <>
              <input
                type="file"
                id="file-update"
                className="sr-only"
                accept=".xlsx,.xls"
                onChange={handleExcelUpdate}
                disabled={isUpdating}
              />
              <label htmlFor="file-update" className="btn">{isUpdating ? 'Güncelleniyor…' : 'Excel’den güncelle'}</label>
            </>
          )}
        </div>
      </div>
      <p className="muted">
        Excel veya CSV yükleyebilirsin. Dosyanın ilk sütunu {languageConfig.sourceLabel}, ikinci sütunu Türkçe olmalı. Liste, dosyanın adını alır.
        {wordLists.length > 0 && ' “Excel’den güncelle” yeni liste açmaz; mevcut kelimelerin eksik örnek, tanım ve etiketlerini doldurur.'}
      </p>
      {messageBox}

      {wordLists.length === 0 ? (
        <p className="empty">Henüz listen yok. Dosya yükleyerek veya elle ekleyerek başlayabilirsin.</p>
      ) : (
        <ul className="rows">
          {wordLists.map((list) => {
            const counts = countStatuses(list.words);
            return (
              <li key={list.id} className="list-row">
                <button
                  type="button"
                  className="list-row-name"
                  onClick={() => {
                    setMessage(null);
                    setViewingListId(list.id);
                    setViewMode('detail');
                  }}
                >
                  <strong>{list.title}</strong>
                  <span>{list.words.length} kelime{counts.unseen > 0 ? `, ${counts.unseen} yeni` : ''}</span>
                </button>
                <StatusBar counts={counts} />
                <button type="button" className="btn btn-sm" onClick={() => studyList(list.id)}>Çalış</button>
              </li>
            );
          })}
        </ul>
      )}

      {wordLists.length > 0 && (
        <>
          <details className="tools">
            <summary>Listelerde tekrar eden kelimeleri bul</summary>
            <div className="actions">
              <button type="button" className="btn btn-sm" onClick={scanDuplicates} disabled={isScanning}>Tekrarları tara</button>
              {duplicateReport.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm is-danger"
                  onClick={() => {
                    if (window.confirm(`${duplicateReport.length} tekrar eden kelime, en büyük liste dışındaki listelerden silinsin mi?`)) {
                      cleanDuplicatesKeepLargest();
                    }
                  }}
                >
                  Tekrarları temizle, en büyük liste kalsın
                </button>
              )}
            </div>
            {duplicateReport.length > 0 && (
              <ul className="word-pairs is-scroll">
                {duplicateReport.map((dup) => (
                  <li key={dup.word}><strong>{dup.word}</strong><span>{dup.occurrences.map((o) => o.listTitle).join(', ')}</span></li>
                ))}
              </ul>
            )}
          </details>

          <details className="tools">
            <summary>Listeleri birleştir</summary>
            <div className="checks">
              {listsWithoutUnknown.map((list) => (
                <label key={list.id}>
                  <input type="checkbox" checked={mergeSelection.includes(list.id)} onChange={() => toggleMergeSelection(list.id)} />
                  {list.title} ({list.words.length})
                </label>
              ))}
            </div>
            <div className="add-word is-merge">
              <input value={mergeName} onChange={(e) => setMergeName(e.target.value)} aria-label="Birleşik listenin adı" />
              <button type="button" className="btn" onClick={handleMergeLists} disabled={mergeSelection.length < 2}>
                {mergeSelection.length < 2 ? 'En az 2 liste seç' : `${mergeSelection.length} listeyi birleştir`}
              </button>
            </div>
          </details>

          {combinedUnknown.length > 0 && (
            <button
              type="button"
              className="link"
              onClick={() => handleExportWords('Yanlış yaptıklarım', combinedUnknown)}
            >
              Yanlış yaptığım {combinedUnknown.length} kelimeyi Excel olarak indir
            </button>
          )}
        </>
      )}
    </>
  );
};

export default WordLists;
