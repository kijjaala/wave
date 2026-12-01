import React, { useState } from "react";
import { View, Text, Image, Pressable, StyleSheet, Alert, RefreshControl } from "react-native";
import { useTheme } from "../theme";
import { Btn, Field, Tag, Badge, Avatar, Brand, FONT } from "../ui";
import { MAX_MATCHES } from "../room";
import { startersFor, sharedInterests } from "../interests";
import Screen from "./Screen";


function ago(ts) {
  if (!ts) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  return m < 1 ? "just arrived" : m < 60 ? `here ${m} min` : `here ${Math.floor(m / 60)} h`;
}
const nameOf = (p) => (p?.name || "Someone").slice(0, 24);

export default function RoomScreen({ room, snap, profile, venueName, venueId, selfie, onLeave, onOpenChat, toast, friends = [] }) {
  // Friends who share their location with me and are in this room.
  const friendsHere = friends.filter((f) => f.venue_id && f.venue_id === venueId && !f.hidden_by_me);
  const friendIds = new Set(friendsHere.map((f) => f.user_id));
  const [bannerOff, setBannerOff] = useState(false);
  const t = useTheme();
  const [where, setWhere] = useState(profile.findme || "");
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const me = snap.me || {};
  const iAmFull = snap.matchCount >= MAX_MATCHES;

  const act = async (id, fn, failMsg) => {
    setBusyId(id);
    try { await fn(); } catch (e) { toast(failMsg || "That didn't go through. Check your connection and try again."); }
    finally { setBusyId(null); }
  };

  const others = snap.members;
  const isMatch = (id) => snap.wavesOut.has(id) && snap.wavesIn.has(id);
  const visible = others.filter((p) => p.status !== "away" || isMatch(p.user_id));
  const rank = (p) => (isMatch(p.user_id) ? 0 : snap.wavesIn.has(p.user_id) ? 1 : 2);
  const sorted = [...visible].sort((a, b) => rank(a) - rank(b) || new Date(b.joined_at) - new Date(a.joined_at));

  function moreMenu(p) {
    const name = nameOf(p);
    Alert.alert(name, "If someone makes you uncomfortable, block them. They won't see you and you won't see them.", [
      { text: "Block", style: "destructive", onPress: () => act(p.user_id, () => room.block(p.user_id).then(() => toast(`${name} is blocked.`))) },
      { text: "Report", onPress: () => reportMenu(p) },
      { text: "Cancel", style: "cancel" },
    ]);
  }
  function reportMenu(p) {
    const name = nameOf(p);
    const send = (reason) => act(p.user_id, async () => {
      const ok = await room.report(p.user_id, reason);
      toast(ok ? `Reported and blocked. The Wave team will review ${name}.` : `${name} is blocked, but the report didn't send. Tell the host.`);
    });
    Alert.alert(`Report ${name}`, "What happened?", [
      { text: "Harassment or rude", onPress: () => send("harassment") },
      { text: "Fake or misleading", onPress: () => send("fake") },
      { text: "Cancel", style: "cancel" },
    ]);
  }
  function notThem(p) {
    const name = nameOf(p);
    Alert.alert("Wrong person?", `If the note led you to someone who doesn't match ${name}'s selfie, report it. ${name} will be blocked for you.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Report", style: "destructive", onPress: () => act(p.user_id, async () => {
        const ok = await room.report(p.user_id, "not_them");
        toast(ok ? `Reported. ${name} is blocked, and the Wave team will review it.` : `${name} is blocked, but the report didn't send.`);
      }) },
    ]);
  }

  const header = (
    <View style={[s.bar, { backgroundColor: t.bg, borderBottomColor: t.line }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Brand size={14} />
        <Text style={[s.venue, { color: t.ink }]} numberOfLines={1}>{venueName}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={[s.dot, { backgroundColor: snap.connected ? t.ok : t.muted }]} />
          <Text style={{ color: t.muted, fontSize: 13 }}>
            {snap.connected ? `${others.length + 1} here · ${visible.length} open to meet` + (friendsHere.length ? ` · ${friendsHere.length} friend${friendsHere.length === 1 ? "" : "s"}` : "") : "Connecting…"}
          </Text>
        </View>
      </View>
      <View style={[s.seg, { borderColor: t.line, backgroundColor: t.surface }]} accessibilityRole="radiogroup">
        {[["open", "Open to meet"], ["away", "Hidden"]].map(([v, label]) => (
          <Pressable key={v} onPress={() => room.updateMe({ status: v })} accessibilityRole="radio" accessibilityState={{ selected: me.status === v }}
            style={[s.segBtn, me.status === v && { backgroundColor: t.ink }]}>
            <Text style={{ color: me.status === v ? t.bg : t.muted, fontWeight: "600", fontSize: 13 }}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <Screen header={header} refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent}
      onRefresh={async () => { setRefreshing(true); await room.refresh(); setRefreshing(false); }} />}>

      {/* Your card */}
      <View style={[s.box, { borderColor: t.line }]}>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          {selfie ? <Image source={{ uri: selfie }} style={s.thumb} accessibilityLabel="Your selfie" /> : null}
          <Text style={{ color: t.ink, flex: 1, fontSize: 14, lineHeight: 20 }}>
            {me.status === "away" ? "You're hidden. Nobody sees your card." : `You're visible as ${profile.name}. Your selfie only goes to matches.`}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Field value={where} onChangeText={setWhere} placeholder="Where are you now?" maxLength={60} style={{ flex: 1 }} inputStyle={{ paddingVertical: 9, fontSize: 15 }} accessibilityLabel="Where you are now" />
          <Btn kind="ghost" small title="Update" onPress={() => act("where", async () => { await room.setFind(where.trim()); toast(where.trim() ? `Your matches now see: ${where.trim()}` : "Location note cleared."); })} />
        </View>
        {me.chatting ? (
          <View style={[s.chatting, { backgroundColor: t.glowSoft }]}>
            <Text style={{ color: t.ink, flex: 1, fontSize: 14 }}>You're chatting. Your other matches are waiting until you're free.</Text>
            <Btn kind="glow" small title="I'm free again" onPress={() => act("free", () => room.freeAgain().then(() => toast("Your matches know you're free.")))} />
          </View>
        ) : null}
        {iAmFull ? <Text style={{ color: t.muted, fontSize: 13 }}>You have {MAX_MATCHES} matches, so you're not taking new waves. Unmatch someone to open up.</Text> : null}
      </View>

      {/* "On my way" requests to answer */}
      {snap.incoming.map((req) => {
        const p = others.find((x) => x.user_id === req.from);
        if (!p) return null;
        return (
          <View key={req.from + req.at} style={[s.incoming, { backgroundColor: t.glowSoft, borderColor: t.glow }]}>
            <Text style={{ color: t.ink, fontSize: 17, ...FONT.display }}>{nameOf(p)} is on the way to say hi</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Btn kind="glow" title="See you" onPress={() => act("ans", () => room.answer(req, true))} style={{ flex: 1 }} />
              <Btn kind="ghost" title="Not right now" onPress={() => act("ans", () => room.answer(req, false))} style={{ flex: 1 }} />
            </View>
          </View>
        );
      })}

      {friendsHere.length && !bannerOff ? (
        <View style={[s.friendBanner, { backgroundColor: t.dark ? "#1d3527" : "#e3f1e8" }]}>
          <Text style={{ color: t.ok, fontWeight: "800", fontSize: 15, flex: 1 }}>
            {friendsHere.length === 1 ? `${friendsHere[0].name} is here too` : `${friendsHere.map((f) => f.name).slice(0, 3).join(", ")} are here too`}
          </Text>
          <Pressable onPress={() => setBannerOff(true)} accessibilityRole="button" accessibilityLabel="Dismiss" hitSlop={10}>
            <Text style={{ color: t.ok, fontSize: 18, fontWeight: "700" }}>×</Text>
          </Pressable>
        </View>
      ) : null}

      {/* People */}
      <View style={{ gap: 12 }}>
        {!sorted.length ? (
          <View style={s.empty}>
            <Text style={[s.emptyTitle, { color: t.ink }]}>{snap.connected ? "You're the first one here" : "Joining the room…"}</Text>
            <Text style={{ color: t.muted, fontSize: 15, textAlign: "center" }}>Cards show up here the moment people check in. Tell your friends about Wave.</Text>
          </View>
        ) : null}
        {sorted.map((p) => {
          const id = p.user_id, name = nameOf(p);
          const theyWaved = snap.wavesIn.has(id), iWaved = snap.wavesOut.has(id), match = theyWaved && iWaved;
          const th = snap.selfies[id];
          const out = snap.outgoing[id];
          const theyFull = p.full_matches && !theyWaved && !iWaved;
          const mine = profile.interests || [];
          const theirs = p.interests || [];
          const common = sharedInterests(mine, theirs);
          const ordered = [...common, ...theirs.filter((i) => !mine.includes(i))];
          const starters = startersFor(mine, theirs);
          const chatMatch = snap.matchByUser?.[id];
          return (
            <View key={id} style={[s.card, { backgroundColor: t.surface, borderColor: match ? t.glow : theyWaved ? t.glow : t.line }, match && { borderWidth: 2 }]}>
              <View style={s.top}>
                <Avatar name={name} id={id} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.name, { color: t.ink }]}>{name}</Text>
                  <Text style={{ color: t.muted, fontSize: 13 }}>{p.chatting ? "chatting right now" : ago(p.joined_at)}</Text>
                </View>
                {friendIds.has(id) ? (
                  <View style={[s.friendBadge, { backgroundColor: t.dark ? "#1d3527" : "#e3f1e8" }]}>
                    <Text style={{ color: t.ok, fontSize: 12, fontWeight: "700" }}>Friend</Text>
                  </View>
                ) : null}
                {match ? <Badge title="Mutual" /> : theyWaved ? <Badge title="Waved at you" /> : null}
                <Pressable onPress={() => moreMenu(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`More options for ${name}`}>
                  <Text style={{ color: t.muted, fontSize: 22, paddingHorizontal: 4 }}>⋯</Text>
                </Pressable>
              </View>
              {p.about ? <Text style={{ color: t.ink, fontSize: 15, lineHeight: 21 }}>{p.about}</Text> : null}
              {ordered.length ? (
                <View style={s.tags}>
                  {ordered.slice(0, 7).map((v) => common.includes(v)
                    ? <View key={v} style={[s.shared, { backgroundColor: t.dark ? "#4a1a30" : "#f7dbe6" }]}><Text style={{ color: t.dark ? "#ffb3cd" : "#8a1342", fontSize: 12, fontWeight: "700" }}>{v}</Text></View>
                    : <Tag key={v} title={v} />)}
                </View>
              ) : null}
              {common.length && !match ? <Text style={{ color: t.accent, fontSize: 13, fontWeight: "700" }}>{common.length} in common</Text> : null}

              {match ? (
                <View style={[s.reveal, { backgroundColor: t.glowSoft }]}>
                  {th?.photo ? <Image source={{ uri: th.photo }} style={s.face} accessibilityLabel={`${name}'s selfie from tonight`} />
                    : <View style={[s.face, { backgroundColor: t.line, alignItems: "center", justifyContent: "center" }]}><Text style={{ color: t.muted, fontSize: 12 }}>Loading…</Text></View>}
                  <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
                    <Text style={[s.small, { color: t.glow }]}>WHERE TO FIND {name.toUpperCase()}</Text>
                    <Text style={{ color: t.ink, fontSize: 15 }}>{th?.find || `${name} didn't add a note. Look for the face.`}</Text>
                    <Text style={{ color: t.ink, fontSize: 14, fontWeight: "700" }}>Check the face before you say hi.</Text>
                    <Text style={{ color: t.muted, fontSize: 12, fontWeight: "700", marginTop: 4 }}>CONVERSATION STARTERS</Text>
                    {starters.map((st) => (
                      <Text key={st.text} style={{ color: t.ink, fontSize: 14, lineHeight: 19 }}>
                        {st.interest ? <Text style={{ fontWeight: "700", color: st.shared ? t.accent : t.muted }}>{st.shared ? `You both like ${st.interest}: ` : `${name} likes ${st.interest}: `}</Text> : null}{st.text}
                      </Text>
                    ))}
                  </View>
                </View>
              ) : null}

              {match && p.chatting && out !== "accepted" ? (
                <Text style={{ color: t.muted, fontSize: 14 }}>{name} is talking to someone right now. We'll let you know when they're free.</Text>
              ) : null}
              {match && out === "waiting" ? <Text style={{ color: t.muted, fontSize: 14 }}>Waiting for {name} to reply…</Text> : null}
              {match && out === "accepted" ? <Text style={{ color: t.ok, fontSize: 14, fontWeight: "700" }}>{name} said see you! Go say hi.</Text> : null}
              {match && out === "declined" ? <Text style={{ color: t.muted, fontSize: 14 }}>{name} can't chat right now. Try again a bit later.</Text> : null}

              <View style={s.actions}>
                {match ? (
                  <>
                    {chatMatch ? <Btn small kind="ghost" title="Message" onPress={() => onOpenChat(chatMatch)} /> : null}
                    {out !== "accepted" ? (
                      <Btn small title="On my way" disabled={(p.chatting) || out === "waiting" || busyId === id}
                        onPress={() => act(id, () => room.onMyWay(id))} />
                    ) : null}
                    <Btn small kind="danger" title="Not them" onPress={() => notThem(p)} />
                    <Btn small kind="quiet" title="Unmatch" onPress={() => act(id, () => room.unmatch(id))} />
                  </>
                ) : iWaved ? (
                  <Btn small kind="quiet" title="Waved · tap to undo" onPress={() => act(id, () => room.unwave(id))} />
                ) : theyFull ? (
                  <Text style={{ color: t.muted, fontSize: 14 }}>Not taking new waves right now</Text>
                ) : iAmFull ? (
                  <Text style={{ color: t.muted, fontSize: 14 }}>Unmatch someone to wave again</Text>
                ) : (
                  <Btn small kind={theyWaved ? "glow" : "primary"} title={theyWaved ? "Wave back" : "Wave"} disabled={busyId === id}
                    onPress={() => act(id, () => room.wave(id))} />
                )}
              </View>
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: "row", gap: 8 }}>
        <Btn kind="ghost" small title="Leave room" onPress={onLeave} />
      </View>
      <Text style={[s.foot, { color: t.muted, borderTopColor: t.line }]}>
        Meet where others can see you, let a friend know where you are, and leave any time. Hidden means nobody sees your card, but matches you already have stay.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  bar: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  venue: { fontSize: 22, ...FONT.display },
  dot: { width: 8, height: 8, borderRadius: 4 },
  seg: { flexDirection: "row", borderWidth: 1, borderRadius: 999, padding: 3 },
  segBtn: { borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 },
  box: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
  thumb: { width: 40, height: 40, borderRadius: 12 },
  chatting: { borderRadius: 12, padding: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  incoming: { borderWidth: 2, borderRadius: 18, padding: 14, gap: 12 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 28, paddingHorizontal: 12 },
  emptyTitle: { fontSize: 22, ...FONT.display },
  card: { borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontSize: 19, fontWeight: "700" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  shared: { borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10 },
  friendBanner: { borderRadius: 16, padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  friendBadge: { borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10 },
  reveal: { borderRadius: 14, padding: 12, flexDirection: "row", gap: 12, alignItems: "flex-start" },
  face: { width: 112, height: 112, borderRadius: 16 },
  small: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  foot: { fontSize: 13, lineHeight: 18, borderTopWidth: 1, paddingTop: 16 },
});
