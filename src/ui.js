import React from "react";
import { Pressable, Text, View, TextInput, StyleSheet, ActivityIndicator } from "react-native";
import { useTheme, colorFor } from "./theme";

export const FONT = { display: { fontWeight: "800", letterSpacing: -0.3 }, bold: { fontWeight: "700" } };

export function Btn({ title, onPress, kind = "primary", disabled, small, busy, style, accessibilityLabel }) {
  const t = useTheme();
  const kinds = {
    primary: { bg: t.accent, fg: t.accentInk, border: t.accent },
    whatsapp: { bg: t.wa, fg: "#fff", border: t.wa },
    glow: { bg: t.glow, fg: t.glowInk, border: t.glow },
    ghost: { bg: "transparent", fg: t.ink, border: t.line },
    quiet: { bg: "transparent", fg: t.muted, border: t.line },
    danger: { bg: "transparent", fg: t.accent, border: t.accent },
    link: { bg: "transparent", fg: t.accent, border: "transparent" },
  };
  const k = kinds[kind] || kinds.primary;
  return (
    <Pressable
      onPress={disabled || busy ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        s.btn, small && s.btnSmall, kind === "link" && s.btnLink,
        { backgroundColor: k.bg, borderColor: k.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={k.fg} /> : (
        <Text style={[s.btnText, small && s.btnTextSmall, { color: k.fg }, kind === "link" && s.linkText]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, value, onChangeText, placeholder, maxLength, keyboardType, autoCapitalize, counter, style, inputStyle, ...rest }) {
  const t = useTheme();
  return (
    <View style={[s.field, style]}>
      {label ? <Text style={[s.label, { color: t.ink }]}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.muted}
        maxLength={maxLength}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        style={[s.input, { borderColor: t.line, backgroundColor: t.surface, color: t.ink }, inputStyle]}
        {...rest}
      />
      {counter && maxLength ? <Text style={[s.counter, { color: t.muted }]}>{(value || "").length} / {maxLength}</Text> : null}
      {hint ? <Text style={[s.hint, { color: t.muted }]}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ title, on, onPress }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={[s.chip, { borderColor: on ? t.ink : t.line, backgroundColor: on ? t.ink : t.surface }]}>
      <Text style={{ color: on ? t.bg : t.ink, fontSize: 14, fontWeight: "500" }}>{title}</Text>
    </Pressable>
  );
}

export function Tag({ title }) {
  const t = useTheme();
  return <View style={[s.tag, { backgroundColor: t.bg }]}><Text style={{ color: t.muted, fontSize: 12, fontWeight: "600" }}>{title}</Text></View>;
}

export function Badge({ title }) {
  const t = useTheme();
  return <View style={[s.tag, { backgroundColor: t.glowSoft }]}><Text style={{ color: t.glow, fontSize: 12, fontWeight: "700" }}>{title}</Text></View>;
}

export function Avatar({ name, id, size = 44 }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colorFor(id), alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.42 }}>{(name || "?").trim().charAt(0).toUpperCase() || "?"}</Text>
    </View>
  );
}

export function ErrorText({ children }) {
  const t = useTheme();
  if (!children) return null;
  return <Text style={{ color: t.accent, fontWeight: "600", fontSize: 14 }} accessibilityLiveRegion="polite">{children}</Text>;
}

export function Brand({ size = 22 }) {
  const t = useTheme();
  return <Text style={{ color: t.accent, fontSize: size, ...FONT.display }}>✋ Wave</Text>;
}

const s = StyleSheet.create({
  btn: { borderWidth: 1, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 18, alignItems: "center", justifyContent: "center", minHeight: 48 },
  btnSmall: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, minHeight: 36 },
  btnLink: { paddingHorizontal: 0, paddingVertical: 6, alignItems: "flex-start", minHeight: 32 },
  btnText: { fontSize: 17, fontWeight: "700" },
  btnTextSmall: { fontSize: 14, fontWeight: "600" },
  linkText: { fontSize: 15, fontWeight: "600", textDecorationLine: "underline" },
  field: { gap: 6 },
  label: { fontSize: 15, fontWeight: "600" },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  counter: { fontSize: 12, alignSelf: "flex-end" },
  hint: { fontSize: 13, lineHeight: 18 },
  chip: { borderWidth: 1, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  tag: { borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10 },
});
