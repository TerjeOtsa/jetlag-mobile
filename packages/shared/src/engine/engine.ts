import {
  ChallengeCard,
  ChallengeValidationType,
  ContentPack,
  CurseCard,
  PowerUpType
} from "../schemas/content";
import { GameAction } from "../schemas/action";
import { EventType } from "../schemas/event";
import {
  ActiveChallenge,
  ClassicTagModeState,
  HideSeekModeState,
  MatchPlayer,
  MatchTimer,
  MatchTimerType,
  Penalty,
  TagModeState
} from "../schemas/match";
import {
  ClassicTagRules,
  Geofence,
  HideSeekRules,
  Ruleset,
  TagAcrossTransitRules
} from "../schemas/ruleset";
import { createRng, shuffleWithSeed } from "../replay/seed";
import { applyCoinEntry, canSpend, createLedgerState } from "../ledger/coinLedger";
import { EngineOutput, GameEvent, MatchState } from "./types";
import {
  getPlayer,
  hasActivePenalty,
  isWithinRadius,
  listExpiredTimers,
  pruneExpiredPenalties,
  updatePlayerRoles
} from "./utils";

export type EngineContext = {
  ruleset: Ruleset;
  content: ContentPack;
};

const SYSTEM_ACTOR_ID = "system0";

type DraftEvent = {
  type: EventType;
  payload: Record<string, unknown>;
  actorPlayerId?: string;
  idempotencyKey?: string;
};

type ActionPayload<TType extends GameAction["type"]> = Extract<GameAction, { type: TType }>["payload"];

const lifecycleRequiresAdmin: ReadonlyArray<GameAction["type"]> = [
  "START_MATCH",
  "PAUSE_MATCH",
  "RESUME_MATCH",
  "END_MATCH",
  "START_HIDE_PHASE",
  "START_SEEK_PHASE"
];

const gameplayRequiresActive: ReadonlyArray<GameAction["type"]> = [
  "DRAW_CHALLENGE",
  "VETO_CHALLENGE",
  "SUBMIT_CHALLENGE_COMPLETION",
  "BUY_POWERUP",
  "APPLY_POWERUP",
  "CLAIM_TAG",
  "CONFIRM_TAG",
  "ASK_QUESTION",
  "ANSWER_QUESTION",
  "BUY_CURSE",
  "PLAY_CURSE",
  "CLAIM_FOUND",
  "CONFIRM_FOUND",
  "OPTIONAL_DRAW_MICRO_CHALLENGE"
];

const isAdminLike = (state: MatchState, actorId: string) =>
  actorId === SYSTEM_ACTOR_ID || getPlayer(state, actorId)?.role === "TAGGER";

const ensureActionAllowedForState = (state: MatchState, action: GameAction) => {
  if (lifecycleRequiresAdmin.includes(action.type) && !isAdminLike(state, action.actorId)) {
    throw new Error("Only game master/system can perform lifecycle action");
  }

  if (gameplayRequiresActive.includes(action.type) && state.state !== "ACTIVE") {
    throw new Error("Match must be ACTIVE for gameplay actions");
  }

  if (state.state === "ENDED" && action.type !== "SEND_LOCATION_PING") {
    throw new Error("Match already ended");
  }
};

const toMatchPlayers = (players: Array<string | MatchPlayer>): MatchPlayer[] =>
  players.map((player, index) => {
    if (typeof player === "string") {
      return {
        playerId: player,
        userId: player,
        displayName: `Player ${index + 1}`,
        role: "NONE",
        status: "ACTIVE"
      };
    }
    return {
      ...player,
      status: player.status ?? "ACTIVE",
      role: player.role ?? "NONE"
    };
  });

const getTagRules = (ruleset: Ruleset): TagAcrossTransitRules => {
  if (!ruleset.tagAcrossTransit) {
    throw new Error("Missing tag across transit rules");
  }
  return ruleset.tagAcrossTransit;
};

const getHideSeekRules = (ruleset: Ruleset): HideSeekRules => {
  if (!ruleset.hideSeek) {
    throw new Error("Missing hide seek rules");
  }
  return ruleset.hideSeek;
};

const getClassicRules = (ruleset: Ruleset): ClassicTagRules => {
  if (!ruleset.classicTag) {
    throw new Error("Missing classic tag rules");
  }
  return ruleset.classicTag;
};

const ensurePlayer = (state: MatchState, playerId: string) => {
  const player = getPlayer(state, playerId);
  if (!player) {
    throw new Error(`Unknown player: ${playerId}`);
  }
  return player;
};

const ensureRole = (state: MatchState, playerId: string, role: MatchPlayer["role"]) => {
  const player = ensurePlayer(state, playerId);
  if (player.role !== role) {
    throw new Error(`Action requires role ${role}`);
  }
  return player;
};

const nextSeq = (state: MatchState) => state.audit.lastEventSeq + 1;

const toEvent = (
  state: MatchState,
  draft: DraftEvent,
  fallbackActorId: string,
  fallbackIdempotencyKey: string,
  seqOffset: number,
  now: number
): GameEvent => ({
  id: `evt_${state.matchId}_${nextSeq(state) + seqOffset}`,
  matchId: state.matchId,
  seq: nextSeq(state) + seqOffset,
  type: draft.type,
  serverTimestamp: now,
  actorPlayerId: draft.actorPlayerId ?? fallbackActorId,
  idempotencyKey: draft.idempotencyKey ?? fallbackIdempotencyKey,
  payload: draft.payload
});

const buildChallengeDeck = (content: ContentPack, seed: string) => {
  const ids = content.challenges.map((challenge) => challenge.id);
  return shuffleWithSeed(ids, `deck:${seed}`);
};

const assignTagRoles = (players: MatchPlayer[], runnerId: string): MatchPlayer[] =>
  players.map((player) => ({
    ...player,
    role: player.playerId === runnerId ? "RUNNER" : "CHASER"
  }));

const assignHideSeekRoles = (players: MatchPlayer[], hiderId: string): MatchPlayer[] =>
  players.map((player) => ({
    ...player,
    role: player.playerId === hiderId ? "HIDER" : "SEEKER"
  }));

const assignClassicRoles = (players: MatchPlayer[], taggerId: string): MatchPlayer[] =>
  players.map((player) => ({
    ...player,
    role: player.playerId === taggerId ? "TAGGER" : "CHASER"
  }));

const pickWinLocation = (rules: TagAcrossTransitRules, runnerId: string): Geofence | null => {
  const byRunner = rules.winLocations.find((location) => location.playerId === runnerId);
  if (byRunner) {
    return byRunner;
  }
  return rules.winLocations[0] ?? null;
};

const consumePendingPowerup = (
  tagState: TagModeState,
  appliesTo: "REWARD" | "VETO"
): { tagState: TagModeState; consumed: PowerUpType | null } => {
  if (!tagState.powerupPending || tagState.powerupPending.appliesToNext !== appliesTo) {
    return { tagState, consumed: null };
  }
  return {
    tagState: {
      ...tagState,
      powerupPending: null
    },
    consumed: tagState.powerupPending.type
  };
};

const normalizeValidationType = (value: ChallengeValidationType): ChallengeValidationType => value;

