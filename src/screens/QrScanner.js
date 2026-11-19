import React, { useRef } from "react";
import { Modal, View, Text, StyleSheet, ActivityIndicator, Linking } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Btn, FONT } from "../ui";
import { slug } from "../room";

// Accepts a plain room code, or any link with ?room=code or #code.
export function roomFromScan(text) {
  const raw = String(text || "").trim();
  try {
    const u = new URL(raw);
    return slug(u.searchParams.get("room") || u.hash.slice(1) || u.pathname.split("/").filter(Boolean).pop());
  } catch (e) {
    return slug(raw);
  }
}

export default function QrScanner({ visible, onClose, onCode }) {
  const t = useTheme();
  const [perm, requestPerm] = useCameraPermissions();
  const done = useRef(false);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} onShow={() => { done.current = false; }}>
      <SafeAreaView style={[s.wrap, { backgroundColor: t.bg }]}>
        <Text style={[s.title, { color: t.ink }]}>Scan the venue's code</Text>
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
                const code = roomFromScan(data);
                if (!code) return;
                done.current = true;
                onCode(code);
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
