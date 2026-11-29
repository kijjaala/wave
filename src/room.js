// Live room logic for one venue ("hotspot"). You can only join after checking in
// there (location or the venue's QR code; see supabase/setup.sql). Room state lives
// in Supabase tables, so people stay listed while their phone is locked, and the
// server decides who can see whose selfie (only mutual matches).

import { sb } from "./supabase";
import { notify } from "./push";

export const MAX_MATCHES = 3;
export const CHAT_TIMEOUT_MIN = 20;
const HEARTBEAT_MS = 60_000;

export function slug(s) {
  return String(s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
}

export function newSessionId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export class Room {
  // `code` is the venue id.
  constructor({ uid, code, sessionId, onChange, onEvent }) {
    Object.assign(this, { uid, code, sessionId, onChange, onEvent });
    this.matchByUser = {};     // other user's id -> open match row (for "Message")
    this.members = [];        // other people's cards
    this.me = null;           // my own row
    this.wavesOut = new Set(); // ids I waved at
    this.wavesIn = new Set();  // ids who waved at me
    this.selfies = {};         // id -> { photo, find } (server only returns matches')
    this.outgoing = {};        // id -> 'waiting' | 'accepted' | 'declined'
    this.incoming = [];        // [{ id, from, at }] "on my way" requests to answer
    this.connected = false;
    this.channel = null;
    this.timer = null;
    this.refreshTimer = null;
    this.closed = false;
    this.wasChattingWith = new Set(); // matches I saw as "chatting", to announce when free
  }

  // ── lifecycle ───────────────────────────────────────────────────────
  async join(card, selfie, find) {
    // One room at a time: leave any other room first.
    await sb.from("members").delete().eq("user_id", this.uid).neq("room", this.code);
    await sb.from("selfies").delete().eq("user_id", this.uid).neq("room", this.code);
    const now = new Date().toISOString();
    const { error } = await sb.from("members").upsert({
      room: this.code, user_id: this.uid, session_id: this.sessionId,
      name: card.name, about: card.about || "", interests: card.interests || [], status: "open",
      chatting: false, chatting_since: null, full_matches: false, joined_at: now, last_seen: now,
    });
    if (error) throw error;
    await this.setSelfie(selfie, find);

    this.channel = sb.channel("db:" + this.code + ":" + this.sessionId)
      .on("postgres_changes", { event: "*", schema: "public", table: "members", filter: `room=eq.${this.code}` }, () => this.soon())
      .on("postgres_changes", { event: "*", schema: "public", table: "waves", filter: `room=eq.${this.code}` }, () => this.soon())
      .on("postgres_changes", { event: "*", schema: "public", table: "selfies", filter: `room=eq.${this.code}` }, () => this.soon())
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "pings", filter: `to_user=eq.${this.uid}` }, (p) => this.onPing(p.new))
      .subscribe((status) => {
        this.connected = status === "SUBSCRIBED";
        if (this.connected) this.refresh();
        this.emit();
      });

    this.timer = setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    await this.refresh();
  }

  async leave() {
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.refreshTimer);
    if (this.channel) sb.removeChannel(this.channel);
    await sb.from("waves").delete().eq("room", this.code).eq("from_user", this.uid);
    await sb.from("selfies").delete().eq("room", this.code).eq("user_id", this.uid);
    await sb.from("members").delete().eq("room", this.code).eq("user_id", this.uid);
  }

  // Called when the app comes back to the front.
  async resume() {
    if (this.closed) return;
    await this.heartbeat();
    await this.refresh();
  }

  async heartbeat() {
    if (this.closed) return;
    const patch = { last_seen: new Date().toISOString() };
    // "Chatting" clears itself after a while.
    if (this.me?.chatting && this.me.chatting_since &&
        Date.now() - new Date(this.me.chatting_since).getTime() > CHAT_TIMEOUT_MIN * 60_000) {
      Object.assign(patch, { chatting: false, chatting_since: null });
    }
    await sb.from("members").update(patch).eq("room", this.code).eq("user_id", this.uid);
  }

  soon() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), 250);
  }

  async refresh() {
    if (this.closed) return;
    const [m, w, s, mt] = await Promise.all([
      sb.from("members").select("*").eq("room", this.code),
      sb.from("waves").select("from_user,to_user").eq("room", this.code),
      sb.from("selfies").select("user_id,photo,find").eq("room", this.code),
      sb.from("matches").select("*").is("ended_at", null).or(`user_a.eq.${this.uid},user_b.eq.${this.uid}`),
    ]);
    if (this.closed || m.error) return;

    const rows = m.data || [];
    const mine = rows.find((r) => r.user_id === this.uid);
    if (!mine) { this.onEvent({ type: "removed" }); return; }           // cleaned up or banned
    if (mine.session_id !== this.sessionId) { this.onEvent({ type: "kicked" }); return; } // opened on another phone
    this.me = mine;
    this.members = rows.filter((r) => r.user_id !== this.uid);

    this.wavesOut = new Set((w.data || []).filter((x) => x.from_user === this.uid).map((x) => x.to_user));
    this.wavesIn = new Set((w.data || []).filter((x) => x.to_user === this.uid).map((x) => x.from_user));
    this.selfies = {};
    for (const x of s.data || []) this.selfies[x.user_id] = { photo: x.photo, find: x.find };
    this.matchByUser = {};
    for (const x of mt.data || []) this.matchByUser[x.user_a === this.uid ? x.user_b : x.user_a] = x;

    // Keep my "3 matches" flag current so others see "not taking new waves".
    const full = this.matchIds().length >= MAX_MATCHES;
    if (full !== mine.full_matches) {
      this.me = { ...mine, full_matches: full };
      sb.from("members").update({ full_matches: full }).eq("room", this.code).eq("user_id", this.uid).then(() => {});
    }

    // Announce matches who finished chatting.
    for (const p of this.members) {
      if (p.chatting) this.wasChattingWith.add(p.user_id);
      else if (this.wasChattingWith.has(p.user_id)) {
        this.wasChattingWith.delete(p.user_id);
        if (this.isMatch(p.user_id)) this.onEvent({ type: "free", from: p.user_id });
      }
    }
    this.emit();
  }

  // ── derived state ───────────────────────────────────────────────────
  isMatch(id) { return this.wavesOut.has(id) && this.wavesIn.has(id); }
  matchIds() { return this.members.filter((p) => this.isMatch(p.user_id)).map((p) => p.user_id); }
  person(id) { return this.members.find((p) => p.user_id === id); }

  snapshot() {
    return {
      me: this.me, connected: this.connected, members: this.members,
      wavesOut: this.wavesOut, wavesIn: this.wavesIn, selfies: this.selfies,
      outgoing: this.outgoing, incoming: this.incoming, matchByUser: this.matchByUser,
      matchCount: this.matchIds().length,
    };
  }
  emit() { if (!this.closed) this.onChange(this.snapshot()); }

  // ── actions ─────────────────────────────────────────────────────────
  async wave(id) {
    const { error } = await sb.from("waves").insert({ room: this.code, from_user: this.uid, to_user: id });
    if (error) throw error;
    this.wavesOut.add(id);
    notify(this.wavesIn.has(id) ? "match" : "wave", id, this.code);
    this.emit();
    this.soon();
  }

  async unwave(id) {
    await sb.from("waves").delete().eq("room", this.code).eq("from_user", this.uid).eq("to_user", id);
    this.wavesOut.delete(id);
    delete this.outgoing[id];
    this.emit();
    this.soon();
  }

  // Unmatch: ends the chat for both of you and takes back your wave.
  async unmatch(id) {
    const m = this.matchByUser[id];
    if (m) {
      const { error } = await sb.rpc("end_match", { p_match: m.id });
      if (error) throw error;
      delete this.matchByUser[id];
    }
    await this.unwave(id);
  }

  async block(id) {
    await sb.from("blocks").upsert({ blocker: this.uid, blocked: id });
    await sb.from("waves").delete().eq("room", this.code).eq("from_user", this.uid).eq("to_user", id);
    this.incoming = this.incoming.filter((x) => x.from !== id);
    this.members = this.members.filter((p) => p.user_id !== id);
    this.emit();
    this.soon();
  }

  async report(id, reason) {
    const { error } = await sb.from("reports").insert({ reporter: this.uid, reported: id, room: this.code, reason });
    await this.block(id);
    return !error;
  }

  async updateMe(patch) {
    this.me = { ...this.me, ...patch };
    this.emit();
    await sb.from("members").update(patch).eq("room", this.code).eq("user_id", this.uid);
  }

  async setSelfie(photo, find) {
    await sb.from("selfies").upsert({ room: this.code, user_id: this.uid, photo, find: find || "", updated_at: new Date().toISOString() });
  }

  async setFind(find) {
    await sb.from("selfies").update({ find, updated_at: new Date().toISOString() }).eq("room", this.code).eq("user_id", this.uid);
  }

  // "On my way": tell a match you're coming over.
  async onMyWay(id) {
    const { error } = await sb.from("pings").insert({ room: this.code, from_user: this.uid, to_user: id, kind: "omw" });
    if (error) throw error;
    this.outgoing[id] = "waiting";
    notify("omw", id, this.code);
    this.emit();
  }

  async answer(req, yes) {
    this.incoming = this.incoming.filter((x) => x !== req);
    this.emit();
    await sb.from("pings").insert({ room: this.code, from_user: this.uid, to_user: req.from, kind: yes ? "omw_ok" : "omw_no" });
    notify(yes ? "omw_ok" : "omw_no", req.from, this.code);
    if (yes) await this.updateMe({ chatting: true, chatting_since: new Date().toISOString() });
  }

  // Finished a conversation: tell other matches you're free.
  async freeAgain() {
    await this.updateMe({ chatting: false, chatting_since: null });
    for (const id of this.matchIds()) {
      await sb.from("pings").insert({ room: this.code, from_user: this.uid, to_user: id, kind: "free" });
      notify("free", id, this.code);
    }
  }

  onPing(p) {
    if (!p || p.room !== this.code) return;
    if (p.kind === "omw") {
      this.incoming = [...this.incoming.filter((x) => x.from !== p.from_user), { from: p.from_user, at: Date.now() }];
      this.onEvent({ type: "omw", from: p.from_user });
    } else if (p.kind === "omw_ok") {
      this.outgoing[p.from_user] = "accepted";
      this.updateMe({ chatting: true, chatting_since: new Date().toISOString() });
      this.onEvent({ type: "omw_ok", from: p.from_user });
    } else if (p.kind === "omw_no") {
      this.outgoing[p.from_user] = "declined";
      this.onEvent({ type: "omw_no", from: p.from_user });
    } else if (p.kind === "free") {
      this.onEvent({ type: "free", from: p.from_user });
    }
    this.emit();
  }
}
