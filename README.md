# Krikbuzz Live

Layer 2 of 16 · PostgreSQL

Use Node.js 24 and npm. On Windows x64, run these commands from the project root.

```sh
npm ci
npm run db:start
npm run db:migrate
npm run db:test
npm run dev
```

Open http://localhost:5173 and look for “API connected” and “PostgreSQL connected”.
Ctrl+C stops the web servers. Run `npm run db:stop` before reinstalling dependencies.
After a reboot run `npm run db:start` and `npm run dev` again.

PostgreSQL 17 listens on 127.0.0.1 port 55432. Its data and generated local
passwords live in `%LOCALAPPDATA%\Krikbuzz\pg17`. Keep that folder private.
For other systems or a hosted database, set DATABASE_URL in the environment
or backend/.env for development and skip db:start and db:stop. Use a dedicated
database. Production requires DATABASE_URL in the server environment.

Migrations in backend/db/migrations run once in filename order. Add a new
numbered SQL file for future changes. The database checks roll back sample rows.

- `npm test` checks the Express health endpoint over HTTP.
- `npm run build` builds the React client into frontend/dist.
- `npm run dev -w backend` runs Express alone.
- `npm run dev -w frontend` runs Vite alone.

Vite forwards /api requests to Express on port 3000. To change the port, copy
backend/.env.example to backend/.env, edit PORT and restart both processes.
GET /api/health returns HTTP 200 with `{"status":"ok"}`.

GET /api/ready returns 200 when the main tables are accessible and 503 otherwise.

## Check the connection

Open http://localhost:3000/api/health to check Express directly.
Open http://localhost:5173/api/health to check the same route through Vite.
Both should return `{"status":"ok"}`. On the home page, click **Check again**
to make a fresh request.

If Vite reports another process for this project, stop the earlier preview
with Ctrl+C in its terminal before running `npm run dev` again.
