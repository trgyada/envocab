import React, { useState } from 'react';
import { useAuthStore } from '../stores/authStore';
import { TEST_LOGIN_ENABLED } from '../utils/session';
import Wordmark from '../components/Wordmark';

// Sağdaki form boşken soldaki optik formda "kelime" işaretli durur
const SHEET = [1, 3, 0, 2, 4, 1, 2, 0, 3, 1, 4, 2];

const Login: React.FC = () => {
  const login = useAuthStore((state) => state.login);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(user, password);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="login">
      <section className="login-side">
        <Wordmark />
        <h1>YDS ve YÖKDİL’in kelimeleri, soru soru.</h1>
        <div className="login-sheet" aria-hidden="true">
          {SHEET.map((marked, row) => (
            <div key={row} className="login-sheet-row">
              <span>{row + 1}</span>
              {['A', 'B', 'C', 'D', 'E'].map((letter, index) => (
                <i key={letter} className={index === marked ? 'is-marked' : ''}>{letter}</i>
              ))}
            </div>
          ))}
        </div>
      </section>
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={submit}>
          <h2>Giriş yap</h2>
          <label className="field">
            <span>Kullanıcı adı veya e-posta</span>
            <input
              value={user}
              onChange={(e) => setUser(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </label>
          <label className="field">
            <span>Şifre</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error && <p className="note is-error" role="alert">{error}</p>}
          <button className="btn btn-accent btn-block" type="submit" disabled={busy}>
            {busy ? 'Giriş yapılıyor…' : 'Giriş yap'}
          </button>
          {TEST_LOGIN_ENABLED && (
            <p className="login-hint">
              Deneme hesabı: <b>test</b> / <b>test</b>. Örnek kelimelerle açılır, buluta bağlanmaz.
            </p>
          )}
        </form>
      </section>
    </main>
  );
};

export default Login;
