import { IconPill, IconArrowLeft } from './icons';
import './Auth.css';

/** Shared page shell for the sign in and sign up forms: slim header, then one centred column. */
const AuthLayout = ({ mode, onBack, children }) => (
  <div className="au">
    <header className="au-top">
      <button type="button" className="au-logo" onClick={onBack} aria-label="Medicine Cabinet home">
        <span className="au-logo-icon"><IconPill width={18} height={18} /></span>
        <span>Medicine Cabinet</span>
      </button>
      <button type="button" className="au-back" onClick={onBack}>
        <IconArrowLeft width={16} height={16} />
        Back to home
      </button>
    </header>

    <main className="au-main">
      <div className="au-col" key={mode}>
        {children}

        {/* Sign up asks for explicit consent with a checkbox, so skip the duplicate line there */}
        {mode !== 'register' && (
          <p className="au-legal">
            By continuing you agree to our <a href="#">Terms</a> and <a href="#">Privacy Policy</a>.
          </p>
        )}
      </div>
    </main>
  </div>
);

export default AuthLayout;
