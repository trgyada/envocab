import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { QuizResult } from '../types';
import { createId } from '../utils/id';
import { appStorage } from '../utils/session';

interface UserProgressState {
  quizResults: QuizResult[];
  addQuizResult: (result: Omit<QuizResult, 'id' | 'completedAt'>) => void;
  resetResults: () => void;
}

export const useUserProgressStore = create<UserProgressState>()(
  persist(
    (set) => ({
      quizResults: [],
      addQuizResult: (result) =>
        set((state) => ({
          quizResults: [...state.quizResults, { ...result, id: createId(), completedAt: new Date() }],
        })),
      resetResults: () => set({ quizResults: [] }),
    }),
    { name: 'user-progress-storage', storage: appStorage }
  )
);
