import React from "react";
import { View, Text, StyleSheet, Switch } from "react-native";
import { theme } from "../theme";

export const SettingsScreen = () => {
  const [batterySaver, setBatterySaver] = React.useState(false);
  const [shareExact, setShareExact] = React.useState(false);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Settings</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.label}>Battery Saver Mode</Text>
          <Switch
            value={batterySaver}
            onValueChange={setBatterySaver}
            trackColor={{ true: theme.accent, false: "#b4cbe2" }}
            thumbColor="#ffffff"
          />
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Share Exact Location</Text>
          <Switch
            value={shareExact}
            onValueChange={setShareExact}
            trackColor={{ true: theme.accent2, false: "#b4cbe2" }}
            thumbColor="#ffffff"
          />
        </View>
        <Text style={styles.muted}>Location sharing defaults to fuzzy or delayed per ruleset.</Text>
      </View>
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
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16
  },
  label: {
    fontWeight: "700",
    color: theme.ink
  },
  muted: {
    color: theme.muted
  }
});
