# EV Charging Backend: Step 1

Goal of this step: a running server, a database, and your first real API.

## 1. Set up (about 15 minutes)

You need Node.js (LTS) and PostgreSQL. Either install PostgreSQL normally,
or run it with Docker: `docker compose up -d`

```bash
npm install
cp .env.example .env        # on Windows: copy .env.example .env
# edit DATABASE_URL in .env if your Postgres user/password differ
```

Create the database once (skip if you used Docker, it creates it for you):

```bash
psql -U postgres -c "CREATE DATABASE evcharging;"
```

Create the tables, then start the server:

```bash
npm run db:setup
npm run dev
```

Open http://localhost:3000/health. You should see `{"status":"ok"}`.

## 2. Try the API (use Postman, Thunder Client, or curl)

| Method | URL | Body (JSON) |
|---|---|---|
| POST | /stations | `{"name":"Hazratganj Fast Charge","city":"Lucknow","address":"MG Road"}` |
| GET | /stations | none |
| GET | /stations?city=Lucknow | none |
| POST | /stations/1/chargers | `{"connector_type":"CCS2","power_kw":60}` |
| GET | /stations/1 | none (returns the station with its chargers) |

## 3. How the code is organised

```
src/server.js          starts the server (listens on a port)
src/app.js             builds the Express app: middleware, routes, error handling
src/db.js              one shared database connection pool
src/routes/stations.js the actual API endpoints
src/setupDb.js         runs db/schema.sql to create tables
db/schema.sql          table definitions
```

## 4. What you learn from this step

1. **Request flow:** request -> route -> SQL query -> JSON response.
2. **Status codes:** 201 created, 400 bad input, 404 not found, 500 server error.
3. **Validation:** never trust input. Check it before touching the database.
4. **SQL placeholders ($1, $2):** prevent SQL injection. Never join strings into SQL.
5. **Foreign keys:** a charger must belong to a real station. `ON DELETE CASCADE` removes chargers when their station is deleted.
6. **CHECK constraints:** the database itself rejects bad data (e.g. power_kw <= 0), a second safety net behind your validation.
7. **Indexes:** `idx_stations_city` will keep city search fast when there are thousands of stations.
8. **Connection pool:** reuse database connections instead of opening one per request.

## 5. Exercises (do these to really learn)

1. Break it: send a POST with no body, a text id like `/stations/abc`, or `power_kw` as `"60"` (a string). Read the responses and find which line of code produced each one.
2. Notice that `power_kw` comes back as the string `"60.0"`. Search why Postgres `NUMERIC` does that in `pg`, then convert it to a number in the response.
3. Add `DELETE /stations/:id` and check that its chargers disappear too.
4. Add `PATCH /chargers/:id` to set status to `offline`.
5. Run `EXPLAIN ANALYZE SELECT * FROM stations WHERE city = 'Lucknow';` in psql after inserting a few thousand rows, with and without the index.

## Next step (Step 2)

Users, registration and login with hashed passwords and JWT, so that only logged-in operators can add stations.