const isChallengeAutoValidated = (params: {
  validationType: ChallengeValidationType;
  elapsedSeconds?: number;
  mediaUploadId?: string;
  qrCode?: string;
}) => {
  const { validationType, elapsedSeconds, mediaUploadId, qrCode } = params;
  if (validationType === "manual_approve") {
    return false;
  }
  if (validationType === "self_certify") {
    return (elapsedSeconds ?? 0) >= 30;
  }
  if (validationType === "photo_upload" || validationType === "video_upload") {
    return Boolean(mediaUploadId);
  }
  if (validationType === "qr_scan") {
    return Boolean(qrCode);
  }
  return false;
};

const resolveQuestionReward = (rules: HideSeekRules, categoryId: string) => {
  const category = rules.questionCategories.find((item) => item.id === categoryId);
  return category?.coinReward ?? 40;
};

const resolveQuestionCooldown = (rules: HideSeekRules, categoryId: string) => {
  const category = rules.questionCategories.find((item) => item.id === categoryId);
  if (category) {
    return category.cooldownSeconds;
  }
  return rules.categoryCooldownSeconds;
};

const createTimer = (
  timerId: string,
  type: MatchTimerType,
  endsAt: number,
  ownerPlayerId?: string,
  metadata: Record<string, unknown> = {}
): MatchTimer => ({
  id: timerId,
  type,
  ownerPlayerId,
  endsAt,
  metadata
});

const buildLifecycleFromMode = (modeState: MatchState["modeState"], now: number): DraftEvent[] => {
  if (modeState.kind === "hide_seek" && modeState.phase === "HIDE" && modeState.phaseEndsAt && modeState.phaseEndsAt <= now) {
    return [
      {
        type: "TIMER_EXPIRED",
        payload: { timerId: `hide_lead_round_${modeState.round}` }
      }
    ];
  }
  return [];
};

