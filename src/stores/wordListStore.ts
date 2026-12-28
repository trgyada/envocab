import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Word, WordList } from '../types';
import { createId } from '../utils/id';
import { 
  fetchWordListsFromFirestore, 
  saveWordListToFirestore, 
  deleteWordListFromFirestore 
} from '../services/firestoreWordLists';
import { DEFAULT_STUDY_LANGUAGE, StudyLanguage, isVisibleLanguage } from '../utils/languages';
import { appStorage, isTestSession } from '../utils/session';
import { wordKey } from '../services/wordStats';

// ==========================================
// DEBOUNCE UTILITY - Prevents excessive Firestore syncs
// ==========================================
const pendingSyncs = new Map<string, NodeJS.Timeout>();
const SYNC_DEBOUNCE_MS = 2000; // 2 saniye bekle, sonra sync et

// Hydrate sürerken kaydedilen/silinen listeleri eski bulut yanıtından korumak için
const lastSavedAt = new Map<string, number>();
const lastRemovedAt = new Map<string, number>();

const getSyncKey = (language: StudyLanguage, listId: string) => `${language}:${listId}`;

const cancelScheduledSync = (syncKey: string) => {
  const existing = pendingSyncs.get(syncKey);
  if (existing) clearTimeout(existing);
  pendingSyncs.delete(syncKey);
};

/** Listeyi, bulut kaydı onaylanana kadar bu cihazda "kaydedilmedi" olarak tutar */
const markPending = (syncKey: string, list: WordList) => {
  useWordListStore.setState((state) =>
    state.pendingSaves[syncKey] === list
      ? state
      : { pendingSaves: { ...state.pendingSaves, [syncKey]: list } }
  );
};

const clearPending = (syncKey: string, list?: WordList) => {
  useWordListStore.setState((state) => {
    // Kayıt sürerken yeni değişiklik geldiyse onu silme
    if (!state.pendingSaves[syncKey] || (list && state.pendingSaves[syncKey] !== list)) return state;
    const { [syncKey]: _saved, ...rest } = state.pendingSaves;
    return { pendingSaves: rest };
  });
};

const getPendingLists = (pendingSaves: Record<string, WordList>, language: StudyLanguage) =>
  Object.entries(pendingSaves)
    .filter(([key]) => key.startsWith(`${language}:`))
    .map(([, list]) => list);

const debouncedSync = (
  language: StudyLanguage,
  listId: string,
  list: WordList,
  syncFn: (list: WordList, language?: StudyLanguage) => Promise<void>
) => {
  // Önceki pending sync varsa iptal et
  const syncKey = getSyncKey(language, listId);
  cancelScheduledSync(syncKey);
  // Sayfa kaydetmeden önce kapanırsa değişiklik sonraki açılışta gönderilir
  markPending(syncKey, list);
  
  // Yeni debounced sync planla
  const timeout = setTimeout(() => {
    pendingSyncs.delete(syncKey);
    syncFn(list, language);
  }, SYNC_DEBOUNCE_MS);
  
  pendingSyncs.set(syncKey, timeout);
};

const resolveListLanguage = (list: WordList, fallback?: StudyLanguage | null): StudyLanguage =>
  list.language || fallback || DEFAULT_STUDY_LANGUAGE;

interface WordListState {
  activeLanguage: StudyLanguage | null;
  wordLists: WordList[];
  selectedListId: string | null;
  /** Buluta kaydı henüz onaylanmamış listeler ("dil:listeId" -> son hali) */
  pendingSaves: Record<string, WordList>;
  setActiveLanguage: (language: StudyLanguage) => void;
  /** Buluttaki son hal alınamazsa false döner */
  hydrateFromCloud: (language?: StudyLanguage) => Promise<boolean>;
  syncList: (list: WordList, language?: StudyLanguage) => Promise<void>;
  retryPendingSaves: () => void;
  
