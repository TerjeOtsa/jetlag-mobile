import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { theme } from "../theme";
import { useMatch } from "../hooks/useMatch";

const formatMs = (ms: number) => {
  if (ms <= 0) {
    return "00:00";
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
};

const ActionButton = ({
  label,
  onPress,
  disabled,
  secondary = false
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) => (
  <TouchableOpacity
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}
    onPress={onPress}
    disabled={disabled}
  >
    <Text style={styles.buttonText}>{label}</Text>
  </TouchableOpacity>
);

const formatCoord = (value: number) => value.toFixed(4);

export const MatchScreen = () => {
  const {
    user,
    activeMatch,
    matchState,
    role,
    activePenalties,
    activeTimers,
    events,
    busy,
    status,
    error,
    dispatchAction,
    refreshActiveMatch
  } = useMatch();

  if (!activeMatch || !matchState || !user) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Match Status</Text>
        <Text style={styles.muted}>Select or create a match from Home to begin gameplay.</Text>
      </View>
    );
  }

  const myCoins = matchState.coins.balances[user.id] ?? 0;
  const tagMode = matchState.modeState.kind === "tag_across_transit" ? matchState.modeState : null;
  const hideMode = matchState.modeState.kind === "hide_seek" ? matchState.modeState : null;
  const classicMode = matchState.modeState.kind === "classic_tag" ? matchState.modeState : null;
  const eventPreview = [...events].slice(-20).reverse();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Match Status</Text>

      <View style={styles.card}>
        <Text style={styles.kicker}>Game Overview</Text>
        <Text style={styles.label}>Match</Text>
        <Text style={styles.value}>{activeMatch.id}</Text>
        <Text style={styles.label}>Mode</Text>
        <Text style={styles.value}>{activeMatch.mode}</Text>
        <Text style={styles.label}>Lifecycle</Text>
        <Text style={styles.value}>{matchState.state}</Text>
        <Text style={styles.label}>Role</Text>
        <Text style={styles.value}>{role}</Text>
        <Text style={styles.label}>Coins</Text>
        <Text style={styles.value}>{myCoins}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Round State</Text>
        {tagMode && (
          <>
            <Text style={styles.muted}>Runner: {tagMode.currentRunnerId}</Text>
            <Text style={styles.muted}>Chasers: {tagMode.chaserIds.join(", ") || "none"}</Text>
            <Text style={styles.muted}>
              Head start: {tagMode.runnerHeadStartEndsAt ? formatMs(tagMode.runnerHeadStartEndsAt - Date.now()) : "n/a"}
            </Text>
            {!!tagMode.activeChallenge && (
              <Text style={styles.challenge}>
                Active challenge: {tagMode.activeChallenge.prompt} (+{tagMode.activeChallenge.rewardCoins})
              </Text>
            )}
            {!!tagMode.powerupPending && (
              <Text style={styles.muted}>
                Pending powerup: {tagMode.powerupPending.type} ({tagMode.powerupPending.appliesToNext})
              </Text>
            )}
          </>
        )}
        {hideMode && (
          <>
            <Text style={styles.muted}>Hider: {hideMode.currentHiderId}</Text>
            <Text style={styles.muted}>Seekers: {hideMode.seekerIds.join(", ")}</Text>
            <Text style={styles.muted}>Phase: {hideMode.phase}</Text>
            <Text style={styles.muted}>
              Phase timer: {hideMode.phaseEndsAt ? formatMs(hideMode.phaseEndsAt - Date.now()) : "none"}
            </Text>
            <Text style={styles.muted}>Pending question: {hideMode.pendingQuestion?.questionId ?? "none"}</Text>
          </>
        )}
        {classicMode && (
          <>
            <Text style={styles.muted}>Current tagger: {classicMode.currentTaggerId}</Text>
            <Text style={styles.muted}>Tag claims: {classicMode.tagClaims.length}</Text>
          </>
        )}
        <Text style={styles.muted}>Players tracked: {matchState.players.length}</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Timers & Penalties</Text>
        {activeTimers.length === 0 && <Text style={styles.muted}>No active timers.</Text>}
        {activeTimers.map((timer) => (
          <Text key={timer.id} style={styles.muted}>
            {timer.type}: {formatMs(timer.endsAt - Date.now())}
          </Text>
        ))}
        {activePenalties.length === 0 && <Text style={styles.muted}>No active penalties.</Text>}
        {activePenalties.map((penalty) => (
          <Text key={penalty.id} style={styles.warn}>
            {penalty.type}: {formatMs(penalty.endsAt - Date.now())}
          </Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Map Snapshot</Text>
        {Object.keys(matchState.location.lastKnown).length === 0 && (
          <Text style={styles.muted}>No location pings yet.</Text>
        )}
        {Object.entries(matchState.location.lastKnown).map(([playerId, location]) => (
          <Text key={playerId} style={styles.muted}>
            {playerId}: {formatCoord(location.lat)}, {formatCoord(location.lon)} ({Math.round(location.accuracy)}m)
          </Text>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Match Controls</Text>
        <ActionButton
          label="Start Match"
          onPress={() => {
            void dispatchAction("START_MATCH").catch(() => undefined);
          }}
          disabled={busy || matchState.state === "ACTIVE"}
        />
        <ActionButton
          label="Pause Match"
          onPress={() => {
            void dispatchAction("PAUSE_MATCH").catch(() => undefined);
          }}
          secondary
          disabled={busy || matchState.state !== "ACTIVE"}
        />
        <ActionButton
          label="Resume Match"
          onPress={() => {
            void dispatchAction("RESUME_MATCH").catch(() => undefined);
          }}
          disabled={busy || matchState.state !== "PAUSED"}
        />
        <ActionButton
          label="End Match"
          onPress={() => {
            void dispatchAction("END_MATCH").catch(() => undefined);
          }}
          secondary
          disabled={busy || matchState.state === "ENDED"}
        />
        <ActionButton
          label="Refresh State"
          onPress={() => {
            void refreshActiveMatch().catch(() => undefined);
          }}
          disabled={busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Debug Events</Text>
        {eventPreview.length === 0 && <Text style={styles.muted}>No events yet.</Text>}
        {eventPreview.map((event) => (
          <Text key={`${event.seq}_${event.id}`} style={styles.muted}>
            #{event.seq} {event.type}
          </Text>
        ))}
      </View>

      {!!status && <Text style={styles.ok}>{status}</Text>}
      {!!error && <Text style={styles.err}>{error}</Text>}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg
  },
  content: {
    padding: 18,
    paddingBottom: 36
  },
  title: {
    fontSize: 24,
    fontWeight: "900",
    color: theme.ink
  },
  card: {
    backgroundColor: theme.panel,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.border,
    padding: 14,
    marginTop: 14
  },
  kicker: {
    color: theme.accent2,
    fontWeight: "800",
    marginBottom: 2
  },
  label: {
    fontWeight: "800",
    marginTop: 8,
    color: theme.muted
  },
  value: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.ink
  },
  muted: {
    color: theme.muted,
    marginTop: 6
  },
  challenge: {
    color: theme.ink,
    marginTop: 8,
    fontWeight: "600"
  },
  warn: {
    color: theme.accent2,
    marginTop: 8,
    fontWeight: "700"
  },
  button: {
    backgroundColor: theme.accent,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 10
  },
  secondary: {
    backgroundColor: theme.accent2
  },
  disabled: {
    opacity: 0.5
  },
  buttonText: {
    color: "#fff",
    fontWeight: "700"
  },
  ok: {
    marginTop: 16,
    color: theme.ok,
    fontWeight: "700"
  },
  err: {
    marginTop: 8,
    color: theme.danger,
    fontWeight: "700"
  }
});
