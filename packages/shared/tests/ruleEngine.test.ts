import { describe, expect, it } from "vitest";
import { sampleContentPack } from "../src/content/sampleContent";
import { applyAction, initializeMatchState } from "../src/engine/engine";
import { updateDwellState } from "../src/engine/utils";
import { GameAction } from "../src/schemas/action";
import { Ruleset } from "../src/schemas/ruleset";

const now = Date.now();

const tagRuleset: Ruleset = {
  id: "ruleset_tag_1",
  name: "Tag Rules",
  version: 1,
  mode: "tag_across_transit",
  createdAt: now,
  updatedAt: now,
  tagAcrossTransit: {
    headStartSeconds: 0,
    vetoLockoutSeconds: 1800,
    powerupCostCoins: 250,
    powerupTypes: ["DOUBLE_NEXT_REWARD", "DOUBLE_NEXT_VETO", "TRACKER_OFF_X_MIN"],
    tagRadiusMeters: 60,
    tagDwellSeconds: 10,
    revealPolicy: {
      opponents: "fuzzy",
      delaySeconds: 120,
      fuzzMeters: 200,
      windows: [],
      perPlayer: {},
      perTeam: {}
    },
    transportCostModel: "NONE",
    transportCostPerMinuteCoins: 0,
    transportCostPerBoardingCoins: 0,
    runnerRotation: "AFTER_TAG",
    winLocations: [],
    winCondition: "REACH_DESTINATION",
    roundTimeLimitSeconds: 7200,
    allowPowerupStacking: false,
    allowNegativeCoins: false
  }
};

const hideSeekRuleset: Ruleset = {
  id: "ruleset_hide_1",
  name: "Hide Rules",
  version: 1,
  mode: "hide_seek",
  createdAt: now,
  updatedAt: now,
  hideSeek: {
    hideLeadSeconds: 60,
    roamRadiusMeters: 805,
    foundRadiusMeters: 45,
    dwellSeconds: 8,
    questionCategories: [
      { id: "geography", coinReward: 40, cooldownSeconds: 120 }
    ],
    categoryCooldownSeconds: 120,
    precisionCategoryCooldownSeconds: 180,
    transportConstraints: "RAIL_ONLY",
    curseCatalog: [],
    responseTimeoutSeconds: 90,
    localityThresholdMeters: 1000,
    allowNegativeCoins: false
  }
};

const baseAction = (
  overrides: Partial<GameAction> & Pick<GameAction, "type" | "actorId" | "matchId">
): GameAction => ({
  id: overrides.id ?? `action_${Math.random().toString(36).slice(2, 8)}`,
  type: overrides.type,
  matchId: overrides.matchId,
  actorId: overrides.actorId,
  idempotencyKey: overrides.idempotencyKey ?? `idem_${Math.random().toString(36).slice(2, 10)}`,
  timestamp: overrides.timestamp ?? now,
  payload: (overrides.payload ?? {}) as any
});