  // Actions
  addWordList: (title: string, words: Omit<Word, 'id' | 'mastery' | 'correctCount' | 'incorrectCount'>[]) => void;
  removeWordList: (id: string) => void;
  selectWordList: (id: string | null) => void;
  getSelectedList: () => WordList | null;
  /** Cevabı, kelimenin bulunduğu bütün listelere işler; isBlank "Bilmiyorum" demektir */
  recordAnswer: (word: Word, isCorrect: boolean, isBlank?: boolean) => void;
  addWordToList: (listId: string, english: string, turkish: string) => void;
  removeWordFromList: (listId: string, wordId: string) => void;
  updateWord: (
    listId: string,
    wordId: string,
    payload: {
      english: string;
      turkish: string;
      synonyms?: string[];
      exampleSentence?: string;
      exampleTranslation?: string;
      exampleLang?: StudyLanguage | 'tr';
      exampleModel?: string;
      exampleUpdatedAt?: Date;
      englishDefinition?: string;
    }
  ) => void;
  updateWordsSynonyms: (listId: string, updates: { wordId: string; synonyms: string[] }[]) => void;
  /** Verilen listeleri yenileriyle değiştirir ve hemen buluta kaydeder; kaydedilemeyen liste sayısını döndürür */
  replaceLists: (lists: WordList[]) => Promise<number>;
  updateListTitle: (listId: string, newTitle: string) => void;
  updateWordExample: (
    wordId: string,
    payload: { sentence?: string; translation?: string; lang?: StudyLanguage | 'tr'; model?: string; updatedAt?: Date }
  ) => void;
  addUnknownWord: (params: { english: string; turkish: string; source?: string }) => void;
}

