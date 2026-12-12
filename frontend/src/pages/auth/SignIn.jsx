import { useState, useEffect, useRef } from 'react';
import AuthLayout from './AuthLayout';
import AuthField from './AuthField';
import { IconCheck, IconAlert } from './icons';
import { login } from '../../lib/api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const validate = ({ email, password }) => {
  const errors = {};
  if (!email.trim()) errors.email = 'Enter your email address.';
  else if (!EMAIL_RE.test(email.trim())) errors.email = 'That email address doesn\'t look right.';
  if (!password) errors.password = 'Enter your password.';
  return errors;
};

/** Sign in page. Calls POST /api/auth/login. */
const SignIn = ({ onSuccess, onBack, onSwitch }) => {
  const [values, setValues] = useState({ email: '', password: '' });
  const [touched, setTouched] = useState({});
  const [remember, setRemember] = useState(true);
  const [status, setStatus] = useState('idle'); // idle | loading | done
  const [shake, setShake] = useState(0);
  const [serverError, setServerError] = useState('');
  const timers = useRef([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const errors = validate(values);
  const show = (name) => (touched[name] ? errors[name] : undefined);

  const set = (name) => (e) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    setServerError('');
  };
  const blur = (name) => () => setTouched((t) => ({ ...t, [name]: true }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (status !== 'idle') return;

    setTouched({ email: true, password: true });
    if (Object.keys(errors).length > 0) {
      setShake((n) => n + 1);
      return;
    }

    setStatus('loading');
    setServerError('');
    try {
      const user = await login({ email: values.email.trim(), password: values.password, remember });
      setStatus('done');
      // Let the success state show briefly before the dashboard opens.
      timers.current.push(setTimeout(() => onSuccess(user), 600));
    } catch (err) {
      setStatus('idle');
      setServerError(err.message);
      setShake((n) => n + 1);
    }
  };

  return (
    <AuthLayout mode="login" onBack={onBack}>
      <header className="au-head">
        <h1>Sign in</h1>
        <p>Welcome back to your cabinet.</p>
      </header>

      <form
        key={shake}
        className={`au-form ${shake ? 'is-shaking' : ''}`}
        onSubmit={handleSubmit}
        noValidate
      >
        {serverError && (
          <p className="au-alert" role="alert">
            <IconAlert width={16} height={16} />
            {serverError}
          </p>
        )}

        <AuthField
          id="si-email"
          label="Email"
          type="email"
          value={values.email}
          onChange={set('email')}
          onBlur={blur('email')}
          error={show('email')}
          placeholder="you@example.com"
          autoComplete="email"
          autoFocus
        />

        <AuthField
          id="si-password"
          label="Password"
          type="password"
          value={values.password}
          onChange={set('password')}
          onBlur={blur('password')}
          error={show('password')}
          placeholder="Enter your password"
          autoComplete="current-password"
          action={<a href="#" className="au-link au-link--sm">Forgot password?</a>}
        />

        <label className="au-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <span className="au-check-box"><IconCheck width={12} height={12} /></span>
          Keep me signed in on this device
        </label>

        <button
          type="submit"
          className={`au-submit is-${status}`}
          disabled={status !== 'idle'}
        >
          <span className="au-submit-label">
            Sign in
          </span>
          <span className="au-submit-spin" aria-hidden="true" />
          <span className="au-submit-done" aria-hidden="true">
            <IconCheck width={18} height={18} />
            Signed in
          </span>
        </button>

        <p className="au-switch">
          New to Medicine Cabinet?{' '}
          <button type="button" className="au-link" onClick={onSwitch}>Create an account</button>
        </p>
      </form>
    </AuthLayout>
  );
};

export default SignIn;