describe("rule engine", () => {
  it("veto starts lockout, blocks draw, then allows draw after expiry", () => {
    let state = initializeMatchState(
      "match_tag_1",
      "tag_across_transit",
      "seed_tag",
      ["player_runner", "player_chaser"],
      tagRuleset,
      sampleContentPack,
      now
    );

    state = applyAction(
      state,
      baseAction({
        type: "START_MATCH",
        actorId: "system0",
        matchId: "match_tag_1",
        timestamp: now
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now
    ).state;

    state = applyAction(
      state,
      baseAction({
        type: "DRAW_CHALLENGE",
        actorId: "player_runner",
        matchId: "match_tag_1",
        timestamp: now + 1_000
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 1_000
    ).state;

    state = applyAction(
      state,
      baseAction({
        type: "VETO_CHALLENGE",
        actorId: "player_runner",
        matchId: "match_tag_1",
        timestamp: now + 2_000
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 2_000
    ).state;

    expect(() =>
      applyAction(
        state,
        baseAction({
          type: "DRAW_CHALLENGE",
          actorId: "player_runner",
          matchId: "match_tag_1",
          timestamp: now + 10_000
        }),
        { ruleset: tagRuleset, content: sampleContentPack },
        now + 10_000
      )
    ).toThrow("Runner is in veto lockout");

    const afterLockout = now + 2_000 + tagRuleset.tagAcrossTransit.vetoLockoutSeconds * 1000 + 1;
    const output = applyAction(
      state,
      baseAction({
        type: "DRAW_CHALLENGE",
        actorId: "player_runner",
        matchId: "match_tag_1",
        timestamp: afterLockout
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      afterLockout
    );

    expect(output.state.modeState.kind).toBe("tag_across_transit");
    if (output.state.modeState.kind === "tag_across_transit") {
      expect(output.state.modeState.activeChallenge).not.toBeNull();
    }
  });

  it("powerups double next reward or next veto duration", () => {
    let rewardState = initializeMatchState(
      "match_tag_2",
      "tag_across_transit",
      "seed_tag_2",
      ["runner", "chaser"],
      tagRuleset,
      sampleContentPack,
      now
    );

    rewardState = {
      ...rewardState,
      coins: {
        ...rewardState.coins,
        balances: {
          ...rewardState.coins.balances,
          runner: 1000
        }
      }
    };

    rewardState = applyAction(
      rewardState,
      baseAction({
        type: "START_MATCH",
        actorId: "system0",
        matchId: "match_tag_2",
        timestamp: now
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now
    ).state;

    rewardState = applyAction(
      rewardState,
      baseAction({
        type: "BUY_POWERUP",
        actorId: "runner",
        matchId: "match_tag_2",
        payload: { powerupType: "DOUBLE_NEXT_REWARD", appliesTo: "REWARD" },
        timestamp: now + 10
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 10
    ).state;

    rewardState = applyAction(
      rewardState,
      baseAction({
        type: "DRAW_CHALLENGE",
        actorId: "runner",
        matchId: "match_tag_2",
        timestamp: now + 20
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 20
    ).state;

    const rewardCoins =
      rewardState.modeState.kind === "tag_across_transit" && rewardState.modeState.activeChallenge
        ? rewardState.modeState.activeChallenge.rewardCoins
        : 0;

    rewardState = applyAction(
      rewardState,
      baseAction({
        type: "SUBMIT_CHALLENGE_COMPLETION",
        actorId: "runner",
        matchId: "match_tag_2",
        payload: { validationType: "self_certify", elapsedSeconds: 40 },
        timestamp: now + 30
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 30
    ).state;

    expect(rewardState.coins.balances.runner).toBe(1000 - 250 + rewardCoins * 2);

    let vetoState = initializeMatchState(
      "match_tag_3",
      "tag_across_transit",
      "seed_tag_3",
      ["runner", "chaser"],
      tagRuleset,
      sampleContentPack,
      now
    );
    vetoState = {
      ...vetoState,
      coins: {
        ...vetoState.coins,
        balances: {
          ...vetoState.coins.balances,
          runner: 1000
        }
      }
    };

    vetoState = applyAction(
      vetoState,
      baseAction({
        type: "START_MATCH",
        actorId: "system0",
        matchId: "match_tag_3",
        timestamp: now
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now
    ).state;
    vetoState = applyAction(
      vetoState,
      baseAction({
        type: "BUY_POWERUP",
        actorId: "runner",
        matchId: "match_tag_3",
        payload: { powerupType: "DOUBLE_NEXT_VETO", appliesTo: "VETO" },
        timestamp: now + 10
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 10
    ).state;
    vetoState = applyAction(
      vetoState,
      baseAction({
        type: "DRAW_CHALLENGE",
        actorId: "runner",
        matchId: "match_tag_3",
        timestamp: now + 20
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 20
    ).state;
    vetoState = applyAction(
      vetoState,
      baseAction({
        type: "VETO_CHALLENGE",
        actorId: "runner",
        matchId: "match_tag_3",
        timestamp: now + 30
      }),
      { ruleset: tagRuleset, content: sampleContentPack },
      now + 30
    ).state;

    if (vetoState.modeState.kind !== "tag_across_transit") {
      throw new Error("Expected tag mode");
    }
    expect(vetoState.modeState.runnerLockoutEndsAt).toBe(
      now + 30 + tagRuleset.tagAcrossTransit.vetoLockoutSeconds * 2000
    );
  });

  it("question category cooldown blocks until expiry", () => {
    let state = initializeMatchState(
      "match_hide_1",
      "hide_seek",
      "seed_hide",
      ["hider", "seeker"],
      hideSeekRuleset,
      sampleContentPack,
      now
    );

    state = applyAction(
      state,
      baseAction({
        type: "START_MATCH",
        actorId: "system0",
        matchId: "match_hide_1",
        timestamp: now
      }),
      { ruleset: hideSeekRuleset, content: sampleContentPack },
      now
    ).state;

    const seekStart = now + hideSeekRuleset.hideSeek.hideLeadSeconds * 1000 + 1;
    state = applyAction(
      state,
      baseAction({
        type: "SEND_LOCATION_PING",
        actorId: "hider",
        matchId: "match_hide_1",
        payload: { lat: 59, lon: 10, accuracy: 10, source: "gps", timestamp: seekStart }
      }),
      { ruleset: hideSeekRuleset, content: sampleContentPack },
      seekStart
    ).state;

    expect(state.modeState.kind).toBe("hide_seek");
    if (state.modeState.kind === "hide_seek") {
      expect(state.modeState.phase).toBe("SEEK");
    }

    state = applyAction(
      state,
      baseAction({
        type: "ASK_QUESTION",
        actorId: "seeker",
        matchId: "match_hide_1",
        payload: { categoryId: "geography" },
        timestamp: seekStart + 1
      }),
      { ruleset: hideSeekRuleset, content: sampleContentPack },
      seekStart + 1
    ).state;

    expect(() =>
      applyAction(
        state,
        baseAction({
          type: "ASK_QUESTION",
          actorId: "seeker",
          matchId: "match_hide_1",
          payload: { categoryId: "geography" },
          timestamp: seekStart + 2
        }),
        { ruleset: hideSeekRuleset, content: sampleContentPack },
        seekStart + 2
      )
    ).toThrow("Question category is on cooldown");

    const afterCooldown = seekStart + hideSeekRuleset.hideSeek.categoryCooldownSeconds * 1000 + 2;
    const output = applyAction(
      state,
      baseAction({
        type: "ASK_QUESTION",
        actorId: "seeker",
        matchId: "match_hide_1",
        payload: { categoryId: "geography" },
        timestamp: afterCooldown
      }),
      { ruleset: hideSeekRuleset, content: sampleContentPack },
      afterCooldown
    );
    expect(output.events.some((event) => event.type === "QUESTION_ASKED")).toBe(true);
  });

  it("proximity dwell requires continuous presence", () => {
    const t0 = 1_000_000;
    const step1 = updateDwellState({
      current: null,
      now: t0,
      isInsideRadius: true,
      requiredDwellSeconds: 10
    });
    expect(step1.startedAt).toBe(t0);
    expect(step1.achievedAt).toBeNull();

    const step2 = updateDwellState({
      current: step1,
      now: t0 + 5_000,
      isInsideRadius: true,
      requiredDwellSeconds: 10
    });
    expect(step2.achievedAt).toBeNull();

    const step3 = updateDwellState({
      current: step2,
      now: t0 + 9_000,
      isInsideRadius: false,
      requiredDwellSeconds: 10
    });
    expect(step3.startedAt).toBeNull();

    const step4 = updateDwellState({
      current: step3,
      now: t0 + 15_000,
      isInsideRadius: true,
      requiredDwellSeconds: 10
    });
    expect(step4.startedAt).toBe(t0 + 15_000);

    const step5 = updateDwellState({
      current: step4,
      now: t0 + 26_000,
      isInsideRadius: true,
      requiredDwellSeconds: 10
    });
    expect(step5.achievedAt).toBe(t0 + 26_000);
  });
});
