# Sentinel — Tiers

Sentinel ships as one repo with a clear line between what's free to use
and what requires a commercial license. This doc is the source of truth
for that line — it's what the pricing page and the README should both
point back to.

---

## Free Tier — $0 (Evaluation & Personal Use License)

**Who it's for:** engineers evaluating whether an eval-in-the-request-path
pattern fits their agent, hobbyists, anyone learning how the escalation
ladder works before committing to it.

**What's included:**

- Full source for the escalation ladder (`metrics/`)
- Both working metrics: `flag_injection`, `check_groundedness`
- Contracts layer (`contracts/` — types + Zod schemas)
- Offline judge stub (`judges/stub.ts`) — zero network calls, no API key
  required
- stdio MCP entrypoint (`server/index.ts`) — works with Claude Desktop,
  Cursor, local dev
- In-memory policy registry (`policy/registry.ts`)
- Full test suite (`npm test`, `npm run typecheck`)
- Live demo dashboard (source included in `app/`)

**What it's licensed for:** personal projects, evaluation, internal
experimentation, learning. Not licensed for production traffic. See
LICENSE.md.

**Why give this much away free:** this tier has to be good enough that
someone can fully convince themselves the pattern works and the code is
sound, without needing to trust marketing copy. That's what turns a
GitHub star into a paid conversation.

---

## Paid Tier — Commercial License

**Who it's for:** teams ready to put Sentinel in front of real production
agent traffic.

**What's included (on top of everything in the Free Tier):**

- Commercial license to run Sentinel in production
- Streamable HTTP MCP deploy target (`app/api/mcp/`) — same handlers as
  stdio, thin glue for a real deploy target
- Production auth pattern (bearer-token scaffold in
  `server/http/auth.ts`) — the current implementation is a hardcoded
  token→tenant map for local dev; commercial tier includes guidance for
  swapping in real token issuance
- End-to-end HTTP smoke test (`npm run smoke:http`)
- Walkthrough: adding a third metric using the existing judge interfaces
  (`InjectionJudge` / `GroundednessJudge`) — a real worked example, not
  just "the interface exists"
- Email support for integration questions

**What's explicitly NOT included at this tier** (be upfront about this —
it's what separates the paid tier from the done-with-you tier below):

- A production-grade Postgres-backed policy registry — the interface
  exists (`PolicyRegistry`) and is documented as a drop-in target, but
  the implementation itself is not pre-built
- A real model-backed judge implementation — only the offline stub ships;
  wiring a live judge (Anthropic API, etc.) to the `InjectionJudge` /
  `GroundednessJudge` interfaces is on the buyer, or an upsell
- Calibration of the trust score against real incident data — it remains
  an explicit placeholder at this tier

**Suggested price:** $299–$799 one-time, or bundled with a
subscription-style email support arrangement if that's preferable to
one-time.

---

## Done-With-You — Consulting Upsell

**Who it's for:** teams that want the paid tier's gaps closed for their
specific setup rather than closing them themselves.

**What's included:**

- Postgres-backed `PolicyRegistry` implementation, built against the
  buyer's actual schema/infra
- A real model-backed judge wired to the buyer's model provider
- Trust score calibration guidance using the buyer's own traffic/incident
  data
- A custom third (or fourth) metric built to the buyer's actual failure
  modes, not a generic example
- Architecture review of how Sentinel sits in the buyer's existing
  agent/orchestrator setup

**Suggested price:** $1,500+ depending on scope — this is where it
becomes a normal consulting engagement priced at your standard
eval/reliability rate ($200–$300/hr or a fixed project fee), with
Sentinel as the starting scaffold instead of a from-scratch build.

---
