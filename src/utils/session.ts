import { createJSONStorage } from 'zustand/middleware';

const TEST_SESSION_KEY = 'vocab-test-session';

/** Deneme girişi yalnızca yerelde ve önizlemede açıktır; canlı derlemede kapanır (vite.config.ts). */
export const TEST_LOGIN_ENABLED = __TEST_LOGIN__;

/** Deneme oturumu buluta hiç bağlanmaz; bütün verisi bu tarayıcıda, ayrı anahtarlarda durur. */
export const isTestSession = TEST_LOGIN_ENABLED && localStorage.getItem(TEST_SESSION_KEY) === '1';

export const isTestCredential = (user: string, password: string) =>
  TEST_LOGIN_ENABLED && user.trim().toLowerCase() === 'test' && password === 'test';

// Store'lar anahtarlarını açılışta seçer; bu yüzden geçişte sayfa yeniden yüklenir.
export const enterTestSession = () => {
  localStorage.setItem(TEST_SESSION_KEY, '1');
  window.location.assign('/');
};

export const leaveTestSession = () => {
  localStorage.removeItem(TEST_SESSION_KEY);
  window.location.assign('/');
};

const prefix = isTestSession ? 'test:' : '';

export const appStorage = createJSONStorage(() => ({
  getItem: (key) => localStorage.getItem(prefix + key),
  setItem: (key, value) => localStorage.setItem(prefix + key, value),
  removeItem: (key) => localStorage.removeItem(prefix + key),
}));
