import { useState, useEffect, useCallback, useRef } from 'react';
import { AppContext } from './context/AppContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import Dashboard from './pages/Dashboard';
import Medications from './pages/Medications';
import Interactions from './pages/Interactions';
import SideEffects from './pages/SideEffects';
import Timeline from './pages/Timeline';
import Reports from './pages/Reports';
import LandingPage from './pages/LandingPage';
import SignIn from './pages/auth/SignIn';
import SignUp from './pages/auth/SignUp';
import Toast from './components/Toast';
import MedicationForm from './components/MedicationForm';
import { dateKey, doseId, minutesLate, monthStart, HISTORY_MONTHS } from './lib/schedule';
import * as api from './lib/api';
import './App.css';

/** Server dose rows -> { 'YYYY-MM-DD|medId|HH:MM': { status, lateBy } }, the shape the pages use. */
const toDoseLog = (doses) => Object.fromEntries(
  doses.map((d) => [doseId(d.date, d.medicationId, d.time), { status: d.status, lateBy: d.lateBy ?? undefined }])
);

/** The medication fields the API accepts (the form also carries id, timestamps and so on). */
const medicationPayload = (m) => ({
  name: m.name,
  rxcui: m.rxcui || null,
  dosage: m.dosage,
  frequency: m.frequency,
  times: m.times,
  category: m.category,
  color: m.color,
  doctor: m.doctor,
  notes: m.notes,
  stock: typeof m.stock === 'number' ? m.stock : null,
  startDate: m.startDate || null,
  endDate: m.endDate || null,
  active: m.active ?? true,
});

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [authView, setAuthView] = useState('landing'); // 'landing' | 'login' | 'register'
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(api.getToken()));
  // Add / edit medication dialog: null = closed, { med } = open (med undefined when adding)
  const [medForm, setMedForm] = useState(null);
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);

  // The signed-in user's data, loaded from the API after sign in.
  const [dataStatus, setDataStatus] = useState('loading'); // loading | ready | error
  const [loadAttempt, setLoadAttempt] = useState(0); // bump to load again
  const [medications, setMedications] = useState([]);
  const [sideEffects, setSideEffects] = useState([]);
  // Dose log: { 'YYYY-MM-DD|medId|HH:MM': { status: 'taken' | 'skipped', lateBy } }
  const [doseLog, setDoseLog] = useState({});
  const savingMed = useRef(false);

  // Always start a new auth view at the top of the page
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [authView]);

  // Changing page closes the mobile drawer and starts at the top
  const navigate = (page) => {
    setActivePage(page);
    setMobileNavOpen(false);
    window.scrollTo(0, 0);
  };

  const addToast = (message, type = 'success') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3500);
  };

  // A saved session token means the user may still be signed in: check it with the
  // server before showing anything, so the landing page doesn't flash first.
  useEffect(() => {
    if (!checkingSession) return;
    let cancelled = false;
    api.getCurrentUser()
      .then((u) => {
        if (cancelled || !u) return;
        setUser(u);
        setIsLoggedIn(true);
      })
      .catch(() => { /* expired session or server down: show the landing page */ })
      .finally(() => { if (!cancelled) setCheckingSession(false); });
    return () => { cancelled = true; };
  }, [checkingSession]);

  /** Back to the landing page with nothing of the previous user left in memory. */
  const resetToSignedOut = () => {
    setIsLoggedIn(false);
    setUser(null);
    setAuthView('landing');
    setMedications([]);
    setSideEffects([]);
    setDoseLog({});
    setDataStatus('loading');
    setMedForm(null);
  };

  /** The token stopped working (expired, or signed out on another device). */
  const expireSession = () => {
    api.clearToken();
    resetToSignedOut();
    addToast('Your session has ended. Please sign in again.', 'info');
  };

  // Load the user's medications, dose history and side effects once signed in.
  useEffect(() => {
    if (!isLoggedIn) return;
    let cancelled = false;
    const today = new Date();
    Promise.all([
      api.listMedications(),
      api.listSideEffects(),
      api.listDoses(dateKey(monthStart(HISTORY_MONTHS - 1, today)), dateKey(today)),
    ])
      .then(([meds, effects, doses]) => {
        if (cancelled) return;
        setMedications(meds);
        setSideEffects(effects);
        setDoseLog(toDoseLog(doses));
        setDataStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) {
          api.clearToken();
          resetToSignedOut();
        } else {
          setDataStatus('error');
        }
      });
    return () => { cancelled = true; };
  }, [isLoggedIn, loadAttempt]);

  const retryLoad = () => {
    setDataStatus('loading');
    setLoadAttempt((n) => n + 1);
  };

  /** Called by the sign in / sign up pages with the user returned by the API. */
  const signIn = (signedInUser) => {
    setUser(signedInUser);
    setActivePage('dashboard');
    setDataStatus('loading');
    setIsLoggedIn(true);
    setAuthView('landing');
  };

  const signOut = async () => {
    try {
      await api.logout();
    } catch {
      // The token is cleared locally either way.
    }
    resetToSignedOut();
  };

  /**
   * Runs an API call and reports failure as a toast.
   * Returns the result, or undefined when it failed.
   */
  const callApi = async (fn) => {
    try {
      return await fn();
    } catch (err) {
      if (err.status === 401) expireSession();
      else addToast(err.message, 'error');
      return undefined;
    }
  };

  const replaceMedication = (med) =>
    setMedications((list) => list.map((m) => (m.id === med.id ? med : m)));

  /* ───────── Medications ───────── */

  const openMedForm = (med) => setMedForm({ med });
  const closeMedForm = useCallback(() => setMedForm(null), []);

  const saveMedication = async (data) => {
    if (savingMed.current) return;
    savingMed.current = true;
    const editing = medForm?.med;
    const saved = await callApi(() => (editing
      ? api.updateMedication(editing.id, medicationPayload(data))
      : api.createMedication(medicationPayload(data))));
    savingMed.current = false;
    if (!saved) return; // keep the form open so nothing typed is lost

    if (editing) {
      replaceMedication(saved);
      addToast(`${saved.name} updated`);
    } else {
      setMedications((list) => [...list, saved]);
      addToast(`${saved.name} added to your cabinet`);
      navigate('medications');
    }
    setMedForm(null);
  };

  const setMedicationActive = async (med, active) => {
    const saved = await callApi(() => api.updateMedication(med.id, { active }));
    if (saved) replaceMedication(saved);
    return Boolean(saved);
  };

  const removeMedication = async (med) => {
    const ok = await callApi(() => api.deleteMedication(med.id).then(() => true));
    if (!ok) return false;
    setMedications((list) => list.filter((m) => m.id !== med.id));
    // The server also deletes its dose history and side-effect links.
    setDoseLog((log) => Object.fromEntries(Object.entries(log).filter(([k]) => k.split('|')[1] !== String(med.id))));
    setSideEffects((list) => list.map((s) => ({ ...s, linkedMeds: s.linkedMeds.filter((id) => id !== med.id) })));
    return true;
  };

  /* ───────── Doses ───────── */

  /**
   * Marks doses (from dosesForDay) as taken or skipped.
   * Returns how many were saved.
   */
  const logDoses = async (doses, status) => {
    const stamp = new Date();
    const results = await Promise.allSettled(doses.map((d) => api.logDose({
      medicationId: d.med.id,
      date: d.day,
      time: d.time,
      status,
      lateBy: status === 'taken' ? minutesLate(d.time, stamp) : null,
    })));

    const saved = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    setDoseLog((log) => {
      const next = { ...log };
      saved.forEach(({ dose }) => {
        next[doseId(dose.date, dose.medicationId, dose.time)] = { status: dose.status, lateBy: dose.lateBy ?? undefined };
      });
      return next;
    });
    saved.forEach(({ medication }) => replaceMedication(medication));

    const failed = results.find((r) => r.status === 'rejected');
    if (failed) {
      if (failed.reason?.status === 401) expireSession();
      else addToast(failed.reason?.message || 'Some doses could not be saved.', 'error');
    }
    return saved.length;
  };

  const undoDose = async (dose) => {
    const result = await callApi(() => api.undoDose({ medicationId: dose.med.id, date: dose.day, time: dose.time }));
    if (!result) return false;
    setDoseLog((log) => {
      const next = { ...log };
      delete next[dose.id];
      return next;
    });
    replaceMedication(result.medication);
    return true;
  };

  /* ───────── Side effects ───────── */

  const addSideEffect = async (entry) => {
    const saved = await callApi(() => api.createSideEffect(entry));
    if (saved) setSideEffects((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id));
    return Boolean(saved);
  };

  const removeSideEffect = async (id) => {
    const ok = await callApi(() => api.deleteSideEffect(id).then(() => true));
    if (ok) setSideEffects((list) => list.filter((s) => s.id !== id));
    return Boolean(ok);
  };

  const appContextValue = {
    user,
    medications, sideEffects, doseLog,
    setMedicationActive, removeMedication,
    logDoses, undoDose,
    addSideEffect, removeSideEffect,
    activePage, setActivePage: navigate,
    sidebarOpen, setSidebarOpen,
    mobileNavOpen, setMobileNavOpen,
    openMedForm,
    addToast,
  };

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard': return <Dashboard />;
      case 'medications': return <Medications />;
      case 'interactions': return <Interactions />;
      case 'sideeffects': return <SideEffects />;
      case 'timeline': return <Timeline />;
      case 'reports': return <Reports />;
      default: return <Dashboard />;
    }
  };

  if (checkingSession) {
    return <div className="app-loading" role="status" aria-label="Loading" />;
  }

  if (!isLoggedIn) {
    return (
      <AppContext.Provider value={appContextValue}>
        {authView === 'login' && (
          <SignIn
            onSuccess={signIn}
            onBack={() => setAuthView('landing')}
            onSwitch={() => setAuthView('register')}
          />
        )}
        {authView === 'register' && (
          <SignUp
            onSuccess={signIn}
            onBack={() => setAuthView('landing')}
            onSwitch={() => setAuthView('login')}
          />
        )}
        {authView === 'landing' && (
          <LandingPage
            onSignIn={() => setAuthView('login')}
            onSignUp={() => setAuthView('register')}
          />
        )}
        <Toast toasts={toasts} />
      </AppContext.Provider>
    );
  }

  return (
    <AppContext.Provider value={appContextValue}>
      <div className={`app-layout ${sidebarOpen ? 'is-expanded' : 'is-collapsed'}`}>
        <Sidebar />
        {mobileNavOpen && (
          <div className="app-scrim" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
        )}
        <div className="app-main">
          <Navbar onLogout={signOut} />
          <main className="app-content" id="main">
            {dataStatus === 'ready' && <div className="app-page" key={activePage}>{renderPage()}</div>}
            {dataStatus === 'loading' && (
              <div className="app-loading app-loading--inline" role="status" aria-label="Loading your cabinet" />
            )}
            {dataStatus === 'error' && (
              <div className="app-load-error" role="alert">
                <h2>Couldn't load your cabinet</h2>
                <p>The server didn't respond. Check that it is running, then try again.</p>
                <button type="button" onClick={retryLoad}>Try again</button>
              </div>
            )}
          </main>
        </div>
        <BottomNav onLogout={signOut} />
      </div>
      {medForm && (
        <MedicationForm
          key={medForm.med?.id ?? 'new'}
          medication={medForm.med}
          existingCount={medications.length}
          onSave={saveMedication}
          onClose={closeMedForm}
        />
      )}
      <Toast toasts={toasts} />
    </AppContext.Provider>
  );
}

export default App;
