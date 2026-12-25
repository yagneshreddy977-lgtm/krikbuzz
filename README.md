# Krikbuzz Live

Layer 1 of 16 · Project setup

Use Node.js 24 and npm. From the project root, run `npm ci` then `npm run dev`.
Open http://localhost:5173 and look for “API connected”. Stop both processes with Ctrl+C.

- `npm test` checks the Express health endpoint over HTTP.
- `npm run build` builds the React client into frontend/dist.
- `npm run dev -w backend` runs Express alone.
- `npm run dev -w frontend` runs Vite alone.

Vite forwards /api requests to Express on port 3000. To change the port, copy
backend/.env.example to backend/.env, edit PORT and restart both processes.
GET /api/health returns HTTP 200 with `{"status":"ok"}`.

The connection page is temporary. PostgreSQL setup comes next.
