import { useState, useEffect, useRef } from 'react';
import AuthLayout from './AuthLayout';
import AuthField from './AuthField';
import {
  IconUser, IconMail, IconLock, IconArrow, IconCheck,
  IconHeart, IconUsers, IconStethoscope, IconAlert,
} from './icons';
import { register } from '../../lib/api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ROLES = [
  { id: 'patient', label: 'Patient', Icon: IconHeart },
  { id: 'caregiver', label: 'Caregiver', Icon: IconUsers },
  { id: 'clinician', label: 'Clinician', Icon: IconStethoscope },
];

const STRENGTH_LABELS = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];

/** 0 (too short) to 4 (strong) */
const scorePassword = (pw) => {
  if (pw.length < 8) return 0;
  let s = 1;
  if (pw.length >= 12) s += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s += 1;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s += 1;
  return Math.min(s, 4);
};

const validate = (v) => {
  const e = {};
  if (v.name.trim().length < 2) e.name = 'Enter your full name.';
  if (!v.email.trim()) e.email = 'Enter your email address.';
  else if (!EMAIL_RE.test(v.email.trim())) e.email = 'That email address doesn\'t look right.';
  if (v.password.length < 8) e.password = 'Use at least 8 characters.';
  if (!v.terms) e.terms = 'Please accept the terms to continue.';
  return e;
};

/* Common email domain typos, e.g. "gmial.com" -> "gmail.com" */
const DOMAIN_FIXES = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gnail.com': 'gmail.com',
  'yahooo.com': 'yahoo.com', 'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outlook.con': 'outlook.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com',
};
const suggestEmail = (email) => {
  const [user, domain] = email.trim().toLowerCase().split('@');
  if (!user || !domain) return null;
  const fix = DOMAIN_FIXES[domain];
  return fix ? `${user}@${fix}` : null;
};

/** Get started (sign up) page. Calls POST /api/auth/register. */
const SignUp = ({ onSuccess, onBack, onSwitch }) => {
  const [values, setValues] = useState({
    name: '', email: '', password: '', role: 'patient', terms: false,
  });
  const [touched, setTouched] = useState({});
  const [status, setStatus] = useState('idle'); // idle | loading | done
  const [shake, setShake] = useState(0);
  const [serverError, setServerError] = useState('');
  // Per-field messages from the server, e.g. "This email is already registered."
  const [serverFields, setServerFields] = useState({});
  const timers = useRef([]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const errors = validate(values);
  const show = (name) => (touched[name] ? errors[name] : undefined) || serverFields[name];
  const score = scorePassword(values.password);
  const emailFix = touched.email && !errors.email ? suggestEmail(values.email) : null;
  const meterLabel = !values.password
    ? 'At least 8 characters. Longer, with numbers and symbols, is stronger.'
    : score === 0
      ? `Too short, ${8 - values.password.length} more character${8 - values.password.length === 1 ? '' : 's'}`
      : STRENGTH_LABELS[score];

  const set = (name) => (e) => {
    setValues((v) => ({ ...v, [name]: e.target.value }));
    setServerError('');
    setServerFields((f) => {
      if (!(name in f)) return f;
      const rest = { ...f };
      delete rest[name];
      return rest;
    });
  };
  const blur = (name) => () => setTouched((t) => ({ ...t, [name]: true }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (status !== 'idle') return;

    setTouched({ name: true, email: true, password: true, terms: true });
    if (Object.keys(errors).length > 0) {
      setShake((n) => n + 1);
      return;
    }

    setStatus('loading');
    setServerError('');
    setServerFields({});
    try {
      const user = await register({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
        role: values.role,
      });
      setStatus('done');
      timers.current.push(setTimeout(() => onSuccess(user), 700));
    } catch (err) {
      setStatus('idle');
      setServerFields(err.fields || {});
      // When the problem is tied to a field, the message shows there instead.
      if (!Object.keys(err.fields || {}).length) setServerError(err.message);
      setShake((n) => n + 1);
    }
  };

  return (
    <AuthLayout mode="register" onBack={onBack}>
      <header className="au-head">
        <h1>Create your account</h1>
        <p>Free to start. Takes about two minutes.</p>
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

        <fieldset className="au-roles" style={{ '--d': '40ms' }}>
          <legend>I'm using Medicine Cabinet as a</legend>
          <div className="au-role-grid">
            {ROLES.map(({ id, label, Icon }) => (
              <label key={id} className={`au-role ${values.role === id ? 'is-on' : ''}`}>
                <input
                  type="radio"
                  name="role"
                  value={id}
                  checked={values.role === id}
                  onChange={set('role')}
                />
                <Icon width={20} height={20} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <AuthField
          id="su-name"
          label="Full name"
          Icon={IconUser}
          value={values.name}
          onChange={set('name')}
          onBlur={blur('name')}
          error={show('name')}
          placeholder="Jane Doe"
          autoComplete="name"
          autoFocus
          style={{ '--d': '100ms' }}
        />

        <AuthField
          id="su-email"
          label="Email"
          Icon={IconMail}
          type="email"
          value={values.email}
          onChange={set('email')}
          onBlur={blur('email')}
          error={show('email')}
          placeholder="you@example.com"
          autoComplete="email"
          hint={emailFix ? (
            <>
              Did you mean{' '}
              <button
                type="button"
                className="au-link"
                onClick={() => setValues((v) => ({ ...v, email: emailFix }))}
              >
                {emailFix}
              </button>
              ?
            </>
          ) : undefined}
          style={{ '--d': '160ms' }}
        />

        <div style={{ '--d': '220ms' }} className="au-pw-wrap">
          <AuthField
            id="su-password"
            label="Password"
            Icon={IconLock}
            type="password"
            value={values.password}
            onChange={set('password')}
            onBlur={blur('password')}
            error={show('password')}
            placeholder="At least 8 characters"
            autoComplete="new-password"
          />
          <div className={`au-meter s-${values.password ? score : 'none'}`} aria-live="polite">
            <span className="au-meter-bars" aria-hidden="true"><i /><i /><i /><i /></span>
            <span className="au-meter-label">{meterLabel}</span>
          </div>
        </div>

        <div style={{ '--d': '280ms' }}>
          <label className="au-check">
            <input
              type="checkbox"
              checked={values.terms}
              onChange={(e) => {
                setValues((v) => ({ ...v, terms: e.target.checked }));
                setTouched((t) => ({ ...t, terms: true }));
              }}
            />
            <span className="au-check-box"><IconCheck width={12} height={12} /></span>
            <span>I agree to the <a href="#">Terms</a> and <a href="#">Privacy Policy</a></span>
          </label>
          {show('terms') && <p className="au-error au-error--block" role="alert">{show('terms')}</p>}
        </div>

        <button
          type="submit"
          className={`au-submit is-${status}`}
          disabled={status !== 'idle'}
          style={{ '--d': '400ms' }}
        >
          <span className="au-submit-label">
            Create account
            <IconArrow width={18} height={18} />
          </span>
          <span className="au-submit-spin" aria-hidden="true" />
          <span className="au-submit-done" aria-hidden="true">
            <IconCheck width={18} height={18} />
            Account created
          </span>
        </button>

        <p className="au-switch" style={{ '--d': '460ms' }}>
          Already have an account?{' '}
          <button type="button" className="au-link" onClick={onSwitch}>Sign in</button>
        </p>
      </form>
    </AuthLayout>
  );
};

export default SignUp;
