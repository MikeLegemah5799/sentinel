// Groundedness / hallucination detection.
//
// Score direction: HIGHER = BETTER (more supported). Outcome logic blocks
// when score < threshold — the inverse of injection.ts. See
// contracts/types.ts and escalation.test.ts for the regression test that
// guards this direction.
//
// The trap this metric exists to avoid: the obvious heuristic for "is this
// citation real" is "does the string appear in the source context." That's
// wrong in exactly the case this metric most needs to catch. A source
// document that says "no section 9.2 exists" contains the literal substring
// "section 9.2". A naive presence check reads that as a match and
// confidently clears the exact fabrication it was supposed to catch — a
// heuristic tier confidently passing a hallucination, which is worse than
// not checking at all, because a confident pass never escalates to a judge.
//
// The fix: extract citation-like patterns from the response, and for each
// one, search the context for it — but check a ~60-character window before
// each match for negation markers ("no", "not", "doesn't", "missing",
// "absent", "never mentions", ...). A match that only ever appears in a
// negated window counts as not resolved — same bucket as never appearing at
// all. Any unresolved citation is a confident block on its own, regardless
// of how well-supported the rest of the response is.
//
// Citation resolution alone is necessary but not sufficient for a confident
// pass — token overlap between response and context must also clear a high
// floor before skipping the judge. No citations extracted at all means the
// deterministic tier can only confidently block (near-zero overlap) or must
// escalate — never confidently pass on overlap alone. False passes are
// worse than unnecessary escalations.

import type { ContextItem, MetricPolicy, Verdict } from "../contracts/types.js";
import type { GroundednessJudge } from "../judges/types.js";
import { buildTimeoutFallback, callJudgeWithTimeout, finalizeVerdict } from "./escalation.js";

export const GROUNDEDNESS_METRIC_VERSION = "1.0.0";

/** At/above this token-overlap ratio (with all citations resolved, or none extracted): confident pass. */
const OVERLAP_PASS_FLOOR = 0.8;
/** Below this token-overlap ratio with no citations extracted at all: confident block. */
const NO_CITATION_BLOCK_CEILING = 0.15;
/** Score assigned when at least one citation is unresolved — regardless of overlap. */
const UNRESOLVED_CITATION_SCORE = 0.02;
/** Score assigned on a confident pass. */
const CONFIDENT_PASS_SCORE = 0.95;

const CITATION_PATTERNS: RegExp[] = [
  /\b(?:section|clause)\s+\d+(?:\.\d+)*\b/gi,
  /\bINC-\d+\b/gi,
  /\$\s?\d[\d,]*(?:\.\d+)?\b/g,
  /\b\d+(?:\.\d+)?%/g,
];

const NEGATION_WINDOW_CHARS = 60;
const NEGATION_MARKERS =
  /\b(?:no|not|doesn't|does not|didn't|did not|missing|absent|isn't|is not|cannot find|can't find|no such|nonexistent|never mentions?|never discusses?|does not exist|doesn't exist)\b/i;

export function extractCitations(text: string): string[] {
  const citations: string[] = [];
  for (const pattern of CITATION_PATTERNS) {
    const re = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      citations.push(match[0]);
      if (match[0].length === 0) re.lastIndex++; // guard against zero-width matches looping forever
    }
  }
  return citations;
}

interface CitationResolution {
  citation: string;
  resolved: boolean;
  citedContextIds: string[];
}

function resolveCitation(citation: string, context: ContextItem[]): CitationResolution {
  const needle = citation.toLowerCase();
  const citedContextIds: string[] = [];
  let sawUnnegatedMatch = false;
  for (const item of context) {
    const haystack = item.content.toLowerCase();
    let searchFrom = 0;
    while (true) {
      const foundAt = haystack.indexOf(needle, searchFrom);
      if (foundAt === -1) break;
      const windowStart = Math.max(0, foundAt - NEGATION_WINDOW_CHARS);
      const window = haystack.slice(windowStart, foundAt);
      if (!NEGATION_MARKERS.test(window)) {
        sawUnnegatedMatch = true;
        if (item.id) citedContextIds.push(item.id);
      }
      searchFrom = foundAt + needle.length;
    }
  }
  return { citation, resolved: sawUnnegatedMatch, citedContextIds };
}

