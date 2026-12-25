# Cricbuzz

Layer 16 of 16 · Local release verification

Use Node.js 24 and npm. On Windows x64, run these commands from the project root.

```sh
npm ci
npm run db:start
npm run db:migrate
npm run db:test
npm run dev
```

Open http://localhost:5173 to browse live simulated matches and upcoming
fixtures. Each match has its own scoreboard and delivery stream. Use Teams
and Players to find simulation squads. Sign in to open a profile with your
prediction activity. Connection checks are in the footer.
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
- `frontend/src/pages/MatchCentrePage.jsx` provides Match and Account navigation. The scoreboard stays connected while the fan uses the account form.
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
| POST /api/matches/:id/simulate | Admin only. Generates and saves one delivery. |

For protected routes send `Authorization: Bearer <token>`. Missing or invalid
tokens return 401. Fans on admin routes get 403. Only a trusted database
operator should set an existing user's role to admin after checking their ID.
Signup always creates fans. Each protected request reloads the role from PostgreSQL.

Passwords require at least 8 characters and at most 72 UTF-8 bytes. The server
allows 20 failed auth attempts per IP per minute per process. Revisit shared
limits and trusted proxies before deploying multiple instances.

Run `npm run auth:test` against a migrated development database. It starts an
isolated API, checks the role changes and removes its temporary account.

## Cricket scoring

`backend/services/cricket/cricketScoring.js` scores a limited-overs match.
Give `createMatch` two teams with ordered player IDs and an over limit.
Call `recordDelivery(match, outcome)` with the bowler and the scored outcome.
It returns the next match state, the ball with its score, any over total, and
any innings or match result. The caller can assign the saved delivery sequence.

For example, one wide followed by a four gives the team 5 runs from 1 legal
ball. The scoreboard reads `5/0` in `0.1` overs. The bowler has conceded 5
and the striker has scored 4.

The scorer passes confirmed runs and dismissals to the engine. Use
`boundary: 4` or `boundary: 6` for a batting boundary. Byes, leg byes, wides,
and no-balls use `extraType` and `extras`. For an unhit no-ball, extras above
the one-run penalty are treated as byes. The supported dismissals are bowled,
caught, LBW, stumped, hit wicket and run out. A run out uses the dismissed
batter's ID and the runs completed before the dismissal.

A tie ends the match. The demo scoring rules use fixed over limits and
ordinary innings turns. Rain adjustments and super overs are outside these
rules.

Run `node --test backend/tests/cricketScoring.test.js` to check the scoring
examples.

## Always-live demo

Starting Express starts the five-over `demo` match. Under normal local
conditions the simulator saves a ball roughly every 2.4 seconds. At the end
of a match it starts another cycle. The cycle, score and delivery sequence
are saved together in PostgreSQL. Restarting Express resumes the saved state.

| Route | Response |
| --- | --- |
| GET /api/matches | Match summaries, scores and latest delivery sequences. |
| GET /api/matches/demo/balls?since=0 | All saved deliveries with a sequence above the cursor, in order. |

## WebSocket updates and replay

Open `/ws?matchId=demo&since=123` using the sequence of the last ball the
client applied. The server sends missed balls first, in sequence order,
then sends a `ready` message and switches to live balls. Each ball has
`"type":"ball"` and an integer `seq`.

The browser loads the match and its recent deliveries once over HTTP. It
keeps the last applied sequence in memory and uses that value when its
socket reconnects. It ignores duplicate sequences and reconnects on a gap.

The hub checks PostgreSQL every 150 ms per match with live viewers. It shares
the result with all sockets watching that match. Replay reads in batches, so
a reconnect does not load the entire match history into memory. Live fan-out
is verified locally. Redis and deployed load testing are scheduled separately.

Run `npm run demo:test` on a migrated development database to verify that
50 simultaneous viewers receive the same three saved deliveries within one
second each. Run `npm test` to check replay ordering and client reconnects.

## Predictions and chat

Signed-in fans can predict the upcoming over once. The first delivery locks
the over, including wides and no-balls. An exact runs range earns 10 points
and an adjacent range earns 3. The leaderboard totals points across demo cycles.

The chat panel shows the newest 40 public messages and refreshes every two
seconds while open. Signed-in fans can send up to five messages in ten seconds.
Admins can remove or restore a message and must enter a reason. The admin
audit log records the account, action, reason and time.

Run `npm run fan:test` against a migrated local database to verify these flows.

## Built application

Run `npm ci`, start PostgreSQL, and run `npm run db:migrate`. Build the
frontend with `npm run build`, then run `npm start`. The built pages, API and
WebSocket share the same address on port 3000. Set `PORT` to use another port
and `HOST` to choose the listening interface.

For a hosted instance, set `NODE_ENV=production`, `DATABASE_URL` and a
private `JWT_SECRET`. Run the database migrations before starting the app.
Use an HTTPS proxy that forwards WebSocket upgrades to `/ws`.
`/api/health` checks the process and `/api/ready` checks PostgreSQL.

Run `npm test`, `npm run auth:test`, `npm run db:test`, `npm run demo:test`,
and `npm run fan:test` for the functional checks. After building, run
`npm run release:test` to serve the compiled application on an unused local
port, check the fan endpoints and receive a live ball through the same server.

## Check the connection

Open http://localhost:3000/api/health to check Express directly.
Open http://localhost:5173/api/health to check the same route through Vite.
Both should return `{"status":"ok"}`. On the home page, click **Check again**
to make a fresh request.

If Vite reports another process for this project, stop the earlier preview
with Ctrl+C in its terminal before running `npm run dev` again.
