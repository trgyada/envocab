import { create } from 'zustand';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth } from '../services/firebase';
import { enterTestSession, isTestCredential, isTestSession, leaveTestSession } from '../utils/session';

interface AuthState {
  status: 'loading' | 'signed-out' | 'signed-in';
  name: string;
  login: (user: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const errorMessage = (code?: string) => {
  switch (code) {
    case 'auth/invalid-email':
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'E-posta veya şifre yanlış.';
    case 'auth/too-many-requests':
      return 'Çok fazla deneme yapıldı. Birkaç dakika sonra tekrar dene.';
    case 'auth/network-request-failed':
      return 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.';
    default:
      return 'Giriş yapılamadı. Biraz sonra tekrar dene.';
  }
};

export const useAuthStore = create<AuthState>()(() => ({
  status: isTestSession ? 'signed-in' : 'loading',
  name: isTestSession ? 'test' : '',
  login: async (user, password) => {
    if (isTestCredential(user, password)) {
      enterTestSession();
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, user.trim(), password);
    } catch (err) {
      throw new Error(errorMessage((err as { code?: string })?.code));
    }
  },
  logout: async () => {
    if (isTestSession) leaveTestSession();
    else await signOut(auth);
  },
}));

if (!isTestSession) {
  onAuthStateChanged(auth, (user) =>
    useAuthStore.setState({
      status: user ? 'signed-in' : 'signed-out',
      name: user?.email?.split('@')[0] ?? '',
    })
  );
}
