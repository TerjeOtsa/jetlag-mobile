import type { EventLogEntry } from "../schemas/event";
import type {
  ClassicTagModeState,
  GameplayMatchState,
  HideSeekModeState,
  MatchPlayer,
  MatchTimer,
  Penalty,
  TagModeState
} from "../schemas/match";

export type MatchState = GameplayMatchState;
export type GameEvent = EventLogEntry;
export type Role = MatchPlayer["role"];
export type Timer = MatchTimer;
export type EnginePenalty = Penalty;
export type EngineTagState = TagModeState;
export type EngineHideSeekState = HideSeekModeState;
export type EngineClassicState = ClassicTagModeState;

export type EngineOutput = {
  state: MatchState;
  events: GameEvent[];
  noop?: boolean;
  reason?: string;
};
