// Wave push notifications.
// The app calls this right after it sends a wave or a ping. The function checks
// that the event really happened (so nobody can push arbitrary messages), rate
// limits it, and sends a short, name-free notification through Expo.
//
// Deploy: Supabase dashboard → Edge Functions → Deploy new function → name "notify",
// paste this file. (Or: supabase functions deploy notify)

import { createClient } from "jsr:@supabase/supabase-js@2";

const MESSAGES: Record<string, { title: string; body: string }> = {
  wave:   { title: "Someone waved at you", body: "Open Wave to see who, and wave back if you like." },
  match:  { title: "It's mutual!", body: "You both waved. Open Wave to see their selfie and where they are." },
  omw:    { title: "Your match is on the way", body: "They're coming over to say hi. Open Wave to reply." },
  omw_ok: { title: "They said see you!", body: "Your match is ready to say hi." },
  omw_no: { title: "Not right now", body: "Your match can't chat right now. Try again a bit later." },
  free:   { title: "Your match is free now", body: "They've finished their conversation. Open Wave to say hi." },
  message: { title: "New message", body: "Your match sent you a message on Wave." },
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: { user } } = await admin.auth.getUser(jwt);
  if (!user) return json(401, { error: "Sign in first" });

  let input: { type?: string; to?: string; room?: string };
  try { input = await req.json(); } catch { return json(400, { error: "Bad request" }); }
  const { type, to, room } = input;
  if (!type || !MESSAGES[type] || typeof to !== "string" || typeof room !== "string") return json(400, { error: "Bad request" });

  // Check the event is real.
  const since = new Date(Date.now() - 2 * 60_000).toISOString();
  let real = false;
  if (type === "wave") {
    const { data } = await admin.from("waves").select("room").eq("room", room).eq("from_user", user.id).eq("to_user", to).maybeSingle();
    real = !!data;
  } else if (type === "match") {
    const { data } = await admin.rpc("is_mutual", { r: room, a: user.id, b: to });
    real = data === true;
  } else if (type === "message") {
    // `room` carries the match id for messages.
    const { data: m } = await admin.from("matches").select("user_a,user_b").eq("id", Number(room)).maybeSingle();
    if (m && [m.user_a, m.user_b].includes(user.id) && [m.user_a, m.user_b].includes(to)) {
      const { data } = await admin.from("messages").select("id").eq("match_id", Number(room)).eq("from_user", user.id)
        .gte("created_at", since).limit(1);
      real = !!data?.length;
    }
  } else {
    const { data } = await admin.from("pings").select("id").eq("room", room).eq("from_user", user.id).eq("to_user", to)
      .eq("kind", type).gte("created_at", since).limit(1);
    real = !!data?.length;
  }
  if (!real) return json(403, { error: "Nothing to notify about" });

  // Rate limits: one push per person-pair per 20 seconds, 60 per sender per hour.
  // (A burst of chat messages becomes one notification.)
  const { count: pairCount } = await admin.from("push_log").select("id", { count: "exact", head: true })
    .eq("from_user", user.id).eq("to_user", to).gte("created_at", new Date(Date.now() - 20_000).toISOString());
  const { count: hourCount } = await admin.from("push_log").select("id", { count: "exact", head: true })
    .eq("from_user", user.id).gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
  if ((pairCount ?? 0) > 0 || (hourCount ?? 0) >= 60) return json(200, { skipped: "rate limited" });
  await admin.from("push_log").insert({ from_user: user.id, to_user: to, kind: type });

  const { data: tok } = await admin.from("push_tokens").select("token").eq("user_id", to).maybeSingle();
  if (!tok?.token) return json(200, { skipped: "no device" });

  const msg = MESSAGES[type];
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ to: tok.token, title: msg.title, body: msg.body, sound: "default", data: { type, room }, channelId: "default" }),
  });
  const out = await res.json().catch(() => ({}));
  // Expo says the device token is gone: forget it.
  if (out?.data?.details?.error === "DeviceNotRegistered") await admin.from("push_tokens").delete().eq("user_id", to);
  return json(200, { sent: res.ok });
});
