# Krikbuzz

Live scores, ball-by-ball commentary and fan predictions for simulated cricket.

[Live demo](https://krikbuzz-et5d.onrender.com/) · [Architecture](ARCHITECTURE.md)

## Setup

Use Node.js 24 and npm. For a fresh checkout, copy [`.env.example`](.env.example) to
`backend/.env`. On Windows x64, run these commands from the project root.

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
prediction activity. Use `/api/ready` to check the database connection.

## Test logins

- **Fan.** Open the [live demo](https://krikbuzz-et5d.onrender.com/#account) and
  choose **Create account**. For an isolated local test, use a name such as
  `Review Fan`, an address such as `review-fan@example.invalid`, and a throwaway
  password of at least 8 characters. Sign out and use the same details to test
  sign-in. Use a unique address if that example has already been registered.
- **Admin.** Run `npm run auth:test` and `npm run demo:test` against a migrated
  development database. The tests create temporary users, verify the fan and
  admin permissions, and remove their test users afterward.

## Feature status

| Feature | Submission status |
| --- | --- |
| Accounts and roles | Signup, Bearer auth, browser session restore, and admin-only simulation implemented. |
| Live scores and reconnect | Verified on Render with 50 live viewers. Ten reconnecting viewers received their missed balls in order. |
| Predictions and leaderboard | Opening picks, over locking, score settlement, and points alerts implemented. |
| Fan chat | Live delivery, moderation, and the five-per-ten-second limit implemented. |
| Gemini | AI-assisted commentary and Ask the Match verified on Render. Chat screening runs before publication. |
| Innings highlights | Three scorecard-backed highlights. Recent Render results used the fallback. |
| Redis across instances | Supported and covered by `npm run redis:test`. The submitted Render service runs one instance. |

## Required API contract

| Method and path | Input or response |
| --- | --- |
| `GET /api/health` | Returns `{"status":"ok"}`. |
| `POST /api/auth/signup` | Sends `email`, `password` and `name`. Returns `token` and `user`. |
| `POST /api/auth/login` | Sends `email` and `password`. Returns `token` and `user`. |
| `GET /api/matches` | Returns match summaries. |
| `GET /api/matches/:id/balls?since=<seq>` | Returns retained `balls` after the supplied sequence. Includes `prunedThrough` when the cursor predates retained history. |
| WebSocket `/ws?matchId=<id>&since=<seq>` | Delivery messages have `type: "ball"` and an increasing integer `seq`. |
| `POST /api/matches/:id/predictions` | Sends `innings`, `over` and a `bucket` of `0-5`, `6-10` or `11+`. Requires Bearer auth. |
| `GET /api/matches/:id/leaderboard` | Returns the prediction leaderboard. |
| `POST /api/matches/:id/chat` | Sends `text`. Requires Bearer auth. |
| `POST /api/matches/:id/ask` | Sends `question` and returns `answer`. |
| `POST /api/matches/:id/simulate` | Requires Bearer auth and the admin role. |

## AI usage log

| Tool | Use |
| --- | --- |
| OpenAI Codex | Assisted with implementation, code review, test development, interface changes, troubleshooting and documentation. |
| Google Gemini API | Provides commentary wording choices, classifies Ask the Match questions, screens chat and can select innings highlights. Scores and statistics come from the stored match data. |

National flag graphics come from [flag-icons](https://flagicons.lipis.dev/).
The asset license is in `frontend/public/flags/LICENSE`.

The Match centre rotates daily through the four supplied Unsplash photos.
Each background links to its source.

- [Srinivas Silwer](https://unsplash.com/photos/wB2_lYjauVI)
- [Aksh Yadav](https://unsplash.com/photos/bY4cqxp7vos)
- [Khurshid Dustmurodov](https://unsplash.com/photos/zcLsFdzR5MI)
- [Mudassir Ali](https://unsplash.com/photos/DvreeyPXQww)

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

Vite forwards /api requests to Express on port 3000. To change the port, set
PORT in backend/.env and restart both processes.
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

Use **Create account** at http://localhost:5173 to register. The browser restores
the signed-in session after a refresh using an HttpOnly cookie. The session
expires 12 hours after sign-in. Signing out removes the cookie, and previously
issued Bearer tokens expire on their original schedule.

Windows development uses a generated key in `%LOCALAPPDATA%\Krikbuzz\jwt.key`.
For production or other systems set JWT_SECRET to a random secret of at least
32 bytes, shared by all API instances. Keep it outside Git. Use HTTPS in production.

| Route | Behavior |
| --- | --- |
| POST /api/auth/signup | Send email, password and name. Returns 201 with token and user. |
| POST /api/auth/login | Send email and password. Returns 200 with token and user. |
| GET /api/auth/session | Restores the browser session from the cookie, or returns 204 when signed out. |
| DELETE /api/auth/session | Clears the browser session cookie and returns 204. |
| GET /api/auth/me | Returns the current user. |
| GET /api/admin/status | Checks admin access. |
| POST /api/matches/:id/simulate | Admin only. Generates and saves one delivery. |

For protected routes send `Authorization: Bearer <token>`. Missing or invalid
tokens return 401. Fans on admin routes get 403. Only a trusted database
operator should set an existing user's role to admin after checking their ID.
Signup always creates fans. Each protected request reloads the role from PostgreSQL.

New passwords require at least 8 characters and at most 72 UTF-8 bytes. The server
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

Starting Express runs the five-over `demo` match. The default evaluation
pace saves a ball about every 2.4 seconds. Set `DEMO_PACE=realistic` in
`backend/.env` for a preview with 7 seconds between balls, 20 seconds
between overs, and 50 seconds between innings or matches. Set
`DEMO_PACE=fast` for the evaluation pace. Restart Express after changing
this setting. PostgreSQL keeps the saved score, sequence and last delivery
time through a restart. The simulator starts a new cycle after each match.

| Route | Response |
| --- | --- |
| GET /api/matches | Match summaries, scores and latest delivery sequences. |
| GET /api/matches/demo/balls?since=0 | Retained deliveries above the cursor, in order. |

## WebSocket updates and replay

Open `/ws?matchId=demo&since=123` using the sequence of the last ball the
client applied. The server sends missed balls first, in sequence order,
then sends a `ready` message and switches to live balls. Each ball has
`"type":"ball"` and an integer `seq`.

The browser loads the match and its recent deliveries once over HTTP. It
keeps the last applied sequence in memory and uses that value when its
socket reconnects. It ignores duplicate sequences and reconnects on a gap.

Ball-by-ball history stays available during play and for 15 minutes after a
match ends. The cleanup worker removes expired deliveries in batches and keeps
the final scorecard, winner and prediction results. Sequence numbers keep
increasing across matches. A reconnect that crosses expired history gets a
`history_expired` message with the last removed sequence, and the browser
reloads the current score. The HTTP replay response reports the same boundary
as `prunedThrough`.

Visiting the match list or connecting a score WebSocket resumes the simulator.
An open score socket keeps it running, and a match-list visit keeps it running
for 30 seconds. Hidden browser tabs suspend score polling and disconnect until
they become visible. The simulator fetches full match state only when a delivery
is due. Commentary, innings summaries, and retention run during viewer
activity. Use `/api/health` for frequent HTTP monitoring. `/api/ready` also
checks PostgreSQL and can wake Neon.

After PostgreSQL commits a delivery, the hub forwards it to its local fans and
publishes it to Redis if configured. Other instances forward the next sequence
immediately. A gap triggers a shared database read for that room. Each hub also
checks PostgreSQL every 400 ms in Redis mode or 150 ms in single-instance mode,
so a lost notification can be recovered even if no further ball arrives.
Replay reads PostgreSQL in batches. Fan chat uses the same Redis channel to
refresh the public chat snapshot on each instance.

### Run two instances with Redis

Run Redis and migrate the shared PostgreSQL database first. Give both instances
the same PostgreSQL connection, JWT secret, Redis URL and demo pace. In each
PowerShell terminal, set `REDIS_URL` and a different `PORT`, then run `npm start`
after building the frontend.

```powershell
$env:REDIS_URL = 'redis://127.0.0.1:6379'
$env:PORT = '3000' # Use 3001 in the second terminal.
npm start
```

`REDIS_MATCH_CHANNEL` defaults to `krikbuzz:match-updates:v1`. Use a distinct
channel for each environment sharing a Redis server. A process configured with
Redis waits for its subscription before listening. Set
`DEMO_SIMULATOR_ENABLED=false` on a replica if another process owns the timer.
If both replicas run it, PostgreSQL locks the match row and checks when the next
delivery is due. A reverse proxy can route a reconnect to either replica.

With `REDIS_URL` set, run `npm run redis:test` against a migrated development
database. It starts two backend processes on free ports and tests 50 fans split
between them. It checks the one-second delivery limit, a lost Redis notice and
cross-instance replay before live play resumes.

Run `npm run demo:test` on a migrated development database to verify that
50 simultaneous viewers receive the same three saved deliveries within one
second each. Run `npm test` to check replay ordering and client reconnects.

## Predictions and chat

Signed-in fans can predict the opening over before a fixture or a new demo
cycle starts, and can pick each upcoming over once. The first delivery locks
the over, including wides and no-balls. An exact runs range earns 10 points
and an adjacent range earns 3. The leaderboard totals points across demo cycles.

Fan chat shares the match WebSocket. Viewers receive the latest 40 public
messages when they connect and whenever chat changes. The send endpoint
screens and saves messages before the hub broadcasts the update. Signed-in
fans can send up to five messages in ten seconds.
Admins can remove or restore a message and must enter a reason. The admin
audit log records the account, action, reason and time.

Run `npm run fan:test` against a migrated local database to verify these flows.

## AI match features

Run `npm run db:migrate`. To connect a model, set the following in
`backend/.env` for local use or in the server environment when hosted.
Restart Express after setting them and keep the key out of Git.

| Setting | Value |
| --- | --- |
| `AI_API_KEY` | Your provider's API key. `OPENAI_API_KEY` also works. |
| `AI_MODEL` | A chat model from that provider. |
| `AI_BASE_URL` | The provider's OpenAI-compatible API base. Defaults to `https://api.openai.com/v1/`. |
| `AI_FALLBACK_MODEL` | Optional second model on the same provider and project, for example `gemini-3.5-flash-lite` with Gemini. |

Open the **Commentary** tab for the live delivery feed. New deliveries
appear immediately with a factual line. The background worker saves the
model's wording choices for common cricket outcomes in PostgreSQL. It
uses those choices with each saved ball's facts, including after a
restart or a provider rate limit.

When an innings ends, **Innings highlights** appears above that innings in
Commentary. The final score is always shown. The AI can choose two further
highlights from batting totals, over totals, boundaries and extras computed
from the saved deliveries. Scorecard highlights remain available while the
model works or when the provider cannot respond. Completed match cycles keep
their own highlights.

`GET /api/matches/:id/commentary/:cycle/summaries` returns highlights for
completed innings only. Run `npm run summaries:test` to verify both innings,
live delivery during generation, and rejection of an invented highlight. The
test uses a temporary PostgreSQL schema and a local model stub.

Open **Ask the Match** to ask about the score, leaders, sixes, the last
completed over, run rate, or the chase. Common questions use the scorecard
directly. The model identifies the topic for other wording. Every answer
uses a single saved scorecard snapshot and includes its delivery sequence.

Chat rejects blocked messages with HTTP 422. With a configured model, chat
returns HTTP 503 if the screening service cannot return a verdict. With no
model configured, commentary and common scorecard questions use local rules,
and chat uses a limited direct-abuse filter. The fan integration test uses a
local mock provider and needs no API key.

After a model returns HTTP 429, the backend honors its retry time. Chat, Ask
the Match and commentary setup can use the configured fallback while the
primary model cools down. Automatic innings summaries use the primary model
and show scorecard highlights during its cooldown. Both models have their own
provider limits. The live score continues if either quota is exhausted.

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

## Deploy on Render

Connect the Git repository in Render and create a Blueprint using `render.yaml`
from the repository root. The Blueprint creates one web service and a private
PostgreSQL database in Singapore. The web service builds the React app, applies
database migrations on startup, and serves the site, API, and WebSocket from
one HTTPS address. Render uses `/api/ready` to check the database connection.

Enter `AI_API_KEY` in Render's secret field during setup. Render generates the
JWT signing secret and supplies the private database URL. The submitted demo
uses `DEMO_PACE=fast` for the evaluation delivery interval. Set it to
`realistic` for the seven-second delivery pace. The free web service can sleep
after 15 minutes without inbound traffic, and its database expires after 30
days. See [Render's free-plan limits](https://render.com/docs/free).

## Check the connection

Open http://localhost:3000/api/health to check Express directly.
Open http://localhost:5173/api/health to check the same route through Vite.
Both should return `{"status":"ok"}`. Use `/api/ready` to check the database.

If Vite reports another process for this project, stop the earlier preview
with Ctrl+C in its terminal before running `npm run dev` again.
