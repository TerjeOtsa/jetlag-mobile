import React from "react";
import { DefaultTheme, NavigationContainer, Theme as NavigationTheme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { enableScreens } from "react-native-screens";
import { HomeScreen } from "./screens/HomeScreen";
import { MatchScreen } from "./screens/MatchScreen";
import { ActionsScreen } from "./screens/ActionsScreen";
import { FeedScreen } from "./screens/FeedScreen";
import { ReplayScreen } from "./screens/ReplayScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { theme } from "./theme";
import { GameSessionProvider } from "./state/GameSessionContext";

enableScreens();

const Tab = createBottomTabNavigator();
const navigationTheme: NavigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: theme.bg,
    card: theme.tabBar,
    text: "#ffffff",
    border: theme.tabBar,
    primary: theme.tabActive,
    notification: theme.accent2
  }
};

export default function App() {
  return (
    <GameSessionProvider>
      <NavigationContainer theme={navigationTheme}>
        <Tab.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: theme.tabBar },
            headerTintColor: "#ffffff",
            headerTitleStyle: { fontWeight: "700" },
            headerShadowVisible: false,
            sceneStyle: { backgroundColor: theme.bg },
            tabBarStyle: {
              backgroundColor: theme.tabBar,
              borderTopWidth: 0,
              height: 70,
              paddingBottom: 8,
              paddingTop: 8
            },
            tabBarActiveTintColor: theme.tabActive,
            tabBarInactiveTintColor: theme.tabIcon,
            tabBarLabelStyle: {
              fontWeight: "700",
              fontSize: 11
            },
            tabBarHideOnKeyboard: true
          }}
        >
          <Tab.Screen name="Home" component={HomeScreen} options={{ title: "Home Base" }} />
          <Tab.Screen name="Match" component={MatchScreen} />
          <Tab.Screen name="Actions" component={ActionsScreen} />
          <Tab.Screen name="Feed" component={FeedScreen} />
          <Tab.Screen name="Replay" component={ReplayScreen} />
          <Tab.Screen name="Settings" component={SettingsScreen} />
        </Tab.Navigator>
      </NavigationContainer>
    </GameSessionProvider>
  );
}
