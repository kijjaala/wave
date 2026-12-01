// Paste your Supabase project details here (Supabase → Project Settings → API).
// The anon key is meant to be public; the rules in supabase/setup.sql protect the data.
export const SUPABASE_URL = "YOUR_SUPABASE_URL";
export const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";

// Numbers typed with a leading 0 get this country code.
export const DEFAULT_COUNTRY_CODE = "+256";

// Links shown in the app. Replace with your own pages before submitting to the stores.
export const PRIVACY_URL = "https://example.com/wave/privacy";
export const TERMS_URL = "https://example.com/wave/terms";
export const SUPPORT_EMAIL = "support@example.com";

// Link sent when someone taps "Invite friends to Wave" (your app store or website page).
export const INVITE_URL = "https://example.com/wave";

export const isConfigured = !/YOUR_/.test(SUPABASE_URL + SUPABASE_ANON_KEY);
