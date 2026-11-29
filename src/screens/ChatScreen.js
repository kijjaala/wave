import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, FlatList, StyleSheet, KeyboardAvoidingView, Platform, Alert, Image } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Avatar, FONT } from "../ui";
import {
  loadMessages, sendMessage, setKeep, endMatch, reportChat, blockFromChat, looksLikeLink,
  otherId, theirName, theirInterests, iKeep, theyKeep, isOpen, timeLeft,
} from "../chat";
import { sharedInterests } from "../interests";

const QUICK = ["On my way", "Where are you?", "Meet at the bar?", "Wave at me"];

export default function ChatScreen({ uid, match, myInterests, selfie, find, incoming, onBack, onChanged, toast }) {
  const t = useTheme();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const name = theirName(match, uid);
  const open = isOpen(match);
  const mineKeep = iKeep(match, uid), theirKeep = theyKeep(match, uid);
  const shared = sharedInterests(myInterests || [], theirInterests(match, uid));

  useEffect(() => {
    loadMessages(match.id).then(setMessages).catch(() => toast("Couldn't load messages. Check your connection."));
  }, [match.id]);

  // New messages arrive through App's live chat listener.
  useEffect(() => {
    if (incoming && incoming.match_id === match.id) {
      setMessages((ms) => (ms.some((m) => m.id === incoming.id) ? ms : [...ms, incoming]));
    }
  }, [incoming]);

  useEffect(() => { setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50); }, [messages.length]);

  async function send(text) {
    const body = String(text || "").trim();
    if (!body || sending) return;
    if (looksLikeLink(body) && !(mineKeep && theirKeep)) {
      toast("Links unlock once you both tap Keep in touch.");
      return;
    }
    setSending(true);
    try {
      const m = await sendMessage(match, uid, body);
      if (m) setMessages((ms) => [...ms, m]);
      setDraft("");
    } catch (e) {
      toast(open ? "Message didn't send. Check your connection and try again." : "This chat has closed.");
    } finally { setSending(false); }
  }

  async function toggleKeep() {
    try { await setKeep(match.id, !mineKeep); onChanged(); }
    catch (e) { toast("Couldn't update. Try again."); }
  }

  function menu() {
    Alert.alert(name, "If someone makes you uncomfortable, report or block them. Reported chats can be read by the Wave team.", [
      { text: "Report chat", style: "destructive", onPress: async () => {
        const ok = await reportChat(match, uid);
        toast(ok ? `Reported. ${name} is blocked and the Wave team will review the chat.` : "The report didn't send. Try again.");
        onChanged(); onBack();
      } },
      { text: "Block", onPress: async () => { await blockFromChat(match, uid); toast(`${name} is blocked.`); onChanged(); onBack(); } },
      { text: "Unmatch", onPress: async () => { await endMatch(match.id).catch(() => {}); onChanged(); onBack(); } },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  const keepText = mineKeep && theirKeep
    ? "You both kept in touch. This chat stays open, and links are allowed."
    : mineKeep ? `You tapped Keep in touch. If ${name} does too, this chat stays open.`
    : theirKeep ? `${name} wants to keep in touch. Tap to keep this chat open.`
    : `This chat closes 24 hours after you matched (${timeLeft(match)}) unless you both tap Keep in touch.`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top", "left", "right", "bottom"]}>
      <View style={[s.header, { backgroundColor: t.surface, borderBottomColor: t.line }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10} style={s.iconBtn}>
            <Text style={{ color: t.ink, fontSize: 26, fontWeight: "600" }}>‹</Text>
          </Pressable>
          {selfie ? <Image source={{ uri: selfie }} style={s.face} accessibilityLabel={`${name}'s selfie`} /> : <Avatar name={name} id={otherId(match, uid)} size={42} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: t.ink, fontSize: 18, ...FONT.display }} numberOfLines={1}>{name}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }} numberOfLines={1}>{find ? find : open ? timeLeft(match) : "Chat closed"}</Text>
          </View>
          <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={`Report, block or unmatch ${name}`} hitSlop={10} style={s.iconBtn}>
            <Text style={{ color: t.muted, fontSize: 22, fontWeight: "800" }}>⋯</Text>
          </Pressable>
        </View>
        {open ? (
          <View style={[s.keep, { backgroundColor: t.bg }]}>
            <Text style={{ color: t.muted, fontSize: 12, lineHeight: 16, flex: 1 }}>{keepText}</Text>
            {!(mineKeep && theirKeep) ? (
              <Pressable onPress={toggleKeep} accessibilityRole="button"
                style={[s.keepBtn, mineKeep ? { borderColor: t.line, borderWidth: 1 } : { backgroundColor: t.ink }]}>
                <Text style={{ color: mineKeep ? t.muted : t.bg, fontSize: 12, fontWeight: "700" }}>{mineKeep ? "Undo" : "Keep in touch"}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1, justifyContent: "flex-end" }}
          ListHeaderComponent={
            <Text style={[s.system, { backgroundColor: t.line, color: t.muted }]}>
              {shared.length ? `You matched. You both like ${shared.slice(0, 2).join(" and ")}.` : "You matched. Say hi."}
            </Text>
          }
          renderItem={({ item: m }) => {
            const me = m.from_user === uid;
            return (
              <View style={{ alignItems: me ? "flex-end" : "flex-start", gap: 2 }}>
                <View style={[s.bubble, me
                  ? { backgroundColor: t.accent, borderBottomRightRadius: 4 }
                  : { backgroundColor: t.surface, borderColor: t.line, borderWidth: 1, borderBottomLeftRadius: 4 }]}>
                  <Text style={{ color: me ? t.accentInk : t.ink, fontSize: 15, lineHeight: 21 }} selectable>{m.body}</Text>
                </View>
                <Text style={{ color: t.muted, fontSize: 11, paddingHorizontal: 4 }}>
                  {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </Text>
              </View>
            );
          }}
        />

        {open ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 10, gap: 8 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {QUICK.map((q) => (
                <Pressable key={q} onPress={() => send(q)} accessibilityRole="button"
                  style={[s.quick, { borderColor: t.line, backgroundColor: t.surface }]}>
                  <Text style={{ color: t.ink, fontSize: 13, fontWeight: "600" }}>{q}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
              <TextInput value={draft} onChangeText={setDraft} placeholder={`Message ${name}`} placeholderTextColor={t.muted}
                multiline maxLength={1000} accessibilityLabel={`Message ${name}`}
                style={[s.input, { borderColor: t.line, backgroundColor: t.surface, color: t.ink }]} />
              <Pressable onPress={() => send(draft)} accessibilityRole="button" accessibilityLabel="Send"
                style={[s.send, { backgroundColor: t.accent, opacity: draft.trim() && !sending ? 1 : 0.5 }]}>
                <Text style={{ color: t.accentInk, fontSize: 20, fontWeight: "800" }}>↑</Text>
              </Pressable>
            </View>
            <Text style={{ color: t.muted, fontSize: 11, textAlign: "center" }}>
              Text only. Links unlock if you both tap Keep in touch. If someone reports this chat, the Wave team can read it.
            </Text>
          </View>
        ) : (
          <Text style={{ color: t.muted, textAlign: "center", padding: 16 }}>This chat has closed.</Text>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10, borderBottomWidth: 1, gap: 8 },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  face: { width: 42, height: 42, borderRadius: 13 },
  keep: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, padding: 8 },
  keepBtn: { borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  system: { alignSelf: "center", textAlign: "center", fontSize: 12, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, marginBottom: 8, overflow: "hidden" },
  bubble: { maxWidth: "80%", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18 },
  quick: { borderWidth: 1, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  input: { flex: 1, minHeight: 46, maxHeight: 120, borderWidth: 1, borderRadius: 23, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16 },
  send: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
});
