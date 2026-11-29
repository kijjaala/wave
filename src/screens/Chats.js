import React from "react";
import { View, Text, Pressable, StyleSheet, RefreshControl } from "react-native";
import { useTheme } from "../theme";
import { Avatar, FONT } from "../ui";
import { otherId, theirName, timeLeft } from "../chat";
import Screen from "./Screen";

// Every open chat with a match. Chats close 24 h after matching unless both keep in touch.
export default function Chats({ uid, matches, last, unread, onOpen, onRefresh }) {
  const t = useTheme();
  const [refreshing, setRefreshing] = React.useState(false);

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} tintColor={t.accent}
      onRefresh={async () => { setRefreshing(true); await onRefresh(); setRefreshing(false); }} />}>
      <Text style={[s.h1, { color: t.ink }]}>Chats</Text>
      {!matches.length ? (
        <View style={s.empty}>
          <Text style={[s.emptyTitle, { color: t.ink }]}>No chats yet</Text>
          <Text style={{ color: t.muted, textAlign: "center", fontSize: 15, lineHeight: 21 }}>
            When you and someone both wave, you can chat here for 24 hours. Tap Keep in touch to keep it going after that.
          </Text>
        </View>
      ) : null}
      <View style={{ gap: 10 }}>
        {matches.map((m) => {
          const name = theirName(m, uid);
          const msg = last[m.id];
          const isNew = unread[m.id];
          return (
            <Pressable key={m.id} onPress={() => onOpen(m)} accessibilityRole="button" accessibilityLabel={`Chat with ${name}${isNew ? ", new message" : ""}`}
              style={({ pressed }) => [s.row, { backgroundColor: t.surface, borderColor: isNew ? t.accent : t.line, opacity: pressed ? 0.85 : 1 }]}>
              <Avatar name={name} id={otherId(m, uid)} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: t.ink, fontSize: 17, fontWeight: "700", flexShrink: 1 }} numberOfLines={1}>{name}</Text>
                  {isNew ? <View style={[s.dot, { backgroundColor: t.accent }]} /> : null}
                </View>
                <Text style={{ color: isNew ? t.ink : t.muted, fontSize: 14, fontWeight: isNew ? "600" : "400" }} numberOfLines={1}>
                  {msg ? (msg.from_user === uid ? "You: " : "") + msg.body : "Say hi. You matched just now."}
                </Text>
              </View>
              <Text style={{ color: t.muted, fontSize: 12, fontWeight: "600" }}>{timeLeft(m)}</Text>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 32, ...FONT.display },
  empty: { alignItems: "center", gap: 8, paddingVertical: 28 },
  emptyTitle: { fontSize: 20, ...FONT.display },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 18, padding: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
