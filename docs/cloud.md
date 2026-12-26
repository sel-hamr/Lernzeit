# Cloud sync

The Library and every User's Progress live in your own Cloudflare account, and every browser or phone a User signs in on keeps an offline copy. One Cloudflare Worker serves the app and the sync API, and a D1 database holds the data.

## What is in the cloud

| Part | Where | Job |
|---|---|---|
| The app | `dist/`, served by the Worker | The same app you run locally |
| `/api` | [worker/](../worker) (Hono) | Sign-in, sync, images, devices, Users, OpenRouter voices |
| Database | Cloudflare D1, named `lernzeit` | The Library, each User's Progress, every image, the Users and their devices, OpenRouter audio of the Library |
| Offline copy | IndexedDB in each browser | What the app reads and writes. Works with no connection |

Images are stored in D1 too, so there is no R2 bucket to set up.

## Users and roles

Everyone with an account is a User, either an **Admin** or a **Normal user** (see [GLOSSARY.md](../GLOSSARY.md) and [the ADR](adr/0001-shared-library-per-user-progress.md)). There is no sign-up page: you create the first Admin yourself (see [Create an Admin](#create-an-admin)), and Admins add the other Users on the web (see [Manage Users and passwords](#manage-users-and-passwords)).

| | Admin | Normal user |
|---|---|---|
| Read and practise the Library | Yes | Yes |
| Change the Library (Topics, decks, cards, images, stories, questions, grammar topics, doc folders and docs), on the web, on Android or through Claude | Yes | No |
| Their own Progress, Private topics included | Yes | Yes |
| Restore backup, Delete all data | Yes | No |
| Reset my Progress, change their own password | Yes | Yes |
| Manage Users (web only) | Yes | No |

The apps leave out the controls a Normal user cannot use, but that is not the protection: the Worker refuses a Normal user's Library change in sync (403), in an image upload and through Claude, and refuses user management, Restore backup and Delete all data to anyone but an Admin. The role is read on every request, so a role an Admin changes counts from that User's next sync; the apps show the new role after it.

## The Library and Progress

The **Library** is one copy every User shares. **Progress** is everything one User does while studying, and it is theirs alone:

| Library (shared, Admins change it) | Progress (one per User, only they see and change it) |
|---|---|
| Topics, with their name and colour | Each Topic's Goal and goal history, and Private topics |
| Decks, with their directions and daily limits | Card ratings: reviews, review logs and drill scores |
| Cards and their images | Practice history |
| Stories | Each story's read count and when it was last opened |
| Questions | The User's own answer to each question, and the answers typed in practice |
| Grammar topics | Grammar exercise scores |
| Doc folders and docs | Each doc's read status, pin, reading position and when it was last opened |
| | Study sessions, Tasks and synced settings |

In D1 the Library is one partition and each User's Progress is a partition of their own (`worker/src/partition.ts`). A device pulls the Library and its own User's Progress, never another User's, so Users never see each other's Progress. Admins cannot see it either.

- **Editing a Library card keeps everyone's Progress on it.** Moving a card to another deck keeps it too.
- **Deleting a Library card deletes every User's Progress on it** (its reviews, review logs and drill scores). Progress a device sends later, because it had not heard of the delete, stays in the cloud, since a restore may be bringing the card back; the apps leave it out of reviews while the card is gone.
- **New cards start new for everyone.** After each sync, a device makes its User's reviews for Library cards they have none for yet, such as cards an Admin just added or a direction an Admin turned on.
- **Normal users cannot change the Library, not even privately.** The only thing they make is a Private topic.

### Private topics

A Private topic is a Topic a User makes for themselves, in **Settings → Topics and daily goals → New private topic** on the web or Android. It is part of their Progress: only they see it, it syncs only to their devices, and the list marks it private. It holds no decks or stories, so the pickers for those offer the Library's Topics only. Study sessions, Goals and Tasks take a Private topic like any other. Every signed-in User can make, rename, archive and delete their own, and sets their own Goal on every Topic, Library or private; a browser used without signing in has no Library to share, so its Topics are its own already.

### Library changes from a Normal user

A Normal user's devices never offer to change the Library. A Library change can still be waiting on a device, for example one made offline while the User was an Admin and sent after an Admin made them a Normal user. The web app does not send it, and the Worker refuses it from any app, which then splits the push down to that change. It stays on the device as **can't be uploaded** (see [Changes the cloud refuses](#changes-the-cloud-refuses)), with the reason *"…is in the Library, which only Admins change."* Everything else keeps syncing.

## How sync works

The app always reads and writes its own copy. Each change is also written to an outbox, and sync sends the outbox to the cloud and pulls what other devices changed.

- **Newest change wins, per record.** Two devices that edit the same card keep the later edit. Each device stamps its changes with its own clock; a time more than 5 seconds ahead of the cloud's is brought back to the cloud's, so a device with a fast clock does not beat edits made after it. A record stored with a later time before that rule is handed out with the cloud's time too, and gives way to the next edit. In the web app, an edit made on a device whose clock is behind still counts as later than everything that device had pulled. One case is left: changes made offline on a device whose clock is ahead count as made when they are uploaded, so they can beat an edit made in between. A device whose change lost gets the winning version at its next sync. A card edited on your laptop and a task added on your phone both survive, because they are different records.
- **Deletes travel too.** Deleting a card, task or doc on one device removes it on the others.
- **When it runs:** on start, when you return to the tab, when the browser comes back online, 2 seconds after a change, and every 60 seconds.
- The sidebar has a **Sync** row with the state, and **Settings → Account** has the email, when it last synced, and **Sync now**.

### Offline

With no connection the app works on its own copy: you can review, write, add cards and run the timer. The changes wait in the outbox and go up when the browser is online again.

### Changes the cloud refuses

The cloud limits the size of what it accepts: about 1 MB for one record and 1.5 MB for one image. A change over the limit stays on the device and shows as **can't be uploaded** in the sidebar and under **Settings → Account**, with the reason. Everything else keeps syncing. Make the item smaller (a shorter doc, a smaller image) and the change goes up. Each time the app starts, a refused change gets one more try, in case the cloud takes it now; if not, it shows as **can't be uploaded** again.

If the cloud no longer has the bytes of an image, the card or doc that uses it syncs without the picture instead of stopping the sync. Each time the app starts, it asks for the picture again and shows it once the bytes are back.

A request that gets no answer gives up after 30 seconds (2 minutes for an image), and sync counts as offline until the next try.

### Apps that are not updated

The apps send a sync version number (`X-Lernzeit-Sync`) with every request to `/api/sync/*`. The Worker answers `426` when the number is missing or too low, before it reads or writes anything, so an app that would damage newer data cannot sync until it is updated.

- The app then shows **Update needed**, with "Update Lernzeit to keep syncing. Your changes are safe on this device." Apps from before the number existed show **Sync failed**.
- The app keeps working on its own copy, and its changes wait in the outbox. After the update they go up, and sync carries on from its last position.
- A browser that signs in for the first time with an app that is too old can choose **Use offline for now**. It joins the cloud when the updated app starts.
- Signing in, signing out and Claude are not blocked. Signing out removes the data on the device as always, so the app first asks when changes are still waiting.
- **To raise the number**, change `SYNC_VERSION` in [packages/core/src/sync.ts](../packages/core/src/sync.ts), only when an older app could damage data. The apps and the Worker read the same constant. Deploy the Worker and the web app together, then install the new Android build on every phone.

## The first sign-in

The first time a browser signs in, it merges what it already has into the cloud, and shows a summary.

- Records that are only here are uploaded. Records that are only in the cloud are downloaded.
- **The starter is shared.** Its decks, cards, stories, questions and grammar topics carry the same ids in every browser, so both sides hold the same records. Only the German topic (and images) get new ids in each browser.
- **Duplicates are folded.** The same thing under different ids (the German topic, or a deck or card you added in both browsers) is folded into the cloud's copy: topics match by name, decks by name inside the topic, and cards by their words inside the deck. Stories, questions, grammar topics and docs with the same content fold too. Decks, stories, questions and grammar topics fold only inside one [Learning language](languages.md#the-first-sign-in). The extra items that only this browser has stay.
- **Practice progress keeps the more-practised side.** For each card's review state (also for drill and grammar-exercise scores) the side with more reviews or answers is kept, the later one on a tie, whichever browser changed it last. Every review log from both sides is kept.
- A question you answered yourself folds only into a copy with the same answer.
- **It only adds.** An Admin's first sign-in never deletes this browser's data: a record the cloud deleted (after **Delete all data**, or a delete on another device) comes back if this browser still has it.
- **A Normal user sends up only Progress.** They cannot change the Library, so their browser's Library items are not uploaded. Its Progress still folds onto the cloud's copies (reviews of starter cards, for example), and the browser ends up with the cloud's Library: decks, cards, stories and the like that only this browser had are gone from it.

If the cloud can't be reached, the merge says so, and **Use offline for now** opens the app on this browser's data with sync off. The merge runs again when the browser is back online, or the next time the app starts.

A User who has no current Learning language and has not studied is then asked what they want to learn ([languages.md](languages.md#the-first-sign-in)).

Do this once per browser. After that, the normal rule applies (newest change wins).

### Merging two studied browsers

When both browsers were used before signing in, the merge decides record by record:

- **Practice progress** (reviews, review logs, drill and exercise scores) keeps the more-practised side, as above.
- **Topic goals, settings and the current Learning language keep the cloud's version.** This browser's are used where the cloud has none.
- **A card, deck, story or grammar topic changed on both sides** (the same id) keeps one version whole, not a mix: the cloud's, unless this browser's edit is the later one. Edit it again afterwards if you wanted the other.

## What syncs and what stays on the device

| Syncs to every User's devices (the Library) | Syncs to the User's own devices (Progress) | Stays on each device |
|---|---|---|
| Topics, decks and cards | Reviews, review logs, drill scores and practice history | Saved speech clips |
| Stories, questions and grammar topics | Story reading, answers and grammar exercise scores | The voice of each Learning language, speaking speed |
| Doc folders, docs and their images | Doc reading state (read, pinned, position) | Theme |
| | Goals, Private topics, Tasks and Study sessions | Reminders and their times |
| | The current Learning language, and the other settings (features on and off, timer lengths) | The tour state |
| | | Results of Story recall, Speak and Sounds ([training.md](training.md#what-is-saved-and-where)) |

Only the device that started a timer rings when it ends, so two open browsers do not both play the bell.

## Devices and signing out

**Settings → Account** lists the browsers that are signed in, with when each was last used. **Remove** signs one out: it has to sign in again to sync, and its own copy stays on it.

**Sign out** on this browser signs it out and clears its copy of the Library and Progress. It syncs first. If some changes could not be uploaded, it asks **Sign out anyway?**, because signing out would lose them. The app then opens on the landing page.

A session can also end by itself: after **Remove**, a password reset or a password change on another device. The browser then keeps its data, with every change not yet uploaded, and shows the sign-in page. Signing in again as the same User carries on where it stopped. While that data is there, **another User cannot sign in on that browser**, because the first User's Progress would go into their account. The sign-in page says whose data it is with most of the email hidden, and offers **Remove the data**, which first says how many changes were not uploaded, and whether Recall, Sounds and Speak results (kept only on that browser) are there, since both would be lost. A browser whose session ended under an app from before this rule does not know whose data it has: there the person can also say it is theirs.

Sign-in is rate limited: after 10 failed tries from one address, it refuses that address for 15 minutes (an IPv6 address counts as its /64 network). After 20 failed tries in an hour from one address for one email, it refuses that email from that address until they are an hour old. Signing in clears that count for the address. One IPv6 /48, which holds many /64 networks, gets 60 failed tries an hour for one email in all. A password reset by an Admin, or `npm run cloud:owner`, clears both counts for that email. There is no limit per email over all addresses, because a stranger who knows an email could use it to lock its User out; only someone on the same address or the same /48 can use up a User's tries there.

## Restore and reset

Settings → Your data has three ways to start over. Each needs a sign-in and the cloud, asks first, and reaches every device at its next sync.

| | Who sees it | The Library | Your Progress | Other Users' Progress |
| --- | --- | --- | --- | --- |
| **Restore backup** | Admins | Replaced by the backup's | Replaced by the backup's | Kept, except on cards the backup does not have |
| **Delete all data** | Admins | Deleted | Deleted | Kept, except on cards (all of them are deleted) |
| **Reset my Progress** | Every User | Kept | Deleted | Kept |

- **Restore backup** and **Delete all data** act on the shared Library, so only Admins have them, and the cloud refuses them from a Normal user (`POST /api/sync/reset` answers 403). Delete all data needs you to type `reset`. Deleting a card deletes every User's Progress on it (its reviews, review logs and drill scores), as it does when an Admin deletes one card. A restore tells the cloud which cards its backup has, so everyone keeps their Progress on those cards; it goes only for cards the backup does not have. The rest of the other Users' Progress (Study sessions, Goals, Private topics, Tasks, answers, scores, settings) is theirs and is never touched.
- **Reset my Progress** (`POST /api/sync/reset-progress`) deletes only your own Progress: card ratings, practice history, answers, scores, doc and story reading state, Study sessions, Goals, Private topics, Tasks and settings. The Library and everyone else stay as they are. Your devices make fresh reviews for the Library's cards at their next sync, so every card starts new.

**Your current Learning language** stays after Delete all data and Reset my Progress. A restore replaces it with the backup's.

**Restore backup** first says which Learning languages the backup has nothing in, and how much of each will be deleted for everyone. Backups are version 2 and hold every language; version 1 files still restore, as German ([languages.md](languages.md#backups-and-csv-import)).

Local-only use (never signed in) is as before: it shows Restore backup and Delete all data, which ask you to sign in first, and no Reset my Progress.

After a reset, the tour state and the speech-clip cache stay on each device, because they are not synced.

### Undo a bad restore or reset with Time Travel

D1 keeps a history of the database. If a restore or reset was a mistake, put the cloud back to an earlier time. You need `npx wrangler login` once.

```bash
npx wrangler d1 time-travel info lernzeit
npx wrangler d1 time-travel restore lernzeit --timestamp=<unix seconds or RFC3339>
```

`info` shows the current bookmark. `--timestamp` takes Unix seconds (`1795264800`) or an RFC3339 time (`2026-11-21T08:30:00Z`); pick a moment before the mistake. You can restore only within the history window: 7 days on the free plan, 30 on the paid plan. You can also restore to a `--bookmark` from `info`.

This changes the cloud, not the devices, and the devices resync by themselves. On its next sync each device sees that the cloud went back past what it had pulled (the cloud answers its pull with `409 { "resync": true }`) and merges its copy in again, as on a first sign-in: what it has that the restored cloud lacks goes back up as whole records, and it takes in the rest. Edits to records that still exist in the restored cloud are rolled back: the cloud's older version wins for those. So after undoing a bad **reset**, devices that kept their data put it back too. To undo a bad **restore** on every device, also use **Restore backup** on one device afterwards: it sets the library you choose everywhere.

## Manage Users and passwords

Admins manage Users on the web, in **Settings → Users**: add a User (email, role and a first password of at least 10 characters), change a role, reset a password, or remove a User. There is always at least one Admin, so the last Admin cannot be removed or made a Normal user. A role change counts from that User's next sync. Resetting a password signs that User out on every browser, phone and connected app. Removing a User signs them out everywhere and deletes their Progress, and the Library stays as it is; the web app asks first and names them. Admins see each User's email and role, never their Progress. The Android app has no user management, and the cloud refuses it to a Normal user (`/api/users` answers 403).

Every User changes their own password in **Settings → Account → Change password**, with the current one. That browser stays signed in; their other browsers, phones and connected apps are signed out.

## Change an Admin's password from the command line

If no Admin can sign in any more, run `npm run cloud:owner` again with the same email and type a new password. It keeps all of that User's data and **signs that User's devices out**, so each one signs in again. It also clears the failed sign-ins counted for that email, so the new password works at once; an address refused for 10 failed tries still waits its 15 minutes. Other Users stay signed in. Apps connected to the MCP endpoint, such as Claude, are disconnected too: their next call is refused, and they ask for the new password.

## Create an Admin

```bash
npm run cloud:owner
```

It makes the email an Admin: a new email becomes a new Admin, and an existing one (even a Normal user) becomes an Admin with the new password. It asks for the email and a password of at least 10 characters (typed twice, hidden). Only a hash of the password is stored.

On a fresh database, the first Admin also gets the three Starters put into the empty Library: German (`public/starter/german.json`), French and English (`french.json`, `english.json`, see [languages.md](languages.md#french-and-english-starters)). Each brings its decks, cards (German's with their pictures), stories, questions and grammar topics, under a Topic of its own ("German", "French", "English") in its own colour, with the ids in the file. They belong to no User and hold nobody's Progress, so every User sees them on their first sign-in. A database that already has Users or Library records is left alone: running `cloud:owner` again, even after **Delete all data**, does not bring a Starter back. The apps never add one themselves.

## Add a Starter's new records

A database set up before the French and English Starters existed, or before a Starter grew, gets what is new with:

```bash
npm run cloud:starter -- fr
npm run cloud:starter -- en
npm run cloud:starter -- de
```

Run it only after the Worker, the web app and every phone are updated (the order is in [languages.md](languages.md#apps-that-are-not-updated-and-shipping)): an older app must never receive French or English material. Add `--local` for the local database.

It adds only records whose id was never in the Library (`scripts/starter-add-sql.ts`). A deleted record stays as a tombstone, so what an Admin deleted does not come back, a card whose Deck was deleted is not added, what an Admin edited is not overwritten, and after **Delete all data** it adds nothing. Running it again changes nothing, not even the change counter, so it is safe to run after cards are added to a file. Each Deck, story, Question and grammar topic stores its Learning language. Decks and stories count toward the Library's Topic named "French" or "English" (in any case), which the script makes, last in the list and in a colour of its own, when there is none. German ones count toward the Topic of the German Starter under any name. New Decks go after the Library's. Everything it adds is stamped with one new change number, so every device pulls it on its next sync.

**It never corrects a record that is already there.** An Admin makes those corrections, from the tables in [the Starter audit](starters/audit-2026-12-26.md#corrections-to-apply-by-hand). Before `-- de`, run the count query [there](starters/audit-2026-12-26.md#how-this-reaches-a-library): a Library that was not filled by `cloud:owner` may hold the same German words under other ids and would get them twice.

The first version of the French and English files had two Decks ("French Words" and "French Everyday Sentences"). In a Library that has it, the command also moves each card still in its first Deck to its Deck by theme, with every User's reviews, and then renames the two. This happens once: a first Deck that has another name is left alone, and so is a card an Admin moved.

For the local database add `--local`:

```bash
npm run cloud:owner -- --local
```

With `--local`, it uses `LERNZEIT_OWNER_EMAIL` and `LERNZEIT_OWNER_PASSWORD` instead of asking when both are set.

## Local development

`npm run dev` and `lz` serve the app and send `/api` to the cloud address in [.env](../.env), `LERNZEIT_CLOUD_URL`. It holds the deployed Worker's address, which is not a secret. So by default local dev signs in to your real cloud data.

To work against a local Worker instead:

1. Start it: `npm run worker:dev`. It applies the migrations to a local D1 (in `.wrangler/`) and serves the API on `http://127.0.0.1:8787`.
2. Create a local Admin: `npm run cloud:owner -- --local`. On the empty local database it also puts the three Starters in the Library.
3. Create `.env.local` (not committed) with `LERNZEIT_CLOUD_URL=http://127.0.0.1:8787`. Vite reads `.env.local` after `.env`, so it wins. A `LERNZEIT_CLOUD_URL` set in the shell wins over both.
4. Start `npm run dev` in another terminal, and restart it whenever you change the address.

The local data is separate from the deployed data, so you can try things safely. Delete `.wrangler/` to start it empty.

## Deploy

Once:

```bash
npx wrangler login
npx wrangler d1 create lernzeit
npx wrangler kv namespace create OAUTH_KV
```

Put the printed `database_id` in [wrangler.jsonc](../wrangler.jsonc) under `d1_databases`, and the KV namespace's `id` under `kv_namespaces` (binding `OAUTH_KV`: it holds the sign-ins of the apps connected to `/mcp`, see [mcp.md](mcp.md)). Then create the tables (this applies every migration in `worker/migrations/`), deploy, and create the first Admin, which also puts the German, French and English Starters in the Library:

```bash
npx wrangler d1 migrations apply lernzeit --remote
npm run build && npx wrangler deploy
npm run cloud:owner
```

`wrangler deploy` prints the address, such as `https://lernzeit.<your-subdomain>.workers.dev`. Put it in `.env` as `LERNZEIT_CLOUD_URL`. `/api/health` answers `{"ok":true}` when the Worker is up.

Each time after:

- Code changed: `npm run build && npx wrangler deploy`.
- A new file in `worker/migrations/`: `npx wrangler d1 migrations apply lernzeit --remote` first, then deploy.

## OpenRouter voices

Optional. The Worker can have OpenRouter read each Learning language ([voice.md](voice.md#openrouter-voices)). It is off until the owner sets all of this; there is no Admin page for it.

1. **Listen to the voices** of `google/gemini-3.8-flash-lite-tts` on [OpenRouter](https://openrouter.ai/google/gemini-3.8-flash-lite-tts) and choose. It has 30, such as Kore, Puck, Zephyr and Charon, and each reads every language.
2. **Write them in [wrangler.jsonc](../wrangler.jsonc)** under `vars`: `OPENROUTER_VOICE_DE`, `OPENROUTER_VOICE_FR` and `OPENROUTER_VOICE_EN`, all `Kore` now. A voice must be one of `OPENROUTER_MODEL`'s. A language left empty is not offered. Set them here rather than in the dashboard: `wrangler deploy` replaces the dashboard's variables with these. Gemini makes no MP3 and guesses the language from the text, so the Worker asks it for WAV and names the language. A WAV over about 39 seconds is too large to keep in D1 and is made again each time. A new OpenRouter account may make 20 Gemini requests a minute; past that the device voice reads.
3. **Make a key** at [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) with a **credit limit** (the spending limit), and give it to the Worker as a secret. It never reaches the apps:

   ```bash
   npx wrangler secret put OPENROUTER_API_KEY
   ```

4. **Apply the migration and deploy:** `0007_speech_usage.sql` adds the daily count.

   ```bash
   npx wrangler d1 migrations apply lernzeit --remote
   npm run build && npx wrangler deploy
   ```

The voices then show in each language's voice choice in Settings, on the web and Android. To turn it off, delete the secret (`npx wrangler secret delete OPENROUTER_API_KEY`) or empty a language's voice and deploy. A new model or voice makes audio again only for text someone plays.

| What | Where |
|---|---|
| The key | The secret `OPENROUTER_API_KEY` |
| The model and voices | `vars` in wrangler.jsonc |
| Library audio, made once for every User | D1 `blobs`, partition `*voices` |
| Each User's characters today (UTC), at most 20,000 | D1 `speech_usage` |

The Worker keeps the audio of any text an app marks as Library material; it does not check the text against the Library. So a signed-in User could have other text kept in `*voices` for everyone. This is accepted: only an Admin adds Users, each User makes at most 20,000 characters of new audio a day, and kept audio is only ever played back for the same text. Nothing empties `*voices`, not even Delete all data, so audio of Library text that is gone stays until you empty it:

```bash
npx wrangler d1 execute lernzeit --remote --command "DELETE FROM blobs WHERE owner = '*voices'"
```

Played again, its text is made again and counts toward that User's day.

## Upgrading an existing deployment

A deployment from before Users has one owner account. Migrations 0004 to 0006 turn it into Users with a shared Library:

| Migration | What it does |
|---|---|
| `0004_users.sql` | Makes the owner the first Admin, with the same id, email and password, and drops the `owner` table. Signed-in browsers, phones and Claude connections stay signed in |
| `0005_shared_library.sql` | Moves the owner's library into the shared Library. Their reviews, Study sessions, Tasks and settings stay as their Progress |
| `0006_personal_progress.sql` | Moves the owner's own state off Library records into their Progress: question answers, doc and story reading state, and each Topic's Goal |

Apply them and deploy the new Worker straight after:

```bash
npx wrangler d1 migrations apply lernzeit --remote
npm run build && npx wrangler deploy
```

Do not leave time between the two. The old Worker stops signing anyone in, and stops syncing, once 0004 has dropped the `owner` table, and the new Worker needs the tables the migrations make. If Workers Builds deploys `main` for you, apply the migrations just before the merge that brings this version to `main`.

Then:

- **Install the new Android build** on every phone. An older build may break after 0006, because Library Topics no longer carry goal minutes (each User's Goal is in their Progress now).
- **Reload open web tabs**, so they run the new web app; an installed PWA updates itself when it next starts.
- **Add the other Users** in **Settings → Users**. They start with no Progress.

Nothing else changes for the owner: they sign in as before, now as an Admin, and see their library, reviews and history as they were.

The Worker answers `/api/*`, and `/mcp` with its OAuth routes (`/authorize`, `/token`, `/register`, `/.well-known/*`). Every other request is served from `dist/` straight away, and client-side routes such as `/flashcards` get `index.html`. Open the address on your phone and choose **Add to Home screen**.

## Claude

The Worker also serves an MCP endpoint at `/mcp`, behind an OAuth sign-in with your Lernzeit email and password, so Claude on your phone, on the web, in Claude Desktop or in Claude Code can read Lernzeit and add to it without a computer running. Claude works as the User who connected it, with their role: an Admin's Claude can change the Library, and a Normal user's reads it and writes only their own Tasks and study time. What it saves goes to the same database and reaches the devices on the next sync. [mcp.md](mcp.md) has the setup.
