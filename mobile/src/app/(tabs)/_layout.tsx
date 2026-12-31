import Feather from "@expo/vector-icons/Feather";
import { Tabs } from "expo-router/js-tabs";
import type { ColorValue } from "react-native";
import { useColors } from "../../lib/theme";

const icon = (name: "bar-chart-2" | "layers" | "users" | "user") =>
  ({ color }: { color: ColorValue }) => <Feather name={name} size={21} color={color as string} />;

export default function TabLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.soft,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line, elevation: 0 },
        tabBarLabelStyle: { fontSize: 12 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Spending", tabBarIcon: icon("bar-chart-2") }} />
      <Tabs.Screen name="groups" options={{ title: "Groups", tabBarIcon: icon("layers") }} />
      <Tabs.Screen name="people" options={{ title: "People", tabBarIcon: icon("users") }} />
      <Tabs.Screen name="account" options={{ title: "Account", tabBarIcon: icon("user") }} />
    </Tabs>
  );
}
