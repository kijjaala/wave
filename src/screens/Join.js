import React, { useState } from "react";
import { View, Text, Image, Pressable, StyleSheet, Alert, Linking } from "react-native";
import { useTheme } from "../theme";
import { Btn, Field, Chip, ErrorText, Brand, FONT } from "../ui";
import { slug } from "../room";
import { PRIVACY_URL, SUPPORT_EMAIL } from "../config";
import Screen from "./Screen";
import SelfieCamera from "./SelfieCamera";
import QrScanner from "./QrScanner";

export const VIBES = ["Chat", "Drinks", "Dance", "Dinner date", "Make friends", "Dating", "Watch the game", "Networking"];

export default function Join({ profile, selfie, setSelfie, editing, onSubmit, onSignOut, onDeleteAccount, joining }) {
  const t = useTheme();
  const [code, setCode] = useState(profile.code || "");
  const [name, setName] = useState(profile.name || "");
  const [about, setAbout] = useState(profile.about || "");
  const [vibes, setVibes] = useState(profile.vibes?.length ? profile.vibes : ["Chat"]);
  const [findme, setFindme] = useState(profile.findme || "");
  const [err, setErr] = useState("");
  const [camOpen, setCamOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  function newCode() {
    const a = ["lime", "amber", "velvet", "neon", "copper", "indigo", "coral", "jade"], b = ["owl", "fox", "moon", "palm", "wave", "lion", "comet", "fig"];
    setCode(`${a[(Math.random() * 8) | 0]}-${b[(Math.random() * 8) | 0]}-${10 + ((Math.random() * 90) | 0)}`);
  }

  function submit() {
    const c = slug(code);
    if (!c) return setErr("Add the room code for where you are, or scan the venue's QR code.");
    if (!selfie) return setErr("Take tonight's selfie so your matches can recognise you.");
    if (!name.trim()) return setErr("Add a first name or nickname so people know who waved.");
    setErr("");
    onSubmit({ code: c, name: name.trim().slice(0, 24), about: about.trim().slice(0, 80), vibes: vibes.length ? vibes : ["Chat"], findme: findme.trim().slice(0, 60) });
  }

  function confirmDelete() {
    Alert.alert(
      "Delete your account?",
      "This removes your account, your card, your selfie and your waves. You can sign up again later with the same number.",
      [{ text: "Cancel", style: "cancel" }, { text: "Delete account", style: "destructive", onPress: onDeleteAccount }],
    );
  }

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 10 }}>
        <Text style={[s.h1, { color: t.ink }]}>{editing ? "Edit your card" : "Where are you tonight?"}</Text>
        <Text style={[s.lead, { color: t.muted }]}>Scan the venue's code or type it, then make your card. When a wave is mutual, you'll each see the other's selfie and where to find them.</Text>
      </View>

      <View style={{ gap: 18 }}>
        <View style={{ gap: 6 }}>
          <Text style={[s.label, { color: t.ink }]}>Room code</Text>
          <View style={s.row}>
            <Field value={code} onChangeText={setCode} placeholder="e.g. rooftop-kampala" maxLength={32} autoCapitalize="none"
              style={{ flex: 1 }} inputStyle={{ fontWeight: "700" }} editable={!editing} />
            {!editing ? <Btn kind="ghost" title="Scan" onPress={() => setScanOpen(true)} /> : null}
          </View>
          {!editing ? <Btn kind="link" title="Starting a room? Make a new code" onPress={newCode} /> : null}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[s.label, { color: t.ink }]}>Tonight's selfie</Text>
          <View style={[s.row, { alignItems: "center" }]}>
            <Pressable onPress={() => setCamOpen(true)} accessibilityRole="button" accessibilityLabel={selfie ? "Retake selfie" : "Take selfie"}
              style={[s.selfieBox, { borderColor: t.line, backgroundColor: t.surface }]}>
              {selfie ? <Image source={{ uri: selfie }} style={s.selfieImg} accessibilityLabel="Your selfie" /> : <Text style={{ fontSize: 30 }}>📷</Text>}
            </Pressable>
            <View style={{ flex: 1, gap: 6 }}>
              <Btn kind="ghost" small title={selfie ? "Retake selfie" : "Take selfie"} onPress={() => setCamOpen(true)} style={{ alignSelf: "flex-start" }} />
              <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }}>Taken live with your front camera. Only your matches see it.</Text>
            </View>
          </View>
        </View>

        <Field label="First name or nickname" value={name} onChangeText={setName} placeholder="e.g. Suubi" maxLength={24} />
        <Field label="One line about you" value={about} onChangeText={setAbout} placeholder="e.g. New in town, love afrobeats and bad puns" maxLength={80} />

        <View style={{ gap: 8 }}>
          <Text style={[s.label, { color: t.ink }]}>Up for</Text>
          <View style={s.chips}>
            {VIBES.map((v) => (
              <Chip key={v} title={v} on={vibes.includes(v)} onPress={() => setVibes(vibes.includes(v) ? vibes.filter((x) => x !== v) : [...vibes, v])} />
            ))}
          </View>
        </View>

        <Field label="Where are you and what are you wearing?" value={findme} onChangeText={setFindme}
          placeholder="e.g. Green jacket, end of the bar" maxLength={60} counter
          hint="Only your matches see this, next to your selfie. You can update it as you move around." />

        <ErrorText>{err}</ErrorText>
        <Btn title={editing ? "Save changes" : "Join the room"} onPress={submit} busy={joining} />
      </View>

      {!editing ? (
        <View style={[s.how, { borderTopColor: t.line }]}>
          {[
            "Join with the code for where you are. Others see your name, one line and what you're up for. No photo yet.",
            "Wave at anyone who looks fun. They get a notification and can wave back.",
            "When it's mutual, you both see each other's selfie and \"where I am\" note. Tap \"On my way\", check the face, then go say hi.",
          ].map((txt, i) => (
            <View key={i} style={s.howRow}>
              <Text style={[s.howNum, { color: t.glow }]}>{i + 1}</Text>
              <Text style={{ color: t.ink, flex: 1, fontSize: 15, lineHeight: 21 }}>{txt}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={[s.account, { borderTopColor: t.line }]}>
        <Text style={[s.label, { color: t.muted }]}>Account</Text>
        <View style={[s.row, { flexWrap: "wrap" }]}>
          <Btn kind="quiet" small title="Sign out" onPress={onSignOut} />
          <Btn kind="quiet" small title="Privacy policy" onPress={() => Linking.openURL(PRIVACY_URL)} />
          <Btn kind="quiet" small title="Delete account" onPress={confirmDelete} />
        </View>
        <Text style={{ color: t.muted, fontSize: 13 }} selectable>Help: {SUPPORT_EMAIL}</Text>
      </View>

      <SelfieCamera visible={camOpen} onClose={() => setCamOpen(false)} onTaken={setSelfie} />
      <QrScanner visible={scanOpen} onClose={() => setScanOpen(false)} onCode={setCode} />
    </Screen>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 34, lineHeight: 38, ...FONT.display },
  lead: { fontSize: 16, lineHeight: 23 },
  label: { fontSize: 15, fontWeight: "600" },
  row: { flexDirection: "row", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  selfieBox: { width: 84, height: 84, borderRadius: 20, borderWidth: 2, borderStyle: "dashed", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  selfieImg: { width: "100%", height: "100%" },
  how: { borderTopWidth: 1, paddingTop: 18, gap: 10 },
  howRow: { flexDirection: "row", gap: 12 },
  howNum: { fontSize: 18, fontWeight: "800", width: 16 },
  account: { borderTopWidth: 1, paddingTop: 16, gap: 10 },
});
