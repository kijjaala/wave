import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet, Linking, RefreshControl } from "react-native";
import { useTheme } from "../theme";
import { Btn, Avatar, FONT } from "../ui";
import { syncContacts, hideFrom, unhide, inviteFriends, sinceText, isInvisible } from "../friends";
import Screen from "./Screen";

const SHARE_LABEL = { nobody: "Nobody", all: "All your friends", picked: "Only friends you pick" };

export default function FriendsScreen({ uid, profile, friends, currentVenue, onBack, onOpenVisibility, onChanged, toast }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const synced = !!profile.contacts_synced_at;

  async function find() {
    setBusy(true);
    const r = await syncContacts();
    setBusy(false);
    if (r.status === "denied") { setDenied(true); return; }
    if (r.status !== "ok") { toast("Couldn't check your contacts. Try again."); return; }
    setDenied(false);
    await onChanged();
    toast(r.friends ? `Found ${r.friends} friend${r.friends === 1 ? "" : "s"} on Wave.` : "Contacts checked.");
  }

  async function act(fn, msg) {
    try { await fn(); await onChanged(); if (msg) toast(msg); }
    catch (e) { toast("That didn't go through. Try again."); }
  }

  const visible = friends.filter((f) => !f.hidden_by_me);
  const out = visible.filter((f) => f.venue_id);
  const quiet = visible.filter((f) => !f.venue_id);
  const hidden = friends.filter((f) => f.hidden_by_me);

  const header = (
    <View style={[s.top, { borderBottomColor: t.line }]}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={[s.back, { borderColor: t.line, backgroundColor: t.surface }]}>
        <Text style={{ color: t.ink, fontSize: 22, fontWeight: "600" }}>‹</Text>
      </Pressable>
      <Text style={[s.h1, { color: t.ink, flex: 1 }]}>Friends</Text>
      <Btn small title="Invite friends to Wave" onPress={inviteFriends} />
    </View>
  );

  if (!synced) {
    return (
      <Screen header={header}>
        <Text style={[s.big, { color: t.ink }]}>See which friends are out tonight</Text>
        <Text style={{ color: t.muted, fontSize: 16, lineHeight: 23 }}>
          Wave checks your phone's contacts for friends already on Wave. You only see each other if you've both saved each other's number.
        </Text>
        {[
          ["Numbers are checked, not kept.", "They're turned into codes on your phone, compared once, and Wave doesn't store your address book."],
          ["Where you are stays private", "until you choose who can see it."],
          ["Hide from anyone,", "any time, without them knowing."],
        ].map(([b, rest]) => (
          <Text key={b} style={{ color: t.ink, fontSize: 15, lineHeight: 21 }}><Text style={{ fontWeight: "800" }}>{b}</Text> {rest}</Text>
        ))}
        {denied ? (
          <View style={{ gap: 8 }}>
            <Text style={{ color: t.accent, fontWeight: "600" }}>Contacts access is off for Wave. You can turn it on in your phone's settings.</Text>
            <Btn kind="ghost" title="Open settings" onPress={() => Linking.openSettings()} />
          </View>
        ) : null}
        <Btn title="Find my friends" onPress={find} busy={busy} />
        <Text style={{ color: t.muted, fontSize: 13, textAlign: "center" }}>Your phone will ask to allow access to contacts.</Text>
      </Screen>
    );
  }

  return (
    <Screen header={header} refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent}
      onRefresh={async () => { setRefreshing(true); await onChanged(); setRefreshing(false); }} />}>
      <Pressable onPress={onOpenVisibility} accessibilityRole="button" style={[s.setting, { backgroundColor: t.surface, borderColor: t.line }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.muted, fontSize: 13 }}>Who can see which venue you're at</Text>
          <Text style={{ color: t.ink, fontSize: 16, fontWeight: "700" }}>
            {!profile.discoverable ? "Nobody: you're not shown to friends" : isInvisible(profile) ? "Invisible tonight" : SHARE_LABEL[profile.share_mode] || "Nobody"}
          </Text>
        </View>
        <Text style={{ color: t.accent, fontWeight: "700" }}>Change</Text>
      </Pressable>

      {!profile.discoverable ? (
        <View style={[s.note, { backgroundColor: t.glowSoft }]}>
          <Text style={{ color: t.ink, fontSize: 14, lineHeight: 20 }}>
            Friends can only see each other when both have "Show friends I'm on Wave" turned on. It's off for you right now.
          </Text>
          <Btn small kind="glow" title="Turn it on" onPress={onOpenVisibility} style={{ alignSelf: "flex-start" }} />
        </View>
      ) : null}

      {profile.discoverable && !friends.length ? (
        <View style={s.empty}>
          <Text style={[s.emptyTitle, { color: t.ink }]}>No friends here yet</Text>
          <Text style={{ color: t.muted, textAlign: "center", fontSize: 15, lineHeight: 21 }}>
            Friends show up when they join Wave and have your number saved too. Invite a few to get started.
          </Text>
        </View>
      ) : null}

      {out.length ? <Section title="Out now" t={t}>
        {out.map((f) => (
          <Row key={f.user_id} t={t} f={f} highlight={f.venue_id === currentVenue}
            sub={`At ${f.venue_name} · ${sinceText(f.here_since)}`}
            badge={f.venue_id === currentVenue ? "Same room" : null}
            action={<Btn small kind="quiet" title="Hide" onPress={() => act(() => hideFrom(uid, f.user_id), `${f.name} won't see where you are.`)} />} />
        ))}
      </Section> : null}

      {quiet.length ? <Section title="Not sharing where they are" t={t}>
        {quiet.map((f) => (
          <Row key={f.user_id} t={t} f={f}
            action={<Btn small kind="quiet" title="Hide" onPress={() => act(() => hideFrom(uid, f.user_id), `${f.name} won't see where you are.`)} />} />
        ))}
      </Section> : null}

      {hidden.length ? <Section title="Hidden: never see where you are" t={t}>
        {hidden.map((f) => (
          <Row key={f.user_id} t={t} f={f} dim
            action={<Btn small kind="ghost" title="Unhide" onPress={() => act(() => unhide(uid, f.user_id))} />} />
        ))}
        <Text style={{ color: t.muted, fontSize: 12 }}>They aren't told. To them you just look like you're not sharing.</Text>
      </Section> : null}

      <Btn kind="link" title={busy ? "Checking contacts…" : "Check my contacts again"} onPress={find} disabled={busy} />
    </Screen>
  );
}

