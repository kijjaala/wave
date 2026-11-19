import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { SUPABASE_URL, SUPABASE_ANON_KEY, isConfigured } from "./config";

export const sb = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    })
  : null;

// Keep the login fresh only while the app is in front.
if (sb) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") sb.auth.startAutoRefresh();
    else sb.auth.stopAutoRefresh();
  });
}
