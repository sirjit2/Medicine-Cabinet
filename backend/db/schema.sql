-- ══════════════════════════════════════════════════════════════
-- Medicine Cabinet database schema (PostgreSQL)
-- Running this file again resets the database: it drops and recreates every table.
-- ══════════════════════════════════════════════════════════════

DROP TABLE IF EXISTS sessions, side_effect_medications, side_effects, dose_logs, medications, users CASCADE;

-- People who use the app. A caregiver or clinician is also a user, told apart by role.
CREATE TABLE users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT         NOT NULL,              -- never the plain password
  role          VARCHAR(20)  NOT NULL DEFAULT 'patient'
                CHECK (role IN ('patient', 'caregiver', 'clinician')),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Login sessions. The browser keeps a random token; we store only its SHA-256 hash,
-- so a leaked database cannot be used to log in as anyone.
CREATE TABLE sessions (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER     NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  CHAR(64)    NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Each medication belongs to one user. Deleting the user deletes their medications.
CREATE TABLE medications (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL,
  rxcui       VARCHAR(20),                           -- RxNorm id, filled in once RxNorm search is added
  dosage      VARCHAR(50)  NOT NULL,                 -- e.g. '500mg'
  frequency   VARCHAR(40)  NOT NULL DEFAULT 'Once daily',
  times       TIME[]       NOT NULL DEFAULT '{}',    -- scheduled dose times, e.g. {08:00,20:00}
  category    VARCHAR(40)  NOT NULL DEFAULT 'Other',
  doctor      VARCHAR(120),
  notes       TEXT,
  stock       INTEGER      CHECK (stock >= 0),       -- doses left, for refill reminders (NULL = not tracked)
  start_date  DATE,
  end_date    DATE,
  active      BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX medications_user_idx ON medications (user_id);

-- One row per dose the user logs. A scheduled dose with no row has not been logged yet.
CREATE TABLE dose_logs (
  id             SERIAL PRIMARY KEY,
  medication_id  INTEGER     NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  scheduled_for  TIMESTAMPTZ NOT NULL,               -- the date and time the dose was due
  status         VARCHAR(10) NOT NULL CHECK (status IN ('taken', 'skipped')),
  logged_at      TIMESTAMPTZ NOT NULL DEFAULT now(), -- when the user pressed Take or Skip
  UNIQUE (medication_id, scheduled_for)              -- a dose can only be logged once
);
CREATE INDEX dose_logs_scheduled_idx ON dose_logs (scheduled_for);

-- Symptoms the user records.
CREATE TABLE side_effects (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  symptom    VARCHAR(120) NOT NULL,
  severity   SMALLINT     NOT NULL CHECK (severity BETWEEN 1 AND 5),
  occurred_on DATE        NOT NULL DEFAULT CURRENT_DATE,
  notes      TEXT,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX side_effects_user_idx ON side_effects (user_id);

-- Many-to-many: one symptom can be linked to several medications, and the other way round.
CREATE TABLE side_effect_medications (
  side_effect_id INTEGER NOT NULL REFERENCES side_effects(id) ON DELETE CASCADE,
  medication_id  INTEGER NOT NULL REFERENCES medications(id)  ON DELETE CASCADE,
  PRIMARY KEY (side_effect_id, medication_id)
);
