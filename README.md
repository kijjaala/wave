# Wave: iOS and Android app

See who else at the venue is up for meeting someone, wave, and when it's mutual, see each other's selfie and where to find them.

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

## How it works

- **Login:** phone number plus a 6-digit code over WhatsApp, or SMS as backup. One account per number. Numbers are never shown to other people.
- **One phone at a time:** joining on a second phone moves the first one out of the room.
- **Rooms:** cards are stored in the database while you're there, so you stay listed when your phone locks. You disappear when you leave, or 3 hours after you were last active.
- **Public card:** name, one line, what you're up for. No photo, no location.
- **Mutual wave:** the server releases the selfie and the "where I am" note only to people with a mutual wave. This is enforced by database rules, not by the app.
- **Selfie:** taken live with the front camera. There's no gallery option. It's deleted when you leave.
- **On my way:** tell a match you're coming over. They answer "See you" or "Not right now". While someone is chatting, their other matches see that and wait. "I'm free again" lets them know. "Chatting" clears itself after 20 minutes.
- **Limit:** up to 3 matches at a time. After that you're "not taking new waves" until you unmatch someone.
- **Safety:** block or report from any card, and "Not them" on matches. A banned number can't join rooms.
- **Notifications:** for waves, matches, "On my way", replies and "free again". The texts never include names, so nothing personal shows on a lock screen.
- **Account deletion:** in the app, under Account. Apple requires this.

## Moderation
In Supabase **SQL Editor**:

```sql
-- Reports, most-reported first
select reported, count(*) as reports, array_agg(distinct reason) as reasons, max(created_at) as latest
from public.reports group by reported order by reports desc;

-- Ban someone (and remove them from rooms now)
insert into public.banned (user_id, reason) values ('PASTE-ID', 'misleading note');
delete from public.members where user_id = 'PASTE-ID';
```

## Known limits
- The 3-match limit is enforced by the app, not the server.
- Notifications need the Expo project link, which the first build creates. Builds made before that won't receive them.
- Phone numbers are stored, so Uganda's Data Protection and Privacy Act applies. Register with the Personal Data Protection Office before a public launch.
