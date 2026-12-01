# Wave: iOS and Android app

See which hotspots are busy tonight, go there, check in, and see who else is up for meeting someone. Wave, and when it's mutual, see each other's selfie, where to find them, conversation starters from shared interests, and a chat.

Built with React Native and Expo (one codebase for iPhone and Android) on a Supabase backend. Apps are built in Expo's cloud, so you don't need a Mac.

---

## What's in here

| Path | What it is |
|---|---|
| `App.js`, `src/` | The app |
| `supabase/setup.sql` | Database tables and security rules. Run once in Supabase |
| `supabase/functions/notify/` | Server function that sends push notifications |
| `.github/workflows/build.yml` | One-click cloud build from GitHub |
| `legal/` | Drafts of the privacy policy and terms (have them checked) |
| `assets/` | App icon |

---

## Setup, step by step

### 1. Supabase (backend and login)
1. Create a project at **supabase.com**.
2. **SQL Editor → New query**: paste all of `supabase/setup.sql` and click **Run**.
3. **Database → Extensions**: enable **pg_cron**, then run `setup.sql` again. This switches on the automatic clean-up that deletes rooms and selfies after people leave.
4. **Authentication → Sign In / Providers → Phone**: enable, choose **Twilio Verify**, and paste your Twilio Account SID, Auth Token and Verify Service SID. In Twilio, switch on the SMS channel, and WhatsApp when it's approved.
5. On the same page, under **Test phone numbers and OTPs**, add friends' numbers with a fixed code (e.g. `256772123456=123456`). They can sign in without any message being sent. Also add one for the Apple and Google reviewers.
6. **Edge Functions → Deploy a new function**: name it `notify` and paste `supabase/functions/notify/index.ts`.
7. **Project Settings → API**: copy the **Project URL** and **anon public key** into `src/config.js`.
8. **Add your hotspots** (see "Adding venues" below). The Hotspots tab is empty until you do.

### 2. Expo (cloud builds and push notifications)
1. Create a free account at **expo.dev**.
2. **Account settings → Access tokens → Create**. Copy the token.
3. In GitHub: repository **Settings → Secrets and variables → Actions → New repository secret**. Name it `EXPO_TOKEN` and paste the token.

### 3. Build
1. GitHub repository → **Actions** tab → **Build Wave app** → **Run workflow**.
2. Pick **android** and **preview** for a first test build.
3. When it finishes, the build appears on **expo.dev** under your project, with an install link and QR code for Android phones.

The first run also brings the code up to the newest Expo version and links the Expo project. It saves those changes to the repository automatically.

**iPhone builds** need your Apple Developer account. The first iOS build has to set up Apple signing once. On expo.dev, open the project and start an iOS build there, or ask for help with an App Store Connect API key so the GitHub button can do it unattended. Test iPhone builds go out through **TestFlight**.

### 4. Publish
- **Google Play:** create the app in Play Console. New personal developer accounts must run a **closed test** with a minimum number of testers for a set period (check the current rule) before going public. Upload the `production` build.
- **App Store:** create the app in App Store Connect, upload the `production` build (EAS Submit can do this), and add the test phone number and code in the review notes.

Both stores need: privacy policy URL, support contact, screenshots, description, an age rating of **18+**, and answers about data collected (phone number, photos, user content). Put your real links in `src/config.js` before building for the stores.

---

## Adding venues (hotspots)

Only you add venues, so private homes can never become hotspots. In Supabase **SQL Editor**:

```sql
insert into public.venues (id, name, kind, area, lat, lng)
values ('skyline-rooftop', 'Skyline Rooftop', 'bar', 'Kololo', 0.3301, 32.5903);
```

- `id`: short, lowercase, dashes only. It appears in the venue's QR code.
- `kind`: `bar`, `club`, `restaurant`, `lounge` or `other`.
- `lat`, `lng`: in Google Maps, long-press the venue and copy the two numbers.
- Check-in by location works within 150 m. For a big venue, add `radius_m` (up to 1000).

**QR code for the venue.** People who can't check in by location scan this instead. Get the link:

```sql
select 'wave://checkin/' || venue_id || '/' || qr_code from public.venue_secrets where venue_id = 'skyline-rooftop';
```

Turn that link into a QR code with any free QR generator, and print it for tables and the bar. If a photo of it gets shared around, make a new one:

```sql
update public.venue_secrets set qr_code = substr(md5(random()::text), 1, 16) where venue_id = 'skyline-rooftop';
```

**For testing at home:** add a venue at your own location, so "I'm here" works from your sofa. Delete it before launch: `delete from public.venues where id = 'my-test-venue';`