const updateAudit = (state: MatchState, event: GameEvent): MatchState => ({
  ...state,
  audit: {
    ...state.audit,
    lastEventSeq: event.seq,
    processedIdempotencyKeys: {
      ...state.audit.processedIdempotencyKeys,
      [event.idempotencyKey]: event.seq
    }
  }
});
export const applyEvent = (current: MatchState, event: GameEvent): MatchState => {
  let state: MatchState = {
    ...current,
    penalties: pruneExpiredPenalties(current.penalties, event.serverTimestamp)
  };

  switch (event.type) {
    case "MATCH_CREATED":
      break;
    case "MATCH_STARTED":
      state = { ...state, state: "ACTIVE" };
      break;
    case "MATCH_PAUSED":
      state = { ...state, state: "PAUSED" };
      break;
    case "MATCH_RESUMED":
      state = { ...state, state: "ACTIVE" };
      break;
    case "MATCH_ENDED":
      state = { ...state, state: "ENDED" };
      break;
    case "PLAYER_JOINED": {
      const payload = event.payload as MatchPlayer;
      if (!state.players.some((player) => player.playerId === payload.playerId)) {
        state = {
          ...state,
          players: [...state.players, payload],
          coins: {
            ...state.coins,
            balances: {
              ...state.coins.balances,
              [payload.playerId]: state.coins.balances[payload.playerId] ?? 0
            }
          }
        };
      }
      break;
    }
    case "PLAYER_ROLE_ASSIGNED": {
      const payload = event.payload as { playerId: string; role: MatchPlayer["role"] };
      state = updatePlayerRoles(state, { [payload.playerId]: payload.role });
      break;
    }
    case "PLAYER_STATUS_CHANGED": {
      const payload = event.payload as { playerId: string; status: MatchPlayer["status"] };
      state = {
        ...state,
        players: state.players.map((player) =>
          player.playerId === payload.playerId ? { ...player, status: payload.status } : player
        )
      };
      break;
    }
    case "LOCATION_PING_ACCEPTED": {
      const payload = event.payload as {
        playerId: string;
        lat: number;
        lon: number;
        accuracy: number;
        timestamp: number;
        source: "gps" | "network" | "manual" | "fused";
        trustScore: number;
      };
      const snapshot = {
        lat: payload.lat,
        lon: payload.lon,
        accuracy: payload.accuracy,
        timestamp: payload.timestamp,
        source: payload.source,
        trustScore: payload.trustScore
      };
      state = {
        ...state,
        location: {
          ...state.location,
          lastKnown: {
            ...state.location.lastKnown,
            [payload.playerId]: snapshot
          },
          trail: {
            ...state.location.trail,
            [payload.playerId]: [...(state.location.trail[payload.playerId] ?? []), snapshot]
          }
        }
      };
      break;
    }
    case "LOCATION_PING_REJECTED":
      break;
    case "LOCATION_TRUST_FLAGGED": {
      const payload = event.payload as { playerId: string; reason: string; timestamp: number };
      state = {
        ...state,
        location: {
          ...state.location,
          trustFlags: [...state.location.trustFlags, payload]
        }
      };
      break;
    }
    case "COIN_TX_POSTED": {
      const payload = event.payload as {
        txId: string;
        playerId: string;
        amount: number;
        reason: string;
        timestamp: number;
      };
      state = {
        ...state,
        coins: applyCoinEntry(state.coins, {
          txId: payload.txId,
          matchId: state.matchId,
          playerId: payload.playerId,
          amount: payload.amount,
          reason: payload.reason,
          timestamp: payload.timestamp,
          relatedEventId: event.id,
          idempotencyKey: event.idempotencyKey
        })
      };
      break;
    }
    case "CHALLENGE_DRAWN": {
      if (state.modeState.kind === "tag_across_transit") {
        const payload = event.payload as ActiveChallenge;
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            activeChallenge: payload,
            drawCount: state.modeState.drawCount + 1
          }
        };
      }
      break;
    }
    case "CHALLENGE_VETOED": {
      if (state.modeState.kind === "tag_across_transit") {
        const payload = event.payload as { lockoutEndsAt: number };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            activeChallenge: null,
            runnerLockoutEndsAt: payload.lockoutEndsAt
          }
        };
      }
      break;
    }
    case "CHALLENGE_COMPLETED": {
      if (state.modeState.kind === "tag_across_transit" && state.modeState.activeChallenge) {
        const payload = event.payload as { status: ActiveChallenge["status"] };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            activeChallenge: {
              ...state.modeState.activeChallenge,
              status: payload.status
            }
          }
        };
      }
      break;
    }
    case "CHALLENGE_APPROVED":
      if (state.modeState.kind === "tag_across_transit") {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            activeChallenge: null
          }
        };
      }
      break;
    case "CHALLENGE_REJECTED":
      if (state.modeState.kind === "tag_across_transit" && state.modeState.activeChallenge) {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            activeChallenge: {
              ...state.modeState.activeChallenge,
              status: "PENDING_APPROVAL"
            }
          }
        };
      }
      break;
    case "POWERUP_PURCHASED":
      if (state.modeState.kind === "tag_across_transit") {
        const payload = event.payload as {
          type: PowerUpType;
          purchasedAt: number;
          appliesToNext: "REWARD" | "VETO";
        };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            powerupPending: payload
          }
        };
      }
      break;
    case "POWERUP_APPLIED":
      if (state.modeState.kind === "tag_across_transit") {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            powerupPending: null
          }
        };
      }
      break;
    case "QUESTION_ASKED": {
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as {
          questionId: string;
          categoryId: string;
          seekerId: string;
          askedAt: number;
          answerBy: number;
        };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            pendingQuestion: payload,
            askedQuestionIds: [...state.modeState.askedQuestionIds, payload.questionId]
          }
        };
      }
      break;
    }
    case "QUESTION_ANSWERED":
      if (state.modeState.kind === "hide_seek") {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            pendingQuestion: null
          }
        };
      }
      break;
    case "QUESTION_CATEGORY_LOCKED": {
      const payload = event.payload as { categoryId: string; unlockAt: number };
      state = {
        ...state,
        cooldowns: {
          ...state.cooldowns,
          category: {
            ...state.cooldowns.category,
            [payload.categoryId]: payload.unlockAt
          }
        }
      };
      if (state.modeState.kind === "hide_seek") {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            questionCategoryCooldowns: {
              ...state.modeState.questionCategoryCooldowns,
              [payload.categoryId]: payload.unlockAt
            }
          }
        };
      }
      break;
    }
    case "QUESTION_CATEGORY_UNLOCKED": {
      const payload = event.payload as { categoryId: string };
      const nextCategory = { ...state.cooldowns.category };
      delete nextCategory[payload.categoryId];
      state = {
        ...state,
        cooldowns: {
          ...state.cooldowns,
          category: nextCategory
        }
      };
      if (state.modeState.kind === "hide_seek") {
        const nextCooldowns = { ...state.modeState.questionCategoryCooldowns };
        delete nextCooldowns[payload.categoryId];
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            questionCategoryCooldowns: nextCooldowns
          }
        };
      }
      break;
    }
    case "CURSE_PURCHASED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as { curseId: string };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            curseInventory: [...state.modeState.curseInventory, payload.curseId]
          }
        };
      }
      break;
    case "CURSE_APPLIED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as HideSeekModeState["activeCurses"][number];
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            curseInventory: state.modeState.curseInventory.filter((id) => id !== payload.curseId),
            activeCurses: [...state.modeState.activeCurses, payload]
          },
          penalties: [
            ...state.penalties,
            ...payload.targetPlayerIds.map<Penalty>((playerId) => ({
              id: `pen_${payload.id}_${playerId}`,
              playerId,
              type:
                payload.effectType === "SEEKER_IMMOBILE_SECONDS"
                  ? "IMMOBILIZED"
                  : payload.effectType === "SEEKER_NO_TRANSIT_X_MIN"
                    ? "NO_TRANSIT"
                    : "SLOW_MODE",
              startsAt: payload.startsAt,
              endsAt: payload.endsAt,
              parameters: payload.parameters
            }))
          ]
        };
      }
      break;
    case "CURSE_EXPIRED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as { id: string };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            activeCurses: state.modeState.activeCurses.filter((curse) => curse.id !== payload.id)
          }
        };
      }
      break;
    case "TAG_CLAIMED":
      if (state.modeState.kind === "tag_across_transit" || state.modeState.kind === "classic_tag") {
        const payload = event.payload as TagModeState["tagClaims"][number];
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            tagClaims: [...state.modeState.tagClaims, payload]
          } as TagModeState | ClassicTagModeState
        };
      }
      break;
    case "TAG_CONFIRMED":
      if (state.modeState.kind === "tag_across_transit" || state.modeState.kind === "classic_tag") {
        const payload = event.payload as { claimId: string };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            tagClaims: state.modeState.tagClaims.map((claim) =>
              claim.claimId === payload.claimId ? { ...claim, status: "CONFIRMED" } : claim
            )
          } as TagModeState | ClassicTagModeState
        };
      }
      break;
    case "TAG_REJECTED":
      if (state.modeState.kind === "tag_across_transit" || state.modeState.kind === "classic_tag") {
        const payload = event.payload as { claimId: string };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            tagClaims: state.modeState.tagClaims.map((claim) =>
              claim.claimId === payload.claimId ? { ...claim, status: "REJECTED" } : claim
            )
          } as TagModeState | ClassicTagModeState
        };
      }
      break;
    case "RUNNER_ROTATED":
      if (state.modeState.kind === "tag_across_transit") {
        const payload = event.payload as {
          nextRunnerId: string;
          chaserIds: string[];
          legStartAt: number;
          runnerHeadStartEndsAt: number | null;
          runnerDestinationGeofence: Geofence | null;
        };
        state = {
          ...updatePlayerRoles(
            state,
            Object.fromEntries(
              state.players.map((player) => [
                player.playerId,
                player.playerId === payload.nextRunnerId ? "RUNNER" : "CHASER"
              ])
            )
          ),
          modeState: {
            ...state.modeState,
            currentRunnerId: payload.nextRunnerId,
            chaserIds: payload.chaserIds,
            legStartAt: payload.legStartAt,
            runnerHeadStartEndsAt: payload.runnerHeadStartEndsAt,
            runnerDestinationGeofence: payload.runnerDestinationGeofence,
            activeChallenge: null,
            runnerLockoutEndsAt: null
          }
        };
      }
      break;
    case "FOUND_CLAIMED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as HideSeekModeState["foundClaims"][number];
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            foundClaims: [...state.modeState.foundClaims, payload]
          }
        };
      }
      break;
    case "FOUND_CONFIRMED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as { claimId: string; hideDurationMs: number };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            foundClaims: state.modeState.foundClaims.map((claim) =>
              claim.claimId === payload.claimId ? { ...claim, status: "CONFIRMED" } : claim
            ),
            hideDurationsMs: [...state.modeState.hideDurationsMs, payload.hideDurationMs]
          }
        };
      }
      break;
    case "FOUND_REJECTED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as { claimId: string };
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            foundClaims: state.modeState.foundClaims.map((claim) =>
              claim.claimId === payload.claimId ? { ...claim, status: "REJECTED" } : claim
            )
          }
        };
      }
      break;
    case "HIDER_ROTATED":
      if (state.modeState.kind === "hide_seek") {
        const payload = event.payload as {
          nextHiderId: string;
          seekerIds: string[];
          round: number;
          hideStartedAt: number;
          phaseEndsAt: number | null;
          roamCenter: { lat: number; lon: number } | null;
        };
        state = {
          ...updatePlayerRoles(
            state,
            Object.fromEntries(
              state.players.map((player) => [
                player.playerId,
                player.playerId === payload.nextHiderId ? "HIDER" : "SEEKER"
              ])
            )
          ),
          modeState: {
            ...state.modeState,
            currentHiderId: payload.nextHiderId,
            seekerIds: payload.seekerIds,
            round: payload.round,
            phase: "HIDE",
            hideStartedAt: payload.hideStartedAt,
            seekStartedAt: null,
            phaseEndsAt: payload.phaseEndsAt,
            hiderStartPoint: payload.roamCenter,
            roam: {
              ...state.modeState.roam,
              center: payload.roamCenter,
              localityLocked: false,
              localityDetectedAt: null
            },
            pendingQuestion: null,
            foundClaims: []
          }
        };
      }
      break;
    case "TIMER_STARTED": {
      const timer = event.payload as MatchTimer;
      state = {
        ...state,
        timers: {
          ...state.timers,
          [timer.id]: timer
        }
      };
      break;
    }
    case "TIMER_PAUSED": {
      const payload = event.payload as { timerId: string; pausedAt: number };
      const timer = state.timers[payload.timerId];
      if (timer) {
        state = {
          ...state,
          timers: {
            ...state.timers,
            [timer.id]: {
              ...timer,
              pausedAt: payload.pausedAt
            }
          }
        };
      }
      break;
    }
    case "TIMER_RESUMED": {
      const payload = event.payload as { timerId: string; endsAt: number };
      const timer = state.timers[payload.timerId];
      if (timer) {
        state = {
          ...state,
          timers: {
            ...state.timers,
            [timer.id]: {
              ...timer,
              endsAt: payload.endsAt,
              pausedAt: undefined
            }
          }
        };
      }
      break;
    }
    case "TIMER_EXPIRED": {
      const payload = event.payload as { timerId: string };
      const nextTimers = { ...state.timers };
      const expiredTimer = nextTimers[payload.timerId];
      delete nextTimers[payload.timerId];
      state = { ...state, timers: nextTimers };

      if (expiredTimer?.type === "VETO_LOCKOUT" && state.modeState.kind === "tag_across_transit") {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            runnerLockoutEndsAt: null
          }
        };
      }
      if (expiredTimer?.type === "HIDE_LEAD" && state.modeState.kind === "hide_seek") {
        state = {
          ...state,
          modeState: {
            ...state.modeState,
            phase: "SEEK",
            seekStartedAt: event.serverTimestamp,
            phaseEndsAt: null
          }
        };
      }
      break;
    }
  }

  return updateAudit(state, event);
};

