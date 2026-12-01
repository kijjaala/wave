import React, { useEffect, useState } from "react";
import { View, Text, Pressable, Switch, StyleSheet } from "react-native";
import { useTheme } from "../theme";
import { Chip, FONT } from "../ui";
import { loadPicked, setPicked, nextSixAm, isInvisible } from "../friends";
import Screen from "./Screen";

const OPTIONS = [
  ["nobody", "Nobody", "Friends can see you're on Wave, but not where you are."],
  ["all", "All my friends", "Every friend on Wave sees which venue you're at."],
  ["picked", "Only friends I pick", "Choose them below."],
];

export default function VisibilityScreen({ uid, profile, friends, onSave, onBack, onOpenFriends, toast }) {
  const t = useTheme();
  const [picked, setPickedIds] = useState([]);

  useEffect(() => { loadPicked(uid).then(setPickedIds).catch(() => {}); }, [uid]);

  async function save(patch, msg) {
    const ok = await onSave(patch);
    if (!ok) toast("Couldn't save. Check your connection and try again.");
    else if (msg) toast(msg);
  }

  async function togglePick(id) {
    const on = !picked.includes(id);
    setPickedIds(on ? [...picked, id] : picked.filter((x) => x !== id));
    try { await setPicked(uid, id, on); }
    catch (e) { setPickedIds(picked); toast("Couldn't save. Try again."); }
  }

  const ghost = isInvisible(profile);
  const hiddenCount = friends.filter((f) => f.hidden_by_me).length;

  const header = (
    <View style={[s.top, { borderBottomColor: t.line }]}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={[s.back, { borderColor: t.line, backgroundColor: t.surface }]}>
        <Text style={{ color: t.ink, fontSize: 22, fontWeight: "600" }}>‹</Text>
      </Pressable>
      <Text style={[s.h1, { color: t.ink }]}>Privacy with friends</Text>
    </View>
  );

  return (
    <Screen header={header}>
      <View style={{ gap: 6 }}>
        <Text style={[s.big, { color: t.ink }]}>Who can see where you are?</Text>
        <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>Friends only ever see the venue, never your exact location. Change this any time.</Text>
      </View>

      <View style={{ gap: 8 }} accessibilityRole="radiogroup">
        {OPTIONS.map(([key, title, sub]) => {
          const on = (profile.share_mode || "nobody") === key;
          return (
            <Pressable key={key} onPress={() => save({ share_mode: key })} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[s.option, { backgroundColor: t.surface, borderColor: on ? t.accent : t.line, borderWidth: on ? 2 : 1 }]}>
              <View style={[s.ring, { borderColor: on ? t.accent : t.muted }]}>{on ? <View style={[s.dot, { backgroundColor: t.accent }]} /> : null}</View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: t.ink, fontSize: 16, fontWeight: "700" }}>{title}</Text>
                <Text style={{ color: t.muted, fontSize: 13 }}>{sub}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {profile.share_mode === "picked" ? (
        friends.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {friends.map((f) => <Chip key={f.user_id} title={f.name} on={picked.includes(f.user_id)} onPress={() => togglePick(f.user_id)} />)}
          </View>
        ) : <Text style={{ color: t.muted, fontSize: 14 }}>Your friends on Wave will show up here to pick from.</Text>
      ) : null}

      <View style={[s.card, { backgroundColor: t.surface, borderColor: t.line }]}>
        <View style={[s.switchRow, { borderBottomColor: t.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.ink, fontSize: 15, fontWeight: "700" }}>Show friends I'm on Wave</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>Off: friends can't find you at all, and you won't see them either.</Text>
          </View>
          <Switch value={!!profile.discoverable} onValueChange={(v) => save({ discoverable: v })}
            trackColor={{ true: t.accent }} accessibilityLabel="Show friends I'm on Wave" />
        </View>
        <View style={[s.switchRow, { borderBottomColor: t.line }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.ink, fontSize: 15, fontWeight: "700" }}>Go invisible tonight</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>Hide from all friends until 6 am.</Text>
          </View>
          <Switch value={ghost} onValueChange={(v) => save({ ghost_until: v ? nextSixAm().toISOString() : null }, v ? "You're invisible to friends until 6 am." : null)}
            trackColor={{ true: t.accent }} accessibilityLabel="Go invisible tonight" />
        </View>
        <Pressable onPress={onOpenFriends} accessibilityRole="button" style={[s.switchRow, { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.ink, fontSize: 15, fontWeight: "700" }}>Hidden from</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>
              {hiddenCount ? `${hiddenCount} ${hiddenCount === 1 ? "person never sees" : "people never see"} where you are. They aren't told.` : "Hide from specific friends on the Friends screen."}
            </Text>
          </View>
          <Text style={{ color: t.muted, fontSize: 20 }}>›</Text>
        </Pressable>
      </View>

      <Text style={{ color: t.muted, fontSize: 13, lineHeight: 19 }}>
        Setting yourself to Hidden in a room also hides you from friends. To make sure someone never sees you in a room at all, block them from their card.
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  back: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  h1: { fontSize: 20, ...FONT.display },
  big: { fontSize: 28, lineHeight: 32, ...FONT.display },
  option: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, padding: 14 },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 5 },
  card: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderBottomWidth: 1 },
});
