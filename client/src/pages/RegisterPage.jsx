import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { homePath, useAuth } from '../auth.jsx';
import FormMessage from '../components/FormMessage.jsx';
import { useAction } from '../useApi.js';

// FR-02 / BR-18: öğrenciler kurumsal e-postayla kayıt olur. NFR-01: en az 8 karakter, harf ve rakam.
export default function RegisterPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', password2: '' });
  const action = useAction();
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  if (auth.status === 'authenticated') return <Navigate to={homePath(auth.user)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (form.password !== form.password2) {
      action.run(() => Promise.reject(new Error('Şifreler birbiriyle aynı değil')));
      return;
    }
    const data = await action.run(() => auth.register(form.fullName, form.email, form.password));
    if (data) navigate('/ogrenci', { replace: true });
  };

  return (
    <section className="auth-card card">
      <h1>Öğrenci Kaydı</h1>
      <p className="muted">Danışman hesapları sisteme ön tanımlıdır; danışmanların kayıt olmasına gerek yoktur.</p>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Ad soyad</span>
          <input value={form.fullName} onChange={set('fullName')} required maxLength={150} autoComplete="name" />
        </label>
        <label className="field">
          <span>Kurumsal e-posta</span>
          <input type="email" value={form.email} onChange={set('email')} required placeholder="ad.soyad@std.maltepe.edu.tr" autoComplete="username" />
        </label>
        <div className="field">
          <label htmlFor="kayit-sifre">Şifre</label>
          <input id="kayit-sifre" type="password" value={form.password} onChange={set('password')} required
            autoComplete="new-password" aria-describedby="sifre-kurali" />
          <small id="sifre-kurali" className="muted">En az 8 karakter; en az bir harf ve bir rakam.</small>
        </div>
        <label className="field">
          <span>Şifre (tekrar)</span>
          <input type="password" value={form.password2} onChange={set('password2')} required autoComplete="new-password" />
        </label>
        <FormMessage error={action.error} />
        <button className="button" type="submit" disabled={action.busy}>Kayıt Ol</button>
      </form>
      <p className="muted">Hesabınız var mı? <Link to="/giris">Giriş yapın</Link></p>
    </section>
  );
}
