import React, { useState } from "react";
import { View, Text, Image, Pressable, StyleSheet, Linking } from "react-native";
import * as Location from "expo-location";
import { sb } from "../supabase";
import { useTheme } from "../theme";
import { Btn, Field, ErrorText, FONT } from "../ui";
import { sharedInterests } from "../interests";
import Screen from "./Screen";
import SelfieCamera from "./SelfieCamera";
import QrScanner from "./QrScanner";
import { busyLabel } from "./Hotspots";

const CHECKIN_ERRORS = {
  too_far: (name) => `You don't seem to be at ${name} yet. If you are, scan the QR code at the venue instead.`,
  bad_code: () => "That QR code isn't valid any more. Ask the venue staff for the current one.",
  no_venue: () => "This hotspot isn't available right now.",
  banned: () => "This number can't use Wave.",
  missing: () => "Couldn't check you in. Try again.",
  not_signed_in: () => "Sign in again, then try once more.",
};

export default function HotspotDetail({ spot, profile, selfie, setSelfie, onBack, onJoin, joining, inThisRoom, onGoToRoom, toast }) {
  const t = useTheme();
  const [stage, setStage] = useState("info"); // info | ready
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [find, setFind] = useState("");
  const [camOpen, setCamOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  const mine = profile?.interests || [];
  const mix = spot.interests || [];
  const shared = sharedInterests(mine, mix.map((x) => x.name));
  const max = Math.max(1, ...mix.map((x) => x.count));

  async function finishCheckIn(result) {
    if (result === "ok") { setErr(""); setStage("ready"); toast("You're checked in."); return; }
    setErr((CHECKIN_ERRORS[result] || CHECKIN_ERRORS.missing)(spot.name));
  }

  async function checkByLocation() {
    setErr(""); setBusy("loc");
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { setErr("Location is off for Wave. Scan the venue's QR code instead."); return; }
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { data, error } = await sb.rpc("check_in", { p_venue: spot.id, p_lat: p.coords.latitude, p_lng: p.coords.longitude });
      if (error) throw error;
      await finishCheckIn(data);
    } catch (e) {
      setErr("Couldn't get your location. Scan the venue's QR code instead.");
    } finally { setBusy(""); }
  }

  async function checkByQr(hit) {
    if (hit.venue !== spot.id) { setErr("That code is for a different venue."); return; }
    setErr(""); setBusy("qr");
    const { data, error } = await sb.rpc("check_in", { p_venue: spot.id, p_code: hit.code });
    setBusy("");
    if (error) return setErr("Couldn't check you in. Check your connection and try again.");
    await finishCheckIn(data);
  }

  function enter() {
    if (!selfie) return setErr("Take tonight's selfie so your matches can recognise you.");
    setErr("");
    onJoin(spot, find.trim().slice(0, 60));
  }

  const header = (
    <View style={[s.hero, { backgroundColor: t.accent }]}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to hotspots" style={s.back}>
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "700" }}>‹</Text>
      </Pressable>
      <Text style={s.heroTitle}>{spot.name}</Text>
      <Text style={{ color: "#ffe3ee", fontSize: 14 }}>{[spot.area, busyLabel(spot)].filter(Boolean).join(" · ")}</Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={s.stat}>
          <Text style={s.statNum}>{spot.here != null ? spot.here : spot.few ? "A few" : "0"}</Text>
          <Text style={s.statLabel}>people here now</Text>
        </View>
        <View style={s.stat}>
          <Text style={s.statNum}>{spot.here != null ? spot.open_to_meet : "–"}</Text>
          <Text style={s.statLabel}>open to meet</Text>
        </View>
      </View>
    </View>
  );

  return (
    <Screen header={header}>
      {stage === "info" ? (
        <>
          {mix.length ? (
            <View style={{ gap: 10 }}>
              <Text style={[s.label, { color: t.muted }]}>PEOPLE HERE ARE INTO</Text>
              {mix.map((x) => {
                const yours = mine.includes(x.name);
                return (
                  <View key={x.name} style={s.barRow}>
                    <Text style={{ color: t.ink, fontWeight: yours ? "800" : "600", width: 128 }} numberOfLines={1}>{x.name}</Text>
                    <View style={[s.track, { backgroundColor: t.line }]}>
                      <View style={{ height: 8, borderRadius: 4, width: `${Math.round((x.count / max) * 100)}%`, backgroundColor: yours ? t.accent : t.muted }} />
                    </View>
                    <Text style={{ color: t.muted, fontWeight: "700", width: 24, textAlign: "right" }}>{x.count}</Text>
                  </View>
                );
              })}
              {shared.length ? <Text style={{ color: t.muted, fontSize: 13 }}>You share {shared.length} of these. Good odds for a conversation.</Text> : null}
            </View>
          ) : (
            <Text style={{ color: t.muted, fontSize: 15 }}>
              {spot.few ? "A few people are here so far. Interests show once it gets busier." : "Nobody's checked in yet. Be the first."}
            </Text>
          )}

          <View style={[s.locked, { backgroundColor: t.surface, borderColor: t.line }]}>
            <Text style={{ color: t.ink, fontWeight: "800", fontSize: 15 }}>Names and cards unlock when you arrive</Text>
            <Text style={{ color: t.muted, fontSize: 13, textAlign: "center" }}>Only people at the venue can see who's in the room.</Text>
          </View>

          <ErrorText>{err}</ErrorText>
          {inThisRoom ? (
            <Btn title="Go to the room" onPress={onGoToRoom} />
          ) : (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Btn kind="ghost" title="Directions" style={{ flex: 1 }}
                  onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lng}`)} />
                <Btn title="I'm here" style={{ flex: 1 }} onPress={checkByLocation} busy={busy === "loc"} disabled={!!busy} />
              </View>
              <Btn kind="link" title="Or scan the QR code at the venue" onPress={() => setScanOpen(true)} disabled={!!busy} />
            </View>
          )}
        </>
      ) : (
        <>
          <View style={[s.ok, { backgroundColor: t.dark ? "#1d3527" : "#e3f1e8" }]}>
            <Text style={{ color: t.ok, fontWeight: "800", fontSize: 15 }}>✓ You're checked in at {spot.name}</Text>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ color: t.ink, fontWeight: "600", fontSize: 15 }}>1. Tonight's selfie</Text>
            <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
              <Pressable onPress={() => setCamOpen(true)} accessibilityRole="button" accessibilityLabel={selfie ? "Retake selfie" : "Take selfie"}
                style={[s.selfieBox, { borderColor: t.line, backgroundColor: t.surface }]}>
                {selfie ? <Image source={{ uri: selfie }} style={{ width: "100%", height: "100%" }} accessibilityLabel="Your selfie" />
                  : <Text style={{ fontSize: 30 }}>📷</Text>}
              </Pressable>
              <View style={{ flex: 1, gap: 6 }}>
                <Btn kind="ghost" small title={selfie ? "Retake" : "Take selfie"} onPress={() => setCamOpen(true)} style={{ alignSelf: "flex-start" }} />
                <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }}>Front camera only. Only your matches see it, and it's deleted when you leave.</Text>
              </View>
            </View>
          </View>

          <Field label="2. Where are you and what are you wearing?" value={find} onChangeText={setFind}
            placeholder="e.g. Green jacket, by the DJ booth" maxLength={60} counter
            hint="Matches see this next to your selfie. Update it if you move." />

          <View style={[s.card, { backgroundColor: t.bg, borderColor: t.line }]}>
            <Text style={{ color: t.muted, fontSize: 13, fontWeight: "700" }}>Your card shows</Text>
            <Text style={{ color: t.ink, fontSize: 14 }}>{profile?.name} · {mine.join(", ")}</Text>
          </View>

          <ErrorText>{err}</ErrorText>
          <Btn title="Enter the room" onPress={enter} busy={joining} />
        </>
      )}

      <SelfieCamera visible={camOpen} onClose={() => setCamOpen(false)} onTaken={setSelfie} />
      <QrScanner visible={scanOpen} onClose={() => setScanOpen(false)} onCheckin={checkByQr} title={`Scan the code at ${spot.name}`} />
    </Screen>
  );
}

const s = StyleSheet.create({
  hero: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 18, gap: 10 },
  back: { width: 44, height: 44, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center" },
  heroTitle: { color: "#fff", fontSize: 30, ...FONT.display },
  stat: { flex: 1, backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 16, padding: 12 },
  statNum: { color: "#fff", fontSize: 28, ...FONT.display },
  statLabel: { color: "#ffe3ee", fontSize: 13, marginTop: 2 },
  label: { fontSize: 12, fontWeight: "700", letterSpacing: 0.8 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: "hidden" },
  locked: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 6, alignItems: "center" },
  ok: { borderRadius: 14, padding: 12 },
  selfieBox: { width: 84, height: 84, borderRadius: 20, borderWidth: 2, borderStyle: "dashed", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 4 },
});