export const initializeMatchState = (
  matchId: string,
  mode: Ruleset["mode"],
  seed: string,
  playersInput: Array<string | MatchPlayer>,
  ruleset: Ruleset,
  content: ContentPack,
  now = Date.now()
): MatchState => {
  const players = toMatchPlayers(playersInput);
  if (players.length === 0) {
    throw new Error("Match requires at least one player");
  }

  let assignedPlayers = players;
  let modeState: MatchState["modeState"];

  if (mode === "tag_across_transit") {
    const runnerId = players[0].playerId;
    const tagRules = getTagRules(ruleset);
    assignedPlayers = assignTagRoles(players, runnerId);
    modeState = {
      kind: "tag_across_transit",
      currentRunnerId: runnerId,
      chaserIds: assignedPlayers.filter((player) => player.playerId !== runnerId).map((player) => player.playerId),
      legStartAt: now,
      runnerDestinationGeofence: pickWinLocation(tagRules, runnerId),
      runnerHeadStartEndsAt: null,
      runnerLockoutEndsAt: null,
      activeChallenge: null,
      powerupPending: null,
      challengeDeck: buildChallengeDeck(content, seed),
      drawCount: 0,
      tagClaims: []
    };
  } else if (mode === "hide_seek") {
    const hiderId = players[0].playerId;
    const hideRules = getHideSeekRules(ruleset);
    assignedPlayers = assignHideSeekRoles(players, hiderId);
    modeState = {
      kind: "hide_seek",
      round: 1,
      currentHiderId: hiderId,
      seekerIds: assignedPlayers.filter((player) => player.playerId !== hiderId).map((player) => player.playerId),
      phase: "HIDE",
      phaseEndsAt: null,
      hideStartedAt: now,
      seekStartedAt: null,
      hiderStartPoint: null,
      roam: {
        allowed: true,
        center: null,
        radiusMeters: hideRules.roamRadiusMeters,
        localityLocked: false,
        localityDetectedAt: null
      },
      questionCategoryCooldowns: {},
      askedQuestionIds: [],
      pendingQuestion: null,
      activeCurses: [],
      foundClaims: [],
      hideDurationsMs: [],
      curseInventory: []
    };
  } else {
    const taggerId = players[0].playerId;
    assignedPlayers = assignClassicRoles(players, taggerId);
    modeState = {
      kind: "classic_tag",
      currentTaggerId: taggerId,
      tagClaims: [],
      freezeUntilByPlayer: {},
      safeUntilByPlayer: {}
    };
  }

  const allowNegative =
    mode === "tag_across_transit"
      ? getTagRules(ruleset).allowNegativeCoins
      : mode === "hide_seek"
        ? getHideSeekRules(ruleset).allowNegativeCoins
        : getClassicRules(ruleset).allowNegativeCoins;

  return {
    matchId,
    mode,
    rulesetVersion: ruleset.version,
    state: "LOBBY",
    seed,
    players: assignedPlayers,
    coins: {
      ...createLedgerState(allowNegative),
      balances: Object.fromEntries(assignedPlayers.map((player) => [player.playerId, 0]))
    },
    timers: {},
    penalties: [],
    cooldowns: {
      category: {},
      action: {}
    },
    location: {
      lastKnown: {},
      trail: {},
      trustFlags: []
    },
    modeState,
    audit: {
      lastEventSeq: 0,
      createdAt: now,
      processedIdempotencyKeys: {}
    }
  };
};
const buildExpiryEvents = (state: MatchState, now: number): DraftEvent[] => {
  const expiredTimers = listExpiredTimers(state.timers, now);
  const events: DraftEvent[] = [];
  for (const timer of expiredTimers) {
    if (timer.type === "CURSE" && typeof timer.metadata.curseRuntimeId === "string") {
      events.push({
        type: "CURSE_EXPIRED",
        actorPlayerId: SYSTEM_ACTOR_ID,
        idempotencyKey: `expiry:${timer.id}`,
        payload: { id: timer.metadata.curseRuntimeId }
      });
    }
    if (timer.type === "QUESTION_CATEGORY_COOLDOWN" && typeof timer.metadata.categoryId === "string") {
      events.push({
        type: "QUESTION_CATEGORY_UNLOCKED",
        actorPlayerId: SYSTEM_ACTOR_ID,
        idempotencyKey: `expiry:${timer.id}`,
        payload: { categoryId: timer.metadata.categoryId }
      });
    }
    events.push({
      type: "TIMER_EXPIRED",
      actorPlayerId: SYSTEM_ACTOR_ID,
      idempotencyKey: `expiry:${timer.id}`,
      payload: { timerId: timer.id }
    });
  }
  events.push(...buildLifecycleFromMode(state.modeState, now));
  return events;
};

const appendCoinTxDraft = (drafts: DraftEvent[], params: {
  txId: string;
  playerId: string;
  amount: number;
  reason: string;
  timestamp: number;
}) => {
  drafts.push({
    type: "COIN_TX_POSTED",
    payload: params
  });
};

const createTagClaim = (state: MatchState, action: GameAction, runnerId: string, confidence: number) => ({
  claimId: `claim_tag_${state.audit.lastEventSeq + 1}_${action.id}`,
  chaserId: action.actorId,
  runnerId,
  claimedAt: action.timestamp,
  status: "PENDING" as const,
  confidence
});

const createFoundClaim = (state: MatchState, action: GameAction, hiderId: string, confidence: number) => ({
  claimId: `claim_found_${state.audit.lastEventSeq + 1}_${action.id}`,
  seekerId: action.actorId,
  hiderId,
  claimedAt: action.timestamp,
  status: "PENDING" as const,
  confidence
});

