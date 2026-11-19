import React, { useEffect, useRef, useState, useCallback } from "react";
import { View, Text, ActivityIndicator, AppState, StyleSheet } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { sb } from "./src/supabase";
import { isConfigured } from "./src/config";
import { useTheme } from "./src/theme";
import { Btn, Brand, FONT } from "./src/ui";
import { registerForPush, forgetPushToken } from "./src/push";
import { Room, newSessionId } from "./src/room";
import SignIn from "./src/screens/SignIn";
import Join from "./src/screens/Join";
import RoomScreen from "./src/screens/RoomScreen";
import Screen from "./src/screens/Screen";

const PROFILE_KEY = "wave.profile";

function Toast({ text }) {
  const t = useTheme();
  if (!text) return null;
  return (
    <View pointerEvents="none" style={s.toastWrap}>
      <View style={[s.toast, { backgroundColor: t.ink }]} accessibilityLiveRegion="polite">
        <Text style={{ color: t.bg, fontWeight: "600", fontSize: 14 }}>{text}</Text>
      </View>
    </View>
  );
}

function Message({ title, body, action }) {
  const t = useTheme();
  return (
    <Screen>
      <Brand />
      <Text style={{ color: t.ink, fontSize: 30, lineHeight: 34, ...FONT.display }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 16, lineHeight: 23 }}>{body}</Text>
      {action}
    </Screen>
  );
}

function Main() {
  const t = useTheme();
  const [session, setSession] = useState(undefined); // undefined = loading
  const [banned, setBanned] = useState(false);
  const [profile, setProfile] = useState({ code: "", name: "", about: "", vibes: ["Chat"], findme: "" });
  const [selfie, setSelfie] = useState("");
  const [snap, setSnap] = useState(null);
  const [mode, setMode] = useState("join"); // join | room | edit
  const [joining, setJoining] = useState(false);
  const [toastText, setToastText] = useState("");
  const roomRef = useRef(null);
  const toastTimer = useRef(null);
  const sessionId = useRef(newSessionId());

  const toast = useCallback((msg) => {
    setToastText(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(""), 3500);
  }, []);

  // Load saved card details and the login.
  useEffect(() => {
    AsyncStorage.getItem(PROFILE_KEY).then((v) => { try { if (v) setProfile((p) => ({ ...p, ...JSON.parse(v) })); } catch (e) {} });
    if (!sb) { setSession(null); return; }
    sb.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s2) => setSession(s2 || null));
    return () => sub.subscription.unsubscribe();
  }, []);

  // After sign-in: check for a ban and register for notifications.
  useEffect(() => {
    if (!session) return;
    sb.from("banned").select("user_id").eq("user_id", session.user.id).maybeSingle().then(({ data }) => setBanned(!!data));
    registerForPush();
  }, [session?.user?.id]);

  // Coming back to the app: catch up on what happened.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => { if (st === "active" && roomRef.current) roomRef.current.resume(); });
    return () => sub.remove();
  }, []);

  const closeRoom = useCallback(async (silent) => {
    const r = roomRef.current;
    roomRef.current = null;
    setSnap(null);
    if (r && !silent) await r.leave().catch(() => {});
    else if (r) { r.closed = true; clearInterval(r.timer); if (r.channel) sb.removeChannel(r.channel); }
  }, []);

  const onEvent = useCallback((ev) => {
    const r = roomRef.current;
    const who = r?.person(ev.from)?.name || "Your match";
    if (ev.type === "kicked") { closeRoom(true); setMode("join"); toast("Wave is open on another phone, so this one left the room."); }
    else if (ev.type === "removed") { closeRoom(true); setMode("join"); toast("You're no longer in the room. Join again to continue."); }
    else if (ev.type === "omw") toast(`${who} is on the way to say hi`);
    else if (ev.type === "omw_ok") toast(`${who} said see you!`);
    else if (ev.type === "omw_no") toast(`${who} can't chat right now. Try again later.`);
    else if (ev.type === "free") toast(`${who} is free now`);
  }, [closeRoom, toast]);

  async function submitCard(card) {
    const next = { ...profile, ...card };
    setProfile(next);
    AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next)).catch(() => {});

    if (mode === "edit" && roomRef.current) {
      const r = roomRef.current;
      setJoining(true);
      try {
        await r.updateMe({ name: next.name, about: next.about, vibes: next.vibes });
        await r.setSelfie(selfie, next.findme);
        setMode("room");
      } catch (e) { toast("Couldn't save. Check your connection and try again."); }
      setJoining(false);
      return;
    }

    setJoining(true);
    await closeRoom();
    const r = new Room({ uid: session.user.id, code: next.code, sessionId: sessionId.current, onChange: setSnap, onEvent });
    roomRef.current = r;
    try {
      await r.join({ name: next.name, about: next.about, vibes: next.vibes }, selfie, next.findme);
      setMode("room");
    } catch (e) {
      roomRef.current = null;
      toast(String(e?.message || "").includes("row-level") ? "This number can't join rooms." : "Couldn't join the room. Check your connection and try again.");
    }
    setJoining(false);
  }

  async function leave() {
    await closeRoom();
    setSelfie(""); // selfies don't outlive the room
    setMode("join");
  }

  async function signOut() {
    await closeRoom();
    await forgetPushToken();
    await sb.auth.signOut();
    setSelfie(""); setMode("join"); setBanned(false);
  }

  async function deleteAccount() {
    await closeRoom();
    const { error } = await sb.rpc("delete_me");
    if (error) { toast("Couldn't delete your account. Try again, or email us."); return; }
    await AsyncStorage.removeItem(PROFILE_KEY).catch(() => {});
    await sb.auth.signOut();
    setProfile({ code: "", name: "", about: "", vibes: ["Chat"], findme: "" });
    setSelfie(""); setMode("join");
    toast("Your account is deleted.");
  }

  let body;
  if (!isConfigured) {
    body = <Message title="Almost ready" body="This copy of Wave isn't connected to its server yet. Add the Supabase details to src/config.js and build again." />;
  } else if (session === undefined) {
    body = <View style={[s.center, { backgroundColor: t.bg }]}><ActivityIndicator color={t.accent} size="large" /></View>;
  } else if (!session) {
    body = <SignIn />;
  } else if (banned) {
    body = <Message title="This number can't use Wave" body="It was blocked after reports from other people. If you think this is a mistake, contact the event host." action={<Btn kind="ghost" title="Sign out" onPress={signOut} />} />;
  } else if (mode === "room" && roomRef.current && snap) {
    body = <RoomScreen room={roomRef.current} snap={snap} profile={profile} selfie={selfie} toast={toast}
      onEdit={() => setMode("edit")} onLeave={leave} />;
  } else {
    body = <Join key={mode} profile={profile} selfie={selfie} setSelfie={setSelfie} editing={mode === "edit" && !!roomRef.current}
      onSubmit={submitCard} onSignOut={signOut} onDeleteAccount={deleteAccount} joining={joining} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      {body}
      <Toast text={toastText} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  toastWrap: { position: "absolute", left: 16, right: 16, bottom: 40, alignItems: "center" },
  toast: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, maxWidth: 520 },
});
