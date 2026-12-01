import React, { useState } from "react";
import { View, Text, StyleSheet, Alert, Linking } from "react-native";
import { useTheme } from "../theme";
import { Btn, Field, Chip, ErrorText, Brand, FONT } from "../ui";
import { INTEREST_GROUPS, MIN_INTERESTS, MAX_INTERESTS } from "../interests";
import { PRIVACY_URL, SUPPORT_EMAIL } from "../config";
import Screen from "./Screen";

// First-time setup (name + interests) and the Profile tab.
export default function Profile({ profile, onSave, onboarding, onSignOut, onDeleteAccount, onOpenFriends }) {
  const t = useTheme();
  const [name, setName] = useState(profile?.name || "");
  const [picked, setPicked] = useState(profile?.interests || []);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  function toggle(i) {
    if (picked.includes(i)) setPicked(picked.filter((x) => x !== i));
    else if (picked.length < MAX_INTERESTS) setPicked([...picked, i]);
  }

  async function save() {
    if (!name.trim()) return setErr("Add a first name or nickname so people know who waved.");
    if (picked.length < MIN_INTERESTS) return setErr(`Pick at least ${MIN_INTERESTS} interests.`);
    setErr(""); setBusy(true);
    const ok = await onSave({ name: name.trim().slice(0, 24), interests: picked });
    setBusy(false);
    if (!ok) setErr("Couldn't save. Check your connection and try again.");
  }

  function confirmDelete() {
    Alert.alert(
      "Delete your account?",
      "This removes your account, profile, cards, selfies and chats. Chats that someone reported are kept for safety review.",
      [{ text: "Cancel", style: "cancel" }, { text: "Delete account", style: "destructive", onPress: onDeleteAccount }],
    );
  }

  const count = `${picked.length} of ${MAX_INTERESTS} picked` + (picked.length < MIN_INTERESTS ? ` · pick at least ${MIN_INTERESTS}` : "");

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 8 }}>
        <Text style={[s.h1, { color: t.ink }]}>{onboarding ? "What are you into?" : "Your profile"}</Text>
        <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>
          People see your interests on your card. Shared ones become conversation starters when you match.
        </Text>
      </View>

      <Field label="First name or nickname" value={name} onChangeText={setName} placeholder="e.g. Suubi" maxLength={24} />

      <View style={{ gap: 16 }}>
        {INTEREST_GROUPS.map((g) => (
          <View key={g.name} style={{ gap: 8 }}>
            <Text style={[s.group, { color: t.muted }]}>{g.name.toUpperCase()}</Text>
            <View style={s.chips}>
              {g.items.map((i) => <Chip key={i} title={i} on={picked.includes(i)} onPress={() => toggle(i)} />)}
            </View>
          </View>
        ))}
      </View>

      <View style={{ gap: 10 }}>
        <Text style={{ color: t.muted, fontSize: 14, fontWeight: "600", textAlign: "center" }}>{count}</Text>
        <ErrorText>{err}</ErrorText>
        <Btn title={onboarding ? "See tonight's hotspots" : "Save"} onPress={save} busy={busy} />
      </View>

      {!onboarding && onOpenFriends ? (
        <View style={[s.account, { borderTopColor: t.line }]}>
          <Text style={{ color: t.muted, fontSize: 15, fontWeight: "600" }}>Friends</Text>
          <Btn kind="ghost" title="Friends and who can see where I am" onPress={onOpenFriends} />
        </View>
      ) : null}

      <View style={[s.account, { borderTopColor: t.line }]}>
        <Text style={{ color: t.muted, fontSize: 15, fontWeight: "600" }}>Account</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Btn kind="quiet" small title="Sign out" onPress={onSignOut} />
          <Btn kind="quiet" small title="Privacy policy" onPress={() => Linking.openURL(PRIVACY_URL)} />
          <Btn kind="quiet" small title="Delete account" onPress={confirmDelete} />
        </View>
        <Text style={{ color: t.muted, fontSize: 13 }} selectable>Help: {SUPPORT_EMAIL}</Text>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 32, lineHeight: 36, ...FONT.display },
  group: { fontSize: 12, fontWeight: "700", letterSpacing: 0.8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  account: { borderTopWidth: 1, paddingTop: 16, gap: 10 },
});
