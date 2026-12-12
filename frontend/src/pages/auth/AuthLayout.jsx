import { IconPill, IconArrowLeft } from './icons';
import './Auth.css';

/** Shared page shell for the sign in and sign up forms: logo on top, form card below. */
const AuthLayout = ({ mode, onBack, children }) => (
  <div className="au">
    <main className="au-panel">
      <button type="button" className="au-back" onClick={onBack}>
        <IconArrowLeft width={16} height={16} />
        Back to home
      </button>

      <button type="button" className="au-logo" onClick={onBack} aria-label="Medicine Cabinet home">
        <span className="au-logo-icon"><IconPill width={18} height={18} /></span>
        <span>Medicine Cabinet</span>
      </button>

      <div className="au-card">{children}</div>

      {/* Sign up asks for explicit consent with a checkbox, so skip the duplicate line there */}
      {mode !== 'register' && (
        <p className="au-legal">
          By continuing you agree to our <a href="#">Terms</a> and <a href="#">Privacy Policy</a>.
        </p>
      )}
    </main>
  </div>
);

export default AuthLayout;
