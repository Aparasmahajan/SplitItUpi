import { useColorScheme } from "react-native";

const light = {
  bg: "#FFFFFF",
  sunken: "#F3F4F1",
  line: "#E2E4DF",
  ink: "#1A1C19",
  soft: "#5F635C",
  accent: "#1F5C43",
  onAccent: "#FFFFFF",
  bar: "#2F7A5A",
  barRest: "#C9D3CC",
  owe: "#A5382A",
  notice: "#FAF1DC",
  scrim: "rgba(20,22,19,0.45)",
};
const dark: typeof light = {
  bg: "#131512",
  sunken: "#1F221E",
  line: "#30342E",
  ink: "#ECEEE9",
  soft: "#A5AAA0",
  accent: "#86C9A6",
  onAccent: "#0E2218",
  bar: "#5FA984",
  barRest: "#3A423C",
  owe: "#EC8F80",
  notice: "#332B17",
  scrim: "rgba(0,0,0,0.6)",
};

export type Theme = typeof light;
export const useColors = (): Theme => (useColorScheme() === "dark" ? dark : light);