function Section({ title, children, t }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: t.muted, fontSize: 12, fontWeight: "700", letterSpacing: 0.8 }}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function Row({ t, f, sub, badge, action, highlight, dim }) {
  return (
    <View style={[s.row, { backgroundColor: dim ? t.bg : t.surface, borderColor: highlight ? t.ok : t.line }, highlight && { borderWidth: 2 }]}>
      <Avatar name={f.name} id={f.user_id} size={40} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: dim ? t.muted : t.ink, fontSize: 16, fontWeight: "700" }} numberOfLines={1}>{f.name}</Text>
        {sub ? <Text style={{ color: t.muted, fontSize: 13 }} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {badge ? <View style={[s.badge, { backgroundColor: t.dark ? "#1d3527" : "#e3f1e8" }]}><Text style={{ color: t.ok, fontSize: 12, fontWeight: "700" }}>{badge}</Text></View> : null}
      {action}
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  back: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  h1: { fontSize: 26, ...FONT.display },
  big: { fontSize: 28, lineHeight: 32, ...FONT.display },
  setting: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 16, padding: 14 },
  note: { borderRadius: 14, padding: 12, gap: 10 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 20 },
  emptyTitle: { fontSize: 20, ...FONT.display },
  row: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 16, padding: 10 },
  badge: { borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9 },
});
