import React, { useRef } from "react";
import { Modal, View, Text, StyleSheet, ActivityIndicator, Linking } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Btn, FONT } from "../ui";
import { slug } from "../room";

// Venue QR codes hold a check-in link: wave://checkin/<venue>/<code>
// (an https link ending in /checkin/<venue>/<code>, or ?venue=&code=, also works).
export function checkinFromScan(text) {
  const raw = String(text || "").trim();
  const m = raw.match(/checkin\/([a-z0-9-]{1,32})\/([a-z0-9]{6,64})/i);
  if (m) return { venue: m[1].toLowerCase(), code: m[2] };
  try {
    const u = new URL(raw);
    const venue = slug(u.searchParams.get("venue") || ""), code = u.searchParams.get("code") || "";
    if (venue && code) return { venue, code };
  } catch (e) {}
  return null;
}

// onCheckin({ venue, code }) is called with the first valid Wave code seen.
export default function QrScanner({ visible, onClose, onCheckin, title = "Scan the venue's code" }) {
  const t = useTheme();
  const [perm, requestPerm] = useCameraPermissions();
  const done = useRef(false);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => { done.current = false; }}>
      <SafeAreaView style={[s.wrap, { backgroundColor: t.bg }]}>
        <Text style={[s.title, { color: t.ink }]}>{title}</Text>
        <Text style={{ color: t.muted, fontSize: 15, textAlign: "center" }}>Look for a Wave QR code on the table, the bar or the door.</Text>
        {!perm ? <ActivityIndicator color={t.accent} /> : !perm.granted ? (
          <View style={{ gap: 12, width: "100%" }}>
            <Text style={{ color: t.ink, fontSize: 16, textAlign: "center" }}>Wave needs your camera to scan the code.</Text>
            {perm.canAskAgain ? <Btn title="Allow camera" onPress={requestPerm} /> : <Btn title="Open settings" onPress={() => Linking.openSettings()} />}
          </View>
        ) : (
          <View style={[s.frame, { borderColor: t.accent }]}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={({ data }) => {
                if (done.current) return;
                const hit = checkinFromScan(data);
                if (!hit) return;
                done.current = true;
                onCheckin(hit);
                onClose();
              }}
            />
          </View>
        )}
        <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ width: "100%", maxWidth: 360 }} />
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, padding: 16, gap: 16, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 26, ...FONT.display },
  frame: { width: "100%", maxWidth: 360, aspectRatio: 1, borderRadius: 24, overflow: "hidden", borderWidth: 3, backgroundColor: "#000" },
});
