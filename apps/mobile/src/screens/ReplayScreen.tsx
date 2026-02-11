import React from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { theme } from "../theme";
import { useGameSession } from "../state/GameSessionContext";

export const ReplayScreen = () => {
  const { activeMatch, exportSummary, refreshExport, busy, status, error } = useGameSession();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Replay</Text>
      <View style={styles.card}>
        {!activeMatch && <Text style={styles.muted}>Select a match first.</Text>}
        {activeMatch && (
          <>
            <Text style={styles.label}>Match ID</Text>
            <Text style={styles.value}>{activeMatch.id}</Text>
            <TouchableOpacity
              style={[styles.button, busy && styles.disabled]}
              onPress={() => {
                void refreshExport().catch(() => undefined);
              }}
              disabled={busy}
            >
              <Text style={styles.buttonText}>Refresh Export Snapshot</Text>
            </TouchableOpacity>
            {exportSummary && (
              <>
                <Text style={styles.muted}>Events: {exportSummary.eventCount}</Text>
                <Text style={styles.muted}>Actions: {exportSummary.actionCount}</Text>
                <Text style={styles.muted}>Ledger rows: {exportSummary.ledgerCount}</Text>
                <Text style={styles.muted}>Location pings: {exportSummary.locationCount}</Text>
              </>
            )}
          </>
        )}
      </View>
      {!!status && <Text style={styles.ok}>{status}</Text>}
      {!!error && <Text style={styles.err}>{error}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.bg,
    padding: 18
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
  label: {
    color: theme.muted,
    fontWeight: "800"
  },
  value: {
    color: theme.ink,
    marginTop: 4,
    marginBottom: 10,
    fontWeight: "600"
  },
  button: {
    backgroundColor: theme.accent,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10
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
