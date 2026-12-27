# Krikbuzz architecture

Krikbuzz runs simulated cricket matches. The React client uses HTTP for snapshots and user actions, and a WebSocket for delivery and chat updates. PostgreSQL holds the match history and fan activity.

```mermaid
flowchart LR
    Browser["React client"] <-->|"HTTPS and WebSocket"| Server["Express API and match hub"]
    Simulator["Match simulator"] -->|"Advance a match"| Server
    Server <-->|"State, deliveries, users, predictions, chat"| Postgres[("PostgreSQL")]
    Server <-->|"Match events across replicas"| Redis[("Optional Redis")]
    Server <-->|"Commentary styles, question intents, moderation, highlights"| Gemini["Gemini"]
```

## A delivery from simulator to fan

1. [The simulator](backend/services/cricket/demoSimulator.js) selects eligible matches and calls [the match repository](backend/db/matchRepository.js). The five-over `demo` match starts another cycle after each result.
2. The repository locks the match row and checks the delivery interval. The [scoring engine](backend/services/cricket/cricketScoring.js) updates the score. Wides and no-balls can add runs without advancing the legal-ball count. Overs and run rate use legal balls.
3. In one PostgreSQL transaction, the repository saves the delivery, advances the match sequence and score, and settles predictions when an over ends. Each match keeps its sequence across cycles.
4. After the commit, the [WebSocket hub](backend/websocket/matchWebSocket.js) sends the saved ball to that match's viewers. Commentary can arrive later without delaying the score.

## Reconnect and scale out

The [client](frontend/src/api/matchSocket.js) tracks the last sequence it applied and reconnects with `/ws?matchId=demo&since=123`. The server reads the missing balls from PostgreSQL in order, catches up to the room's latest sequence, sends `ready`, and then streams live balls. The HTTP replay endpoint at `GET /api/matches/:id/balls?since=<seq>` uses the same cursor.

Each server sends a room's live update to its local viewers. With `REDIS_URL` configured, [Redis pub/sub](backend/websocket/redisMatchBus.js) forwards committed match events between instances. PostgreSQL can fill a gap if a notification is missed. Reconnecting fans can land on either instance. Slow clients are disconnected when their socket buffer grows too large, so they can catch up using the cursor.

At 100,000 fans, I would measure reconnect bursts and repeated HTTP reads first. Replay queries and frequently refreshed endpoints can fill the database pool. A single instance can also run out of socket or network capacity. The next load test would exercise a burst of reconnects against multiple replicas while measuring database pool waits, WebSocket latency and bandwidth. The included 50-client tests cover the evaluation target at local scale.

## Accounts, predictions and chat

- **Accounts.** Passwords are hashed with bcrypt. Protected routes accept Bearer tokens and load the current user and role from PostgreSQL. The simulator endpoint requires the admin role. An HttpOnly browser cookie restores sign-in after a refresh.
- **Over predictions.** [The prediction repository](backend/db/predictionRepository.js) uses a unique key for one pick per fan, match cycle, innings and over. The first delivery locks the over, including a wide or no-ball. Exact picks earn 10 points and adjacent picks earn 3. An unfinished over is voided. The leaderboard and site-wide award alerts use the stored points.
- **Match-winner picks.** The browser saves these picks locally and compares them with the server's final result. The celebration can appear while the fan is on another page.
- **Fan chat.** [Chat screening](backend/services/ai/chatScreening.js) runs before a message is saved. A database transaction checks and enforces the limit of five accepted messages per fan in ten seconds. The hub broadcasts an updated chat snapshot to viewers in the same match.

## How Gemini stays grounded

- **Commentary.** A [background worker](backend/services/ai/commentaryWorker.js) caches Gemini's wording choices and uses saved delivery facts to write each line. A factual line is available when the ball first arrives.
- **Ask the Match.** [The answer service](backend/services/ai/askMatch.js) classifies the question, then formats the answer from one scorecard snapshot. The server computes all figures. Unsupported questions receive a refusal.
- **Moderation and highlights.** A configured moderation model can allow or block a message. If screening cannot return a verdict, the API returns `503` and the message stays unpublished. Innings highlights use candidates computed from the scorecard. Gemini can select the highlights, and a scorecard fallback supplies them if Gemini is unavailable.

## Deployment and verification

[The Render Blueprint](render.yaml) builds the React app and runs database migrations before starting Express. One web service serves the site, API and secure WebSocket. The submission deployment uses a single Render instance with PostgreSQL. Redis is supported by the code and can be exercised with two instances in a separate setup.

See the [README](README.md) for setup, environment variables and test commands. `npm run demo:test` checks 50-viewer delivery and replay. `npm run fan:test` covers predictions, chat and the AI integration with a local model stub. `npm run redis:test` exercises the two-instance setup when Redis is configured.
