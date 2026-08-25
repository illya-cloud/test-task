# SPEC — Approval Gate

## 1. Where the gate sits in the agent loop

The gate lives inside the **Executor agent's tool-use loop**, not in front of it. Concretely: every time Claude returns a response with `stop_reason: "tool_use"`, the loop inspects each `tool_use` block against a per-tool `requiresApproval` flag declared on the tool definition itself (`agent/tools.ts`). Ungated tools (e.g. `get_campaign_stats`) execute immediately and their `tool_result` is appended to the running message list, same turn. A gated tool (e.g. `update_campaign_budget`, `pause_all_campaigns`) is **not executed**. Instead:

1. A `PendingApproval` row is created (tool name, input, the tool_use id, conversation id).
2. The conversation is persisted with `status = AWAITING_APPROVAL` and a `pendingTurnJson` snapshot containing any *already-resolved* tool results from the same turn (Claude can emit several `tool_use` blocks in one response — some gated, some not) plus the still-open tool_use id.
3. The loop returns control to the caller (the HTTP request that started the conversation) with that status. It does **not** block a thread, poll, or keep an open connection waiting for a human — the whole loop state is captured in the DB row and the Node process is free to serve other requests.

Because the tool-use protocol requires every `tool_use` block to get a matching `tool_result` before Claude will accept the next turn, the loop simply *cannot* proceed to a new Claude call until the pending one is resolved — this is not a rule I had to invent, it falls out of the Anthropic messages API itself.

## 2. State machine

**PendingApproval.status**: `PENDING → APPROVED | REJECTED` (both terminal). The transition is performed with an atomic conditional update — `updateMany({ where: { id, status: 'PENDING' }, data: { status: next } })` — and the caller checks `result.count === 1`. If `count === 0`, someone already resolved it; the second caller gets `409 Conflict`, not a silent overwrite. This is the one subtle correctness issue in this whole feature (a naive read-then-write has a race between two concurrent `approve` calls, or an `approve` racing a `reject`), so it gets the one piece of real concurrency-control code in the project, with a dedicated regression test.

**Conversation.status**: `ACTIVE → AWAITING_APPROVAL → ACTIVE → ... → COMPLETED`, with terminal failure states `FAILED` (Claude API error, or resume failed) and `MAX_TURNS_EXCEEDED` (circuit breaker — see §4).

On **approve**: the queue worker (see §3) calls the mock Ads API, builds a `tool_result` with the real (fake) response, appends it to the pending turn, and calls `resumeLoop`, which re-enters the Claude loop with the completed turn. Conversation flips back to `ACTIVE` (or `COMPLETED`/`MAX_TURNS_EXCEEDED` if that was the last thing left to do).

On **reject**: no Ads API call happens. A `tool_result` with `is_error: true` and a human-readable rejection reason is built instead, and the loop resumes the same way — Claude sees the rejection like any other tool error and decides how to react (retry differently, tell the user, stop). This keeps rejection inside the normal model-reasoning loop rather than being a special hard-stop.

## 3. Concurrent / duplicate actions while one is pending

Two distinct cases, handled differently:

- **Same conversation tries to gate a second action while one is already pending.** This cannot happen by construction: the loop only ever has one open turn waiting on a `tool_result` at a time (see §1), so there is structurally at most one `PENDING` approval per conversation at any point. No extra "already has a pending approval" runtime check was needed — I considered adding one defensively and decided it would be dead code given the protocol guarantee, so I left it out and documented the reasoning here instead.
- **The same approval is resolved twice** (double-click, retried request, two reviewers racing). Handled by the atomic claim in §2 — the second call gets `409`, never a silent double-resume.

## 4. Async resume, and the turn-count circuit breaker

Approve/reject handlers do **not** run the Claude loop inline. They atomically claim the approval and publish an event onto an in-process `ResumeQueueService` (Node `EventEmitter`), then return `202 Accepted` immediately with the conversation id. The queue's listener does the actual Ads-API call + `resumeLoop` on the next tick. This decouples "a human clicked approve" from "however long Claude takes to produce the next turn" — an HTTP handler that blocks for the duration of an LLM call is the kind of thing that looks fine in a demo and falls over under load or timeouts. The trade-off: the client has to poll `GET /conversations/:id` or subscribe to `GET /conversations/:id/stream` (SSE) to find out when resume actually finished, instead of getting the answer synchronously in the approve response.

`MAX_TURNS` (default 20) bounds the loop so a misbehaving or looping tool-call pattern can't run forever; hitting it moves the conversation to `MAX_TURNS_EXCEEDED` instead of silently continuing forever or crashing.

## 5. Open questions before building this for production

- **Idempotency / durability of resume.** The queue is in-process memory. If the process crashes between claiming the approval (`APPROVED` in the DB) and finishing `resumeLoop`, the conversation is stuck — approved but never advanced. Production needs either a durable job table with a retry/resume-attempt log, or a real queue (SQS/BullMQ/etc.) so a restart can pick the work back up.
- **Approval expiry.** Nothing currently expires a `PENDING` approval that no one ever looks at. Needs a TTL and a defined behavior on expiry (auto-reject? escalate to a manager agent?).
- **Who is allowed to approve what.** No auth, no notion of "this approval belongs to client X's account team," no audit trail of *who* clicked approve, from where. All required before this touches a real ad account.
- **Multiple reviewers / maker-checker.** Right now any caller of the approve endpoint can resolve any pending approval. Some actions (e.g. large budget changes) plausibly need two independent approvals.
- **Cost/token budget**, not just a turn-count cap — a loop bounded by turns can still burn an unbounded amount of tokens per turn if tool inputs/outputs are large.
