/**
 * Fills an account with sample data so every page has something to show.
 *
 * Usage:
 *   npm run db:seed                       recreates the demo account (demo@example.com / demo12345)
 *   npm run db:seed -- you@example.com    adds the data to an account that already exists
 *
 * An existing account keeps its password and sign-ins. It is refused if it already
 * has medications or side effects, so real entries are never mixed with sample ones.
 */
import { pool, transaction } from '../src/db.js';
import { hashPassword } from '../src/auth/password.js';

const DEMO = { name: 'Demo Patient', email: 'demo@example.com', password: 'demo12345' };
const HISTORY_MONTHS = 6; // this month and the five before it, as shown on the Dose history page

const MEDICATIONS = [
  {
    name: 'Metformin', dosage: '500mg', frequency: 'Twice daily', times: ['08:00', '20:00'],
    category: 'Diabetes', color: '#0f7b6c', doctor: 'Dr. Sharma', notes: 'Take with food', stock: 40, missRate: 0.12,
  },
  {
    name: 'Lisinopril', dosage: '10mg', frequency: 'Once daily', times: ['09:00'],
    category: 'Blood Pressure', color: '#2563eb', doctor: 'Dr. Sharma', notes: 'Check blood pressure weekly', stock: 5, missRate: 0.06,
  },
  {
    name: 'Atorvastatin', dosage: '20mg', frequency: 'Once nightly', times: ['21:00'],
    category: 'Cholesterol', color: '#7c3aed', doctor: 'Dr. Karki', notes: null, stock: 24, missRate: 0.16,
  },
  {
    name: 'Vitamin D3', dosage: '1000 IU', frequency: 'Once daily', times: ['13:00'],
    category: 'Supplement', color: '#d97706', doctor: null, notes: 'With lunch', stock: 60, missRate: 0.22,
  },
  {
    name: 'Paracetamol', dosage: '500mg', frequency: 'As needed', times: [],
    category: 'Pain Relief', color: '#db2777', doctor: null, notes: 'No more than 8 tablets a day', stock: 16,
  },
  {
    name: 'Omeprazole', dosage: '20mg', frequency: 'Once daily', times: ['07:30'],
    category: 'Other', color: '#0891b2', doctor: 'Dr. Karki', notes: 'Paused after the course finished', stock: 10, active: false,
  },
];

const SIDE_EFFECTS = [
  { symptom: 'Upset stomach', severity: 2, daysAgo: 1, notes: 'After breakfast', meds: ['Metformin'] },
  { symptom: 'Dry cough', severity: 3, daysAgo: 4, notes: 'Mostly at night', meds: ['Lisinopril'] },
  { symptom: 'Dizziness', severity: 2, daysAgo: 8, notes: 'When standing up quickly', meds: ['Lisinopril', 'Metformin'] },
  { symptom: 'Headache', severity: 1, daysAgo: 12, notes: null, meds: [] },
  { symptom: 'Muscle pain', severity: 3, daysAgo: 23, notes: 'Legs, after a long walk', meds: ['Atorvastatin'] },
  { symptom: 'Nausea', severity: 2, daysAgo: 41, notes: 'Took the tablet before eating', meds: ['Metformin'] },
];

/** 'YYYY-MM-DD' in local time. */
const dateKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const minutesOf = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Small repeatable pseudo-random number (0–1), so each run gives the same history. */
const noise = (seed) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set in backend/.env.');
  process.exit(1);
}

/** Deletes and recreates the demo account. Returns its id. */
async function createDemoUser(client, passwordHash) {
  await client.query('DELETE FROM users WHERE email = $1', [DEMO.email]);
  const { rows: [user] } = await client.query(
    'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id',
    [DEMO.name, DEMO.email, passwordHash]
  );
  return user.id;
}

/** Finds an existing account that has no data yet. Returns its id. */
async function findEmptyUser(client, email) {
  const { rows: [user] } = await client.query(
    `SELECT id,
            EXISTS (SELECT 1 FROM medications WHERE user_id = users.id)
            OR EXISTS (SELECT 1 FROM side_effects WHERE user_id = users.id) AS has_data
     FROM users WHERE email = $1 FOR UPDATE`,
    [email]
  );
  if (!user) throw new Error('No account with that email. Sign up in the app first.');
  if (user.has_data) throw new Error('That account already has data, so nothing was added.');
  return user.id;
}

try {
  const email = (process.argv[2] || DEMO.email).trim().toLowerCase();
  const isDemo = email === DEMO.email;
  const passwordHash = isDemo ? await hashPassword(DEMO.password) : null;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const start = new Date(now.getFullYear(), now.getMonth() - (HISTORY_MONTHS - 1), 1);
  const startDate = dateKey(start);
  const historyDays = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 86_400_000);

  const counts = await transaction(async (client) => {
    const userId = isDemo
      ? await createDemoUser(client, passwordHash)
      : await findEmptyUser(client, email);

    const medIds = {};
    for (const m of MEDICATIONS) {
      const { rows: [row] } = await client.query(
        `INSERT INTO medications (user_id, name, dosage, frequency, times, category, color, doctor, notes, stock, start_date, active)
         VALUES ($1, $2, $3, $4, $5::time[], $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [userId, m.name, m.dosage, m.frequency, m.times, m.category, m.color, m.doctor, m.notes, m.stock, startDate, m.active ?? true]
      );
      medIds[m.name] = row.id;
    }

    // Dose history: mostly taken, some late, a few skipped or forgotten.
    // Today, only doses whose time has already passed are logged.
    const doses = [];
    for (let day = historyDays; day >= 0; day -= 1) {
      const date = dateKey(daysAgo(day));
      for (const [i, m] of MEDICATIONS.entries()) {
        if (m.active === false) continue;
        for (const time of m.times) {
          if (day === 0 && minutesOf(time) > nowMin) continue;
          const r = noise(day * 100 + i * 10 + minutesOf(time));
          if (r < m.missRate / 2) continue; // forgotten: never logged
          const status = r < m.missRate ? 'skipped' : 'taken';
          const lateBy = status === 'taken' && r > 0.85 ? Math.round(r * 100) : null;
          doses.push([medIds[m.name], date, time, status, lateBy]);
        }
      }
    }
    const column = (n) => doses.map((dose) => dose[n]);
    await client.query(
      `INSERT INTO dose_logs (medication_id, dose_date, dose_time, status, late_by_min)
       SELECT * FROM unnest($1::int[], $2::date[], $3::time[], $4::text[], $5::int[])`,
      [column(0), column(1), column(2), column(3), column(4)]
    );

    for (const s of SIDE_EFFECTS) {
      const { rows: [row] } = await client.query(
        `INSERT INTO side_effects (user_id, symptom, severity, occurred_on, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [userId, s.symptom, s.severity, dateKey(daysAgo(s.daysAgo)), s.notes]
      );
      for (const name of s.meds) {
        await client.query(
          'INSERT INTO side_effect_medications (side_effect_id, medication_id) VALUES ($1, $2)',
          [row.id, medIds[name]]
        );
      }
    }

    return { medications: MEDICATIONS.length, doses: doses.length, sideEffects: SIDE_EFFECTS.length };
  });

  console.log(`Sample data added: ${counts.medications} medications, ${counts.doses} doses, ${counts.sideEffects} side effects.`);
  if (isDemo) console.log(`Sign in with ${DEMO.email} / ${DEMO.password}`);
} catch (err) {
  console.error('Failed to add sample data:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
