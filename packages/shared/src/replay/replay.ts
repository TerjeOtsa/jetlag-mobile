import { GameAction } from "../schemas/action";
import { Ruleset } from "../schemas/ruleset";
import { ContentPack } from "../schemas/content";
import { initializeMatchState, applyAction } from "../engine/engine";
import type { MatchState } from "../engine/types";

export const replayMatchFromActions = (params: {
  matchId: string;
  mode: Ruleset["mode"];
  seed: string;
  players: string[];
  ruleset: Ruleset;
  content: ContentPack;
  actions: GameAction[];
}): MatchState => {
  const { matchId, mode, seed, players, ruleset, content, actions } = params;
  let state = initializeMatchState(matchId, mode, seed, players, ruleset, content);

  const sorted = [...actions].sort((a, b) => a.timestamp - b.timestamp);
  for (const action of sorted) {
    const output = applyAction(state, action, { ruleset, content }, action.timestamp);
    state = output.state;
  }
  return state;
};