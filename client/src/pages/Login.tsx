import { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { ArrowRight, ArrowLeft, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useApp } from '../stores/app';
import { Brand, FoodImage } from '../components/ui';
export function Login() {
  const { login } = useApp();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  return (
    <div className="login-page">
      <section className="login-art">
        <Brand light />
        <div>
          <span className="eyebrow">DINEFLOW / STAFF WORKSPACE</span>
          <h1>
            Behind
            <br />
            <em>the counter.</em>
          </h1>
          <p>Orders, kitchen, and daily service. All in one place.</p>
        </div>
        <FoodImage
          src="/assets/products/classic-cheeseburger.webp"
          alt="Classic Cheeseburger"
          sizes="(max-width: 760px) 0px, 44vw"
        />
      </section>
      <section className="login-form-panel">
        <Link className="back-link" to="/">
          <ArrowLeft size={16} />
          Back to kiosk
        </Link>
        <div className="login-form">
          <span className="eyebrow">TEAM ACCESS</span>
          <h1>Staff sign in.</h1>
          <p>Sign in to your DineFlow workspace.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              setBusy(true);
              const form = new FormData(e.currentTarget);
              try {
                const user = await login(String(form.get('email')), String(form.get('password')));
                const target = location.state?.from;
                const allowed =
                  typeof target === 'string' &&
                  target.startsWith('/') &&
                  !target.startsWith('//') &&
                  !target.startsWith('/login');
                navigate(
                  allowed
                    ? target
                    : user.roleId === 'KITCHEN'
                      ? '/kitchen'
                      : user.roleId === 'CASHIER'
                        ? '/cashier'
                        : '/admin',
                  { replace: true },
                );
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field-label">
              Email address
              <input
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@dineflow.local"
                required
              />
            </label>
            <label className="field-label">
              Password
              <div className="password-input">
                <input
                  name="password"
                  type={visible ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={visible ? 'Hide password' : 'Show password'}
                  onClick={() => setVisible(!visible)}
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="secure-note">
            <ShieldCheck size={15} />
            Secure access for your restaurant team.
          </p>
          {import.meta.env.DEV && (
            <small className="muted">
              Development account credentials are documented in the README.
            </small>
          )}
        </div>
      </section>
    </div>
  );
}
