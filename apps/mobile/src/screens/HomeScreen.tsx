import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from "react-native";
import * as Location from "expo-location";
import { theme } from "../theme";
import { useGameSession } from "../state/GameSessionContext";

const Button = ({
  label,
  onPress,
  secondary = false,
  tertiary = false,
  disabled = false
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  tertiary?: boolean;
  disabled?: boolean;
}) => {
  const style = tertiary ? styles.tertiary : secondary ? styles.secondary : styles.button;
  return (
    <TouchableOpacity style={[style, disabled && styles.disabled]} onPress={onPress} disabled={disabled}>
      <Text style={[styles.buttonText, tertiary && styles.tertiaryText]}>{label}</Text>
    </TouchableOpacity>
  );
};

export const HomeScreen = () => {
  const [email, setEmail] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [permissionStatus, setPermissionStatus] = useState<string | null>(null);
  const {
    user,
    lobby,
    matches,
    activeMatch,
    busy,
    status,
    error,
    signInWithEmail,
    signOut,
    createLobbySession,
    joinLobbySession,
    refreshLobby,
    loadMatches,
    quickCreateMatch,
    selectMatch
  } = useGameSession();

  const authText = useMemo(() => {
    if (!user) {
      return "Not signed in";
    }
    return `Signed in as ${user.email}`;
  }, [user]);

  const requestPermission = async () => {
    const { status: permission } = await Location.requestForegroundPermissionsAsync();
    setPermissionStatus(permission === "granted" ? "Location permission granted" : "Location permission denied");
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.title}>Transit Chase</Text>
        <Text style={styles.subtitle}>Real-world transit strategy game</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Auth</Text>
        <Text style={styles.value}>{authText}</Text>
        <TextInput
          style={styles.input}
          placeholder="you@example.com"
          placeholderTextColor={theme.muted}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
        />
        <Button
          label="Send Magic Link"
          onPress={() => {
            void signInWithEmail(email).catch(() => undefined);
          }}
          disabled={!email || busy}
        />
        <Button
          label="Sign Out"
          onPress={() => {
            void signOut().catch(() => undefined);
          }}
          tertiary
          disabled={!user || busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Lobby</Text>
        <Text style={styles.value}>{lobby ? `${lobby.code} (${lobby.members.length} members)` : "No lobby selected"}</Text>
        <TextInput
          style={styles.input}
          placeholder="Join code"
          placeholderTextColor={theme.muted}
          value={joinCode}
          onChangeText={setJoinCode}
          autoCapitalize="characters"
        />
        <Button
          label="Create Lobby"
          onPress={() => {
            void createLobbySession().catch(() => undefined);
          }}
          disabled={!user || busy}
        />
        <Button
          label="Join Lobby"
          onPress={() => {
            void joinLobbySession(joinCode.trim().toUpperCase()).catch(() => undefined);
          }}
          secondary
          disabled={!user || !joinCode || busy}
        />
        <Button
          label="Refresh Lobby"
          onPress={() => {
            void refreshLobby().catch(() => undefined);
          }}
          tertiary
          disabled={!lobby || busy}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Matches</Text>
        <Text style={styles.value}>
          {activeMatch ? `Active: ${activeMatch.mode} (${activeMatch.id.slice(0, 8)})` : "No active match"}
        </Text>
        <Button
          label="Load Matches"
          onPress={() => {
            void loadMatches().catch(() => undefined);
          }}
          tertiary
          disabled={!user || busy}
        />
        <Button
          label="Quick Create Tag Match"
          onPress={() => {
            void quickCreateMatch("tag_across_transit").catch(() => undefined);
          }}
          disabled={!user || busy}
        />
        <Button
          label="Quick Create Hide+Seek Match"
          onPress={() => {
            void quickCreateMatch("hide_seek").catch(() => undefined);
          }}
          secondary
          disabled={!user || busy}
        />
        <View style={styles.list}>
          {matches.length === 0 && <Text style={styles.muted}>No matches loaded yet.</Text>}
          {matches.map((match) => (
            <TouchableOpacity
              key={match.id}
              onPress={() => {
                void selectMatch(match.id).catch(() => undefined);
              }}
              style={[styles.listItem, activeMatch?.id === match.id && styles.listItemActive]}
            >
              <Text style={styles.listText}>
                {match.mode} | {match.state}
              </Text>
              <Text style={styles.listSub}>{match.id}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>Permissions</Text>
        <Button
          label="Enable Location"
          onPress={() => {
            void requestPermission().catch(() => undefined);
          }}
          tertiary
          disabled={busy}
        />
        {!!permissionStatus && <Text style={styles.muted}>{permissionStatus}</Text>}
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
  hero: {
    backgroundColor: theme.accent,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "#005886",
    padding: 18
  },
  title: {
    fontSize: 30,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: 0.4
  },
  subtitle: {
    marginTop: 6,
    color: "#d8efff",
    fontWeight: "600"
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
    fontWeight: "800",
    color: theme.ink,
    marginBottom: 8,
    letterSpacing: 0.2
  },
  value: {
    color: theme.ink,
    marginBottom: 10,
    fontWeight: "600"
  },
  input: {
    borderWidth: 1,
    borderColor: theme.border,
    padding: 10,
    borderRadius: 10,
    marginBottom: 10,
    backgroundColor: theme.bgAlt,
    color: theme.ink
  },
  button: {
    backgroundColor: theme.accent,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10
  },
  secondary: {
    backgroundColor: theme.accent2,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10
  },
  tertiary: {
    backgroundColor: theme.panelAlt,
    borderWidth: 1,
    borderColor: "#f3ca82",
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: "center",
    marginBottom: 10
  },
  disabled: {
    opacity: 0.5
  },
  buttonText: {
    color: "#ffffff",
    fontWeight: "700"
  },
  tertiaryText: {
    color: theme.ink
  },
  list: {
    marginTop: 8
  },
  listItem: {
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    backgroundColor: theme.bgAlt
  },
  listItemActive: {
    borderColor: theme.accent2,
    backgroundColor: "#ffe8de"
  },
  listText: {
    color: theme.ink,
    fontWeight: "700"
  },
  listSub: {
    color: theme.muted,
    marginTop: 4,
    fontSize: 12
  },
  muted: {
    color: theme.muted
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
