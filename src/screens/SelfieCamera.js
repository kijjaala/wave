import React, { useRef, useState } from "react";
import { Modal, View, Text, StyleSheet, ActivityIndicator, Linking } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme";
import { Btn, ErrorText, FONT } from "../ui";
import { toSelfieDataUrl } from "../photo";

// Front camera only. There is no way to pick a photo from the gallery.
export default function SelfieCamera({ visible, onClose, onTaken }) {
  const t = useTheme();
  const cam = useRef(null);
  const [perm, requestPerm] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");

  async function snap() {
    if (!cam.current || busy) return;
    setBusy(true); setErr("");
    try {
      const photo = await cam.current.takePictureAsync({ quality: 0.6, skipProcessing: false });
      const url = await toSelfieDataUrl(photo);
      onTaken(url);
      onClose();
    } catch (e) {
      setErr("That photo couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[s.wrap, { backgroundColor: t.bg }]}>
        <Text style={[s.title, { color: t.ink }]}>Tonight's selfie</Text>
        <Text style={{ color: t.muted, fontSize: 15, textAlign: "center" }}>Only people you match with see it, and it's deleted when you leave.</Text>
        {!perm ? <ActivityIndicator color={t.accent} /> : !perm.granted ? (
          <View style={{ gap: 12, alignItems: "stretch", width: "100%" }}>
            <Text style={{ color: t.ink, fontSize: 16, textAlign: "center" }}>Wave needs your camera to take tonight's selfie.</Text>
            {perm.canAskAgain
              ? <Btn title="Allow camera" onPress={requestPerm} />
              : <Btn title="Open settings" onPress={() => Linking.openSettings()} />}
          </View>
        ) : (
          <View style={[s.frame, { borderColor: t.line }]}>
            <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="front" mirror onCameraReady={() => setReady(true)} />
          </View>
        )}
        <ErrorText>{err}</ErrorText>
        <View style={s.row}>
          {perm?.granted ? <Btn title="Snap" onPress={snap} busy={busy} disabled={!ready} style={{ flex: 1 }} /> : null}
          <Btn kind="ghost" title="Cancel" onPress={onClose} style={{ flex: perm?.granted ? 0 : 1 }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, padding: 16, gap: 16, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 26, ...FONT.display },
  frame: { width: "100%", maxWidth: 360, aspectRatio: 1, borderRadius: 24, overflow: "hidden", borderWidth: 1, backgroundColor: "#000" },
  row: { flexDirection: "row", gap: 10, width: "100%", maxWidth: 360 },
});
