import React, { useEffect, useState, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, NavLink, Navigate } from 'react-router-dom';
import { ChartNoAxesColumn, House, LibraryBig, LogOut, PencilLine } from 'lucide-react';
import { useWordListStore } from './stores/wordListStore';
import { useAuthStore } from './stores/authStore';
import { VISIBLE_STUDY_LANGUAGES } from './utils/languages';
import Login from './pages/Login';
import Wordmark from './components/Wordmark';

const Home = lazy(() => import('./pages/Home'));
const Quiz = lazy(() => import('./pages/Quiz'));
const Results = lazy(() => import('./pages/Results'));
const Analytics = lazy(() => import('./pages/Analytics'));
const WordLists = lazy(() => import('./pages/WordLists'));

const Loading = () => <p className="loading" role="status">Yükleniyor…</p>;

const NAV_ITEMS = [
  { to: '/', label: 'Bugün', icon: House },
  { to: '/quiz', label: 'Çalış', icon: PencilLine },
  { to: '/word-lists', label: 'Listeler', icon: LibraryBig },
  { to: '/analytics', label: 'İstatistik', icon: ChartNoAxesColumn },
];

const Header: React.FC = () => {
  const activeLanguage = useWordListStore((state) => state.activeLanguage);
  const setActiveLanguage = useWordListStore((state) => state.setActiveLanguage);
  const name = useAuthStore((state) => state.name);
  const logout = useAuthStore((state) => state.logout);

  const handleLogout = () => {
    const unsaved = Object.keys(useWordListStore.getState().pendingSaves).length > 0;
    if (unsaved && !window.confirm('Buluta kaydedilmemiş değişikliklerin var. Yine de çıkmak istiyor musun?')) return;
    logout();
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link to="/" aria-label="VocabMaster ana sayfa"><Wordmark /></Link>
        <nav className="nav" aria-label="Ana menü">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="account">
          {VISIBLE_STUDY_LANGUAGES.length > 1 && (
            <select
              aria-label="Çalışma dili"
              value={activeLanguage ?? ''}
              onChange={(e) => setActiveLanguage(e.target.value as 'en' | 'de')}
            >
              {VISIBLE_STUDY_LANGUAGES.map((language) => (
                <option key={language.id} value={language.id}>{language.name}</option>
              ))}
            </select>
          )}
          <span className="account-name">{name}</span>
          <button type="button" onClick={handleLogout} aria-label="Çıkış yap" title="Çıkış yap">
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};

const SYNC_NOTICE_DELAY_MS = 10000;

const SyncNotice: React.FC = () => {
  const hasPending = useWordListStore((state) => Object.keys(state.pendingSaves).length > 0);
  const retryPendingSaves = useWordListStore((state) => state.retryPendingSaves);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    window.addEventListener('online', retryPendingSaves);
    return () => window.removeEventListener('online', retryPendingSaves);
  }, [retryPendingSaves]);

  // Normal kayıt birkaç saniye sürer; yalnızca uzayınca uyar
  useEffect(() => {
    if (!hasPending) {
      setVisible(false);
      return;
    }
    const id = window.setTimeout(() => setVisible(true), SYNC_NOTICE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [hasPending]);

  if (!visible) return null;
  return (
    <div className="sync-notice" role="status">
      <span>Son değişiklikler bu cihazda duruyor, henüz buluta kaydedilemedi.</span>
      <button type="button" className="link" onClick={retryPendingSaves}>Tekrar dene</button>
    </div>
  );
};

const App: React.FC = () => {
  const status = useAuthStore((state) => state.status);
  const activeLanguage = useWordListStore((state) => state.activeLanguage);
  const hydrateFromCloud = useWordListStore((state) => state.hydrateFromCloud);

  useEffect(() => {
    if (status === 'signed-in' && activeLanguage) hydrateFromCloud(activeLanguage);
  }, [status, activeLanguage, hydrateFromCloud]);

  if (status === 'loading') return <Loading />;
  if (status === 'signed-out') return <Login />;

  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Header />
      <SyncNotice />
      <main className="page">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/quiz" element={<Quiz />} />
            <Route path="/results" element={<Results />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/word-lists" element={<WordLists />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </Router>
  );
};

export default App;
