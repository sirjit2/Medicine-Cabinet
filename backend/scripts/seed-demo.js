/**
 * Fills a demo account with sample data so every part of the dashboard has something to show.
 * Usage: npm run db:seed
 *
 * Sign in with:  demo@example.com / demo12345
 *
 * Running it again deletes and recreates only the demo account. Other accounts are not touched.
 */
import { pool, transaction } from '../src/db.js';
import { hashPassword } from '../src/auth/password.js';

const DEMO = { name: 'Demo Patient', email: 'demo@example.com', password: 'demo12345' };
const HISTORY_DAYS = 21;

const MEDICATIONS = [
  {
    name: 'Metformin', dosage: '500mg', frequency: 'Twice daily', times: ['08:00', '20:00'],
    category: 'Diabetes', color: '#0f7b6c', doctor: 'Dr. Sharma', notes: 'Take with food', stock: 40,
  },
  {
    name: 'Lisinopril', dosage: '10mg', frequency: 'Once daily', times: ['09:00'],
    category: 'Blood Pressure', color: '#2563eb', doctor: 'Dr. Sharma', notes: 'Check blood pressure weekly', stock: 5,
  },
  {
    name: 'Atorvastatin', dosage: '20mg', frequency: 'Once nightly', times: ['21:00'],
    category: 'Cholesterol', color: '#7c3aed', doctor: 'Dr. Karki', notes: null, stock: 24,
  },
  {
    name: 'Vitamin D3', dosage: '1000 IU', frequency: 'Once daily', times: ['13:00'],
    category: 'Supplement', color: '#d97706', doctor: null, notes: 'With lunch', stock: 60,
  },
  {
    name: 'Paracetamol', dosage: '500mg', frequency: 'As needed', times: [],
    category: 'Pain Relief', color: '#db2777', doctor: null, notes: 'No more than 8 tablets a day', stock: 16,
  },
];

const SIDE_EFFECTS = [
  { symptom: 'Upset stomach', severity: 2, daysAgo: 1, notes: 'After breakfast', meds: ['Metformin'] },
  { symptom: 'Dry cough', severity: 3, daysAgo: 4, notes: 'Mostly at night', meds: ['Lisinopril'] },
  { symptom: 'Dizziness', severity: 2, daysAgo: 8, notes: 'When standing up quickly', meds: ['Lisinopril', 'Metformin'] },
  { symptom: 'Headache', severity: 1, daysAgo: 12, notes: null, meds: [] },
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

try {
  const passwordHash = await hashPassword(DEMO.password);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const startDate = dateKey(daysAgo(HISTORY_DAYS));

  const counts = await transaction(async (client) => {
    await client.query('DELETE FROM users WHERE email = $1', [DEMO.email]);
    const { rows: [user] } = await client.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id`,
      [DEMO.name, DEMO.email, passwordHash]
    );

    const medIds = {};
    for (const m of MEDICATIONS) {
      const { rows: [row] } = await client.query(
        `INSERT INTO medications (user_id, name, dosage, frequency, times, category, color, doctor, notes, stock, start_date)
         VALUES ($1, $2, $3, $4, $5::time[], $6, $7, $8, $9, $10, $11) RETURNING id`,
        [user.id, m.name, m.dosage, m.frequency, m.times, m.category, m.color, m.doctor, m.notes, m.stock, startDate]
      );
      medIds[m.name] = row.id;
    }

    // Dose history: mostly taken, some late, a few skipped or forgotten.
    // Today, only doses whose time has already passed are logged.
    let doses = 0;
    for (let day = HISTORY_DAYS; day >= 0; day -= 1) {
      const date = dateKey(daysAgo(day));
      for (const [i, m] of MEDICATIONS.entries()) {
        for (const time of m.times) {
          if (day === 0 && minutesOf(time) > nowMin) continue;
          const r = noise(day * 100 + i * 10 + minutesOf(time));
          if (r < 0.05) continue; // forgotten: never logged
          const status = r < 0.1 ? 'skipped' : 'taken';
          const lateBy = status === 'taken' && r > 0.8 ? Math.round(20 + r * 80) : null;
          await client.query(
            `INSERT INTO dose_logs (medication_id, dose_date, dose_time, status, late_by_min)
             VALUES ($1, $2, $3, $4, $5)`,
            [medIds[m.name], date, time, status, lateBy]
          );
          doses += 1;
        }
      }
    }

    for (const s of SIDE_EFFECTS) {
      const { rows: [row] } = await client.query(
        `INSERT INTO side_effects (user_id, symptom, severity, occurred_on, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [user.id, s.symptom, s.severity, dateKey(daysAgo(s.daysAgo)), s.notes]
      );
      for (const name of s.meds) {
        await client.query(
          'INSERT INTO side_effect_medications (side_effect_id, medication_id) VALUES ($1, $2)',
          [row.id, medIds[name]]
        );
      }
    }

    return { medications: MEDICATIONS.length, doses, sideEffects: SIDE_EFFECTS.length };
  });

  console.log(`Demo data ready: ${counts.medications} medications, ${counts.doses} doses, ${counts.sideEffects} side effects.`);
  console.log(`Sign in with ${DEMO.email} / ${DEMO.password}`);
} catch (err) {
  console.error('Failed to add demo data:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