const createCurseRuntimeId = (state: MatchState, action: GameAction) =>
  `curse_runtime_${state.audit.lastEventSeq + 1}_${action.id}`;

const ensureCanSpend = (state: MatchState, playerId: string, amount: number) => {
  if (!canSpend(state.coins, playerId, amount) && !state.coins.allowNegative) {
    throw new Error("Insufficient coins");
  }
};

const chooseNextRunner = (state: MatchState, currentRunnerId: string) => {
  const players = state.players.map((player) => player.playerId);
  const index = players.findIndex((id) => id === currentRunnerId);
  if (index === -1) {
    return players[0];
  }
  return players[(index + 1) % players.length];
};

const chooseNextHider = (state: MatchState, currentHiderId: string) => {
  const players = state.players.map((player) => player.playerId);
  const index = players.findIndex((id) => id === currentHiderId);
  if (index === -1) {
    return players[0];
  }
  return players[(index + 1) % players.length];
};

const getDeterministicRoll = (state: MatchState, action: GameAction) => {
  const rng = createRng(`d6:${state.seed}:${state.audit.lastEventSeq}:${action.idempotencyKey}`);
  return Math.floor(rng() * 6) + 1;
};

const getChallengeByCardId = (content: ContentPack, cardId: string): ChallengeCard => {
  const challenge = content.challenges.find((item) => item.id === cardId);
  if (!challenge) {
    throw new Error(`Challenge not found: ${cardId}`);
  }
  return challenge;
};

