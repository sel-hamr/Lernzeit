<div align="center">

<img src="public/favicon.svg" width="64" height="64" alt="Lernzeit logo" />

# Lernzeit

An app for learning German, French and English on the web and Android, for you or a small group. The Library lives in your own Cloudflare account, and Claude can read it and add to it.

![React](https://img.shields.io/badge/React-19-22302A?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-22302A?style=flat-square&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-22302A?style=flat-square&logo=vite&logoColor=white)
![Expo](https://img.shields.io/badge/Expo_SDK-58-22302A?style=flat-square&logo=expo&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers_+_D1-22302A?style=flat-square&logo=cloudflare&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-remote_server-22302A?style=flat-square)

<img src="docs/screenshots/showcase.webp" alt="Lernzeit dashboard on a laptop next to the timer, goals and flashcard screens" width="100%" />

</div>

Lernzeit is a study app for learning German, French and English, alone or in a small group (up to about 50 people). You study one [Learning language](docs/languages.md) at a time and switch in Settings (on Android, with tabs); English is explained in Arabic, German and French in English. It has flashcards with spaced repetition, a focus timer with daily goals, short stories to read with your own words, a grammar course, speaking questions, training for genders, story recall, speaking and similar sounds, a Markdown docs reader, a task board and a study history. It runs as a web app you can install as a PWA and as an Android app. Both keep an offline copy and sync through a Cloudflare Worker that you deploy to your own account. The same Worker runs a remote MCP server, so Claude on the web, on your phone or in Claude Code can make cards, stories and grammar lessons straight into the Library.

Everyone with an account is a **User**, and every User is an **Admin** or a **Normal user** ([GLOSSARY.md](GLOSSARY.md)):

- The **Library** (Topics, decks, cards, stories, questions, grammar topics and docs) is one copy that every User studies from. Only Admins change it, and Admins add the other Users.
- **Progress** (card ratings, answers, exercise scores, Study sessions, Goals, Tasks, reading state, settings and Private topics) belongs to one User. Only they see and change it, and Admins cannot see it either.
- A **Normal user** reads the Library and practises it. The only thing they make is a Private topic of their own.

The apps open once you sign in; after that they also work offline. [docs/adr/0001-shared-library-per-user-progress.md](docs/adr/0001-shared-library-per-user-progress.md) explains the split.

## What's inside

- `src/`: the web app (Vite, React 19, Dexie), installable as a PWA
- `mobile/`: the Android app (Expo SDK 58, React Native, SQLite), in the Lime design
- `worker/`: the cloud, one Cloudflare Worker with D1 and KV that serves sign-in, sync, images and the MCP server
- `packages/core/`: the logic all three share, from FSRS scheduling to sync rules and the actions behind the MCP tools

## Contents

- [The Lernzeit method](#the-lernzeit-method)
- [Learning with Claude](#learning-with-claude)
- [The three parts](#the-three-parts)
- [Features by platform](#features-by-platform)
- [How sync works](#how-sync-works)
- [Claude and MCP](#claude-and-mcp)
- [MCP authentication](#mcp-authentication)
- [Getting started for development](#getting-started-for-development)
- [Deploying](#deploying)
- [Building the Android app](#building-the-android-app)
- [Repo layout](#repo-layout)
- [Privacy and security](#privacy-and-security)
- [The web app in detail](#the-web-app-in-detail)
- [Starter content](#starter-content)
- [Tech stack](#tech-stack)
- [More docs](#more-docs)

## The Lernzeit method

You learn from your own words, and the AI builds everything around them.

| You give | Lernzeit and Claude give you back |
|---|---|
| A picture of words: a textbook page, a menu, a sign | Flashcards for every word, with article, plural, verb forms, an example sentence and audio |
| A word list, or just a topic like *at the doctor* | A full deck on that topic, at your level |
| Your whole word base and your level (Lernzeit sends them for you) | Stories written with the words you know, the grammar you know, and only a few new words |
| Any grammar rule, in plain words: *"Explain the Dativ"* | A lesson with the rule, tables, examples and exercises, each answer explained |

Why it works:

- You read real German, French or English from day one. A story you understand almost word for word is easy to read, and reading it is how words stay. Lernzeit shows how much of a story you know, and reading gets easy from about 95%.
- Every new word arrives in context. Each story brings in only a few new words (3 at A1, 5 at A2, 8 at B1), so you meet them in sentences you already understand. Tap one and it becomes a card.
- Grammar comes when you ask for it. Ask about the rule you just met, and practise it on your own nouns and verbs.
- Every card comes back by spaced repetition until you know it, and your study time counts toward a daily goal.

## Learning with Claude

Claude connects to your Lernzeit cloud through the MCP server on your Worker. It reads the decks and saves what it makes into the Library, and every User's devices pick it up on their next sync. Saving to the Library needs an Admin: a Normal user's Claude reads the Library and their own Progress, and writes new material in the chat instead.

```mermaid
flowchart LR
  IN["A photo, a topic<br/>or a word list"] --> C(("Claude"))
  C --> CARDS["Cards in your decks"]
  CARDS --> PRACTISE["Practise with<br/>spaced repetition"]
  PRACTISE --> KNOWN["Words you know"]
  KNOWN -->|Write with AI| C
  C --> STORY["Stories from<br/>your words"]
  STORY -->|tap a new word| CARDS
  C --> GRAMMAR["Grammar rules<br/>and exercises"]
```

1. **Words in, from anything.** Paste a photo of a textbook page into Claude, give it a list, or name a topic. Claude makes real cards with what each language needs ([docs/languages.md](docs/languages.md#cards)): in German the article and gender colour, the plural, the verb forms and all six forms of each tense, and in every language an example sentence with its meaning and an emoji. A word that is already in the deck is skipped.
2. **Practise until it sticks.** Lernzeit asks every card in the directions you pick (picture, meaning, word or a gap sentence), by typing or by ear, and brings each one back by how well you knew it.
3. **Read with the words you know.** In **Stories → Write with AI** you tick your decks and pick a level and a theme. Lernzeit writes a prompt with every word you know or are learning, and Claude writes the story and saves it with a note on each word you may need help with. In the reader, your words light up by how well you know them, and a new word becomes a card in one tap.
4. **Ask for any grammar rule.** Say *"Explain the Dativ and give me 12 exercises"*. Claude adds a grammar topic with the rule, tables, examples you can listen to, and exercises of four kinds, each with a one-line *why*.
5. **Speak about your life.** Claude adds speaking questions like the ones in an exam, with a suggested answer. You write your own answer once, then answer from memory and compare.

Everything also works without AI. You can type your own cards, stories, questions and grammar, and the German starter in the cloud Library gives you 1,163 cards, 115 stories, 50 questions and 31 grammar topics on day one. The French and English Starters are smaller ([Starter content](#starter-content)).

### What you can ask Claude

| You say | Claude does |
|---|---|
| *(a photo of a textbook page)* "Make cards for the new words in a deck *Kapitel 3*" | Reads the photo, makes the deck and the cards |
| "Make 15 A1 cards about the kitchen" | Nouns with gender and plural, verbs with their forms, a few phrases |
| *(the prompt from Stories → Write with AI)* | Writes a story from your known words and saves it with word notes |
| "Explain *weil* and *dass* and give me exercises" | A new grammar topic, or more exercises in the one you have |
| "Give me 10 speaking questions about work" | A question set to practise in Questions |
| "Which of my nouns have no plural? Move all food words to a *Food* deck" | Reads your cards and moves them, with their progress kept |
| "Quiz me on the story I read yesterday" | Reads the story and asks you questions about it |
| "Check my answers in the *Arbeit* set" | Reads your own answers and corrects the mistakes |
| "What do I keep getting wrong in *Dativ*?" | Reads your exercise scores, explains the hard part and adds new exercises |
| "How much did I study this week?" | Reads your study time per day and topic against your goals |
| "Plan my next month for the A2 exam" | Small tasks on the Board, with due dates |
| "Save this explanation as a doc" | A page on Docs to read later |
| "I studied 40 minutes with my teacher today" | Logs the time toward today's goal |

The rows that add to, move or delete Library material need an Admin. A Normal user's Claude does the reading rows, adds tasks and logs study time.

## The three parts

```mermaid
flowchart LR
  subgraph Devices
    WEB["Web app / PWA<br/>React + Vite<br/>Dexie (IndexedDB)"]
    PHONE["Android app<br/>Expo + React Native<br/>SQLite"]
  end
  subgraph Cloud["Your Cloudflare account"]
    W["Worker (Hono)<br/>/api/auth · /api/sync · /api/images<br/>/mcp + OAuth"]
    D1[("D1<br/>records, images,<br/>users, tokens")]
    KV[("KV<br/>OAuth clients,<br/>grants, tokens")]
  end
  CLAUDE["Claude<br/>claude.ai · mobile · Code"]
  WEB -- "session cookie" --> W
  PHONE -- "Bearer device token" --> W
  CLAUDE -- "Bearer OAuth token" --> W
  W --> D1
  W --> KV
```

| Part | Stack | Offline store | Talks to the cloud with |
|---|---|---|---|
| Web app | Vite, React 19, Tailwind CSS 4, vite-plugin-pwa | Dexie over IndexedDB | An HttpOnly session cookie |
| Android app | Expo SDK 58, React Native 0.88, Expo Router | expo-sqlite | A device token kept in the Android Keystore (expo-secure-store), sent as `Authorization: Bearer` |
| Cloud | One Cloudflare Worker (Hono), D1, KV | D1 holds the Library and each User's Progress | It is the cloud |

The Worker also serves the built web app from `dist/`, so one deploy updates the site, the API and the MCP server. Images are stored in D1, so there is no R2 bucket to set up. `packages/core` holds the code that has to behave the same everywhere: the record types, FSRS scheduling, practice queues, answer checking, the card rules of each Learning language, story word matching, the sync rules, the first-sign-in merge and the actions the MCP tools run.

The Android app uses the Lime design: a light grey canvas, a lime accent (`#D4F24A`) with dark text on primary buttons, and a lime launcher icon. [docs/superpowers/specs/2026-11-26-android-redesign-lime.md](docs/superpowers/specs/2026-11-26-android-redesign-lime.md) has the tokens.

## Features by platform

| Feature | Web / PWA | Android |
|---|---|---|
| Today: the day plan, goals per topic, sessions, word of the day, tasks due | Yes | Yes |
| Focus timer: countdown, Pomodoro, free | Yes | Yes (the end rings as a notification, also with the app closed) |
| Flashcards: decks, editor, quick add, search | Yes | Yes (Cards tab) |
| Practice sessions and practice history | Yes | Yes |
| Stories: reader, word notes, Write with AI prompt | Yes | Yes |
| Grammar: course, exercises, review | Yes | Yes |
| Sentences: your own, saved by Claude, with a note on every word | Yes | Yes |
| Questions: speaking practice | Yes | Yes |
| Train: Genders, Story recall, Speak and Sounds | Yes | No |
| Docs: Markdown in folders | Yes | Yes |
| CSV import, backup and restore (import and restore for Admins) | Yes | Yes |
| Reset my Progress | Yes | Yes |
| Settings: goals, Private topics, decks, features, theme, reminders | Yes | Yes |
| Settings → Users: add Users, change roles, reset passwords (Admins) | Yes | No |
| History: week calendar, heatmap, streaks, stats | Yes | No |
| Board: Backlog, To do, Doing, Done | Yes | No |
| Settings → Claude: connector address, connected apps | Yes | No |
| A voice per language | A browser voice, or OpenRouter | A phone voice, or OpenRouter |

On the phone, the bottom bar holds Today, Cards, Stories and Timer. Grammar, Sentences, Questions and Docs open from the menu, and Practice and Settings open as their own screens. Anything you turn off in **Settings → Features** leaves the bars on both platforms, and nothing saved in it is deleted.

## How sync works

Every device reads and writes its own copy of the Library and of its User's Progress, so the app works the same with or without a connection. Each change is also written to an outbox, and sync sends the outbox up and pulls what other devices changed.

- **Offline first.** With no connection you can review, add cards, write and run the timer. The changes wait in the outbox and go up once the device is online again.
- **The newest change wins, per record.** Two devices that edit the same card keep the later edit. A card edited on the laptop and a task added on the phone both survive, because they are different records. If the same card is reviewed on two offline devices, the later review's schedule wins and both review logs are kept.
- **Deletes are kept as tombstones.** A deleted record stays in D1 marked as deleted, so devices that were offline still learn about the delete. A `records` row is never removed (`worker/src/sync.ts`).
- **Users, no sign-up.** You create the first Admin with `npm run cloud:owner`, and Admins add the other Users on the web. Each device signs in as one User.
- **One Library, Progress per User.** A device pulls the shared Library and its own User's Progress, never another User's. The cloud takes Library changes only from Admins: a Normal user's Library change (say one made offline before their role changed) stays on the device as **can't be uploaded** (`worker/src/sync.ts`).
- **Per-device settings stay local.** The voice, speaking speed, theme and reminders belong to each device. The User's other settings (features, timer lengths, goals) sync to their own devices.
- **When it runs.** On start, when the app or tab comes back to the foreground, when the network comes back, 2 seconds after a local change, and every 60 seconds while the app is open (`mobile/src/sync/triggers.ts`, `src/sync/engine.ts`).

The first sign-in on a device that already has data merges it into the cloud. For an Admin it never deletes anything on that device; a Normal user's device sends up only its Progress and ends up with the cloud's Library. Duplicates (the same deck or card added on two devices) are folded into one, and practice progress keeps the more-practised side. [docs/cloud.md](docs/cloud.md#the-first-sign-in) has the rules.

**Signing out** syncs first and then clears that device's copy of the Library and Progress. If some changes could not be uploaded, the app asks **Sign out anyway?**, because they would be lost. On the phone, a sign-out that comes from the cloud (the device was removed in Settings, or the password changed) keeps the local data and outbox until you sign in again or remove them.

**Restore backup** and **Delete all data** replace or empty the Library for every User, so only Admins have them. Every User has **Reset my Progress**, which deletes only their own Progress ([docs/cloud.md](docs/cloud.md#restore-and-reset)). Both resets keep the User's current Learning language, and a restore first says which languages the backup would delete. D1 Time Travel can put the cloud back to an earlier minute; [docs/cloud.md](docs/cloud.md#undo-a-bad-restore-or-reset-with-time-travel) shows the commands.

## Claude and MCP

The Worker serves a remote [MCP](https://modelcontextprotocol.io) server at `/mcp`, over streamable HTTP. Claude talks to it directly, so nothing runs on your computer and no app has to stay open. What Claude saves goes into D1 and reaches the devices on their next sync; **Settings → Account → Sync now** brings it in at once.

### Tools

From `worker/src/mcp/tools.ts`. The Admin column is what only an Admin's Claude can do; a Normal user's call answers `[admin_only]` and changes nothing.

| Group | Tools | What they do | Admin only |
|---|---|---|---|
| Decks and cards | `list_decks`, `list_cards`, `create_deck`, `create_cards`, `move_cards`, `delete_cards`, `delete_deck` | Read decks and cards, add cards (tagged `ai`, a word already in the deck is skipped), move cards with everyone's Progress on them, delete the cards or the deck you name | The writes |
| Stories | `list_stories`, `read_story`, `create_story` | Read stories, add a story in a Learning language with its translation and notes on the words that need one | `create_story` |
| Docs | `list_docs`, `read_doc`, `create_doc` | Read and save Markdown on the Docs page | `create_doc` |
| Grammar | `list_grammar_topics`, `read_grammar_topic`, `add_grammar` | Read the grammar topics with the User's own scores, add a topic or more exercises | `add_grammar` |
| Questions | `list_questions`, `create_questions` | Read the questions with the User's own answers, add speaking questions with a suggested answer | `create_questions` |
| Study time | `list_topics`, `get_study_time`, `log_study_time` | The Library's Topics and the User's Private topics, study time against their Goals, log study done away from the timer | No |
| Tasks | `list_tasks`, `create_task` | Read the Board, add a task to it | No |

The server also offers a `lernzeit://guide` resource that teaches Claude how to write good cards and stories in German, French and English, and seven prompts: `make_cards`, `write_story`, `make_questions`, `make_grammar`, `plan_tasks`, `save_sentence` and `help`. The ones that make material take an optional `language`, the one open in Lernzeit by default.

What Claude cannot do: it reads only the Library and the connected User's own Progress, never another User's. It cannot see review history, and it cannot edit existing cards, stories, questions or docs. It does not know which words you know until you paste the **Write with AI** prompt, so you see what it gets. `delete_cards` and `delete_deck` cannot be undone, and the server instructions tell Claude to name the cards or deck and its card count back to you first.

### Connect Claude

The connector address is your Worker's address plus `/mcp`. For this deployment that is:

```text
https://lernzeit.selhamr9.workers.dev/mcp
```

The web app shows it under **Settings → Claude** with a Copy button.

**claude.ai, Claude Desktop and Claude on your phone.** Open **Settings → Connectors**, add a custom connector, and paste the address. Claude opens the Lernzeit sign-in page; type your Lernzeit email and password and choose **Allow**. Claude then works as you, with your role: a Normal user's Claude reads the Library and their own Progress and adds tasks and study time, and only an Admin's Claude changes the Library ([docs/mcp.md](docs/mcp.md#admins-and-normal-users)). A connector added on claude.ai also shows up in the phone app.

**Claude Code.**

```bash
claude mcp add --transport http lernzeit https://lernzeit.selhamr9.workers.dev/mcp
```

Then run `/mcp` inside Claude Code and choose **Authenticate**. Your browser opens the same password page.

Earlier versions ran a local MCP server (`npm run mcp:setup` or `lz mcp`). It is gone; [docs/mcp.md](docs/mcp.md#moving-from-the-local-connection) shows how to remove its old entry.

**Disconnecting.** **Settings → Claude → Connected apps → Disconnect** revokes one of your apps. A new password for a User (changed in Settings, reset by an Admin, or set with `npm run cloud:owner`) disconnects all of that User's apps, and removing a User disconnects theirs.

## MCP authentication

`/mcp` sits behind OAuth 2.1, provided by [`@cloudflare/workers-oauth-provider`](https://github.com/cloudflare/workers-oauth-provider). The library serves discovery, client registration and the token endpoint, and checks the Bearer token on every `/mcp` request. Lernzeit adds the authorize page, the redirect allowlist, the rate limits and the revocation check. The setup is in `worker/src/index.ts` and `worker/src/oauth.ts`.

### The flow

```mermaid
sequenceDiagram
  autonumber
  participant C as Claude (MCP client)
  participant B as User's browser
  participant W as Lernzeit Worker
  participant KV as KV (OAUTH_KV)
  participant D1 as D1

  C->>W: POST /mcp (no token)
  W-->>C: 401, WWW-Authenticate with resource_metadata
  C->>W: GET /.well-known/oauth-protected-resource/mcp
  C->>W: GET /.well-known/oauth-authorization-server
  W-->>C: authorize, token and register endpoints
  C->>W: POST /register (client name, redirect_uris)
  W->>D1: per-address limit and daily budget
  W->>W: every redirect URI on the allowlist?
  W->>KV: store the client
  W-->>C: client_id
  C->>B: open /authorize?client_id=…&redirect_uri=…&code_challenge=…
  B->>W: GET /authorize
  W->>D1: per-address limit and daily budget
  W->>KV: store the request under a one-time handle
  W-->>B: sign-in page (names the app and the host it returns to)
  B->>W: POST /authorize (handle, email, password, Allow)
  W->>D1: check the User's email and password (shared sign-in limit)
  W->>KV: store the grant
  W-->>B: 302 to the redirect URI with ?code=…
  B->>C: code
  C->>W: POST /token (code, code_verifier)
  W-->>C: access token + refresh token
  C->>W: POST /mcp with Authorization: Bearer (access token)
  W->>D1: User's password unchanged since the grant? Their role?
  W-->>C: tool results
  C->>W: POST /token (refresh_token) when the access token expires
```

### Endpoints

| Endpoint | Served by | Job |
|---|---|---|
| `GET /.well-known/oauth-authorization-server` | The OAuth library | Discovery: where to register, authorize and get tokens |
| `GET /.well-known/oauth-protected-resource/mcp` | The OAuth library | Says that `/mcp` is protected and which server issues its tokens |
| `POST /register` | The OAuth library, after Lernzeit's limits | Dynamic client registration |
| `GET /authorize`, `POST /authorize` | Lernzeit (`worker/src/oauth.ts`) | The sign-in page, for any User |
| `POST /token` | The OAuth library | Swaps a code for an access and refresh token, and refreshes them |
| `/mcp` | Lernzeit (`worker/src/mcp/handler.ts`), behind the library's token check | The MCP server |
| `GET /api/mcp/grants`, `DELETE /api/mcp/grants/:id` | Lernzeit (`worker/src/grants.ts`), app sign-in required | The connected apps in Settings, and Disconnect |

### The sign-in page

`/authorize` asks for the email and password of any User, Admin or Normal user, and the grant it makes is theirs: its OAuth user id and its props carry their id, so **Settings → Claude** lists and disconnects each User's own apps only. Each `/mcp` call reads the User's role, and the tools refuse a Normal user's Library writes ([docs/mcp.md](docs/mcp.md#admins-and-normal-users)). It shows the name of the app that asks and the host it will send access back to. The page has no script: its Content Security Policy is `default-src 'none'`, it cannot be framed, and its form may post only to the Worker and to the client's origin. The parsed request stays on the server in KV under a one-time handle bound to the browser by a SameSite cookie, so the form cannot be forged from another site or replayed. A handle works once, whether the password was right or not; a wrong password gets a fresh page with a new handle.

The password is checked by the same code and under the same limit as the app's sign-in (`checkPassword` in `worker/src/auth.ts`). Passwords are hashed with PBKDF2-SHA256 at 100,000 iterations (`worker/src/password.ts`), and an unknown email costs the same hashing time as a wrong password.

### Redirect allowlist

After **Allow**, the Worker sends the browser back to the redirect URI the client registered, but only to hosts listed in `OAUTH_REDIRECT_HOSTS` in [wrangler.jsonc](wrangler.jsonc):

```jsonc
"OAUTH_REDIRECT_HOSTS": "claude.ai,claude.com,localhost,127.0.0.1,[::1]"
```

claude.ai and claude.com cover Claude on the web, desktop and phone. A listed host must match exactly and use `https`. The loopback hosts (`localhost`, `127.0.0.1`, `[::1]`) also accept plain `http` on any port, for Claude Code and other local tools. A redirect URI with a user name or password in it is refused. The check runs at registration and again on the authorize page, so a client stored before a host was removed is refused too (`worker/src/redirects.ts`). To allow another MCP client, add its host and deploy.

### Tokens and their lifetime

`/token` issues an access token and a refresh token. Claude keeps them; the KV store holds only hashes. The lifetimes come from `worker/src/index.ts`:

| Setting | Value | Effect |
|---|---|---|
| `refreshTokenTTL`, `refreshTokenIdleTTL` | 30 days | A grant lasts 30 days, and each refresh moves its end to 30 days after that refresh. Claude stays connected while it is used and is cut off after 30 idle days |
| `clientRegistrationTTL` | 30 days | A registration nobody uses for 30 days expires; token requests renew one in use |
| Access token lifetime | The library's default | Not set in Lernzeit's code |

Every grant carries the time its User's password was set (`passwordSetAt`, from `users.password_set_at`). A new password for that User (changed in Settings, reset by an Admin, or `npm run cloud:owner` for the first Admin) changes it, so on the next `/mcp` call each older grant of that User fails the check, is revoked together with its refresh token, and gets a 401 that says *"The Lernzeit password changed. Connect again."* (`mcpApi` in `worker/src/oauth.ts`). Disconnecting one app in Settings revokes its grant; KV can take up to a minute to reach every location.

### Rate limits

| Limit | Value | Where |
|---|---|---|
| Failed password tries, shared by app sign-in and `/authorize` | 10 per address in 15 minutes (an IPv6 address counts as its /64 network), and 20 per address and email in an hour | `worker/src/auth.ts` |
| Client registrations | 10 per address an hour | `REGISTER_LIMIT` in `worker/src/rateLimit.ts` |
| Openings and submissions of `/authorize` | 30 per address in 15 minutes | `AUTHORIZE_LIMIT` in `worker/src/rateLimit.ts` |
| KV-writing sign-in steps from all addresses together | 200 a day | `SIGN_IN_BUDGET` in `worker/src/rateLimit.ts` |

The limits are counted in D1, in the same transaction as the request is recorded, so parallel requests cannot all slip under them, and they are checked before anything is written to KV. The daily budget exists because Cloudflare's free plan allows 1,000 KV writes a day for everything, token refreshes included; without it, one address within its own limits could spend them all. Past the budget, new sign-ins get *"Too many sign-in attempts today. Try again tomorrow."* and apps already connected keep working.

### Concurrent writes

Each tool call opens its own store, which reads the database's one change counter first. When the call commits, its writes are stored only if the counter has not moved, meaning nothing else (another tool call or a device's push) wrote in the meantime. Otherwise nothing is stored and the call runs again from the start after a short random wait, up to 4 runs in all (`MAX_TOOL_ATTEMPTS` in `worker/src/mcp/tools.ts`, the guard in `worker/src/store.ts`). After that, Claude gets *"Lernzeit was busy; try again."* Tool writes go through the same path as a device's push, so the newest-change-wins rule applies to them too.

### How the app's own sign-in differs

The web and phone apps do not use OAuth. They post the User's email and password to `POST /api/auth/login`, which answers with the User's role too:

| | Web app | Android app |
|---|---|---|
| Sends | Email and password | Email, password and a device name |
| Gets | An HttpOnly, Secure, SameSite=Lax cookie (`lz_session`, 400 days) | A token in the response body, kept in the Android Keystore |
| Sends it back as | The cookie | `Authorization: Bearer <token>` to `/api/sync/*` and `/api/images/*` |

A token is 32 random bytes and D1 stores only its SHA-256 hash, so a leaked database signs nobody in (`worker/src/auth.ts`). The token works until you sign out, remove the device under **Settings → Account**, or get a new password: changing your own signs your other devices out, and an Admin's reset or `npm run cloud:owner` signs out all of them. Removing a User signs out all of theirs. The role is read on every request, so a role an Admin changed counts from that User's next sync. Sign-in and the authorize page share the 10-failures-per-15-minutes limit.

## Getting started for development

### Prerequisites

- Node 24 (the `lz` command and `npm run cloud:owner` run TypeScript directly and need at least 22.18)
- npm, which installs all workspaces (`packages/core`, `worker`, `mobile`) from the root
- For local APK builds only: JDK 17 and the Android SDK ([docs/android.md](docs/android.md))
- For the phone in development: the Expo Go app on an Android phone or emulator

```bash
git clone https://github.com/sel-hamr/Lernzeit.git
cd Lernzeit
npm install
```

### Run the web app

```bash
npm run dev
```

Open http://localhost:5173 and sign in as a User. Vite sends `/api` to the Worker named by `LERNZEIT_CLOUD_URL` in [.env](.env), which points at the deployed Worker. So by default local development uses your real cloud data.

### Run the Worker locally

```bash
npm run worker:dev
npm run cloud:owner -- --local
```

`worker:dev` applies the migrations to a local D1 in `.wrangler/` and serves the Worker on http://127.0.0.1:8787. The second command creates a local Admin, and on the empty local database it puts the three Starters in the Library. To point the web app at it, create `.env.local` (not committed) with `LERNZEIT_CLOUD_URL=http://127.0.0.1:8787` and restart `npm run dev`. Delete `.wrangler/` to start the local data empty. [docs/cloud.md](docs/cloud.md#local-development) has the details.

### Run the phone app with Expo Go

```bash
cd mobile
npx expo start
```

Scan the QR code with Expo Go. The app signs in to `https://lernzeit.selhamr9.workers.dev` unless `LERNZEIT_API_URL` is set when Expo starts (`mobile/app.config.ts`). In PowerShell:

```powershell
$env:LERNZEIT_API_URL = "https://your-worker.example.workers.dev"
cd mobile
npx expo start
```

### Environment variables

| Variable | Read by | Default | Job |
|---|---|---|---|
| `LERNZEIT_CLOUD_URL` | Vite (`.env`, overridden by `.env.local` or the shell) | `http://127.0.0.1:8787` when unset | Where the web dev server and `lz` send `/api` |
| `LERNZEIT_API_URL` | `mobile/app.config.ts`, at `expo start` or build time | `https://lernzeit.selhamr9.workers.dev` | Which cloud the phone app signs in to |
| `LERNZEIT_OWNER_EMAIL`, `LERNZEIT_OWNER_PASSWORD` | `npm run cloud:owner -- --local` | Unset (it asks) | A test Admin for the local Worker only |

### The full check

```bash
npm run typecheck && npm test && npm run lint && npm run build
```

Windows PowerShell 5.1 has no `&&`: run the four commands one after another, or use PowerShell 7. `npm test` runs the web app's and the shared code's tests (Vitest), the Worker's tests on the real Workers runtime with a local D1, and the phone app's tests (Jest).

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the web dev server |
| `npm run build` | Type-checks and builds the web app to `dist/`, service worker included |
| `npm run preview` | Serves the production build on http://localhost:4173 |
| `npm start` | Builds if the code changed, then serves and opens the production build (the same as `lz`) |
| `npm run worker:dev` | Runs the Worker locally on http://127.0.0.1:8787 with a local database |
| `npm run cloud:owner` | Makes an email an Admin with a new password (`-- --local` for the local database) |
| `npm run cloud:starter -- fr` | Adds the French (or `en`, `de`) Starter's new records to the Library (`--local` for the local database) |
| `npm test` | Runs every workspace's tests |
| `npm run lint` | Runs ESLint |
| `npm run typecheck` | Runs the TypeScript compiler on every workspace |
| `npm run build:apk -w @lernzeit/mobile` | Builds the signed release APK on this computer |

To start Lernzeit from any folder, run `npm link` once in the project folder. Then `lz` builds when the code changed, serves the production build on http://localhost:5173 and opens it; `lz --build` forces a build, and `lz <script>` runs any npm script, such as `lz test`. `lz` uses the dev server's port on purpose, because the browser keeps data per address, so only one of the two can run at a time. `npm unlink -g lernzeit` removes it.

## Deploying

The Worker in [wrangler.jsonc](wrangler.jsonc) serves the web app from `dist/` and answers `/api/*`, `/mcp` and the OAuth routes (`/authorize`, `/token`, `/register`, `/.well-known/*`). Its bindings are `DB` (the D1 database `lernzeit`), `OAUTH_KV` (KV for OAuth clients, grants and tokens) and `ASSETS` (the static files). The free plan is enough.

Cloudflare Workers Builds deploys `main` automatically. To deploy by hand, run `npm run build` and then `npx wrangler deploy`.

When `worker/migrations/` has a new file, apply it before the code that needs it goes live:

```bash
npx wrangler d1 migrations apply lernzeit --remote
```

Upgrading a deployment from before Users (one owner account): apply migrations 0004 to 0006 and deploy the new Worker straight after, because the old Worker can no longer sign anyone in once 0004 has dropped the `owner` table. Then install the new Android build. The owner becomes the first Admin, with the same email and password, and keeps their library as the shared Library and their reviews and history as their Progress. [docs/cloud.md](docs/cloud.md#upgrading-an-existing-deployment) has the details.

### First-time setup

```bash
npx wrangler login
npx wrangler d1 create lernzeit
npx wrangler kv namespace create OAUTH_KV
```

Put the printed `database_id` under `d1_databases` and the KV `id` under `kv_namespaces` in [wrangler.jsonc](wrangler.jsonc). Then apply the migrations, deploy, and create the first Admin:

```bash
npx wrangler d1 migrations apply lernzeit --remote
npm run build && npx wrangler deploy
npm run cloud:owner
```

`npm run cloud:owner` asks for an email and a password of at least 10 characters, typed twice and hidden, and makes that email an Admin. It hashes the password on your computer and writes only the hash to D1 through wrangler (`scripts/cloud-owner.ts`). On a fresh database it also puts the German, French and English Starters into the empty Library. Run it again with the same email to change that Admin's password; that keeps all data, signs that User's devices out and disconnects their MCP clients. Other Users are added on the web, in **Settings → Users**. Put the address `wrangler deploy` prints in `.env` as `LERNZEIT_CLOUD_URL`. `/api/health` answers `{"ok":true}` when the Worker is up.

A static-only host (Netlify, Vercel, GitHub Pages) is not enough, because the app needs the Worker's `/api`. To install the web app on a phone, open the address and choose **Add to Home screen**.

## Building the Android app

The app is in `mobile/`. `mobile/android` is generated by `expo prebuild` and not committed. [docs/android.md](docs/android.md) has every step.

### On EAS (recommended)

```powershell
cd mobile
npx eas-cli build -p android --profile preview
```

Expo's cloud builds the APK, and it appears on expo.dev with an install link and a QR code. No Java or Android SDK is needed on your computer. Sign in once with `npx eas-cli login`. Both profiles in [mobile/eas.json](mobile/eas.json), `preview` and `production`, build an APK and use `credentialsSource: local`, so EAS signs with the same keystore as a local build, read through `mobile/credentials.json`.

### On your computer

```powershell
npm run build:apk -w @lernzeit/mobile
```

The script loads the signing variables, runs `expo prebuild --platform android --clean` and `gradlew assembleRelease`, and copies the APK to `mobile/dist/lernzeit-<version>.apk`. Without signing variables it stops; it never falls back to the debug key.

On Windows the native build can fail with `ninja: error: mkdir(...)` once a path passes 260 characters. Build from a short drive letter instead:

```powershell
subst L: C:\path\to\Lernzeit
cd L:\mobile
npm run build:apk
subst L: /D
```

If a build already failed, delete the `android/.cxx` folders of `react-native-worklets` and `react-native-reanimated` under `mobile/node_modules` first.

### Signing

The release keystore lives outside the repo, in `%USERPROFILE%\.lernzeit-android\`, next to a `keystore.env` that holds its path, alias and passwords. Back both files up in a password manager or on an encrypted drive. Android installs an update only if it is signed with the same key, so a lost key means uninstalling the app and losing its local data (the cloud copy stays).

The Android `versionCode` is derived from `version` in `mobile/package.json`, so raise the version before each release you install over an older one. Install with `adb install -r mobile/dist/lernzeit-<version>.apk`, or copy the APK to the phone and open it.

## Repo layout

```text
.
├── src/                The web app
│   ├── app/            Shell, routing, feature plugins, the tour, timer and reminder engines
│   ├── components/     Shared UI
│   ├── data/           Database actions and React hooks
│   ├── db/             Dexie schema
│   ├── features/       One folder per page: today, timer, flashcards, grammar, stories,
│   │                   sentences, questions, genders, recall, speak, sounds, docs,
│   │                   history, board, settings, login, welcome
│   ├── languages/      The German pack (A1, A2, B1)
│   ├── lib/            Pure logic: speech, image resizing
│   └── sync/           Outbox, sync engine, account, first-sign-in merge
├── packages/core/      Shared by all three: types, FSRS, practice, grammar, stories,
│                       sync rules, the merge, and the MCP tool actions
├── worker/             The Cloudflare Worker (an npm workspace)
│   ├── src/            Sign-in, sync, images, OAuth, rate limits, redirect allowlist
│   ├── src/mcp/        The MCP server: tools, prompts, the guide
│   ├── src/pages/      The authorize page
│   └── migrations/     D1 migrations
├── mobile/             The Android app (Expo, an npm workspace)
│   ├── app/            Expo Router screens: tabs, practice, card, story, grammar, docs, settings
│   ├── src/            Screens' parts, the SQLite store, sync, account, theme
│   ├── plugins/        Release signing for prebuild
│   └── scripts/        build-apk
├── docs/               How each part works, the audits, plus design specs in docs/superpowers/specs
├── public/             Icons and the German, French and English Starters that cloud:owner puts in the Library
├── scripts/            cloud-owner, cloud-starter, make-starter and starter-review
├── bin/                The lz command
└── wrangler.jsonc      The Worker's bindings, routes and redirect allowlist
```

Tests sit next to the code they test, as `*.test.ts`.

## Privacy and security

- There is no sign-up page. `npm run cloud:owner` makes the first Admin and Admins add every other User, and the Library and everyone's Progress live in the D1 database of your own Cloudflare account.
- Each User sees only the Library and their own Progress. Admins cannot see other Users' Progress, and removing a User deletes theirs.
- The cloud, not the app, decides who may write what: it refuses a Normal user's Library change from sync, from Claude and from image uploads, and refuses user management, Restore backup and Delete all data to anyone but an Admin.
- Nothing is sent to an AI unless you paste it or ask Claude to read it. Claude reaches Lernzeit only through `/mcp`, and only after a User types their password on the authorize page; it then works as that User, with their role.
- D1 stores hashes, never plain passwords or tokens: PBKDF2 for the password, SHA-256 for device tokens. The OAuth library keeps only token hashes in KV.
- No secrets are in the repo. `mobile/credentials.json`, keystores (`*.jks`, `*.keystore`, `*.p12`) and `.env.local` are gitignored, and the signing key lives outside the repo. The Worker address in `.env` is public and not a secret.
- The phone keeps its device token in the Android Keystore, never in the SQLite file or in logs.

## The web app in detail

| Page | What it does |
|---|---|
| Today | The day plan (review your words, read a story, practise grammar, answer questions), progress per topic with time left, today's sessions, flashcard practice time, word of the day, tasks due today |
| Focus timer | Countdown, Pomodoro and free mode. Keeps running through a refresh, a closed tab or a sleeping phone |
| Flashcards | Your decks, the daily review, extra practice in the directions and length you pick, practice history, word, sentence and cloze cards, typing and listening modes |
| Grammar | A course in each Learning language: topics with the rule, examples and explained exercises of four kinds, a path with progress, and spaced review. German's starter has 31 topics from A1 to B1 and 421 exercises |
| Stories | Short stories read with your decks, with one to start with: words light up by how well you know them, and any word shows what it means |
| Sentences | Your own sentences, saved by Claude with a note on every word |
| Questions | Speaking questions, 5 a round: answer, compare with your own answer or the example, and say whether it was right |
| Genders, Story recall, Speak, Sounds | The **Train** group: nouns by their ending, the missing words of a story you read, one answer said three times, and two similar sounds ([docs/training.md](docs/training.md)) |
| Docs | Markdown in nested folders, read like a README. Pinned and recent docs, tags, read status, search |
| History | Week calendar, 16-week heatmap, streaks, hours per topic and flashcard stats |
| Board | Backlog, To do, Doing and Done, with drag and drop on desktop and touch |
| Settings | Goals per weekday, Private topics, decks, voice, the Claude connection, features, themes, reminders, the tour, backup and restore, Reset my Progress, account, password and sign out, and for Admins the Users |

Press <kbd>/</kbd> anywhere to search cards, tasks and docs.

<details>
<summary><b>Focus timer</b></summary>
<br />

- Three modes: countdown (defaults to the time left today), Pomodoro (focus and break lengths are in Settings) and free.
- The timer is stored as timestamps, so it survives a refresh, a closed tab or a sleeping phone. It syncs, so a timer started on the web shows on the phone, and only the device that started it rings.
- Plays a bell at the end and asks *"What did you learn?"*
- A session that runs past midnight is split between the two days.

</details>

<details>
<summary><b>Flashcards</b></summary>
<br />

- **Settings → Learning language** switches between German, French and English. On Android, tabs on Today, Flashcards, Grammar, Stories, Sentences and Questions do. Each deck belongs to one of them, and everything on the page follows the switch. Goals, study time, tasks and docs are the same in all three. [docs/languages.md](docs/languages.md) has the rules.
- Word, sentence and cloze cards (`Der Hund {{spielt}} im Garten.`), coloured by gender: <b>der</b> blue, <b>die</b> red, <b>das</b> green. French masculine and feminine nouns take der's and die's colours, and English has none.
- Deck tabs fit on one line; the rest sit behind a **more** button that opens a deck search (case, accents and ß don't matter). The cards are in deck order.
- **Review today's words** asks what FSRS has due today and up to 10 new words a day over all decks, in rounds of at most 30 cards. It is the first step of the day plan on Today, and also takes one open deck. A new word brings in one direction a day, so it is one question on its first day and not three; the next directions come on later days, at most 20 a day.
- **A word you meet for the first time** says **New word** and has three answers: **New to me** (saved as Again), **I knew it** (saved as Good) and **Too easy** (saved as Easy). After that they are **Again**, **Good** and **Easy**. Each says when the card comes back.
- **A word that keeps slipping** (forgotten 8 times) says so and shows its example sentence.
- **Extra practice** asks more, due or not, from the open deck or every deck, in the directions you tick (a picture, English → German, German → English or a gap; the labels name the two languages of the card, such as Arabic → English) and as 20, 50 or all questions. Your rating says when a card comes back in the round: **Again** 3 cards later, **Good** 15, and **Easy** not again. The round ends once every card is rated **Easy**. Ratings are kept with FSRS ([ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs)): the first rating of a known card on a day sets how well it is known, and a better one later that day moves it out by 2 days at most. **Again** always counts.
- **After a round** you see the words rated Again, and the next step of the day plan.
- **Practice history** saves every session after each rating, so one you leave half-way counts too: start and end, time on the cards (at most two minutes a card), reviews and how many were right, and the time per deck.
- **Pick cards** lets you tick cards across decks and practise only those.
- After a card, the next one is always a different word. A word repeats only when it is the last one left.
- Typing mode accepts small slips (`ue` for `ü`, a missing umlaut, lowercase, a missing article), then shows the exact spelling with the wrong letters marked. French and English have rules of their own, such as *oe* for *œ* and British or American spelling ([docs/languages.md](docs/languages.md#checking-answers)). Listening mode plays the word and you type what you hear, at 0.6×, 0.8×, 1× or 1.2×.
- German, French and English are each read by a voice of the browser or phone, chosen per language in Settings. A language the device has no voice for is never read with another one's: the speaker button says "No French voice on this device". Once the owner sets an OpenRouter key and voices in the Worker, a User can pick OpenRouter for a language instead: Library audio is made once and kept in the cloud for everyone, each User may have 20,000 characters of new audio a day, and the device voice reads whenever OpenRouter cannot. [docs/voice.md](docs/voice.md) explains it, and [docs/cloud.md](docs/cloud.md#openrouter-voices) how to set it up.
- Images can be uploaded, pasted with <kbd>Ctrl</kbd>+<kbd>V</kbd> or dropped, and are resized to 600 px wide WebP. A card can use an emoji instead.
- The **+** button quick-adds a word and its meaning in the current Learning language, tagged `incomplete`.

</details>

<details>
<summary><b>Grammar</b></summary>
<br />

- German's starter has 31 topics from A1 to B1 in seven sections, each with the rule and its tables, examples you can listen to, and 9 to 16 exercises: 421 in all. French's has 21 topics and English's 22, also from A1 to B1.
- Four kinds of exercise: fill the gap, find the mistake, put the words in order, and write the sentence.
- Every answer is explained, and **Ask Claude why** opens a Claude chat with the exercise, your answer and the rule.
- Topics are ordered by level with a ring that fills as you learn them. A topic is mastered at 80% of its exercises.
- A round shows how many questions are done and never grows. It repeats up to 4 exercises from older topics. A wrong answer comes back once in the same round, and in the review from 10 minutes later; right answers come back after 1, 3, 7, 16, 35 and 75 days.
- Topics that fit your cards also drill your own words: your nouns' genders and plurals, and your verbs in Präsens, Präteritum and Perfekt from each card's conjugation. French and English cards have drills of their own ([docs/languages.md](docs/languages.md#drills-on-your-own-cards)).
- `ue` for `ü` and lowercase are accepted, but a missing umlaut is wrong. French and English answers follow their own rules. [docs/grammar.md](docs/grammar.md) has the details.

</details>

<details>
<summary><b>Stories</b></summary>
<br />

- Words from your decks are highlighted by how well you know them: yellow for new, green for learning, a thin underline once known. Nouns take their gender colour.
- Words are found in their forms too: plurals, verb endings, past tenses, adjective endings, *im* for *in*, *ihn* for *er*. French and English stories are read by their own forms ([docs/stories.md](docs/stories.md#french-and-english)).
- **Start here** is the one story to read now; the others come easiest first, by level.
- Tap a word to see what it means in this story, and its card. A word with neither shows what its sentence means and a dictionary link. An Admin can add it to a deck in one step, with the story's sentence as its example.
- A bar shows how much of the story you know. Reading is easy from about 95% known.
- **Write with AI** builds a prompt from the decks you tick, at your level and theme, with 89 theme ideas in 16 groups for each Learning language. [docs/stories.md](docs/stories.md) explains how words are matched.

</details>

<details>
<summary><b>Questions, Docs, History and Board</b></summary>
<br />

- **Questions** have the question, its meaning, your own answer and a suggested answer, grouped in sets. You type your answer from memory; the words that differ are marked, and you say whether it was right. Every answer you type is kept, so you can see it improve. [docs/questions.md](docs/questions.md)
- **Docs** read like a GitHub README: tables, task lists, highlighted code with a Copy button, images and a table of contents. A doc reopens where you stopped. [docs/docs.md](docs/docs.md)
- **History** has a week calendar (zoom with <kbd>Ctrl</kbd> + wheel), a day view, a 16-week heatmap, streaks, hours per topic and flashcard stats. A changed goal applies from that day on, so past days keep their goal.
- **Board** has four columns with drag and drop on desktop and touch, and filters by topic, priority or **Today**.

</details>

<details>
<summary><b>Keyboard shortcuts</b></summary>
<br />

| Key | Where | Action |
|---|---|---|
| <kbd>/</kbd> | Anywhere | Search cards, tasks and docs |
| <kbd>Space</kbd> | Focus timer | Start or pause |
| <kbd>Space</kbd> | Review | Show the answer, then press again for the main answer (Good, or New to me on a new word) |
| <kbd>1</kbd> to <kbd>3</kbd> | Review | Rate Again, Good or Easy; on a new word they are New to me, I knew it and Too easy |
| <kbd>Z</kbd> | Review | Undo the last rating |
| <kbd>Esc</kbd> | Review | Back to the library |
| <kbd>1</kbd> to <kbd>4</kbd> | Grammar practice | Pick a choice; der, die, das are always 1, 2, 3 |
| <kbd>Enter</kbd> | Grammar and Questions practice | Check the answer, then go to the next question |
| <kbd>Backspace</kbd> | Grammar practice | Take back the last word when putting words in order |
| <kbd>1</kbd> to <kbd>3</kbd> | Questions practice | Say whether your answer was right |
| <kbd>1</kbd> to <kbd>3</kbd> | Genders and Sounds | Pick an answer |
| <kbd>Shift</kbd> + <kbd>Enter</kbd> | Questions practice | New line in your answer |
| <kbd>Ctrl</kbd> + wheel | History week | Zoom the calendar |

</details>

Reminders and end-of-timer notifications in the web app use the browser's Notification API. They fire only while the app is open or running in the background as an installed PWA.

## Starter content

You can study the ready-made Starters, let Claude build your decks, or both.

The starter is in the cloud Library from the start: `npm run cloud:owner` puts it there when it sets up the first Admin of a fresh database, so every User finds it after signing in. It holds 1,163 words and phrases in 69 decks, 115 short stories, 50 speaking questions and 31 grammar topics, all with no history ([public/starter/german.json](public/starter/german.json)). The apps themselves offer and add no starter.

French has 885 cards in 49 decks and English 877 in 48, by theme (family, food, travel, verbs, colours and so on), each with 13 stories and 28 questions, and 21 and 22 grammar topics, from A1 to B1 ([public/starter/french.json](public/starter/french.json), [public/starter/english.json](public/starter/english.json)). A new database gets them with the German one. An older one gets what is new with `npm run cloud:starter -- fr`, `-- en` and `-- de`, which add only what was never in the Library, and once sort the two decks of the first version into the new ones ([docs/cloud.md](docs/cloud.md#add-a-starters-new-records)). Before they go in, the owner reads their review tables in [docs/starters/](docs/starters/). No native speaker has read the Starters yet; [the Starter audit](docs/starters/audit-2026-12-26.md) lists what to check, and the corrections an Admin makes by hand in a Library that exists.

To bring your own cards (as an Admin), ask Claude, import a CSV into the current Learning language (`text, meaning`, or the languages' names such as `german, english`, `french, english` or `english, arabic`, plus optional `kind`, `gender`, `plural`, `feminine`, `example`, `example_meaning`, `tags`, `deck`, `emoji`, `verb_forms`, `present`, `past`, `perfect` and `future`; the **CSV template** button gives the current language's file), import a card pack (JSON with `"format": "lernzeit-cards"`, each deck naming its `language`, German when it names none), or type them in the editor. Both file kinds import in **Settings → Decks → Import**. The rules are in [docs/languages.md](docs/languages.md#backups-and-csv-import).

To refresh the starter from a newer backup, run the command below (it takes only what is German), then update the counts above and in [scripts/make-starter.test.ts](scripts/make-starter.test.ts), which checks them:

```bash
node scripts/make-starter.ts path/to/lernzeit-backup.json
```

## Tech stack

| Area | Tools |
|---|---|
| Web UI | React 19, TypeScript 6, React Router, Tailwind CSS 4, lucide-react, Geist |
| Web build | Vite 8, vite-plugin-pwa |
| Web data | Dexie (IndexedDB), dexie-react-hooks, Papa Parse |
| Phone | Expo SDK 58, React Native 0.88, Expo Router, expo-sqlite, expo-secure-store, expo-notifications, expo-speech, Reanimated, lucide-react-native |
| Cloud | Cloudflare Workers, Hono, D1, KV |
| AI connection | `@modelcontextprotocol/server`, zod, `@cloudflare/workers-oauth-provider` |
| Learning | ts-fsrs |
| Docs | react-markdown, remark-gfm, rehype-highlight |
| Interaction | dnd-kit, Recharts, driver.js |
| Quality | Vitest, `@cloudflare/vitest-plugin`, Jest with jest-expo, ESLint, fake-indexeddb |

## More docs

- [SPEC.md](SPEC.md): the full product spec
- [docs/cloud.md](docs/cloud.md): cloud sync, the first-sign-in merge, Time Travel, local development and deploy
- [docs/mcp.md](docs/mcp.md): connecting Claude, the tools, disconnecting, the redirect allowlist
- [docs/android.md](docs/android.md): building, signing and installing the Android app
- [docs/grammar.md](docs/grammar.md), [docs/stories.md](docs/stories.md), [docs/questions.md](docs/questions.md), [docs/docs.md](docs/docs.md), [docs/languages.md](docs/languages.md), [docs/voice.md](docs/voice.md): how each part of the app works
- [docs/sentences.md](docs/sentences.md) and [docs/training.md](docs/training.md): Sentences, and the four features under Train with the research behind them
- [docs/journal.md](docs/journal.md) and [docs/speaking.md](docs/speaking.md): planned features
- [docs/audit-2026-12-26.md](docs/audit-2026-12-26.md), [docs/audit-2026-12-24.md](docs/audit-2026-12-24.md) and [the Starter audit](docs/starters/audit-2026-12-26.md): what was found, what was fixed and what is open
- [docs/superpowers/specs/2026-11-21-mobile-app-and-cloud-design.md](docs/superpowers/specs/2026-11-21-mobile-app-and-cloud-design.md): the design of the phone app and the cloud
- [design/](design/): the original design mockups
