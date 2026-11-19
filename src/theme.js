import { useColorScheme } from "react-native";

const light = {
  bg: "#f5eff4", surface: "#fffbfd", ink: "#2a1830", muted: "#6f5c74", line: "#e3d4e4",
  accent: "#b4235a", accentInk: "#ffffff", glow: "#b8700f", glowSoft: "#fbecd3", glowInk: "#2a1a05",
  ok: "#2f7d55", wa: "#1f9d55", dark: false,
};
const dark = {
  bg: "#1a1020", surface: "#251829", ink: "#f4eaf4", muted: "#a993ad", line: "#3b2a43",
  accent: "#ff6b9a", accentInk: "#2a0a17", glow: "#f2b45c", glowSoft: "#3a2a1c", glowInk: "#2a1a05",
  ok: "#6fcf9b", wa: "#4fd18a", dark: true,
};

export function useTheme() {
  return useColorScheme() === "dark" ? dark : light;
}

export const AVATAR_COLORS = ["#b4235a", "#7a3fb0", "#c46a12", "#2f7d55", "#2f5fa8", "#a33d8a", "#8a5a1f"];
export function colorFor(s) {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}