export const useWordListStore = create<WordListState>()(
  persist(
    (set, get) => ({
      activeLanguage: DEFAULT_STUDY_LANGUAGE,
      wordLists: [],
      selectedListId: null,
      pendingSaves: {},
      setActiveLanguage: (language) => {
        set((state) => ({
          activeLanguage: language,
          selectedListId: null,
          wordLists: getPendingLists(state.pendingSaves, language),
        }));
      },
      hydrateFromCloud: async (language) => {
        const targetLanguage = language || get().activeLanguage || DEFAULT_STUDY_LANGUAGE;
        if (isTestSession) {
          if (get().wordLists.length === 0) {
            const { createSampleLists } = await import('../data/sampleLists');
            set({ wordLists: createSampleLists() });
          }
          return true;
        }
        const startedAt = Date.now();
        let reached = true;
        try {
          const cloudLists = await fetchWordListsFromFirestore(targetLanguage);
          if (get().activeLanguage === targetLanguage) {
            set((state) => {
              const changedSinceStart = (times: Map<string, number>, id: string) =>
                (times.get(getSyncKey(targetLanguage, id)) ?? 0) >= startedAt;
              const merged = new Map(
                cloudLists
                  .filter((list) => !changedSinceStart(lastRemovedAt, list.id))
                  .map((list) => [list.id, list])
              );
              // Yanıt beklenirken kaydedilen ve hâlâ kaydedilmemiş listelerde yerel hal geçerli
              state.wordLists
                .filter((list) => changedSinceStart(lastSavedAt, list.id))
                .forEach((list) => merged.set(list.id, list));
              getPendingLists(state.pendingSaves, targetLanguage).forEach((list) => merged.set(list.id, list));
              return { wordLists: Array.from(merged.values()) };
            });
          }
        } catch (err) {
          // Buluta ulaşılamadı: yerel listelere dokunma
          console.error('Cloud hydrate failed', err);
          reached = false;
        }
        get().retryPendingSaves();
        return reached;
      },
      syncList: async (list: WordList, language) => {
        const targetLanguage = language || list.language || get().activeLanguage || DEFAULT_STUDY_LANGUAGE;
        const syncKey = getSyncKey(targetLanguage, list.id);
        cancelScheduledSync(syncKey);
        markPending(syncKey, list);
        try {
          await saveWordListToFirestore({ ...list, language: targetLanguage }, targetLanguage);
          lastSavedAt.set(syncKey, Date.now());
          clearPending(syncKey, list);
        } catch (err) {
          // Liste pendingSaves içinde kalır ve yeniden denenir
          console.error('Sync list failed', err);
        }
      },
      retryPendingSaves: () => {
        Object.entries(get().pendingSaves).forEach(([syncKey, list]) => {
          get().syncList(list, syncKey.split(':')[0] as StudyLanguage);
        });
      },

      addWordList: (title, rawWords) => {
        const language = get().activeLanguage || DEFAULT_STUDY_LANGUAGE;
        const seen = new Set<string>();
        const words: Word[] = [];

        rawWords.forEach((w) => {
          const key = w.english.trim().toLowerCase();
          if (seen.has(key)) return;
          seen.add(key);
          words.push({
            id: createId(),
            english: w.english.trim(),
            turkish: w.turkish.trim(),
            partOfSpeech: w.partOfSpeech,
            mastery: 0,
            correctCount: 0,
            incorrectCount: 0,
            // Excel'den gelen ek alanlar (varsa)
            exampleSentence: (w as any).exampleSentence || undefined,
            exampleTranslation: (w as any).exampleTranslation || undefined,
            exampleLang: (w as any).exampleSentence ? language : undefined,
            englishDefinition: (w as any).englishDefinition || undefined,
            synonyms: (w as any).synonyms || undefined,
          });
        });

        const newList: WordList = {
          id: createId(),
          title,
          language,
          words,
          createdAt: new Date(),
          updatedAt: new Date(),
        };

        set((state) => ({
          wordLists: [...state.wordLists, newList],
        }));

        // Sync to Firestore
        get().syncList(newList);
      },

      removeWordList: (id) => {
        const language = get().activeLanguage || DEFAULT_STUDY_LANGUAGE;
        const syncKey = getSyncKey(language, id);
        // Bekleyen kayıt silinen listeyi bulutta geri getirmesin
        cancelScheduledSync(syncKey);
        clearPending(syncKey);
        lastRemovedAt.set(syncKey, Date.now());
        set((state) => ({
          wordLists: state.wordLists.filter((list) => list.id !== id),
          selectedListId: state.selectedListId === id ? null : state.selectedListId,
        }));

        deleteWordListFromFirestore(id, language).catch((err) => console.error('Delete list failed', err));
      },

      selectWordList: (id) => {
        set({ selectedListId: id });
      },

      getSelectedList: () => {
        const { wordLists, selectedListId } = get();
        return wordLists.find((list) => list.id === selectedListId) || null;
      },

      recordAnswer: (answered, isCorrect, isBlank = false) => {
        const key = wordKey(answered);
        const updatedLists: WordList[] = [];
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            if (!list.words.some((word) => wordKey(word) === key)) return list;
            const nextList = {
              ...list,
              updatedAt: new Date(),
              words: list.words.map((word) => {
                if (wordKey(word) !== key) return word;
                if (isBlank) return { ...word, blankCount: (word.blankCount || 0) + 1, lastPracticed: new Date() };
                const correctCount = word.correctCount + (isCorrect ? 1 : 0);
                const incorrectCount = word.incorrectCount + (isCorrect ? 0 : 1);
                return {
                  ...word,
                  correctCount,
                  incorrectCount,
                  mastery: Math.round((correctCount / (correctCount + incorrectCount)) * 100),
                  lastPracticed: new Date(),
                };
              }),
            };
            updatedLists.push(nextList);
            return nextList;
          }),
        }));
        updatedLists.forEach((list) =>
          debouncedSync(resolveListLanguage(list, get().activeLanguage), list.id, list, get().syncList)
        );
      },

      updateWordsSynonyms: (listId, updates) => {
        if (!updates.length) return;
        let updatedList: WordList | null = null;
        const updateMap = new Map(updates.map((u) => [u.wordId, u.synonyms]));
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            if (list.id !== listId) return list;
            const nextList = {
              ...list,
              updatedAt: new Date(),
              words: list.words.map((word) => {
                const nextSynonyms = updateMap.get(word.id);
                if (!nextSynonyms) return word;
                return { ...word, synonyms: nextSynonyms };
              }),
            };
            updatedList = nextList;
            return nextList;
          }),
        }));

        // Debounced sync for synonyms update
        if (updatedList) {
          debouncedSync(resolveListLanguage(updatedList, get().activeLanguage), listId, updatedList, get().syncList);
        }
      },

      addWordToList: (listId, english, turkish) => {
        let updatedList: WordList | null = null;
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            if (list.id !== listId) return list;

            const key = english.trim().toLowerCase();
            const exists = list.words.some((w) => w.english.trim().toLowerCase() === key);
            if (exists) {
              updatedList = list;
              return list;
            }
            
            const newWord: Word = {
              id: createId(),
              english: english.trim(),
              turkish: turkish.trim(),
              mastery: 0,
              correctCount: 0,
              incorrectCount: 0,
            };
            
            const nextList = {
              ...list,
              updatedAt: new Date(),
              words: [...list.words, newWord],
            };
            updatedList = nextList;
            return nextList;
          }),
        }));

        // Debounced sync for word addition
        if (updatedList) {
          debouncedSync(resolveListLanguage(updatedList, get().activeLanguage), listId, updatedList, get().syncList);
        }
      },

      removeWordFromList: (listId, wordId) => {
        let updatedList: WordList | null = null;
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            if (list.id !== listId) return list;
            
            const nextList = {
              ...list,
              updatedAt: new Date(),
              words: list.words.filter((word) => word.id !== wordId),
            };
            updatedList = nextList;
            return nextList;
          }),
        }));

        // Debounced sync for word removal
        if (updatedList) {
          debouncedSync(resolveListLanguage(updatedList, get().activeLanguage), listId, updatedList, get().syncList);
        }
      },

      updateWord: (listId, wordId, payload) => {
        let updatedList: WordList | null = null;
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            if (list.id !== listId) return list;
            
            const nextList = {
              ...list,
              updatedAt: new Date(),
              words: list.words.map((word) => {
                if (word.id !== wordId) return word;
                const nextWord: Word = {
                  ...word,
                  english: payload.english,
                  turkish: payload.turkish,
                };
                if ('synonyms' in payload) nextWord.synonyms = payload.synonyms;
                if ('exampleSentence' in payload) {
                  const value = payload.exampleSentence?.trim();
                  nextWord.exampleSentence = value || undefined;
                }
                if ('exampleTranslation' in payload) {
                  const value = payload.exampleTranslation?.trim();
                  nextWord.exampleTranslation = value || undefined;
                }
                if ('exampleLang' in payload) {
                  nextWord.exampleLang = payload.exampleLang;
                }
                if ('exampleModel' in payload) {
                  nextWord.exampleModel = payload.exampleModel;
                }
                if ('exampleUpdatedAt' in payload) {
                  nextWord.exampleUpdatedAt = payload.exampleUpdatedAt || new Date();
                }
                if ('englishDefinition' in payload) {
                  const value = payload.englishDefinition?.trim();
                  nextWord.englishDefinition = value || undefined;
                }
                return nextWord;
              }),
            };
            updatedList = nextList;
            return nextList;
          }),
        }));

        // Debounced sync for word update
        if (updatedList) {
          debouncedSync(resolveListLanguage(updatedList, get().activeLanguage), listId, updatedList, get().syncList);
        }
      },

      replaceLists: async (lists) => {
        const language = get().activeLanguage || DEFAULT_STUDY_LANGUAGE;
        const byId = new Map(lists.map((list) => [list.id, list]));
        set((state) => ({ wordLists: state.wordLists.map((list) => byId.get(list.id) || list) }));
        await Promise.all(lists.map((list) => get().syncList(list, language)));
        return lists.filter((list) => get().pendingSaves[getSyncKey(language, list.id)]).length;
      },

      updateListTitle: (listId, newTitle) => {
        let updatedList: WordList | null = null;
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            if (list.id !== listId) return list;
            const nextList = { ...list, title: newTitle, updatedAt: new Date() };
            updatedList = nextList;
            return nextList;
          }),
        }));

        // Debounced sync for title update
        if (updatedList) {
          debouncedSync(resolveListLanguage(updatedList, get().activeLanguage), listId, updatedList, get().syncList);
        }
      },

      updateWordExample: (wordId, payload) => {
        const updatedLists: WordList[] = [];
        set((state) => ({
          wordLists: state.wordLists.map((list) => {
            const hasWord = list.words.some((w) => w.id === wordId);
            if (!hasWord) return list;
            const nextList = {
              ...list,
              updatedAt: new Date(),
              words: list.words.map((w) =>
                w.id === wordId
                  ? {
                      ...w,
                      exampleSentence: payload.sentence ?? w.exampleSentence,
                      exampleTranslation: payload.translation ?? w.exampleTranslation,
                      exampleLang: payload.lang ?? w.exampleLang,
                      exampleModel: payload.model ?? w.exampleModel,
                      exampleUpdatedAt: payload.updatedAt ?? new Date(),
                    }
                  : w
              ),
            };
            updatedLists.push(nextList);
            return nextList;
          }),
        }));

        updatedLists.forEach((list) =>
          debouncedSync(resolveListLanguage(list, get().activeLanguage), list.id, list, get().syncList)
        );
      },

      addUnknownWord: ({ english, turkish, source }) => {
        if (!english.trim() || !turkish.trim()) return;
        const language = get().activeLanguage || DEFAULT_STUDY_LANGUAGE;
        const previousUnknown = get().wordLists.find((l) => l.id === 'unknown');
        set((state) => {
          const existingUnknown = state.wordLists.find((l) => l.id === 'unknown');
          const normalized = english.trim().toLowerCase();

          const hasDuplicate = existingUnknown?.words.some((w) => w.english.toLowerCase() === normalized);
          if (hasDuplicate) return state;

          const newWord: Word = {
            id: createId(),
            english: english.trim(),
            turkish: turkish.trim(),
            mastery: 0,
            correctCount: 0,
            incorrectCount: 0,
            tags: source ? [source] : undefined,
          };

          if (existingUnknown) {
            const updated: WordList = {
              ...existingUnknown,
              language,
              updatedAt: new Date(),
              words: [...existingUnknown.words, newWord],
            };
            const lists = state.wordLists.map((l) => (l.id === 'unknown' ? updated : l));
            return { ...state, wordLists: lists };
          }

          const newList: WordList = {
            id: 'unknown',
            title: 'Bilinmeyenler',
            description: 'Ornek cumlelerden eklenen bilinmeyen kelimeler',
            language,
            createdAt: new Date(),
            updatedAt: new Date(),
            words: [newWord],
          };
          return { ...state, wordLists: [...state.wordLists, newList] };
        });
        const nextUnknown = get().wordLists.find((l) => l.id === 'unknown');
        if (nextUnknown && nextUnknown !== previousUnknown) get().syncList(nextUnknown, language);
      },
    }),
    {
      name: 'word-lists-storage',
      storage: appStorage,
      // Gizlenen bir dilde kalmış oturumları görünür dile al; o dilin listeleri bulutta durur
      merge: (persisted, current) => {
        const saved = (persisted || {}) as Partial<WordListState>;
        const merged = { ...current, ...saved };
        return isVisibleLanguage(merged.activeLanguage)
          ? merged
          : { ...merged, activeLanguage: DEFAULT_STUDY_LANGUAGE, wordLists: [], selectedListId: null };
      },
    }
  )
);
