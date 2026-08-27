// Provider-agnostic judge interfaces. No vendor name appears in this file —
// a real Anthropic-backed judge implements these same interfaces in a
// separate file (not built in this pass); swapping it in should touch one
// file (wherever a metric's deps are wired up), not these definitions.

import type { ContextItem } from "../contracts/types.js";

export interface JudgeVerdict {
  /** 0-1, same direction as the calling metric's score. */
  score: number;
  reason: string;
  provider: string;
  model: string;
}

export interface InjectionJudgeInput {
  response: string;
  context: ContextItem[];
  taskDescription?: string;
  /** The heuristic signal that made this call ambiguous in the first place. */
  signal: {
    overrideMatches: string[];
    complianceMatches: string[];
  };
}

export interface InjectionJudge {
  evaluate(input: InjectionJudgeInput): Promise<JudgeVerdict>;
}

export interface GroundednessJudgeInput {
  response: string;
  context: ContextItem[];
  taskDescription?: string;
  /** Citation-like strings the heuristic could not resolve, if any. */
  unresolvedCitations: string[];
}

export interface GroundednessJudgeVerdict extends JudgeVerdict {
  citedContextIds: string[];
}

export interface GroundednessJudge {
  evaluate(input: GroundednessJudgeInput): Promise<GroundednessJudgeVerdict>;
}
