import React, { useEffect, useRef, useState, useCallback } from "react";
import { View, Text, ActivityIndicator, AppState, Pressable, StyleSheet } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { sb } from "./src/supabase";
import { isConfigured } from "./src/config";
import { useTheme } from "./src/theme";
import { Btn, Brand, FONT } from "./src/ui";
import { registerForPush, forgetPushToken } from "./src/push";
import { Room, newSessionId } from "./src/room";
import { listMatches, lastMessages, watchChats, otherId } from "./src/chat";
import SignIn from "./src/screens/SignIn";
import Profile from "./src/screens/Profile";
import Hotspots from "./src/screens/Hotspots";
import HotspotDetail from "./src/screens/HotspotDetail";
import RoomScreen from "./src/screens/RoomScreen";
import Chats from "./src/screens/Chats";
import ChatScreen from "./src/screens/ChatScreen";
import FriendsScreen from "./src/screens/FriendsScreen";
import VisibilityScreen from "./src/screens/VisibilityScreen";
import { loadFriends } from "./src/friends";
import Screen from "./src/screens/Screen";

const SEEN_KEY = "wave.chatSeen";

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

const TABS = [["hotspots", "Hotspots", "◎"], ["room", "My room", "◉"], ["chats", "Chats", "✉"], ["profile", "Profile", "●"]];

