# Claude and MCP

Lets Claude (on your phone, claude.ai, Claude Desktop or Claude Code) read Lernzeit (the shared Library of cards, stories, questions, grammar and docs, with your own answers, grammar scores, tasks and study time) and add your tasks and study time, and save, change and delete your [Sentences](sentences.md). For an Admin it also adds cards, decks, stories, practice questions, grammar and docs to the Library, moves cards, and deletes the cards or decks you name.

Claude talks to your own Lernzeit Worker. The Worker serves an [MCP](https://modelcontextprotocol.io) endpoint at `/mcp`, behind a sign-in with your Lernzeit email and password, and saves into the same cloud database the app syncs with ([cloud.md](cloud.md)). Nothing runs on your computer and no browser tab has to stay open.

## Admins and Normal users

Claude works as the User who connected it, with that User's role (see [GLOSSARY.md](../GLOSSARY.md) and [the ADR](adr/0001-shared-library-per-user-progress.md)):

- **Both roles:** every tool that reads works. It reads the Library, which everyone shares, and that User's own Progress: their answers in `list_questions`, their grammar scores, Tasks, study time, Goals and Private topics. Never another User's.
- **Admin:** every tool works. What it adds to or deletes from the Library changes it for everyone, and deleting a card deletes every User's Progress on it.
- **Normal user:** the tools that change the Library (`create_deck`, `create_cards`, `move_cards`, `delete_cards`, `delete_deck`, `create_story`, `create_questions`, `add_grammar`, `create_doc`) answer with an error ending in `[admin_only]` and change nothing. `create_task`, `log_study_time` and the Sentence tools work, since they write the User's own Progress. Claude is told this when it connects, so it offers the material in the chat instead.

The Worker refuses a Normal user's Library write where the write is stored, the same way it refuses one in a device's sync, so it does not depend on Claude obeying. The role is read on every call: a role change counts from Claude's next call, with no need to connect again.

Each User connects their own Claude, signing in with their own Lernzeit email and password (see [The sign-in page](#the-sign-in-page)). A connection only ever sees the Progress of the User who allowed it.

### Private topics

A User's Private topics ([cloud.md](cloud.md#private-topics)) are part of their Progress, so their Claude sees them and nobody else's does:

- `list_topics` lists the Library's Topics first, then the User's own Private topics.
- `log_study_time`, `get_study_time`, `create_task` and `list_tasks` take a Private topic like any other, by name or id. A Library Topic wins when a Private topic has the same name.
- `create_deck` and `create_story` take only a Library Topic, since a Private topic holds no decks or stories.
- Claude cannot make, rename or delete a Topic. A User makes Private topics in **Settings → Topics and daily goals**.

### Sentences

A User's [Sentences](sentences.md) are part of their Progress too ([ADR 0002](adr/0002-sentences-are-progress.md)), so the Sentence tools work for every role and only ever see that User's own:

- `create_sentences` saves up to 10 at once, all in the `language` it names. Claude checks the sentence first, saves the corrected one and says what it changed. Validation is all-or-nothing: a Sentence without 1 to 3 grammar points, without a note on every word (in order, one per occurrence), or with its translation in the wrong script refuses the whole call with `[invalid_input]`, naming the Sentence and the word. Text the User already has in that language is skipped and listed under `skipped` with its id.
- `update_sentence` takes a Sentence (its id or text) and its **full** new content, checked as on create: there are no partial edits. It keeps the id, the Learning language, `createdAt` and how often the User saw it, and returns the Sentence as `read_sentence` does. A `language` other than the Sentence's is refused. If the new text is a different Sentence's in that language, nothing changes and the error `[duplicate_sentence]` names that one's id.
- `delete_sentences` deletes up to 100, each by id or text, and their seen counts with them, and lists the ones it cannot find under `notFound`. There is no count guard, since only the User's own Progress is touched; its description tells Claude to name the Sentences back and ask first.
- A grammar topic link takes a title or id from `list_grammar_topics`, of the Sentence's own language; one that matches no topic refuses the call with `[grammar_topic_not_found]`.
- `list_sentences` searches wider than the app (the text, translation, source and each word's base form, ignoring case and accents), up to 100 at a time. `read_sentence` takes an id or the text, and answers `[sentence_not_found]` for one the User does not have.

### Learning languages

The Library holds German, French and English ([languages.md](languages.md#claude-mcp)), and Claude names the language of what it adds:

- `create_deck`, `create_story`, `create_questions`, `add_grammar` and `create_sentences` take a **required** `language`: `de`, `fr` or `en`. `create_cards` takes none: a card has its Deck's.
- The list tools (`list_decks`, `list_cards`, `list_stories`, `list_questions`, `list_grammar_topics`, `list_sentences`) read the User's current Learning language, or the one in `language`, or `all`. Every answer says the `language` it read and, under `otherLanguages`, how many of the same kind each other language has. Every item names its `language`.
- Claude reads the current Learning language (`kv/learningLanguage` in the User's Progress) and never writes it. Until a new User has picked one, Claude reads German, and what it saves does not stop the first screen from asking.
- Names are looked up and duplicates found inside one language: "Food" can be a German Deck and a French one. A name used in several languages is refused with the id and language of each; an id always works. `move_cards` between languages is refused.
- The fields have neutral names, mapped to the stored ones: a card's `text`, `meaning`, `example` and `exampleMeaning` (stored `german`, `english`, `exampleDe`, `exampleEn`), a question's `meaning` (`english`), a grammar example's and exercise's `text` and `meaning` (`de`, `en`), and a Sentence's `text` (`german`). A call with an old name saves nothing, and its error names the new fields and `language`. Connections made before stay connected.
- `create_cards` takes `nounGender`, `feminine` and the tense `future` too, and needs `partOfSpeech` on every word card. One card that does not fit its language refuses the whole call, naming the card and the fix: "Card 3 (le chien): French nouns use nounGender (m or f), not gender." The rules are core's, in `packages/core/src/wordCards.ts`, the ones the card editors use.
- A card's `meaning` and the `translation` of a story or Sentence are checked for their script: English material has Arabic letters there, German and French none.
- How often a Sentence was seen is written by the apps. Claude reads it and cannot change it; it is only deleted with its Sentence.

## Connect Claude

Open **Settings → Claude** in Lernzeit. It shows the connector address, your Worker's address plus `/mcp` (for example `https://lernzeit.example.workers.dev/mcp`), with a **Copy** button. The Worker reports it (`GET /api/mcp/info`, signed in), so it is right under `npm run dev` on localhost too.

**Claude on your phone, on claude.ai or in Claude Desktop**

1. Open **Settings → Connectors → Add custom connector**.
2. Paste the address and add it.
3. Claude opens the Lernzeit sign-in page. Type your Lernzeit email and password and choose **Allow**.

Add it once on any of them; a connector added on claude.ai shows up in the phone app too.

**Claude Code**

```bash
claude mcp add --transport http lernzeit https://lernzeit.example.workers.dev/mcp
```

Then run `/mcp` inside Claude Code and choose **Authenticate**. Your browser opens the same sign-in page.

### Moving from the local connection

Earlier versions ran a local MCP server, set up by `npm run mcp:setup` or `lz mcp`, that reached Lernzeit through an open browser tab. It is gone, and the entry it left in Claude no longer starts. Remove it, then connect as above:

- **Claude Code:** `claude mcp remove lernzeit` (add `-s user` or `-s project` if it says the server is in another scope), then the `claude mcp add --transport http lernzeit …` command.
- **Claude Desktop:** open `claude_desktop_config.json` (**Settings → Developer → Edit Config**), delete the `lernzeit` entry under `mcpServers`, save, and restart Claude Desktop. Then add the connector in **Settings → Connectors**.

### The sign-in page

`/authorize` is a plain page served by the Worker, with no script on it. It names the app that asks and the host it will send access to, and it allows only when you type the email and password of a Lernzeit User, Admin or Normal user. The connection belongs to that User. The password is checked by the same code, and under the same limit (10 wrong tries per address in 15 minutes), as signing in to the app; a wrong email and a wrong password both show "Wrong email or password". Allowing gives the app a token pair; Claude keeps them, Lernzeit stores only hashes.

Connecting needs the `https` address of Lernzeit. On `npm run worker:dev` the page works on `localhost` too, but not on a LAN address over plain `http`.

## What you can ask

Examples are in the [README](../README.md#what-you-can-ask-claude). Behind them are these tools:

| Tool | Does |
|---|---|
| `list_topics`, `list_decks`, `list_grammar_topics` | Look before adding. `list_topics` includes the User's Private topics |
| `create_deck`, `create_cards` | Add decks in a Learning language and cards, tagged `ai`; a word already in the deck is skipped. Up to 100 cards per call. Admins only, like every tool that adds to, moves or deletes Library material |
| `list_cards`, `move_cards` | Read cards (never their review progress) and move them to another deck of the same Learning language, with every User's Progress on them |
| `delete_cards`, `delete_deck` | Delete the cards or the deck you name. They cannot be undone, so Claude names them back to you first |
| `list_stories`, `read_story` | List stories and read one with its translation and, if asked, its word notes |
| `list_questions` | Read practice questions with your own answer, the suggested one and the answer you typed last in practice |
| `read_grammar_topic` | Read a grammar topic's rule, examples and exercises, with how often you got each right and wrong |
| `create_story`, `create_questions`, `add_grammar` | Add stories with word notes, speaking questions, and grammar topics or exercises |
| `list_docs`, `read_doc`, `create_doc` | Read and save Markdown on the Docs page |
| `list_tasks`, `create_task` | Read the Board and add a task to it |
| `list_sentences`, `read_sentence`, `create_sentences`, `update_sentence`, `delete_sentences` | Read, save, change and delete your own [Sentences](sentences.md), each with a note on every word. Every role |
| `get_study_time`, `log_study_time` | Read your study minutes per day and topic against your Goals (up to a year at once), and log time done away from the timer, toward a Library Topic or one of your Private topics |

Details worth knowing:

- `delete_deck` takes the deck's card count from `list_decks` and refuses when it differs, and it deletes at most **500 cards** with the deck. Claude empties a bigger deck with `delete_cards` first.
- `create_cards` has no image upload. `emoji` and `imageQuery` work.
- Calls Claude sends at the same time do not lose each other's work. A call saves only if nothing else (another call, a device's sync) wrote since it started reading; otherwise it runs again from the start, up to 4 times, and then answers "Lernzeit was busy; try again."
- Grammar exercises the app cannot use are refused with their number and the reason before anything is saved ([grammar.md](grammar.md#writing-a-topic)). Existing cards, stories, questions and exercises are never edited, only added to.
- The connector also offers the `lernzeit://guide` resource, which teaches Claude how to write good material: a common part, then a section each for German, French and English, with the notes each language needs and, for English, the rules for its meanings in simple Modern Standard Arabic. It also offers the prompts `make_cards`, `write_story`, `make_questions`, `make_grammar`, `plan_tasks`, `save_sentence` and `help`. Pick them from the **+** menu in Claude. The four that make material take an optional `language` (the one open in Lernzeit by default), write it into the request ("Make 10 French flashcards") and attach the common part with that language's section. `save_sentence` takes none: Claude tells the language from the sentence.
- The tools have their own usage notes in the guide ([worker/src/mcp/guide.ts](../worker/src/mcp/guide.ts)); a test checks it mentions every tool.

## When changes reach your devices

Claude writes to the cloud database. The app syncs on a timer (about once a minute while it is visible) and when you open it, so what Claude saved appears on its own. **Settings → Account → Sync now** brings it in at once. If a device is offline, it catches up later.

Dates and times Claude saves (study sessions, due dates) use the time zone of the User's signed-in device that started most recently (it syncs as its own record in their Progress, `kv/timeZone`), since the Worker has no time zone of its own. With none synced yet, they are in UTC.

## Disconnecting

- **One app:** **Settings → Claude → Connected apps → Disconnect**. Each User sees and disconnects only the apps they connected themselves. Its tokens stop working within about a minute (the grants live in Cloudflare KV, which takes up to a minute to reach every location), and it asks for your email and password again if you connect it again. What it saved stays.
- **Every app of one User:** a new password for that User: changed in Settings, reset by an Admin, or set with `npm run cloud:owner`, which also makes them an Admin ([cloud.md](cloud.md#change-an-admins-password-from-the-command-line)). Every app that User connected before the change is refused on its next call and disconnected; other Users' apps keep working. Removing a User disconnects all of theirs.

The list comes from `GET /api/mcp/grants` (name and date, never a token), and **Disconnect** is `DELETE /api/mcp/grants/:id`. Both need you to be signed in to the app, and both act on your own apps only.

## Which sites may receive access: `OAUTH_REDIRECT_HOSTS`

After you allow an app, the Worker sends you back to the address the app registered. It only does that for hosts on a list: the setting `OAUTH_REDIRECT_HOSTS` in [wrangler.jsonc](../wrangler.jsonc), separated by commas. The default is `claude.ai,claude.com,localhost,127.0.0.1,[::1]`: Claude on the web, desktop and phone, and Claude Code and other local apps on a port of your own computer.

A listed host is matched exactly and over `https`; the three loopback hosts also take plain `http` on any port. Registering a client with any other redirect is refused, and so is the authorize page for a client stored before a host was removed.

To use another MCP app, such as one hosted at `app.example.com`, add the host and deploy again:

```jsonc
"OAUTH_REDIRECT_HOSTS": "claude.ai,claude.com,localhost,127.0.0.1,[::1],app.example.com"
```

## Limits

- Everything saved by Claude goes to the cloud; a browser that is signed out or has never synced does not get it until it signs in.
- The authorize page and client registration are rate limited per address, so a stranger cannot fill your storage, and all addresses together get 200 of these sign-in steps a day. That keeps them far below the free plan's 1,000 KV writes a day, which connected apps also need to refresh their tokens. Past it, the page says "Too many sign-in attempts today. Try again tomorrow."; apps already connected keep working.
- An app you stop using expires: a registration nobody uses for 30 days is removed, and so is a connection whose tokens are not refreshed for 30 days. An app in use stays connected: every refresh (about once an hour while Claude works with Lernzeit) gives it 30 more days.