const getCurseById = (content: ContentPack, curseId: string): CurseCard => {
  const curse = content.curses.find((item) => item.id === curseId);
  if (!curse) {
    throw new Error(`Curse not found: ${curseId}`);
  }
  return curse;
};
export const applyAction = (
  current: MatchState,
  action: GameAction,
  context: EngineContext,
  now: number
): EngineOutput => {
  if (current.audit.processedIdempotencyKeys[action.idempotencyKey]) {
    return {
      state: current,
      events: [],
      noop: true,
      reason: "idempotent_replay"
    };
  }

  let state = {
    ...current,
    penalties: pruneExpiredPenalties(current.penalties, now)
  };

  ensureActionAllowedForState(state, action);

  const drafts: DraftEvent[] = [];
  drafts.push(...buildExpiryEvents(state, now));

  switch (action.type) {
    case "JOIN_MATCH": {
      if (state.state !== "LOBBY") {
        throw new Error("Players can only join during lobby");
      }
      const payload = action.payload as ActionPayload<"JOIN_MATCH">;
      drafts.push({
        type: "PLAYER_JOINED",
        payload: {
          playerId: payload.playerId,
          userId: payload.userId,
          displayName: payload.displayName,
          teamId: payload.teamId,
          role: "NONE",
          status: "ACTIVE"
        }
      });
      break;
    }
    case "START_MATCH": {
      if (state.state !== "LOBBY" && state.state !== "COUNTDOWN") {
        throw new Error("Match already started");
      }
      drafts.push({
        type: "MATCH_STARTED",
        payload: { state: "ACTIVE" }
      });

      if (state.modeState.kind === "tag_across_transit") {
        const rules = getTagRules(context.ruleset);
        const runnerId = state.modeState.currentRunnerId;
        const chaserIds = state.players.filter((player) => player.playerId !== runnerId).map((player) => player.playerId);
        for (const player of state.players) {
          drafts.push({
            type: "PLAYER_ROLE_ASSIGNED",
            payload: {
              playerId: player.playerId,
              role: player.playerId === runnerId ? "RUNNER" : "CHASER"
            }
          });
        }
        const headStartEndsAt = now + rules.headStartSeconds * 1000;
        drafts.push({
          type: "RUNNER_ROTATED",
          payload: {
            nextRunnerId: runnerId,
            chaserIds,
            legStartAt: now,
            runnerHeadStartEndsAt: headStartEndsAt,
            runnerDestinationGeofence: pickWinLocation(rules, runnerId)
          }
        });
        drafts.push({
          type: "TIMER_STARTED",
          payload: createTimer(
            `timer_head_start_${nextSeq(state)}`,
            "HEAD_START",
            headStartEndsAt,
            runnerId,
            { runnerId }
          )
        });
      } else if (state.modeState.kind === "hide_seek") {
        const rules = getHideSeekRules(context.ruleset);
        const hiderId = state.modeState.currentHiderId;
        const seekers = state.players.filter((player) => player.playerId !== hiderId).map((player) => player.playerId);
        for (const player of state.players) {
          drafts.push({
            type: "PLAYER_ROLE_ASSIGNED",
            payload: {
              playerId: player.playerId,
              role: player.playerId === hiderId ? "HIDER" : "SEEKER"
            }
          });
        }
        const hideEndsAt = now + rules.hideLeadSeconds * 1000;
        drafts.push({
          type: "HIDER_ROTATED",
          payload: {
            nextHiderId: hiderId,
            seekerIds: seekers,
            round: state.modeState.round,
            hideStartedAt: now,
            phaseEndsAt: hideEndsAt,
            roamCenter: state.location.lastKnown[hiderId]
              ? {
                  lat: state.location.lastKnown[hiderId].lat,
                  lon: state.location.lastKnown[hiderId].lon
                }
              : null
          }
        });
        drafts.push({
          type: "TIMER_STARTED",
          payload: createTimer(
            `timer_hide_lead_${state.modeState.round}`,
            "HIDE_LEAD",
            hideEndsAt,
            hiderId
          )
        });
      } else {
        const rules = getClassicRules(context.ruleset);
        const taggerId = state.modeState.currentTaggerId;
        for (const player of state.players) {
          drafts.push({
            type: "PLAYER_ROLE_ASSIGNED",
            payload: {
              playerId: player.playerId,
              role: player.playerId === taggerId ? "TAGGER" : "CHASER"
            }
          });
          if (player.playerId === taggerId && rules.safeTimeSeconds > 0) {
            const safeUntil = now + rules.safeTimeSeconds * 1000;
            drafts.push({
              type: "TIMER_STARTED",
              payload: createTimer(`timer_safe_${player.playerId}`, "SAFE_PERIOD", safeUntil, player.playerId)
            });
          }
        }
      }
      break;
    }
    case "PAUSE_MATCH": {
      drafts.push({
        type: "MATCH_PAUSED",
        payload: {}
      });
      for (const timer of Object.values(state.timers)) {
        drafts.push({
          type: "TIMER_PAUSED",
          payload: {
            timerId: timer.id,
            pausedAt: now
          }
        });
      }
      break;
    }
    case "RESUME_MATCH": {
      drafts.push({
        type: "MATCH_RESUMED",
        payload: {}
      });
      for (const timer of Object.values(state.timers)) {
        if (!timer.pausedAt) {
          continue;
        }
        const pausedDuration = now - timer.pausedAt;
        drafts.push({
          type: "TIMER_RESUMED",
          payload: {
            timerId: timer.id,
            endsAt: timer.endsAt + pausedDuration
          }
        });
      }
      break;
    }
    case "END_MATCH": {
      drafts.push({
        type: "MATCH_ENDED",
        payload: {}
      });
      break;
    }
    case "SEND_LOCATION_PING": {
      const payload = action.payload as ActionPayload<"SEND_LOCATION_PING">;
      if (payload.accuracy > 75) {
        drafts.push({
          type: "LOCATION_PING_REJECTED",
          payload: {
            playerId: action.actorId,
            accuracy: payload.accuracy,
            reason: "accuracy_threshold_exceeded"
          }
        });
      } else {
        const trustScore = payload.trustScore ?? 1;
        drafts.push({
          type: "LOCATION_PING_ACCEPTED",
          payload: {
            playerId: action.actorId,
            lat: payload.lat,
            lon: payload.lon,
            accuracy: payload.accuracy,
            timestamp: payload.timestamp,
            source: payload.source,
            trustScore
          }
        });
        if (trustScore < 0.5) {
          drafts.push({
            type: "LOCATION_TRUST_FLAGGED",
            payload: {
              playerId: action.actorId,
              reason: "low_trust_score",
              timestamp: payload.timestamp
            }
          });
        }
        if (state.modeState.kind === "tag_across_transit" && action.actorId === state.modeState.currentRunnerId && state.modeState.runnerDestinationGeofence) {
          const inside = isWithinRadius(
            { lat: payload.lat, lon: payload.lon },
            {
              lat: state.modeState.runnerDestinationGeofence.center.lat,
              lon: state.modeState.runnerDestinationGeofence.center.lon
            },
            state.modeState.runnerDestinationGeofence.radiusMeters
          );
          if (inside) {
            drafts.push({
              type: "MATCH_ENDED",
              payload: {
                winnerPlayerId: action.actorId,
                reason: "destination_reached"
              }
            });
          }
        }
      }
      break;
    }
    case "DRAW_CHALLENGE": {
      if (state.modeState.kind !== "tag_across_transit") {
        throw new Error("Draw challenge is only valid in tag mode");
      }
      ensureRole(state, action.actorId, "RUNNER");
      if (state.modeState.activeChallenge) {
        throw new Error("Runner already has active challenge");
      }
      if (state.modeState.runnerLockoutEndsAt && state.modeState.runnerLockoutEndsAt > now) {
        throw new Error("Runner is in veto lockout");
      }
      if (hasActivePenalty(state.penalties, action.actorId, "VETO_LOCKOUT", now)) {
        throw new Error("Runner has active lockout penalty");
      }
      const cardId = state.modeState.challengeDeck[state.modeState.drawCount % state.modeState.challengeDeck.length];
      const card = getChallengeByCardId(context.content, cardId);
      drafts.push({
        type: "CHALLENGE_DRAWN",
        payload: {
          cardId: card.id,
          prompt: card.prompt,
          rewardCoins: card.rewardCoins,
          validationType: card.validationType,
          drawnAt: now,
          status: "ACTIVE"
        }
      });
      break;
    }
    case "VETO_CHALLENGE": {
      if (state.modeState.kind !== "tag_across_transit") {
        throw new Error("Veto challenge is only valid in tag mode");
      }
      ensureRole(state, action.actorId, "RUNNER");
      const activeChallenge = state.modeState.activeChallenge;
      if (!activeChallenge) {
        throw new Error("No active challenge to veto");
      }
      const rules = getTagRules(context.ruleset);
      const consumed = consumePendingPowerup(state.modeState, "VETO");
      const multiplier = consumed.consumed === "DOUBLE_NEXT_VETO" ? 2 : 1;
      const lockoutEndsAt = now + rules.vetoLockoutSeconds * multiplier * 1000;
      drafts.push({
        type: "CHALLENGE_VETOED",
        payload: {
          cardId: activeChallenge.cardId,
          lockoutEndsAt
        }
      });
      drafts.push({
        type: "TIMER_STARTED",
        payload: createTimer(
          `timer_veto_${nextSeq(state)}`,
          "VETO_LOCKOUT",
          lockoutEndsAt,
          action.actorId
        )
      });
      if (consumed.consumed) {
        drafts.push({
          type: "POWERUP_APPLIED",
          payload: {
            type: consumed.consumed,
            appliesTo: "VETO"
          }
        });
      }
      break;
    }
    case "SUBMIT_CHALLENGE_COMPLETION": {
      if (state.modeState.kind !== "tag_across_transit") {
        throw new Error("Challenge completion is only valid in tag mode");
      }
      ensureRole(state, action.actorId, "RUNNER");
      const challenge = state.modeState.activeChallenge;
      if (!challenge) {
        throw new Error("No active challenge");
      }

      const typedPayload = action.payload as ActionPayload<"SUBMIT_CHALLENGE_COMPLETION">;
      const validationType = normalizeValidationType(typedPayload.validationType);
      const autoValidated = isChallengeAutoValidated({
        validationType,
        elapsedSeconds: typedPayload.elapsedSeconds,
        mediaUploadId: typedPayload.mediaUploadId,
        qrCode: typedPayload.qrCode
      });
      const status = autoValidated ? "COMPLETED" : "PENDING_APPROVAL";
      drafts.push({
        type: "CHALLENGE_COMPLETED",
        payload: {
          cardId: challenge.cardId,
          submittedAt: now,
          status
        }
      });

      if (autoValidated) {
        const consumed = consumePendingPowerup(state.modeState, "REWARD");
        const multiplier = consumed.consumed === "DOUBLE_NEXT_REWARD" ? 2 : 1;
        const rewardCoins = challenge.rewardCoins * multiplier;
        drafts.push({
          type: "CHALLENGE_APPROVED",
          payload: {
            cardId: challenge.cardId,
            rewardCoins
          }
        });
        appendCoinTxDraft(drafts, {
          txId: `tx_reward_${action.id}`,
          playerId: action.actorId,
          amount: rewardCoins,
          reason: "challenge_approved",
          timestamp: now
        });
        if (consumed.consumed) {
          drafts.push({
            type: "POWERUP_APPLIED",
            payload: {
              type: consumed.consumed,
              appliesTo: "REWARD"
            }
          });
        }
      }
      break;
    }
    case "BUY_POWERUP": {
      if (state.modeState.kind !== "tag_across_transit") {
        throw new Error("Powerups are only valid in tag mode");
      }
      ensureRole(state, action.actorId, "RUNNER");
      const rules = getTagRules(context.ruleset);
      const payload = action.payload as ActionPayload<"BUY_POWERUP">;
      if (!rules.powerupTypes.includes(payload.powerupType)) {
        throw new Error("Powerup type not allowed by ruleset");
      }
      if (state.modeState.powerupPending && !rules.allowPowerupStacking) {
        throw new Error("A powerup is already pending");
      }
      ensureCanSpend(state, action.actorId, rules.powerupCostCoins);
      appendCoinTxDraft(drafts, {
        txId: `tx_powerup_${action.id}`,
        playerId: action.actorId,
        amount: -Math.abs(rules.powerupCostCoins),
        reason: `buy_powerup_${payload.powerupType.toLowerCase()}`,
        timestamp: now
      });
      drafts.push({
        type: "POWERUP_PURCHASED",
        payload: {
          type: payload.powerupType,
          purchasedAt: now,
          appliesToNext: payload.appliesTo
        }
      });
      break;
    }
    case "APPLY_POWERUP": {
      if (state.modeState.kind !== "tag_across_transit") {
        throw new Error("Powerups are only valid in tag mode");
      }
      ensureRole(state, action.actorId, "RUNNER");
      if (!state.modeState.powerupPending) {
        throw new Error("No pending powerup to apply");
      }
      drafts.push({
        type: "POWERUP_APPLIED",
        payload: {
          type: state.modeState.powerupPending.type,
          appliesTo: state.modeState.powerupPending.appliesToNext
        }
      });
      break;
    }
    case "CLAIM_TAG": {
      if (state.modeState.kind === "tag_across_transit") {
        ensureRole(state, action.actorId, "CHASER");
        if (state.modeState.runnerHeadStartEndsAt && now < state.modeState.runnerHeadStartEndsAt) {
          throw new Error("Head start still active");
        }
        const payload = action.payload as ActionPayload<"CLAIM_TAG">;
        const runnerId = payload.runnerId ?? state.modeState.currentRunnerId;
        const runnerLoc = state.location.lastKnown[runnerId];
        const chaserLoc = state.location.lastKnown[action.actorId];
        const rules = getTagRules(context.ruleset);
        if (!isWithinRadius(runnerLoc ?? null, chaserLoc ?? null, rules.tagRadiusMeters)) {
          throw new Error("Tag claim failed GPS validation");
        }
        drafts.push({
          type: "TAG_CLAIMED",
          payload: createTagClaim(state, action, runnerId, payload.confidence)
        });
      } else if (state.modeState.kind === "classic_tag") {
        const payload = action.payload as ActionPayload<"CLAIM_TAG">;
        const runnerId = payload.runnerId ?? state.modeState.currentTaggerId;
        drafts.push({
          type: "TAG_CLAIMED",
          payload: createTagClaim(state, action, runnerId, payload.confidence)
        });
      } else {
        throw new Error("Tag claim not valid in this mode");
      }
      break;
    }
    case "CONFIRM_TAG": {
      if (state.modeState.kind !== "tag_across_transit" && state.modeState.kind !== "classic_tag") {
        throw new Error("Tag confirmation not valid in this mode");
      }
      const payload = action.payload as ActionPayload<"CONFIRM_TAG">;
      const claim = state.modeState.tagClaims.find((item) => item.claimId === payload.claimId);
      if (!claim || claim.status !== "PENDING") {
        throw new Error("Pending claim not found");
      }
      if (!payload.approved) {
        drafts.push({
          type: "TAG_REJECTED",
          payload: {
            claimId: claim.claimId
          }
        });
        break;
      }

      drafts.push({
        type: "TAG_CONFIRMED",
        payload: {
          claimId: claim.claimId
        }
      });

      if (state.modeState.kind === "tag_across_transit") {
        const rules = getTagRules(context.ruleset);
        const nextRunnerId =
          rules.runnerRotation === "MANUAL"
            ? claim.runnerId
            : rules.runnerRotation === "AFTER_TAG"
              ? claim.chaserId
              : chooseNextRunner(state, claim.runnerId);
        const chaserIds = state.players
          .filter((player) => player.playerId !== nextRunnerId)
          .map((player) => player.playerId);
        const runnerHeadStartEndsAt = now + rules.headStartSeconds * 1000;
        drafts.push({
          type: "RUNNER_ROTATED",
          payload: {
            nextRunnerId,
            chaserIds,
            legStartAt: now,
            runnerHeadStartEndsAt,
            runnerDestinationGeofence: pickWinLocation(rules, nextRunnerId)
          }
        });
        drafts.push({
          type: "TIMER_STARTED",
          payload: createTimer(
            `timer_head_start_${nextSeq(state)}_${nextRunnerId}`,
            "HEAD_START",
            runnerHeadStartEndsAt,
            nextRunnerId
          )
        });
      } else {
        const claimTarget = claim.chaserId;
        drafts.push({
          type: "RUNNER_ROTATED",
          payload: {
            nextRunnerId: claimTarget,
            chaserIds: state.players
              .filter((player) => player.playerId !== claimTarget)
              .map((player) => player.playerId),
            legStartAt: now,
            runnerHeadStartEndsAt: null,
            runnerDestinationGeofence: null
          }
        });
      }
      break;
    }
    case "START_HIDE_PHASE": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Hide phase only valid in hide seek mode");
      }
      const rules = getHideSeekRules(context.ruleset);
      const hideEndsAt = now + rules.hideLeadSeconds * 1000;
      drafts.push({
        type: "TIMER_STARTED",
        payload: createTimer(
          `timer_hide_lead_${state.modeState.round}_${nextSeq(state)}`,
          "HIDE_LEAD",
          hideEndsAt,
          state.modeState.currentHiderId
        )
      });
      drafts.push({
        type: "HIDER_ROTATED",
        payload: {
          nextHiderId: state.modeState.currentHiderId,
          seekerIds: state.modeState.seekerIds,
          round: state.modeState.round,
          hideStartedAt: now,
          phaseEndsAt: hideEndsAt,
          roamCenter: state.location.lastKnown[state.modeState.currentHiderId]
            ? {
                lat: state.location.lastKnown[state.modeState.currentHiderId].lat,
                lon: state.location.lastKnown[state.modeState.currentHiderId].lon
              }
            : null
        }
      });
      break;
    }
    case "START_SEEK_PHASE": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Seek phase only valid in hide seek mode");
      }
      drafts.push({
        type: "TIMER_EXPIRED",
        payload: {
          timerId: `manual_hide_to_seek_${nextSeq(state)}`
        }
      });
      break;
    }
    case "ASK_QUESTION": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Questions only valid in hide seek mode");
      }
      if (state.modeState.phase !== "SEEK") {
        throw new Error("Questions are only allowed during SEEK phase");
      }
      ensureRole(state, action.actorId, "SEEKER");
      const rules = getHideSeekRules(context.ruleset);
      const payload = action.payload as ActionPayload<"ASK_QUESTION">;
      const categoryId = payload.categoryId;
      const unlockAt = state.modeState.questionCategoryCooldowns[categoryId] ?? 0;
      if (unlockAt > now) {
        throw new Error("Question category is on cooldown");
      }
      const questionId = payload.questionId ?? `q_${categoryId}_${now}`;
      if (state.modeState.askedQuestionIds.includes(questionId)) {
        throw new Error("Question already asked this round");
      }

      const cooldownSeconds = resolveQuestionCooldown(rules, categoryId);
      const categoryUnlockAt = now + cooldownSeconds * 1000;
      drafts.push({
        type: "QUESTION_ASKED",
        payload: {
          questionId,
          categoryId,
          seekerId: action.actorId,
          askedAt: now,
          answerBy: now + rules.responseTimeoutSeconds * 1000
        }
      });
      drafts.push({
        type: "QUESTION_CATEGORY_LOCKED",
        payload: {
          categoryId,
          unlockAt: categoryUnlockAt
        }
      });
      drafts.push({
        type: "TIMER_STARTED",
        payload: createTimer(
          `timer_q_cooldown_${categoryId}_${nextSeq(state)}`,
          "QUESTION_CATEGORY_COOLDOWN",
          categoryUnlockAt,
          undefined,
          { categoryId }
        )
      });
      const reward = resolveQuestionReward(rules, categoryId);
      appendCoinTxDraft(drafts, {
        txId: `tx_question_reward_${action.id}`,
        playerId: state.modeState.currentHiderId,
        amount: reward,
        reason: "question_reward",
        timestamp: now
      });
      break;
    }
    case "ANSWER_QUESTION": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Question answers only valid in hide seek mode");
      }
      ensureRole(state, action.actorId, "HIDER");
      if (!state.modeState.pendingQuestion) {
        throw new Error("No pending question");
      }
      const payload = action.payload as ActionPayload<"ANSWER_QUESTION">;
      if (state.modeState.pendingQuestion.questionId !== payload.questionId) {
        throw new Error("Question id mismatch");
      }
      if (state.modeState.pendingQuestion.answerBy < now) {
        throw new Error("Question response timed out");
      }
      drafts.push({
        type: "QUESTION_ANSWERED",
        payload: {
          questionId: payload.questionId,
          answer: payload.answer,
          truthful: payload.truthful
        }
      });
      break;
    }
    case "BUY_CURSE": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Curse purchase only valid in hide seek mode");
      }
      ensureRole(state, action.actorId, "HIDER");
      const payload = action.payload as ActionPayload<"BUY_CURSE">;
      const curse = getCurseById(context.content, payload.curseId);
      ensureCanSpend(state, action.actorId, curse.costCoins);
      appendCoinTxDraft(drafts, {
        txId: `tx_buy_curse_${action.id}`,
        playerId: action.actorId,
        amount: -Math.abs(curse.costCoins),
        reason: `buy_curse_${curse.id}`,
        timestamp: now
      });
      drafts.push({
        type: "CURSE_PURCHASED",
        payload: {
          curseId: curse.id
        }
      });
      break;
    }
    case "PLAY_CURSE": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Curse play only valid in hide seek mode");
      }
      ensureRole(state, action.actorId, "HIDER");
      const payload = action.payload as ActionPayload<"PLAY_CURSE">;
      const curse = getCurseById(context.content, payload.curseId);
      if (!state.modeState.curseInventory.includes(curse.id)) {
        throw new Error("Curse not in inventory");
      }
      const roll = getDeterministicRoll(state, action);
      const catalogEntry = getHideSeekRules(context.ruleset).curseCatalog.find((item) => item.id === curse.id);
      const multiplier = 1 + (catalogEntry?.severityMultiplierPerPip ?? 0.25) * (roll - 1);
      const durationSeconds = Math.max(1, Math.round(curse.baseDurationSeconds * multiplier));
      const endsAt = now + durationSeconds * 1000;
      const targetPlayerIds = payload.targetPlayerIds.length > 0 ? payload.targetPlayerIds : state.modeState.seekerIds;
      const runtimeId = createCurseRuntimeId(state, action);
      drafts.push({
        type: "CURSE_APPLIED",
        payload: {
          id: runtimeId,
          curseId: curse.id,
          effectType: curse.effectType,
          targetPlayerIds,
          startsAt: now,
          endsAt,
          severityRoll: roll,
          parameters: curse.parameters
        }
      });
      drafts.push({
        type: "TIMER_STARTED",
        payload: createTimer(
          `timer_curse_${runtimeId}`,
          "CURSE",
          endsAt,
          action.actorId,
          {
            curseRuntimeId: runtimeId
          }
        )
      });
      break;
    }
    case "CLAIM_FOUND": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Found claim only valid in hide seek mode");
      }
      ensureRole(state, action.actorId, "SEEKER");
      const payload = action.payload as ActionPayload<"CLAIM_FOUND">;
      const hiderId = payload.hiderId ?? state.modeState.currentHiderId;
      drafts.push({
        type: "FOUND_CLAIMED",
        payload: createFoundClaim(state, action, hiderId, payload.confidence)
      });
      break;
    }
    case "CONFIRM_FOUND": {
      if (state.modeState.kind !== "hide_seek") {
        throw new Error("Found confirm only valid in hide seek mode");
      }
      const payload = action.payload as ActionPayload<"CONFIRM_FOUND">;
      const claim = state.modeState.foundClaims.find((item) => item.claimId === payload.claimId);
      if (!claim || claim.status !== "PENDING") {
        throw new Error("Pending found claim not found");
      }
      if (!payload.approved) {
        drafts.push({
          type: "FOUND_REJECTED",
          payload: {
            claimId: claim.claimId
          }
        });
        break;
      }
      const nextHiderId = chooseNextHider(state, state.modeState.currentHiderId);
      const seekerIds = state.players.filter((player) => player.playerId !== nextHiderId).map((player) => player.playerId);
      const rules = getHideSeekRules(context.ruleset);
      const hideEndsAt = now + rules.hideLeadSeconds * 1000;
      drafts.push({
        type: "FOUND_CONFIRMED",
        payload: {
          claimId: claim.claimId,
          hideDurationMs: state.modeState.seekStartedAt ? now - state.modeState.seekStartedAt : 0
        }
      });
      drafts.push({
        type: "HIDER_ROTATED",
        payload: {
          nextHiderId,
          seekerIds,
          round: state.modeState.round + 1,
          hideStartedAt: now,
          phaseEndsAt: hideEndsAt,
          roamCenter: state.location.lastKnown[nextHiderId]
            ? {
                lat: state.location.lastKnown[nextHiderId].lat,
                lon: state.location.lastKnown[nextHiderId].lon
              }
            : null
        }
      });
      drafts.push({
        type: "TIMER_STARTED",
        payload: createTimer(
          `timer_hide_lead_${state.modeState.round + 1}_${nextSeq(state)}`,
          "HIDE_LEAD",
          hideEndsAt,
          nextHiderId
        )
      });
      break;
    }
    case "OPTIONAL_DRAW_MICRO_CHALLENGE": {
      if (state.modeState.kind !== "classic_tag") {
        throw new Error("Micro challenges only valid in classic mode");
      }
      const rules = getClassicRules(context.ruleset);
      if (!rules.allowCoinMiniChallenges) {
        throw new Error("Micro challenges disabled");
      }
      const payload = action.payload as ActionPayload<"OPTIONAL_DRAW_MICRO_CHALLENGE">;
      const cardId =
        payload.cardId ??
        context.content.challenges[
          Math.floor(createRng(`classic:${state.seed}:${action.id}`)() * context.content.challenges.length)
        ]?.id;
      if (!cardId) {
        throw new Error("No challenges available");
      }
      const card = getChallengeByCardId(context.content, cardId);
      drafts.push({
        type: "CHALLENGE_DRAWN",
        payload: {
          cardId: card.id,
          prompt: card.prompt,
          rewardCoins: card.rewardCoins,
          validationType: card.validationType,
          drawnAt: now,
          status: "ACTIVE",
          micro: true
        }
      });
      break;
    }
  }

  const events = drafts.map((draft, index) =>
    toEvent(state, draft, action.actorId, action.idempotencyKey, index, now)
  );

  for (const event of events) {
    state = applyEvent(state, event);
  }

  return { state, events };
};