---

## How it works

- **Login:** phone number plus a 6-digit code over WhatsApp, or SMS as backup. One account per number. Numbers are never shown to other people.
- **Profile:** a name and 3–7 interests from a fixed list, picked once and editable in the Profile tab.
- **Hotspots tab:** approved venues with how many people are there and how many are open to meet, plus what they're into. Under 5 people shows as "A few" so nobody can be singled out. No names or faces before you arrive. Counts include people seen in the last 30 minutes.
- **Check-in:** "I'm here" checks your location against the venue (within its radius). The venue's QR code is the backup. Only checked-in people can join a room, and the server enforces this. A check-in lasts 6 hours.
- **One phone at a time:** joining on a second phone moves the first one out of the room.
- **Rooms:** cards are stored in the database while you're there, so you stay listed when your phone locks. You disappear when you leave, or 3 hours after you were last active.
- **Public card:** name and interests, with the ones you share highlighted. No photo, no location.
- **Mutual wave:** the server releases the selfie and the "where I am" note only to people with a mutual wave. This is enforced by database rules, not by the app. The match screen suggests conversation starters from shared interests.
- **Chat:** opens with every match, in the Chats tab. It closes 24 hours after the match unless both tap **Keep in touch**. Text only, and links are blocked until both keep in touch (the server enforces this too). Report, block or unmatch from the chat. Unmatching or blocking ends the chat for both.
- **Friends:** with permission, Wave checks the phone's contacts for people already on Wave. Numbers are turned into SHA-256 codes on the phone. The server keeps only the links to Wave users and discards everything else. Two people are friends only if each has saved the other's number and both turned on "Show friends I'm on Wave" (off by default).
- **Who sees where you are:** Nobody (default), All my friends, or Only friends I pick. Friends see the venue only, never an exact location. "Go invisible tonight" hides you from all friends until 6 am. You can hide from specific friends, and they aren't told: to them you look like you're not sharing. Being "Hidden" in a room also hides you from friends. To make sure someone never sees you in a room at all, block them.
- **Friends on screen:** "Friends out tonight" and "Joel is here" on the Hotspots tab, a Friends screen (button on Hotspots, or in Profile), and a "Friend" badge plus a "your friend is here too" banner in the room.
- **Chat storage:** messages are stored so the Wave team can read a chat when it's reported. Closed chats are deleted after 7 days. Reported chats are kept up to 12 months, even if the reported person deletes their account.
- **Selfie:** taken live with the front camera. There's no gallery option. It's deleted when you leave.
- **On my way:** tell a match you're coming over. They answer "See you" or "Not right now". While someone is chatting, their other matches see that and wait. "I'm free again" lets them know. "Chatting" clears itself after 20 minutes.
- **Limit:** up to 3 matches at a time. After that you're "not taking new waves" until you unmatch someone.
- **Safety:** block or report from any card or chat, and "Not them" on matches. A ban follows the phone number, so a banned person can't come back with a new account on the same number.
- **Notifications:** for waves, matches, messages, "On my way", replies and "free again". The texts never include names or message content, so nothing personal shows on a lock screen.
- **Account deletion:** in the app, under Account. Apple requires this.

## Moderation
In Supabase **SQL Editor**:

```sql
-- Reports, most-reported first
select reported, count(*) as reports, array_agg(distinct reason) as reasons, max(created_at) as latest
from public.reports group by reported order by reports desc;

-- Read a reported chat (REPORT-ID from the list of reports: select * from public.reports order by created_at desc)
select created_at, from_user, body from public.messages
where match_id = (select match_id from public.reports where id = REPORT-ID) order by created_at;

-- Ban someone (and remove them from rooms now). The ban also covers their phone number.
insert into public.banned (user_id, reason) values ('PASTE-ID', 'harassment');
delete from public.members where user_id = 'PASTE-ID';
```

## Known limits
- The 3-match limit is enforced by the app, not the server.
- Location can be faked on some phones. The QR code is the stronger check. For venues where that matters, a host can ask people to scan.
- Friends who've changed phone number won't match until they sign in to Wave with the new number.
- Hashing phone numbers hides them in transit, but phone numbers are guessable, so treat the hashes as personal data too. They're never stored.
- Chat is text only for now. Photos aren't built yet. Links unlock with Keep in touch.
- Notifications need the Expo project link, which the first build creates. Builds made before that won't receive them.
- Phone numbers are stored, so Uganda's Data Protection and Privacy Act applies. Register with the Personal Data Protection Office before a public launch.
