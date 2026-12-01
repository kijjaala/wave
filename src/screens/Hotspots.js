import React, { useCallback, useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, RefreshControl } from "react-native";
import * as Location from "expo-location";
import { sb } from "../supabase";
import { useTheme } from "../theme";
import { Tag, Avatar, FONT } from "../ui";
import Screen from "./Screen";

const KINDS = [["all", "All"], ["bar", "Bars"], ["club", "Clubs"], ["restaurant", "Restaurants"], ["lounge", "Lounges"]];
const KIND_LABEL = { bar: "Bar", club: "Club", restaurant: "Restaurant", lounge: "Lounge", other: "Venue" };

export function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371, r = (x) => (x * Math.PI) / 180;
  const d = 2 * R * Math.asin(Math.sqrt(Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2));
  return d;
}
export const fmtKm = (d) => (d == null ? "" : d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`);

export function busyLabel(h) {
  if (h.here == null) return h.few ? "Quiet" : "Empty";
  if (h.here >= 30) return "Packed";
  if (h.here >= 15) return "Busy";
  return "Lively";
}

// Uses location only if the person already allowed it; never asks from this screen.
async function quietLocation() {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== "granted") return null;
    const p = (await Location.getLastKnownPositionAsync()) || (await Location.getCurrentPositionAsync({}));
    return p ? { lat: p.coords.latitude, lng: p.coords.longitude } : null;
  } catch (e) { return null; }
}

export default function Hotspots({ onOpen, currentVenue, friends = [], onOpenFriends }) {
  const t = useTheme();
  const [spots, setSpots] = useState(null);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("all");
  const [where, setWhere] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("hotspots");
    if (error) { setErr("Couldn't load hotspots. Pull down to try again."); return; }
    setErr(""); setSpots(data || []);
  }, []);

  useEffect(() => {
    load(); quietLocation().then(setWhere);
    const iv = setInterval(load, 30_000);
    return () => clearInterval(iv);
  }, [load]);

  const out = friends.filter((f) => f.venue_id && !f.hidden_by_me);
  const list = (spots || []).filter((h) => kind === "all" || h.kind === kind)
    .map((h) => ({ ...h, dist: distanceKm(where, h), friendsHere: out.filter((f) => f.venue_id === h.id) }));

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent}
      onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <View style={{ gap: 2 }}>
          <Text style={{ color: t.muted, fontSize: 13, fontWeight: "700" }}>Tonight</Text>
          <Text style={[s.h1, { color: t.ink }]}>Hotspots</Text>
        </View>
        <Pressable onPress={onOpenFriends} accessibilityRole="button" accessibilityLabel="Friends"
          style={[s.friendsBtn, { borderColor: t.line, backgroundColor: t.surface }]}>
          <Text style={{ color: t.ink, fontWeight: "700", fontSize: 14 }}>Friends</Text>
        </Pressable>
      </View>

      {out.length ? (
        <Pressable onPress={onOpenFriends} accessibilityRole="button" style={[s.strip, { backgroundColor: t.surface, borderColor: t.line }]}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: t.ink, fontWeight: "800", fontSize: 15 }}>Friends out tonight</Text>
            <Text style={{ color: t.accent, fontWeight: "700", fontSize: 13 }}>See all</Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
            {out.slice(0, 4).map((f) => (
              <View key={f.user_id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Avatar name={f.name} id={f.user_id} size={34} />
                <View>
                  <Text style={{ color: t.ink, fontWeight: "700", fontSize: 14 }}>{f.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 12 }}>{f.venue_name}</Text>
                </View>
              </View>
            ))}
          </View>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {KINDS.map(([k, label]) => (
          <Pressable key={k} onPress={() => setKind(k)} accessibilityRole="button" accessibilityState={{ selected: kind === k }}
            style={[s.filter, { borderColor: kind === k ? t.ink : t.line, backgroundColor: kind === k ? t.ink : t.surface }]}>
            <Text style={{ color: kind === k ? t.bg : t.ink, fontWeight: "600", fontSize: 14 }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {err ? <Text style={{ color: t.accent, fontWeight: "600" }}>{err}</Text> : null}
      {spots === null && !err ? <Text style={{ color: t.muted }}>Loading hotspots…</Text> : null}
      {spots && !list.length ? (
        <View style={s.empty}>
          <Text style={[s.emptyTitle, { color: t.ink }]}>No hotspots here yet</Text>
          <Text style={{ color: t.muted, textAlign: "center", fontSize: 15 }}>Wave venues show up here with how many people are out. Check back later tonight.</Text>
        </View>
      ) : null}

      <View style={{ gap: 12 }}>
        {list.map((h) => {
          const busy = busyLabel(h);
          const here = h.id === currentVenue;
          return (
            <Pressable key={h.id} onPress={() => onOpen(h)} accessibilityRole="button"
              accessibilityLabel={`${h.name}, ${h.here != null ? h.here + " people here" : h.few ? "a few people here" : "nobody here yet"}`}
              style={({ pressed }) => [s.card, { backgroundColor: t.surface, borderColor: here ? t.accent : t.line, opacity: pressed ? 0.85 : 1 }, here && { borderWidth: 2 }]}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={[s.name, { color: t.ink }]}>{h.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 13 }}>{[KIND_LABEL[h.kind] || "Venue", h.area, fmtKm(h.dist)].filter(Boolean).join(" · ")}</Text>
                </View>
                <View style={[s.pill, { backgroundColor: busy === "Empty" ? t.bg : t.glowSoft }]}>
                  <Text style={{ color: busy === "Empty" ? t.muted : t.glow, fontSize: 12, fontWeight: "700" }}>{here ? "You're here" : busy}</Text>
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                <View style={[s.dot, { backgroundColor: h.here != null || h.few ? t.ok : t.muted }]} />
                <Text style={[s.count, { color: t.ink }]}>{h.here != null ? h.here : h.few ? "A few" : "0"}</Text>
                <Text style={{ color: t.muted, fontSize: 14 }}>
                  {h.here != null ? `here · ${h.open_to_meet} open to meet` : h.few ? "here so far" : "here so far. Be the first"}
                </Text>
              </View>
              {h.friendsHere.length ? (
                <View style={[s.friendsHere, { backgroundColor: t.dark ? "#1d3527" : "#e3f1e8" }]}>
                  <Text style={{ color: t.ok, fontWeight: "700", fontSize: 13 }}>
                    {h.friendsHere.length === 1 ? `${h.friendsHere[0].name} is here`
                      : `${h.friendsHere[0].name} + ${h.friendsHere.length - 1} friend${h.friendsHere.length > 2 ? "s" : ""} here`}
                  </Text>
                </View>
              ) : null}
              {(h.interests || []).length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {h.interests.slice(0, 3).map((i) => <Tag key={i.name} title={i.name} />)}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 32, ...FONT.display },
  filter: { borderWidth: 1, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
  card: { borderWidth: 1, borderRadius: 20, padding: 14, gap: 10 },
  name: { fontSize: 19, fontWeight: "800" },
  pill: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, alignSelf: "center" },
  count: { fontSize: 22, ...FONT.display },
  empty: { alignItems: "center", gap: 8, paddingVertical: 28 },
  friendsBtn: { borderWidth: 1, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
  strip: { borderWidth: 1, borderRadius: 18, padding: 12, gap: 10 },
  friendsHere: { borderRadius: 12, paddingVertical: 7, paddingHorizontal: 10, alignSelf: "flex-start" },
  emptyTitle: { fontSize: 20, ...FONT.display },
});
