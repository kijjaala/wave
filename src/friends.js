// Friends from phone contacts.
// The app turns each number in your contacts into a SHA-256 hash and sends only the
// hashes. The server keeps links to people who are on Wave and discards the rest.
// You're friends only if you've both saved each other's number and both chose
// "Show friends I'm on Wave". See supabase/setup.sql, "Friends".

import * as Contacts from "expo-contacts";
import * as Crypto from "expo-crypto";
import { Share } from "react-native";
import { sb } from "./supabase";
import { DEFAULT_COUNTRY_CODE, INVITE_URL } from "./config";

const MAX_CONTACTS = 5000;
const CC = DEFAULT_COUNTRY_CODE.replace(/\D/g, ""); // "256"

// To the same digits-only international form Supabase stores for sign-in numbers.
export function normalizeNumber(raw) {
  const s = String(raw || "").trim();
  let d = s.replace(/\D/g, "");
  if (!d) return null;
  if (s.startsWith("+")) { /* already international */ }
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = CC + d.slice(1);
  else if (d.length <= 9) d = CC + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export async function contactsPermission() {
  const p = await Contacts.getPermissionsAsync();
  return p.status;
}

// Returns { status: "ok", friends } or { status: "denied" | "error" }.
export async function syncContacts() {
  try {
    let { status, canAskAgain } = await Contacts.getPermissionsAsync();
    if (status !== "granted" && canAskAgain !== false) ({ status } = await Contacts.requestPermissionsAsync());
    if (status !== "granted") return { status: "denied" };
    const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });
    const numbers = new Set();
    for (const c of data || []) for (const p of c.phoneNumbers || []) {
      const n = normalizeNumber(p.number || p.digits);
      if (n) numbers.add(n);
      if (numbers.size >= MAX_CONTACTS) break;
    }
    const hashes = [];
    for (const n of numbers) hashes.push(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, n));
    const { data: count, error } = await sb.rpc("sync_contacts", { p_hashes: hashes });
    if (error) throw error;
    return { status: "ok", friends: count || 0 };
  } catch (e) {
    return { status: "error" };
  }
}

// [{ user_id, name, venue_id, venue_name, here_since, hidden_by_me }]
export async function loadFriends() {
  const { data, error } = await sb.rpc("my_friends");
  if (error) throw error;
  return data || [];
}

export async function hideFrom(uid, friendId) {
  const { error } = await sb.from("friend_hidden").upsert({ owner: uid, hidden: friendId });
  if (error) throw error;
}

export async function unhide(uid, friendId) {
  const { error } = await sb.from("friend_hidden").delete().eq("owner", uid).eq("hidden", friendId);
  if (error) throw error;
}

export async function loadPicked(uid) {
  const { data } = await sb.from("share_picked").select("friend").eq("owner", uid);
  return (data || []).map((r) => r.friend);
}

export async function setPicked(uid, friendId, on) {
  const q = on
    ? sb.from("share_picked").upsert({ owner: uid, friend: friendId })
    : sb.from("share_picked").delete().eq("owner", uid).eq("friend", friendId);
  const { error } = await q;
  if (error) throw error;
}

// "Go invisible tonight" lasts until 6 am.
export function nextSixAm(now = new Date()) {
  const d = new Date(now);
  d.setHours(6, 0, 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  return d;
}

export function isInvisible(profile) {
  return !!(profile?.ghost_until && new Date(profile.ghost_until) > new Date());
}

export function inviteFriends() {
  return Share.share({
    message: `I'm on Wave, the app for meeting people when you're out. See who's out tonight and join me: ${INVITE_URL}`,
  }).catch(() => {});
}

export function sinceText(ts) {
  if (!ts) return "";
  const m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
  return m < 1 ? "just arrived" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`;
}
