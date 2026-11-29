// Matches and chat. A match is created by the database when two people wave at each
// other. Its chat stays open 24 hours, or for good if both tap "Keep in touch".

import { sb } from "./supabase";
import { notify } from "./push";

export const CHAT_HOURS = 24;

export function otherId(match, uid) {
  return match.user_a === uid ? match.user_b : match.user_a;
}

export function theirName(match, uid) {
  return (match.user_a === uid ? match.name_b : match.name_a) || "Your match";
}

export function theirInterests(match, uid) {
  return (match.user_a === uid ? match.interests_b : match.interests_a) || [];
}

export function iKeep(match, uid) {
  return match.user_a === uid ? match.keep_a : match.keep_b;
}

export function theyKeep(match, uid) {
  return match.user_a === uid ? match.keep_b : match.keep_a;
}

export function closesAt(match) {
  return new Date(new Date(match.matched_at).getTime() + CHAT_HOURS * 3600_000);
}

export function isOpen(match) {
  if (match.ended_at) return false;
  if (match.keep_a && match.keep_b) return true;
  return closesAt(match) > new Date();
}

export function timeLeft(match) {
  if (match.keep_a && match.keep_b) return "Kept: no time limit";
  const ms = closesAt(match) - Date.now();
  if (ms <= 0) return "Closed";
  const h = Math.floor(ms / 3600_000), m = Math.floor((ms % 3600_000) / 60_000);
  return h >= 1 ? `${h} h left` : `${m} min left`;
}

// Links are blocked until both tap "Keep in touch" (the server enforces this too).
export function looksLikeLink(text) {
  return /(https?:\/\/|www\.|\.(com|net|org|ug|me|link|ly)(\/|\s|$))/i.test(text);
}

export async function listMatches(uid) {
  const { data, error } = await sb.from("matches").select("*")
    .or(`user_a.eq.${uid},user_b.eq.${uid}`)
    .order("matched_at", { ascending: false }).limit(50);
  if (error) throw error;
  return (data || []).filter((m) => !m.ended_at || isOpen(m));
}

export async function lastMessages(matchIds) {
  if (!matchIds.length) return {};
  const { data } = await sb.from("messages").select("match_id,from_user,body,created_at")
    .in("match_id", matchIds).order("created_at", { ascending: false }).limit(200);
  const out = {};
  for (const m of data || []) if (!out[m.match_id]) out[m.match_id] = m;
  return out;
}

export async function loadMessages(matchId) {
  const { data, error } = await sb.from("messages").select("*").eq("match_id", matchId)
    .order("created_at", { ascending: true }).limit(500);
  if (error) throw error;
  return data || [];
}

export async function sendMessage(match, uid, body) {
  const text = String(body || "").trim().slice(0, 1000);
  if (!text) return null;
  const { data, error } = await sb.from("messages").insert({ match_id: match.id, from_user: uid, body: text }).select().single();
  if (error) throw error;
  notify("message", otherId(match, uid), String(match.id));
  return data;
}

export async function setKeep(matchId, keep) {
  const { error } = await sb.rpc("set_keep", { p_match: matchId, p_keep: keep });
  if (error) throw error;
}

export async function endMatch(matchId) {
  const { error } = await sb.rpc("end_match", { p_match: matchId });
  if (error) throw error;
}

export async function reportChat(match, uid) {
  const { error } = await sb.from("reports").insert({ reporter: uid, reported: otherId(match, uid), match_id: match.id, room: match.venue_id, reason: "chat" });
  await sb.from("blocks").upsert({ blocker: uid, blocked: otherId(match, uid) });
  return !error;
}

export async function blockFromChat(match, uid) {
  await sb.from("blocks").upsert({ blocker: uid, blocked: otherId(match, uid) });
}

// Live updates for every chat I'm in (the database only sends me my own).
export function watchChats(onMessage, onMatch) {
  const ch = sb.channel("chats:" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => onMessage && onMessage(p.new))
    .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, (p) => onMatch && onMatch(p.new))
    .subscribe();
  return () => sb.removeChannel(ch);
}