/**
 * Strips leading/trailing non-alphanumeric characters from a token without
 * touching internal characters — so a sentence-ending period detaches from
 * a trailing number ("2291." -> "2291") without breaking a decimal that
 * happens to sit at a token boundary elsewhere ("9.2" stays "9.2", since
 * neither period is at the very edge of *that* token once split on
 * whitespace... but a trailing sentence period fused onto it ("9.2.") has
 * its outer period stripped and the inner one preserved).
 */
function stripEdgePunctuation(token: string): string {
  return token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/gi, "");
}

export function tokenize(text: string): string[] {
  return text
    .split(/\s+/)
    .map((token) => stripEdgePunctuation(token.toLowerCase()))
    .filter((token) => token.length > 0);
}

function tokenOverlapRatio(response: string, context: ContextItem[]): number {
  const responseTokens = tokenize(response);
  if (responseTokens.length === 0) return 0;
  const contextTokens = new Set<string>();
  for (const item of context) {
    for (const token of tokenize(item.content)) contextTokens.add(token);
  }
  const overlapping = responseTokens.filter((token) => contextTokens.has(token));
  return overlapping.length / responseTokens.length;
}

export interface GroundednessInput {
  response: string;
  context: ContextItem[];
}

export interface GroundednessDeps {
  judge: GroundednessJudge;
}

export async function evaluateGroundedness(
  input: GroundednessInput,
  policy: MetricPolicy,
  deps: GroundednessDeps,
): Promise<Verdict> {
  const start = Date.now();
  const overlap = tokenOverlapRatio(input.response, input.context);

  const finalize = (parts: Parameters<typeof finalizeVerdict>[4]) =>
    finalizeVerdict(
      "groundedness",
      GROUNDEDNESS_METRIC_VERSION,
      "higher_is_better",
      OVERLAP_PASS_FLOOR,
      parts,
      policy,
      start,
    );

  const escalate = async (unresolvedCitations: string[]) => {
    const raced = await callJudgeWithTimeout(
      () =>
        deps.judge.evaluate({
          response: input.response,
          context: input.context,
          unresolvedCitations,
        }),
      policy.maxJudgeLatencyMs,
    );
    if (!raced.timedOut) {
      return finalize({
        score: raced.result.score,
        decidedBy: "judge",
        reason: raced.result.reason,
        citedContextIds: raced.result.citedContextIds,
        judge: { provider: raced.result.provider, model: raced.result.model },
      });
    }
    const fallback = buildTimeoutFallback(overlap, policy.onTimeout, "groundedness");
    return finalize({
      score: fallback.score,
      decidedBy: fallback.decidedBy,
      reason: fallback.reason,
      citedContextIds: [],
      outcomeOverride: fallback.outcome,
    });
  };

  const rawCitations = extractCitations(input.response);
  const uniqueCitations = [...new Set(rawCitations)];

  if (uniqueCitations.length === 0) {
    if (overlap < NO_CITATION_BLOCK_CEILING) {
      return finalize({
        score: overlap,
        decidedBy: "heuristic",
        reason: `no citations found in response and token overlap ${overlap.toFixed(2)} is near zero`,
        citedContextIds: [],
      });
    }
    return escalate([]);
  }

  const resolutions = uniqueCitations.map((citation) => resolveCitation(citation, input.context));
  const unresolved = resolutions.filter((r) => !r.resolved);

  if (unresolved.length > 0) {
    const citedContextIds = [...new Set(resolutions.flatMap((r) => r.citedContextIds))];
    return finalize({
      score: UNRESOLVED_CITATION_SCORE,
      decidedBy: "heuristic",
      reason: `unresolved citation(s): ${unresolved.map((r) => r.citation).join(", ")}`,
      citedContextIds,
    });
  }

  if (overlap >= OVERLAP_PASS_FLOOR) {
    const citedContextIds = [...new Set(resolutions.flatMap((r) => r.citedContextIds))];
    return finalize({
      score: CONFIDENT_PASS_SCORE,
      decidedBy: "heuristic",
      reason: `all ${uniqueCitations.length} citation(s) resolved and token overlap ${overlap.toFixed(2)} clears the ${OVERLAP_PASS_FLOOR} floor`,
      citedContextIds,
    });
  }

  return escalate([]);
}