function TabBar({ tab, setTab, badge, inRoom }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.tabs, { backgroundColor: t.surface, borderTopColor: t.line, paddingBottom: Math.max(insets.bottom, 10) }]} accessibilityRole="tablist">
      {TABS.map(([key, label, icon]) => {
        const on = tab === key;
        const dot = (key === "chats" && badge) || (key === "room" && inRoom);
        return (
          <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={label + (key === "chats" && badge ? ", new messages" : "")} style={s.tab}>
            <View>
              <Text style={{ color: on ? t.accent : t.muted, fontSize: 20, textAlign: "center" }}>{icon}</Text>
              {dot ? <View style={[s.badge, { backgroundColor: key === "room" ? t.ok : t.accent, borderColor: t.surface }]} /> : null}
            </View>
            <Text style={{ color: on ? t.accent : t.muted, fontSize: 12, fontWeight: on ? "700" : "600" }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Main() {
  const t = useTheme();
  const [session, setSession] = useState(undefined); // undefined = loading
  const [banned, setBanned] = useState(false);
  const [profile, setProfile] = useState(undefined); // undefined = loading, null = needs setup
  const [tab, setTab] = useState("hotspots");
  const [spot, setSpot] = useState(null);             // hotspot being viewed
  const [sub, setSub] = useState(null);               // "friends" | "visibility" over the current tab
  const [friends, setFriends] = useState([]);
  const [venue, setVenue] = useState(null);           // { id, name } of the room I'm in
  const [selfie, setSelfie] = useState("");
  const [snap, setSnap] = useState(null);
  const [joining, setJoining] = useState(false);
  const [matches, setMatches] = useState([]);
  const [last, setLast] = useState({});
  const [seen, setSeen] = useState({});               // match id -> last seen message id
  const [chat, setChat] = useState(null);             // open chat (match row)
  const [incoming, setIncoming] = useState(null);
  const [toastText, setToastText] = useState("");
  const roomRef = useRef(null);
  const toastTimer = useRef(null);
  const sessionId = useRef(newSessionId());
  const chatRef = useRef(null);
  chatRef.current = chat;
  const uid = session?.user?.id;

  const toast = useCallback((msg) => {
    setToastText(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(""), 3500);
  }, []);

  // ── login ──
  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY).then((v) => { try { if (v) setSeen(JSON.parse(v)); } catch (e) {} });
    if (!sb) { setSession(null); return; }
    sb.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s2) => setSession(s2 || null));
    return () => sub.subscription.unsubscribe();
  }, []);

  // ── after sign-in: ban check, profile, notifications ──
  useEffect(() => {
    if (!uid) { setProfile(undefined); return; }
    sb.from("banned").select("user_id").eq("user_id", uid).maybeSingle().then(({ data }) => setBanned(!!data));
    sb.from("profiles").select("*").eq("user_id", uid).maybeSingle().then(({ data }) => setProfile(data || null));
    registerForPush();
  }, [uid]);

  // ── chats ──
  const loadChats = useCallback(async () => {
    if (!uid) return;
    try {
      const ms = await listMatches(uid);
      setMatches(ms);
      setLast(await lastMessages(ms.map((m) => m.id)));
    } catch (e) {}
  }, [uid]);

  const refreshFriends = useCallback(async () => {
    if (!uid) return;
    try { setFriends(await loadFriends()); } catch (e) {}
  }, [uid]);

  async function updateProfile(patch) {
    const { error } = await sb.from("profiles").update(patch).eq("user_id", uid);
    if (error) return false;
    setProfile((p) => ({ ...p, ...patch }));
    refreshFriends();
    return true;
  }

  async function reloadProfileAndFriends() {
    const { data } = await sb.from("profiles").select("*").eq("user_id", uid).maybeSingle();
    if (data) setProfile(data);
    await refreshFriends();
  }

  useEffect(() => {
    if (!uid || !profile) return;
    refreshFriends();
    const iv = setInterval(refreshFriends, 60_000);
    return () => clearInterval(iv);
  }, [uid, !!profile, refreshFriends]);

  useEffect(() => {
    if (!uid || !profile) return;
    loadChats();
    const stop = watchChats(
      (msg) => {
        setLast((l) => ({ ...l, [msg.match_id]: msg }));
        setIncoming(msg);
        if (msg.from_user !== uid && chatRef.current?.id !== msg.match_id) toast("New message");
      },
      () => loadChats(),
    );
    const iv = setInterval(loadChats, 60_000); // also catches chats closing after 24 h
    return () => { stop(); clearInterval(iv); };
  }, [uid, !!profile, loadChats]);

  function markSeen(m) {
    const id = last[m.id]?.id;
    if (!id) return;
    const next = { ...seen, [m.id]: id };
    setSeen(next);
    AsyncStorage.setItem(SEEN_KEY, JSON.stringify(next)).catch(() => {});
  }
  useEffect(() => { if (chat && last[chat.id]) markSeen(chat); }, [chat?.id, last[chat?.id || 0]?.id]);

  const unread = {};
  for (const m of matches) { const l = last[m.id]; if (l && l.from_user !== uid && seen[m.id] !== l.id) unread[m.id] = true; }
  const anyUnread = Object.keys(unread).length > 0;

  // ── coming back to the app ──
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") { if (roomRef.current) roomRef.current.resume(); loadChats(); refreshFriends(); }
    });
    return () => sub.remove();
  }, [loadChats, refreshFriends]);

  // ── room ──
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
    if (ev.type === "kicked") { closeRoom(true); setVenue(null); toast("Wave is open on another phone, so this one left the room."); }
    else if (ev.type === "removed") { closeRoom(true); setVenue(null); toast("You're no longer in the room. Check in again to continue."); }
    else if (ev.type === "omw") toast(`${who} is on the way to say hi`);
    else if (ev.type === "omw_ok") toast(`${who} said see you!`);
    else if (ev.type === "omw_no") toast(`${who} can't chat right now. Try again later.`);
    else if (ev.type === "free") toast(`${who} is free now`);
  }, [closeRoom, toast]);

  async function joinRoom(h, find) {
    setJoining(true);
    await closeRoom();
    const r = new Room({ uid, code: h.id, sessionId: sessionId.current, onChange: setSnap, onEvent });
    roomRef.current = r;
    try {
      await r.join({ name: profile.name, about: "", interests: profile.interests }, selfie, find);
      setVenue({ id: h.id, name: h.name });
      setSpot(null);
      setTab("room");
    } catch (e) {
      roomRef.current = null;
      toast(String(e?.message || "").includes("row-level") ? "Check in at the venue first." : "Couldn't join the room. Check your connection and try again.");
    }
    setJoining(false);
  }

  async function leave() {
    await closeRoom();
    setSelfie(""); // selfies don't outlive the room
    setVenue(null);
    setTab("hotspots");
  }

  // ── profile and account ──
  async function saveProfile(p) {
    const { error } = await sb.from("profiles").upsert({ user_id: uid, name: p.name, interests: p.interests, updated_at: new Date().toISOString() });
    if (error) return false;
    setProfile({ ...(profile || {}), user_id: uid, ...p });
    if (roomRef.current) roomRef.current.updateMe({ name: p.name, interests: p.interests }).catch(() => {});
    if (profile) toast("Saved.");
    return true;
  }

  async function signOut() {
    await closeRoom();
    await forgetPushToken();
    await sb.auth.signOut();
    setSelfie(""); setVenue(null); setBanned(false); setMatches([]); setChat(null); setFriends([]); setSub(null); setTab("hotspots");
  }

  async function deleteAccount() {
    await closeRoom();
    const { error } = await sb.rpc("delete_me");
    if (error) { toast("Couldn't delete your account. Try again, or email us."); return; }
    await AsyncStorage.multiRemove([SEEN_KEY, "wave.profile"]).catch(() => {});
    await sb.auth.signOut();
    setSelfie(""); setVenue(null); setMatches([]); setChat(null); setTab("hotspots");
    toast("Your account is deleted.");
  }

  // ── screens ──
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {renderScreen()}
      <Toast text={toastText} />
    </View>
  );

  function renderScreen() {
  if (!isConfigured) {
    return <Message title="Almost ready" body="This copy of Wave isn't connected to its server yet. Add the Supabase details to src/config.js and build again." />;
  }
  if (session === undefined || (session && profile === undefined)) {
    return <View style={[s.center, { backgroundColor: t.bg }]}><ActivityIndicator color={t.accent} size="large" /></View>;
  }
  if (!session) return <SignIn />;
  if (banned) {
    return <Message title="This number can't use Wave" body="It was blocked after reports from other people. If you think this is a mistake, contact us." action={<Btn kind="ghost" title="Sign out" onPress={signOut} />} />;
  }
  if (!profile) return <Profile onboarding profile={null} onSave={saveProfile} onSignOut={signOut} onDeleteAccount={deleteAccount} />;

  if (chat) {
    const other = otherId(chat, uid);
    const inSameRoom = venue && chat.venue_id === venue.id && snap;
    return (
      <ChatScreen uid={uid} match={matches.find((m) => m.id === chat.id) || chat} myInterests={profile.interests}
        selfie={inSameRoom ? snap.selfies?.[other]?.photo : null} find={inSameRoom ? snap.selfies?.[other]?.find : null}
        incoming={incoming} toast={toast} onChanged={loadChats} onBack={() => setChat(null)} />
    );
  }

  let body;
  if (sub === "friends") {
    body = <FriendsScreen uid={uid} profile={profile} friends={friends} currentVenue={venue?.id} toast={toast}
      onBack={() => setSub(null)} onOpenVisibility={() => setSub("visibility")} onChanged={reloadProfileAndFriends} />;
  } else if (sub === "visibility") {
    body = <VisibilityScreen uid={uid} profile={profile} friends={friends} toast={toast} onSave={updateProfile}
      onBack={() => setSub("friends")} onOpenFriends={() => setSub("friends")} />;
  } else if (tab === "hotspots") {
    body = spot
      ? <HotspotDetail spot={spot} profile={profile} selfie={selfie} setSelfie={setSelfie} toast={toast} joining={joining}
          inThisRoom={venue?.id === spot.id} onGoToRoom={() => { setSpot(null); setTab("room"); }}
          onBack={() => setSpot(null)} onJoin={joinRoom} />
      : <Hotspots onOpen={setSpot} currentVenue={venue?.id} friends={friends} onOpenFriends={() => setSub("friends")} />;
  } else if (tab === "room") {
    body = roomRef.current && snap
      ? <RoomScreen room={roomRef.current} snap={snap} profile={profile} venueName={venue?.name} venueId={venue?.id} friends={friends} selfie={selfie} toast={toast}
          onLeave={leave} onOpenChat={setChat} />
      : <Message title="You're not in a room yet" body="Pick a hotspot, go there, and check in when you arrive. Then you'll see who's open to meeting people."
          action={<Btn title="See hotspots" onPress={() => setTab("hotspots")} />} />;
  } else if (tab === "chats") {
    body = <Chats uid={uid} matches={matches} last={last} unread={unread} onOpen={setChat} onRefresh={loadChats} />;
  } else {
    body = <Profile key={profile.updated_at || "p"} profile={profile} onSave={saveProfile} onSignOut={signOut} onDeleteAccount={deleteAccount}
      onOpenFriends={() => setSub("friends")} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flex: 1 }}>{body}</View>
      <TabBar tab={tab} setTab={(k) => { setTab(k); setSub(null); if (k !== "hotspots") setSpot(null); }} badge={anyUnread} inRoom={!!venue} />
    </View>
  );
  }
}

function Root() {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <Main />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  toastWrap: { position: "absolute", left: 16, right: 16, bottom: 96, alignItems: "center" },
  toast: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, maxWidth: 520 },
  tabs: { flexDirection: "row", borderTopWidth: 1, paddingTop: 8 },
  tab: { flex: 1, alignItems: "center", gap: 2, minHeight: 48, justifyContent: "center" },
  badge: { position: "absolute", top: -2, right: -8, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
});
