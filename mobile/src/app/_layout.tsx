import { Stack, ThemeProvider, DarkTheme, DefaultTheme } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ChooseMe } from "../components/ChooseMe";
import { MeProvider, useMe } from "../lib/me";
import { useColors } from "../lib/theme";

function Screens() {
  const c = useColors();
  const { id } = useMe();
  if (!id) return <ChooseMe />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.ink,
        headerShadowVisible: false,
        headerTitleStyle: { fontSize: 17, fontWeight: "600" },
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: c.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="spend/new" options={{ title: "Add expense" }} />
      <Stack.Screen name="spend/[id]" options={{ title: "Expense" }} />
      <Stack.Screen name="spends" options={{ title: "Expenses" }} />
      <Stack.Screen name="budgets" options={{ title: "Budgets" }} />
      <Stack.Screen name="person" options={{ title: "Person" }} />
      <Stack.Screen name="group/new" options={{ title: "New group" }} />
      <Stack.Screen name="group/[id]/index" options={{ title: "" }} />
      <Stack.Screen name="group/[id]/expense" options={{ title: "Group expense" }} />
      <Stack.Screen name="group/[id]/pay" options={{ title: "Settle up" }} />
      <Stack.Screen name="group/[id]/people" options={{ title: "Group members" }} />
    </Stack>
  );
}

export default function Layout() {
  const c = useColors();
  const dark = useColorScheme() === "dark";
  const base = dark ? DarkTheme : DefaultTheme;
  return (
    <SafeAreaProvider>
      <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.bg, card: c.bg, text: c.ink, border: c.line, primary: c.accent } }}>
        <MeProvider>
          <Screens />
        </MeProvider>
        <StatusBar style={dark ? "light" : "dark"} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
