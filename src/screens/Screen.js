import React from "react";
import { ScrollView, KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";

// Scrollable, keyboard-aware page with the app's background and side gutter.
export default function Screen({ children, header, refreshControl }) {
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {header}
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
          <View style={s.inner}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 48, flexGrow: 1 },
  inner: { width: "100%", maxWidth: 560, alignSelf: "center", gap: 20 },
});
