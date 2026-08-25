# Foxtly Approval Gate — Prototype

A working prototype of the approval gate for Foxtly's Executor agent: a
Claude tool-use loop that intercepts high-impact tool calls (budget changes,
pausing campaigns), holds them as pending, and resumes execution only after
a human approves or rejects them.

See [SPEC.md](./SPEC.md) for the design write-up (where the gate sits in the
loop, the state machines, concurrency handling, and open production
questions). This file covers how to run it and what was cut.

## Stack

- **Backend:** NestJS + TypeScript, Prisma ORM + SQLite, `@anthropic-ai/sdk`
  (real Claude API tool-use), an in-process event-queue for async resume.
- **Frontend:** React + Vite + Tailwind.
- **Tests:** Jest — unit tests for the state machines and the atomic-claim
  concurrency logic, plus e2e tests that drive the full approve/reject
  pipeline through the real Nest DI graph with a mocked Claude client.

## Running it

Requires **Node 20+** (Prisma 5 / recent Vite need it; check with `node -v`,
switch with `nvm use 22` if needed).

### Backend

```bash
cd backend
npm install
cp .env.example .env   # then add your ANTHROPIC_API_KEY
npx prisma migrate dev
npm run start:dev
```

Runs on `http://localhost:3000`.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env   # defaults to http://localhost:3000, fine for local dev
npm run dev
```

Runs on `http://localhost:5173`. Requires the backend to be running (CORS is
enabled on the backend for this).

### Tests

```bash
cd backend
npm test        # unit tests
npm run test:e2e  # full approve/reject pipeline, Claude client mocked — no API key needed
```

## Trying it end to end

1. `POST http://localhost:3000/conversations` with
   `{"message": "Campaign camp_1 is overspending badly, pause all campaigns on account acct_1 immediately."}`
   — phrase it so Claude actually reaches for a gated tool
   (`pause_all_campaigns` / `update_campaign_budget`).
2. `GET /approvals` — see the pending action.
3. `POST /approvals/:id/approve` (or `/reject`) — returns `202` immediately;
   the agent loop resumes off the request/response cycle.
4. `GET /conversations/:id` (or `GET /conversations/:id/stream` for SSE) —
   watch the status flip to `COMPLETED`.

Or just use the frontend: start a conversation in the form, watch it show up
under "Pending approvals," click Approve/Reject.

## What was deliberately skipped

- **No authentication or audit trail.** Anyone who can hit the API can
  approve anything. Not acceptable for a real ad account — flagged as an
  open question in SPEC §5.
- **No approval expiry.** A `PENDING` approval nobody looks at sits forever.
- **In-memory, non-durable resume queue.** `ResumeQueueService` is a Node
  `EventEmitter`; a process restart between "approval claimed" and "loop
  resumed" loses that job. The conversation and approval rows are already
  durable in SQLite — only the in-flight resume step isn't.
- **No global "list all conversations" endpoint.** The frontend only shows
  conversations started in the current browser session (client-side state,
  not fetched from the DB), since the task scope didn't call for a
  conversation history view.
- **Tests share the dev SQLite database** rather than an isolated test
  database. Pragmatic for a prototype; not something to keep in a real CI
  setup, since parallel test runs would collide.
- **`MAX_TURNS` resets on every resume** rather than tracking a running
  total across the pending-approval boundary — a determined enough loop
  could in principle take more than `MAX_TURNS` real API calls across
  multiple resumes.
- **Only one pending approval tracked per conversation.** If a single Claude
  turn asks for two gated actions at once, only the first is gated; the rest
  get an immediate "blocked" tool_result (see SPEC §3 for why this doesn't
  come up in the normal single-pending-per-turn flow, and why multiple gated
  calls in one turn is the one case where it does).
- **No cost/token budget**, just a turn-count circuit breaker.

## What I'd do differently with more time

- Swap the in-memory queue for something durable (a Postgres-backed job
  table, or a real queue) with idempotency keys, so a crash mid-resume is
  recoverable instead of silently stuck.
- Add approval expiry + an explicit escalation path (e.g. to the Manager
  agent) instead of leaving stale `PENDING` rows.
- Add auth + an audit log (who approved what, from where) — required before
  this could touch a real ad account.
- Isolate the e2e test database from the dev database.
- Add a real "conversation history" endpoint + list view on the frontend,
  rather than relying on client-side session state.
- Track a running turn/token count across resumes instead of resetting
  `MAX_TURNS` per resume.
