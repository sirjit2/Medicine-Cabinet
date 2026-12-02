import { useState, useEffect, useCallback } from 'react';
import { AppContext } from './context/AppContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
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
import { seedDoseLog, dateKey, daysAgo } from './lib/schedule';
import { getToken, getCurrentUser, logout } from './lib/api';
import './App.css';

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [authView, setAuthView] = useState('landing'); // 'landing' | 'login' | 'register'
  const [activePage, setActivePage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(getToken()));
  // Add / edit medication dialog: null = closed, { med } = open (med undefined when adding)
  const [medForm, setMedForm] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [medications, setMedications] = useState([
    {
      id: 1,
      name: 'Metformin',
      dosage: '500mg',
      frequency: 'Twice daily',
      startDate: '2024-01-15',
      endDate: '',
      doctor: 'Dr. Sarah Chen',
      category: 'Diabetes',
      color: '#0f7b6c',
      notes: 'Take with meals to reduce stomach upset',
      times: ['08:00', '20:00'],
      stock: 46,
      active: true,
    },
    {
      id: 2,
      name: 'Lisinopril',
      dosage: '10mg',
      frequency: 'Once daily',
      startDate: '2023-11-01',
      endDate: '',
      doctor: 'Dr. James Wilson',
      category: 'Blood Pressure',
      color: '#2563eb',
      notes: 'Take in the morning',
      times: ['09:00'],
      stock: 5,
      active: true,
    },
    {
      id: 3,
      name: 'Vitamin D3',
      dosage: '1000 IU',
      frequency: 'Once daily',
      startDate: '2024-03-01',
      endDate: '',
      doctor: 'Self',
      category: 'Supplement',
      color: '#d97706',
      notes: '',
      times: ['09:00'],
      stock: 84,
      active: true,
    },
    {
      id: 4,
      name: 'Atorvastatin',
      dosage: '20mg',
      frequency: 'Once nightly',
      startDate: '2023-09-10',
      endDate: '',
      doctor: 'Dr. Sarah Chen',
      category: 'Cholesterol',
      color: '#7c3aed',
      notes: 'Take at bedtime for best results',
      times: ['21:00'],
      stock: 18,
      active: true,
    },
  ]);

  const [sideEffects, setSideEffects] = useState([
    { id: 1, date: dateKey(daysAgo(9)), symptom: 'Nausea', severity: 3, linkedMeds: [1], notes: 'Happened after morning dose' },
    { id: 2, date: dateKey(daysAgo(6)), symptom: 'Dizziness', severity: 2, linkedMeds: [2], notes: 'Mild, resolved after an hour' },
    { id: 3, date: dateKey(daysAgo(3)), symptom: 'Fatigue', severity: 4, linkedMeds: [1, 4], notes: 'Very tired mid-afternoon' },
    { id: 4, date: dateKey(daysAgo(1)), symptom: 'Headache', severity: 2, linkedMeds: [2], notes: '' },
  ]);

  // Dose log: { 'YYYY-MM-DD|medId|HH:MM': { status: 'taken' | 'skipped', lateBy } }
  // Seeded with a week of example history until there is a backend.
  const [doseLog, setDoseLog] = useState(() => seedDoseLog(medications));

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
    const id = Date.now();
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
    getCurrentUser()
      .then((u) => {
        if (cancelled || !u) return;
        setUser(u);
        setIsLoggedIn(true);
      })
      .catch(() => { /* expired session or server down: show the landing page */ })
      .finally(() => { if (!cancelled) setCheckingSession(false); });
    return () => { cancelled = true; };
  }, [checkingSession]);

  /** Called by the sign in / sign up pages with the user returned by the API. */
  const signIn = (signedInUser) => {
    setUser(signedInUser);
    setActivePage('dashboard');
    setIsLoggedIn(true);
    setAuthView('landing');
  };

  const openMedForm = (med) => setMedForm({ med });
  const closeMedForm = useCallback(() => setMedForm(null), []);

  const saveMedication = (data) => {
    const editing = medForm?.med;
    if (editing) {
      setMedications((list) => list.map((m) => (m.id === editing.id ? { ...m, ...data, id: editing.id } : m)));
      addToast(`${data.name} updated`);
    } else {
      setMedications((list) => [...list, { ...data, id: Date.now(), active: true }]);
      addToast(`${data.name} added to your cabinet`);
      navigate('medications');
    }
    setMedForm(null);
  };

  const signOut = async () => {
    try {
      await logout();
    } catch {
      // The token is cleared locally either way.
    }
    setIsLoggedIn(false);
    setUser(null);
    setAuthView('landing');
  };

  const appContextValue = {
    user,
    medications, setMedications,
    sideEffects, setSideEffects,
    doseLog, setDoseLog,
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
            {renderPage()}
          </main>
        </div>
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
