import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { homePath, useAuth } from '../auth.jsx';
import FormMessage from '../components/FormMessage.jsx';
import { useAction } from '../useApi.js';

// FR-01: kurumsal e-posta ve şifreyle giriş, role göre panele yönlendirme
export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();

  if (auth.status === 'authenticated') return <Navigate to={homePath(auth.user)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const data = await action.run(() => auth.login(email, password));
    if (data) navigate(location.state?.from || homePath(data.user), { replace: true });
  };

  return (
    <section className="auth-card card">
      <h1>Giriş Yap</h1>
      {auth.notice && <p className="alert" role="alert">{auth.notice}</p>}
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Kurumsal e-posta</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="field">
          <span>Şifre</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <FormMessage error={action.error} />
        <button className="button" type="submit" disabled={action.busy}>Giriş Yap</button>
      </form>
      <p className="muted">Öğrenci misiniz ve hesabınız yok mu? <Link to="/kayit">Kayıt olun</Link></p>
    </section>
  );
}
