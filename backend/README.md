# Medicine Cabinet API

Node.js + PostgreSQL backend for the Medicine Cabinet app. Built on Node's own `http` module with no web framework; the only dependency is `pg`, the PostgreSQL driver.

## Setup

```bash
cd backend
npm install
cp .env.example .env        # then edit .env with your Postgres password
npm run db:init             # creates the tables
npm run dev                 # starts the API on http://localhost:4000
```

Check it works: open http://localhost:4000/api/health

## Scripts

| Command           | What it does                                            |
|-------------------|---------------------------------------------------------|
| `npm run dev`     | Start the API and restart it when a file changes        |
| `npm start`       | Start the API (no auto-restart)                          |
| `npm run db:init` | Drop and recreate every table from `db/schema.sql`      |
| `npm run db:seed` | Recreate a demo account with six months of sample data (`demo@example.com` / `demo12345`) |
| `npm run db:seed -- you@example.com` | Add the same sample data to an existing account that has no data yet |

## Structure

```
backend/
├── db/schema.sql        Tables, keys and constraints
├── scripts/init-db.js   Runs schema.sql against the database
└── src/
    ├── server.js        Entry point: checks the DB, then listens on PORT
    ├── app.js           Request handler: CORS, routing, error handling
    ├── router.js        Tiny router: matches METHOD + path (with :params)
    ├── http.js          Helpers: send JSON, read JSON body, CORS, HttpError
    ├── db.js            PostgreSQL connection pool + query helper
    ├── auth/            Password hashing (scrypt) and sessions
    └── routes/          One file per group of endpoints
```

## Endpoints

| Method | Path          | Description                         |
|--------|---------------|-------------------------------------|
| GET    | `/api/health` | API status and database connection  |
| POST   | `/api/auth/register` | Create a patient account `{ name, email, password }`, returns `{ user, token }` |
| POST   | `/api/auth/login`    | Sign in `{ email, password }`, returns `{ user, token }` |
| GET    | `/api/auth/me`       | The signed-in user (needs `Authorization: Bearer <token>`) |
| POST   | `/api/auth/logout`   | Ends the session (needs the token) |

Everything below needs `Authorization: Bearer <token>` and only ever sees the signed-in user's own data.
Someone else's item answers 404, exactly like one that doesn't exist.

| Method | Path | Description |
|--------|------|-------------|
| GET    | `/api/medications`     | All your medications |
| POST   | `/api/medications`     | Add one `{ name, dosage, frequency?, times?, category?, color?, doctor?, notes?, stock?, startDate?, endDate?, active? }` |
| PATCH  | `/api/medications/:id` | Change only the fields you send |
| DELETE | `/api/medications/:id` | Delete it, with its dose history |
| GET    | `/api/doses?from=YYYY-MM-DD&to=YYYY-MM-DD` | Logged doses in a date range (up to 366 days) |
| PUT    | `/api/doses`           | Log a dose `{ medicationId, date, time, status: 'taken' \| 'skipped', lateBy? }`. Taking one lowers the stock by 1. Returns `{ dose, medication }` |
| DELETE | `/api/doses?medicationId=&date=&time=` | Undo a logged dose (a taken dose goes back into stock). Returns `{ medication }` |
| GET    | `/api/side-effects`    | Your side effects, newest first |
| POST   | `/api/side-effects`    | Log one `{ date, symptom, severity: 1-5, linkedMeds?: [ids], notes? }` |
| DELETE | `/api/side-effects/:id` | Delete one |
| GET    | `/api/drugs/search?q=metf` | Up to 10 medicine names from RxNorm for autocomplete. International names such as paracetamol also find the U.S. name |
| GET    | `/api/drugs/products?name=metformin` | The strengths and forms of a medicine from RxNorm, each with its `rxcui` |
| GET    | `/api/drugs/label?rxcui=861007&name=metformin` | Warnings, side effects and interactions from the newest openFDA label. A name search only accepts a single-ingredient label, so "vitamin d3" never shows a multivitamin. `label` is `null` when there is none, which is common for medicines not sold in the U.S. |

The drug routes call RxNorm (U.S. National Library of Medicine) and openFDA (U.S. Food and Drug Administration), so they need internet access. Results are cached in memory for hours. If a service is slow or down they answer `502`, and medicines can still be typed in by hand.

Invalid input answers `400` with `{ error, fields: { fieldName: message } }` so a form can show each message next to its field.

> The schema changed when these endpoints were added (`color` on medications, `dose_date`/`dose_time` on dose logs).
> If your database was created before that, run `npm run db:init` again. It resets every table.
