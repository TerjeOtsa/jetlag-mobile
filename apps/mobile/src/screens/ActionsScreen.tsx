import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import * as Location from "expo-location";
import { theme } from "../theme";
import { useMatch } from "../hooks/useMatch";

const ActionButton = ({
  label,
  onPress,
  secondary = false,
  disabled = false
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) => (
  <TouchableOpacity
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}
    onPress={onPress}
    disabled={disabled}
  >
    <Text style={styles.buttonText}>{label}</Text>
  </TouchableOpacity>
);

export const ActionsScreen = () => {
  const {
    user,
    activeMatch,
    matchState,
    role,
    busy,
    status,
    error,
    events,
    dispatchAction,
    sendMatchPing
  } = useMatch();

  if (!user || !activeMatch || !matchState) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Actions</Text>
        <Text style={styles.muted}>Sign in and select a match to use gameplay actions.</Text>
      </View>
    );
  }

  const pendingTagClaim =
    matchState.modeState.kind === "tag_across_transit" || matchState.modeState.kind === "classic_tag"
      ? [...matchState.modeState.tagClaims].reverse().find((claim) => claim.status === "PENDING")
      : null;
  const pendingFoundClaim =
    matchState.modeState.kind === "hide_seek"
      ? [...matchState.modeState.foundClaims].reverse().find((claim) => claim.status === "PENDING")
      : null;

  const sendCurrentLocation = async () => {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      const requested = await Location.requestForegroundPermissionsAsync();
      if (requested.status !== "granted") {
        throw new Error("Location permission denied");
      }
    }
    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced
    });
    await sendMatchPing({
      lat: current.coords.latitude,
      lon: current.coords.longitude,
      accuracy: current.coords.accuracy ?? 25,
      timestamp: Date.now()
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Actions</Text>
      <Text style={styles.muted}>Current role: {role}</Text>

      <View style={styles.card}>
        <Text style={styles.kicker}>Core Loop</Text>
        <ActionButton
          label="Draw Challenge"
          onPress={() => {
            void dispatchAction("DRAW_CHALLENGE").catch(() => undefined);
          }}
          disabled={busy}
        />
        <ActionButton
          label="Veto Challenge"
          onPress={() => {
            void dispatchAction("VETO_CHALLENGE").catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
        <ActionButton
          label="Submit Challenge Completion"
          onPress={() => {
            void dispatchAction("SUBMIT_CHALLENGE_COMPLETION", {
              validationType: "self_certify",
              elapsedSeconds: 45
            }).catch(() => undefined);
          }}
          disabled={busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Powerups & Curses</Text>
        <ActionButton
          label="Buy Powerup (Reward)"
          onPress={() => {
            void dispatchAction("BUY_POWERUP", {
              powerupType: "DOUBLE_NEXT_REWARD",
              appliesTo: "REWARD"
            }).catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
        <ActionButton
          label="Buy Powerup (Veto)"
          onPress={() => {
            void dispatchAction("BUY_POWERUP", {
              powerupType: "DOUBLE_NEXT_VETO",
              appliesTo: "VETO"
            }).catch(() => undefined);
          }}
          disabled={busy}
        />
        <ActionButton
          label="Buy Curse"
          onPress={() => {
            void dispatchAction("BUY_CURSE", { curseId: "curse_immobile" }).catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
        <ActionButton
          label="Play Curse"
          onPress={() => {
            void dispatchAction("PLAY_CURSE", { curseId: "curse_immobile", targetPlayerIds: [] }).catch(() => undefined);
          }}
          disabled={busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Questions</Text>
        <ActionButton
          label="Ask Question (Geography)"
          onPress={() => {
            void dispatchAction("ASK_QUESTION", { categoryId: "geography" }).catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
        <ActionButton
          label="Answer Pending Question"
          onPress={() => {
            const pending = matchState.modeState.kind === "hide_seek" ? matchState.modeState.pendingQuestion : null;
            if (!pending) {
              return;
            }
            void dispatchAction("ANSWER_QUESTION", {
              questionId: pending.questionId,
              answer: "yes",
              truthful: true
            }).catch(() => undefined);
          }}
          disabled={busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Tag / Found</Text>
        <ActionButton
          label="Claim Tag"
          onPress={() => {
            const runnerId =
              matchState.modeState.kind === "tag_across_transit"
                ? matchState.modeState.currentRunnerId
                : undefined;
            void dispatchAction("CLAIM_TAG", { runnerId, confidence: 0.6 }).catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
        <ActionButton
          label="Confirm Tag Claim"
          onPress={() => {
            if (!pendingTagClaim) {
              return;
            }
            void dispatchAction("CONFIRM_TAG", { claimId: pendingTagClaim.claimId, approved: true }).catch(
              () => undefined
            );
          }}
          disabled={busy || !pendingTagClaim}
        />
        <ActionButton
          label="Claim Found"
          onPress={() => {
            const hiderId =
              matchState.modeState.kind === "hide_seek"
                ? matchState.modeState.currentHiderId
                : undefined;
            void dispatchAction("CLAIM_FOUND", { hiderId, confidence: 0.6 }).catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
        <ActionButton
          label="Confirm Found Claim"
          onPress={() => {
            if (!pendingFoundClaim) {
              return;
            }
            void dispatchAction("CONFIRM_FOUND", {
              claimId: pendingFoundClaim.claimId,
              approved: true
            }).catch(() => undefined);
          }}
          disabled={busy || !pendingFoundClaim}
        />
        <ActionButton
          label="Send GPS Ping"
          onPress={() => {
            void sendCurrentLocation().catch(() => undefined);
          }}
          secondary
          disabled={busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.kicker}>Debug Panel</Text>
        {events.slice(-20).reverse().map((event) => (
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
    color: theme.accent3,
    fontWeight: "800",
    marginBottom: 8
  },
  button: {
    backgroundColor: theme.accent,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10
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
  muted: {
    color: theme.muted,
    marginTop: 6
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
