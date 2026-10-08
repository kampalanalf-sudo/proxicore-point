import { useState, type FormEvent } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { login, registerUser, type User } from '../lib/auth';

export function LoginScreen({ onLogin }: { onLogin: (user: User) => void }) {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      if (mode === 'register') registerUser(username, password, displayName);
      onLogin(login(username, password));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  }

  return (
    <div className="login-shell">
      <div className="login-panel">
        <div className="login-brand">
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true"><circle cx="18" cy="18" r="14" stroke="#79e3c8" strokeWidth="1.7" strokeDasharray="69 19" transform="rotate(-82 18 18)" /><circle cx="18" cy="18" r="9" stroke="#79e3c8" strokeWidth="1.7" strokeDasharray="40 17" transform="rotate(-92 18 18)" /><circle cx="18" cy="18" r="3.2" fill="#79e3c8" /><path d="M20.5 15.5L30.5 5.5" stroke="#79e3c8" strokeWidth="1.7" strokeLinecap="round" /><circle cx="30.7" cy="5.3" r="2" fill="#79e3c8" /></svg>
          <div><strong>proxicore&nbsp;POINT</strong><span>PERSON OF INTEREST TRACKING TOOL</span></div>
        </div>
        <h1>{mode === 'signin' ? 'Sign in to your workspace' : 'Create a field account'}</h1>
        <p className="login-copy">Analysts keep their own scan sessions. Admins can review every published workspace on this device.</p>
        <form onSubmit={submit} className="login-form">
          {mode === 'register' && <label>Display name<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="name" /></label>}
          <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} required /></label>
          {error && <div className="inline-error" role="alert">{error}</div>}
          <button className="button button-primary" type="submit">{mode === 'signin' ? 'Enter workspace' : 'Create account'}<ArrowRight size={16} /></button>
        </form>
        <button className="text-button login-switch" onClick={() => { setMode(mode === 'signin' ? 'register' : 'signin'); setError(''); }}>{mode === 'signin' ? 'Need an account? Register' : 'Already registered? Sign in'}</button>
        <p className="login-footnote"><ShieldCheck size={13} />Client-side access control for this browser only. It is not a networked identity provider.</p>
      </div>
    </div>
  );
}
