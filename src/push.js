import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { sb } from "./supabase";

// While Wave is open, the room screen shows events itself, so skip the banner.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false, shouldShowBanner: false, shouldShowList: true,
    shouldPlaySound: false, shouldSetBadge: false,
  }),
});

export async function registerForPush() {
  try {
    if (!sb || !Device.isDevice) return;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Waves and matches", importance: Notifications.AndroidImportance.HIGH, lightColor: "#b4235a",
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return;
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId || Constants?.easConfig?.projectId;
    if (!projectId) return; // set by the first cloud build
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { data: { user } } = await sb.auth.getUser();
    if (user && token) await sb.from("push_tokens").upsert({ user_id: user.id, token, updated_at: new Date().toISOString() });
  } catch (e) {
    // Notifications are a bonus; the app works without them.
  }
}

export async function forgetPushToken() {
  try {
    const { data: { user } } = await sb.auth.getUser();
    if (user) await sb.from("push_tokens").delete().eq("user_id", user.id);
  } catch (e) {}
}

// Ask the server to notify someone. The server checks the event is real.
export function notify(type, to, room) {
  if (!sb) return;
  sb.functions.invoke("notify", { body: { type, to, room } }).catch(() => {});
}
