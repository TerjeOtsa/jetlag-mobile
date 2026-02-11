import React from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { theme } from "../theme";
import { useGameSession } from "../state/GameSessionContext";

const formatTimestamp = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.toLocaleTimeString()}`;
};

export const FeedScreen = () => {
  const { events, activeMatch } = useGameSession();

  if (!activeMatch) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Event Feed</Text>
        <Text style={styles.muted}>Select a match to view live events.</Text>
      </View>
    );
  }

  const descending = [...events].reverse();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Event Feed</Text>
      <View style={styles.card}>
        {descending.length === 0 && <Text style={styles.muted}>No events yet.</Text>}
        {descending.map((event) => (
          <View key={event.id} style={styles.item}>
            <Text style={styles.type}>{event.type}</Text>
            <Text style={styles.meta}>
              #{event.seq} | {formatTimestamp(event.serverTimestamp)} | {event.actorPlayerId ?? "system"}
            </Text>
          </View>
        ))}
      </View>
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
  item: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.border
  },
  type: {
    color: theme.ink,
    fontWeight: "800"
  },
  meta: {
    color: theme.muted,
    marginTop: 4
  },
  muted: {
    color: theme.muted
  }
});
