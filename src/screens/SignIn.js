import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet, Linking } from "react-native";
import { sb } from "../supabase";
import { DEFAULT_COUNTRY_CODE, PRIVACY_URL, TERMS_URL } from "../config";
import { useTheme } from "../theme";
import { Btn, Field, ErrorText, Brand, FONT } from "../ui";
import Screen from "./Screen";

function normalizePhone(raw) {
  let d = String(raw || "").replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  if (d.startsWith("0")) d = DEFAULT_COUNTRY_CODE + d.slice(1);
  if (!d.startsWith("+")) d = "+" + d;
  return /^\+\d{8,15}$/.test(d) ? d : "";
}

function friendly(error, channel) {
  const m = String(error?.message || "").toLowerCase();
  if (m.includes("rate") || m.includes("seconds")) return "Too many tries. Wait a minute, then ask for a new code.";
  if (m.includes("invalid") && m.includes("phone")) return "That number doesn't look right. Check it and try again.";
  if (m.includes("provider") || m.includes("unsupported") || m.includes("disabled"))
    return channel === "whatsapp" ? "WhatsApp codes aren't switched on yet. Try SMS instead." : "Phone sign-in isn't switched on yet.";
  return "Couldn't send the code. Check your connection and try again.";
}

export default function SignIn() {
  const t = useTheme();
  const [phone, setPhone] = useState("");
  const [adult, setAdult] = useState(false);
  const [sentTo, setSentTo] = useState(null); // { phone, channel }
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  async function send(channel) {
    const p = normalizePhone(phone);
    if (!p) return setErr("That number doesn't look right. Include the full number, like 0772 123456.");
    if (!adult) return setErr("Tick the box to confirm you're 18 or older.");
    setErr(""); setBusy(channel);
    const { error } = await sb.auth.signInWithOtp({ phone: p, options: { channel } });
    setBusy("");
    if (error) return setErr(friendly(error, channel));
    setSentTo({ phone: p, channel }); setCode("");
  }

  async function verify() {
    const token = code.replace(/\D/g, "");
    if (token.length !== 6) return setErr("Enter all 6 digits of the code.");
    setErr(""); setBusy("verify");
    const { error } = await sb.auth.verifyOtp({ phone: sentTo.phone, token, type: "sms" });
    setBusy("");
    if (error) setErr("That code didn't work. Check it, or go back and ask for a new one.");
    // On success, App.js notices the new session and moves on.
  }

  return (
    <Screen>
      <Brand />
      <View style={{ gap: 10 }}>
        <Text style={[s.h1, { color: t.ink }]}>Who here is up for <Text style={{ color: t.accent }}>meeting someone?</Text></Text>
        <Text style={[s.lead, { color: t.muted }]}>Sign in with your phone number. We send a code to your WhatsApp. Nobody else ever sees your number.</Text>
      </View>

      {!sentTo ? (
        <View style={{ gap: 18 }}>
          <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="e.g. 0772 123456"
            keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
          <Pressable onPress={() => setAdult(!adult)} style={s.checkRow} accessibilityRole="checkbox" accessibilityState={{ checked: adult }}>
            <View style={[s.box, { borderColor: adult ? t.accent : t.line, backgroundColor: adult ? t.accent : "transparent" }]}>
              {adult ? <Text style={{ color: t.accentInk, fontWeight: "800" }}>✓</Text> : null}
            </View>
            <Text style={{ color: t.ink, flex: 1, fontSize: 15, lineHeight: 21 }}>
              I'm 18 or older, I agree to the <Text style={{ color: t.accent, textDecorationLine: "underline" }} onPress={() => Linking.openURL(TERMS_URL)}>terms</Text>, and I'll treat people with respect.
            </Text>
          </Pressable>
          <ErrorText>{err}</ErrorText>
          <Btn kind="whatsapp" title="Send code on WhatsApp" onPress={() => send("whatsapp")} busy={busy === "whatsapp"} disabled={!!busy} />
          <Btn kind="link" title="No WhatsApp? Send by SMS instead" onPress={() => send("sms")} disabled={!!busy} />
        </View>
      ) : (
        <View style={{ gap: 18 }}>
          <Field label="Enter the 6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            placeholder="••••••" keyboardType="number-pad" maxLength={6} autoComplete="sms-otp" textContentType="oneTimeCode"
            inputStyle={{ fontSize: 26, letterSpacing: 8, textAlign: "center", ...FONT.display }}
            hint={`Sent by ${sentTo.channel === "whatsapp" ? "WhatsApp" : "SMS"} to ${sentTo.phone}. It can take a minute.`} />
          <ErrorText>{err}</ErrorText>
          <Btn title="Sign in" onPress={verify} busy={busy === "verify"} />
          <Btn kind="link" title="Use a different number" onPress={() => { setSentTo(null); setErr(""); }} />
        </View>
      )}

      <Text style={[s.foot, { color: t.muted, borderTopColor: t.line }]}>
        One account per phone number. If someone breaks the rules, their number is blocked.{" "}
        <Text style={{ textDecorationLine: "underline" }} onPress={() => Linking.openURL(PRIVACY_URL)}>Privacy policy</Text>
      </Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  h1: { fontSize: 38, lineHeight: 40, ...FONT.display },
  lead: { fontSize: 17, lineHeight: 24 },
  checkRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center", marginTop: 1 },
  foot: { fontSize: 13, lineHeight: 18, borderTopWidth: 1, paddingTop: 16 },
});
