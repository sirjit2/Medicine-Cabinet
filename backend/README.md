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
| POST   | `/api/auth/register` | Create an account `{ name, email, password, role? }`, returns `{ user, token }` |
| POST   | `/api/auth/login`    | Sign in `{ email, password }`, returns `{ user, token }` |
| GET    | `/api/auth/me`       | The signed-in user (needs `Authorization: Bearer <token>`) |
| POST   | `/api/auth/logout`   | Ends the session (needs the token) |
