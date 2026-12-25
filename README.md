# Krikbuzz Live

Layer 3 of 16 · Fan accounts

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

## Frontend layout

- `frontend/src/main.jsx` starts React and loads the fan accounts page.
- `frontend/src/pages/FanAccountsPage.jsx` puts the account form and connection check together.
- `frontend/src/components/` holds the account form and connection status.
- `frontend/src/api/` sends authentication and health requests to Express.
- `frontend/src/styles/` holds the shared CSS. Static files such as the favicon live in `frontend/public/`.
- `frontend/tests/` holds the frontend tests. Run them with `npm test -w frontend`.

## Backend layout

Express starts in `backend/server.js`. The app in `backend/app.js` parses JSON,
mounts `routes/index.js` at `/api`, and handles errors after the routes.

For example, `POST /api/auth/signup` goes through these steps.

1. `routes/authRoutes.js` matches the signup route.
2. `middlewares/preventCaching.js` disables caching and `middlewares/authRateLimit.js` checks the attempt limit.
3. `validators/authValidator.js` checks the input and sets `req.credentials`.
4. `controllers/authController.js` calls the password helper, saves the fan through `db/databasePool.js`, and returns a signed token and user.

Protected routes use `middlewares/authMiddleware.js` to check identity and roles.
Password and token helpers live in `utils`. Backend tests live in `tests`.

## Fan accounts

Use **Create account** at http://localhost:5173 to register. This preview keeps
the token in memory. Refreshing or signing out clears it from the page.
Tokens expire after 12 hours. Sign-out does not revoke a copied token.

Windows development uses a generated key in `%LOCALAPPDATA%\Krikbuzz\jwt.key`.
For production or other systems set JWT_SECRET to a random secret of at least
32 bytes, shared by all API instances. Keep it outside Git. Use HTTPS in production.

| Route | Behavior |
| --- | --- |
| POST /api/auth/signup | Send email, password and name. Returns 201 with token and user. |
| POST /api/auth/login | Send email and password. Returns 200 with token and user. |
| GET /api/auth/me | Returns the current user. |
| GET /api/admin/status | Checks admin access. |
| POST /api/matches/:id/simulate | Checks admin access. Returns 501 for admins until Layer 5. |

For protected routes send `Authorization: Bearer <token>`. Missing or invalid
tokens return 401. Fans on admin routes get 403. Only a trusted database
operator should set an existing user's role to admin after checking their ID.
Signup always creates fans. Each protected request reloads the role from PostgreSQL.

Passwords require at least 8 characters and at most 72 UTF-8 bytes. The server
allows 20 failed auth attempts per IP per minute per process. Revisit shared
limits and trusted proxies before deploying multiple instances.

Run `npm run auth:test` against a migrated development database. It starts an
isolated API, checks the role changes and removes its temporary account.

## Check the connection

Open http://localhost:3000/api/health to check Express directly.
Open http://localhost:5173/api/health to check the same route through Vite.
Both should return `{"status":"ok"}`. On the home page, click **Check again**
to make a fresh request.

If Vite reports another process for this project, stop the earlier preview
with Ctrl+C in its terminal before running `npm run dev` again.
