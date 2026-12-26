# Learning languages

> Status: the web and Android switch between the three languages ([issue 83](https://github.com/sel-hamr/Lernzeit/issues/83)). That covers how material knows its language, the switch and the pages that follow it, the first sign-in, backups, and apps that are not updated. Cards hold what each language needs, with the Kind picker in the editor and the rules in `packages/core/src/wordCards.ts`, typed answers are checked by their language's rules in `packages/core/src/answer.ts`, stories and Sentences are read by their language's words and forms, word notes follow their language, and grammar drills ask about French and English cards ([issue 84](https://github.com/sel-hamr/Lernzeit/issues/84)). Arabic meanings show from the right in Noto Naskh Arabic, with the helpers in `packages/core/src/meaning.ts` ([issue 85](https://github.com/sel-hamr/Lernzeit/issues/85), stage 1). Each language is read by a device voice of its own, chosen per language in `packages/core/src/voices.ts`, and Thorsten is gone (issue 85, stage 2). A User can pick an OpenRouter voice once the owner sets the key and voices ([cloud.md](cloud.md#openrouter-voices)), with the rules in `packages/core/src/openRouterVoices.ts` and the Worker's side in `worker/src/voices.ts` (issue 85, stage 3). Claude's tools name the language of what they add and read the current one, with neutral field names and the card rules of core ([mcp.md](mcp.md#learning-languages), [issue 86](https://github.com/sel-hamr/Lernzeit/issues/86), stage 1), and the guide, tool descriptions and prompts are written for each language (stage 2). The story prompt is one template filled in per language, each language has 16 theme ideas of its own beside 73 shared ones, the grammar page's "Ask Claude" and Sentences' "Add with Claude" name the current language, English is explained in simple Modern Standard Arabic, and the story form remembers its choices per language (stage 3). A CSV file imports into the current Learning language, with its rows checked by the card rules, and each Deck of a card pack carries its language, in `packages/core/src/csv.ts` and `packages/core/src/cardPack.ts` (stage 4). The French and English Starters are finished files, `public/starter/french.json` and `public/starter/english.json`, held to `create_cards`' rules by `scripts/starters.test.ts`, with review tables for the owner in [starters/](starters/) ([issue 87](https://github.com/sel-hamr/Lernzeit/issues/87), stages 1 and 2). `npm run cloud:starter -- fr` (or `en`, `de`) adds the new records of a Starter to a Library that has others, and `cloud:owner` puts all three in a new one ([cloud.md](cloud.md#add-a-starters-new-records), stage 3). The pages that described German only now name French and English (stage 4). What is left is the owner's release, in [the order below](#apps-that-are-not-updated-and-shipping): merging the branch, testing the new APK against a local Worker, deploying the Worker and the web app, installing the APK on every phone, then running `cloud:starter` for French and English.

Learn German, French and English in one Lernzeit, with one login and one shared Library. You see one **Learning language** at a time and switch between them in Settings (on Android, with tabs). Switching changes the material you see and keeps your **Progress** in every language.

| Learning language | Code | Meaning language | Voice |
|---|---|---|---|
| German | `de` | English | `de-DE` |
| French | `fr` | English | `fr-FR` |
| English | `en` | Modern Standard Arabic | `en-US` |

Each Learning language has one fixed **Meaning language**, the same for every User. The app's own words (buttons, menus, headings) stay in English. The terms are defined in [GLOSSARY.md](../GLOSSARY.md).

Every decision here was made in a ticket of [Wayfinder: Several Learning languages](https://github.com/sel-hamr/Lernzeit/issues/65), linked at the start of each section with the options that were dropped. Everything holds on the web and Android unless a line says otherwise.

## How material knows its language

*From [How material knows its Learning language](https://github.com/sel-hamr/Lernzeit/issues/66). See also [ADR 0003](adr/0003-learning-language-on-the-material.md).*

- **Every Deck, story, Question, grammar topic, Sentence and practice run stores its own Learning language.** A card takes its Deck's. The rest of Progress takes its language from its card, Question or grammar topic.
- **No language means German.** Nothing saved before this is rewritten.
- **It is fixed once created.** A new item gets the User's current Learning language, or the one Claude names. A mistake is deleted and made again. Cards move only between Decks of the same language, so Progress never crosses languages.
- **Topics have no language**, Private topics included. All of them show in every language, and one Topic can hold Decks and stories of any.
- **Names are unique inside one language**, not across them: "Food" can be a Deck in German and in French.
- **Field names stay.** `german` holds the Learning language and `english` the Meaning language, so an English card has its Arabic in `english`. The same goes for `exampleDe`, `exampleEn` and the directions such as `enToDe`. Labels on screen are always correct.
- **The current Learning language** is kept per User and syncs, in a record of its own (as `timeZone` is). One User cannot have German on the laptop and French on the phone at the same time.

### What follows the switch

| Follows it | Stays the same |
|---|---|
| Flashcards, stories, Questions, grammar, Sentences, Practice days, [Train](training.md) | Tasks, Docs, all Topics |
| Card stats, the word of the day, the streak on the web's Today, Android's "Your decks" | Goals, study time, History's and Android's streaks, reminders, the timer |

## The switch

*From [How the switch looks and what it does](https://github.com/sel-hamr/Lernzeit/issues/68). Prototype: branch [prototype/learning-language-switch](https://github.com/sel-hamr/Lernzeit/tree/prototype/learning-language-switch), variant B.*

```
Flashcards
[ German ]  French   English
```

**Where you switch on the web**

In **Settings → Learning language**, and nowhere else. Flashcards, Grammar, Stories, Sentences, Questions and Today's plan name the language under or in their title, and that name leads to the setting. Settings lists the first decks of the language, and all of them in a drawer (as it does every long list there: topics, features, Users, signed-in browsers and connected apps). There are no tabs on the pages.

**Where the tabs are on Android**

- **Flashcards, Grammar, Stories, Sentences and Questions:** under the page's title, which stays "Flashcards".
- **Today:** in the head of the day plan ("Your German today"), which follows the switch. So does the word of the day.
- **History:** on the Flashcards box, the only part there that follows it.
- **Nowhere else:** not in the sidebar, header, bottom bar or menu, nor on Focus timer, Board, Docs, an open story or grammar topic, or a Practice round.

All the tabs set the same current Learning language, so switching on one page switches every page.

**What a switch does**

- You stay on the same page, now with the other language's material. An open Deck closes, and Flashcards shows all Decks of the new language.
- A running timer goes on with its Topic, with no message.
- You leave a Practice round before switching. Leaving works as today: every rating is saved, only the place in the round is lost, and nothing asks "Are you sure?".
- A switch made on another device never interrupts. An open round runs to its end in its own language, and an open item or an editor with unsaved text stays. The new language shows once the User goes back to a page with tabs. On Android an open sheet counts too, so the page behind it switches when the sheet closes.

**A language with no material:** all three tabs always show, for every User, and an empty language can be selected. Its pages say, for example, "No English stories yet", with the usual button for those who may add one. They never show another language's material.

## The first sign-in

*From [What a new User sees first and which language they start in](https://github.com/sel-hamr/Lernzeit/issues/80).*

The app does not open without signing in, on the web or Android. A new User is asked one thing, once:

```
┌──────────────────────────────────────────────┐
│  What do you want to learn?                  │
│                                              │
│  German    Explained in English              │
│            1163 cards, 115 stories           │
│  French    Explained in English              │
│            885 cards, 13 stories             │
│  English   Explained in Arabic               │
│            877 cards, 13 stories             │
│                                              │
│  You can switch any time.                    │
└──────────────────────────────────────────────┘
```

- Nothing is preselected. One tap picks a language and opens the app.
- There is no Skip and no close. Leaving the app without picking asks again next time.
- The counts are what the Library holds now. An empty language can still be picked.
- It does not ask for a Goal: a Goal belongs to a Topic, and a Topic has no language.
- **Who sees it:** a User with no current Learning language saved and no Progress from studying (ratings, answers, study time), checked after the first sync. The choice syncs, so another device does not ask again. Nothing in the Library counts, nor do Sentences and Tasks, so Claude can add material before the pick. Study time that Claude logs for the User does count.
- **When the cloud cannot say** (offline, an error, an app that needs an update, or a first merge that was put off), the app opens in German and the next start asks. It never takes away an app that is already open. A User who has picked or studied on the device never waits for the sync.
- The app then opens on Today. On the web a short tour of 5 stops starts by itself, once; the full one is in Settings. Android's walkthrough shows once per phone, as today. Where the tour names German, it names the chosen language.

**Users who exist today** stay in German and are not asked. One who has never studied anything sees the screen once.

**A device with data from before its first sign-in:** the account's current Learning language wins. If the account has none, the device's is used, and data with no language is German. Decks, stories, Questions and grammar topics fold only inside one language, and cards follow their Deck. Topics fold by name and Sentences never fold, as today.

**Resets:** Reset my Progress and Delete all data keep the current Learning language, and the screen does not come back. For a User who never picked one, the reset saves German.

**The sign-in page** says "Sign in to carry on learning." Its German photos and proverbs stay.

**Removed:** the welcome (web and Android), Settings → Starter content, **Add a level**, and the starter buttons on Stories, Questions and Grammar. They showed only to someone who is not signed in, so nobody could reach them.

## Cards

*From [What a card holds in each Learning language](https://github.com/sel-hamr/Lernzeit/issues/67).*

What a word card holds depends on its Learning language and its **Kind**. Meaning, word, examples, picture and tags show for every Kind.

| Kind | German | French | English |
|---|---|---|---|
| Noun | der/die/das, Plural | le/la, Plural (irregular only) | Plural (irregular only) |
| Verb | Verb forms, Present, Past, Perfect | Verb forms, Présent, Passé composé, Imparfait, Futur simple | Verb forms |
| Adjective | – | Feminine | – |
| Other | – | – | – |

Nothing is worked out by rules: what the card says is the answer.

**Nouns**

- **French:** the article is written with the word (`le chien`, `l'école`), and the gender is stored next to it. `le` and `la` fill the gender in; for `l'` and `les` it is picked. It may stay empty (`l'élève`).
- **English:** the bare word (`dog`), with no article, gender or countability.
- **Colours:** French masculine uses `der`'s colour and feminine `die`'s, also for `l'école`. English has none.
- **Plural:** French and English cards hold only irregular ones: `les chevaux` with its article, `children` without. Empty means regular.
- **Plural-only nouns** (`les vacances`, `scissors`) are written as the word itself. Showing the plural of a noun without a gender (`die Leute`) applies only to German.

**Verbs**

- **French:** six forms per tense, for je, tu, il/elle/on, nous, vous, ils/elles. A slash gives both agreements: `suis allé/suis allée`. Verb forms is one line: `aller – va – est allé`. Conditionnel and subjonctif stay in grammar topics.
- **English:** Verb forms only, for regular verbs too: `go – went – gone`. No conjugation table, and no `to`.

**Adjectives:** French has an optional Feminine (`beau`, `belle`), filled when it differs from the masculine.

**Stored fields**

| Field | Holds |
|---|---|
| `gender` | der/die/das, German only. Older apps write it before the word |
| `nounGender` (new, optional) | `m` or `f`, French only |
| `feminine` (new, optional) | The French feminine |
| `partOfSpeech` | The Kind |
| `conjugation` | French: présent in `present`, imparfait in `past`, passé composé in `perfect`, futur simple in `future` (new) |

**The card editor**

- A Noun / Verb / Adjective / Other picker, in all three languages, shows only that Kind's fields. A new card has none chosen, and it is not required.
- Typing `der/die/das` in German or `le/la/les/l'` in French sets Noun. Existing cards get their Kind from what they hold; an adverb shows as Other and keeps its stored value.
- A field with text in it stays visible after the Kind changes.
- In English, `the`, `a` or `an` is dropped from a Noun and `to` from a Verb. With no Kind, or Other, nothing is dropped.

**The back of the card** is as today, plus the French feminine, and `(m)` or `(f)` only where the article hides the gender (`l'`, `les`). Conjugation tables stay in the card's details and the drills.

### Labels

*From [Whether English keeps its name in labels](https://github.com/sel-hamr/Lernzeit/issues/82).*

A label names the two languages of the card it belongs to:

| Learning language | Labels |
|---|---|
| German | English → German, German → English |
| French | English → French, French → English |
| English | Arabic → English, English → Arabic |

The same rule holds wherever a label names the meaning's language, such as the button that shows a Question's meaning.

## Word notes

*From [What a word note holds in French and English](https://github.com/sel-hamr/Lernzeit/issues/77).*

A word note, in a story or a Sentence, follows its card:

| | German (unchanged) | French | English |
|---|---|---|---|
| Noun `baseForm` | `Apfel` | `la pomme`, `l'école` | `apple` |
| Gender | `gender`: der/die/das | `nounGender`: `m`/`f`, optional | – |

`nounGender` is the only new field. Tense, person and agreement are explained in free text, and a Sentence note's `forms` holds the forms worth knowing.

**What counts as one word** (a Sentence needs a note on each)

- **French:** an elided piece is its own word, with its apostrophe: `l'` + `école`, `j'` + `aime`. `aujourd'hui` and `quelqu'un` are one word.
- **English:** a contraction or possessive is one word: `don't`, `it's`, `John's`.
- Hyphenated words stay one word everywhere (`est-ce`, `a-t-il`). German does not change.
- The straight and the curly apostrophe are the same when matching a note to its word and when looking for duplicate Sentences. The text is kept as written.

**One note on several words** (`alsoTap`)

- **English:** phrasal verbs, split or not: `look … up`, with `look up` as the base form.
- **French:** negation (`ne … pas`) and `est-ce que`.
- Not for compound tenses (`ai` and `mangé` get a note each) or reflexive verbs (`me` and `lève` get a note each, and the base form of `lève` is `se lever`).

**What is shown**

- A French noun always shows its base form, because it holds the article. English shows one only when the word differs from it ("verb · go" on `went`). The gender is also written out in English, never by colour alone.
- Colours in a story come from the word's card, not its note. The article beside a French noun is not coloured. The French legend names **le** and **la**; the English one has no such line.
- **Add to a deck** fills the word from `baseForm`, the meaning from `translation`, the gender from `gender` or `nounGender`, and the Kind from `partOfSpeech`. Plural, feminine and conjugation stay empty.

**What is refused**

| Learning language | Refused |
|---|---|
| German | A `gender` that is not der/die/das; any `nounGender` |
| French | Any `gender`; a `nounGender` that is not `m`/`f`, has no article in `baseForm`, or contradicts it |
| English | Any `gender` or `nounGender` |

For Sentences nothing in the call is saved, and the error names the Sentence and the note. For a story only that note is skipped and listed with its reason. The message says how to fix it: "French nouns use nounGender (m or f), not gender. Write the article in baseForm: la pomme."

## Checking answers

*From [How typed answers, reading and drills work in French and English](https://github.com/sel-hamr/Lernzeit/issues/75).*

An answer is **right**, a **Slip** (counts as right, with a note) or **wrong**. German does not change.

| | Flashcards | Grammar exercises and drills |
|---|---|---|
| Missing French accent (`ecole`, `ou` for `où`) | Slip | wrong |
| `oe` for `œ` (`soeur`) | Slip | Slip |
| `dont` for `don't` | Slip | wrong |
| `do not` for `don't`, `it is` for `it's`, and the other way round | right | right |
| `colour` / `color`, `organise` / `organize` | right | right |
| `the`, `a`, `an` before an English noun, `to` before a verb | right, no note | an article too many or missing is wrong |

- `ae/oe/ue` typed for an umlaut counts only in German, so `blu` is not a Slip for `blue`.
- **French article:** missing (`chien`) is a Slip; another one (`la chien`, `la école`, `un chien`) is wrong.
- **British and American** spelling comes from a short list in the code. It covers spelling only: `flat` is wrong when the card says `apartment`.
- **Arabic meanings** test the English, not Arabic spelling. Right with no note: `ال` added or missing, vowel marks missing, `ا` for `أ إ آ`, `ه` for `ة`, `ى` for `ي`. `يذهب` for `ذهب` stays wrong.
- `،` and `؛` separate meanings, like `,` `;` `/`.
- A hint in brackets may be left out: `you` is right for "you (informal)".

### Tap-a-word and "how much of this story you know"

- A text is matched only with cards of its own Learning language, by that language's forms:
  - **French:** what the card holds, regular verb endings, `-s` / `-x` / `-aux`, and a list of irregular verbs.
  - **English:** the verb forms on the card, `-s`, `-ed`, `-ing`, `-er`, `-est`, and a list of irregular verbs.
- **Joined words** open the card of their main word: `j'` → `je`, `du` → `de`, `don't` → `do`, `John's` → `John`.
- **Two-word verbs:** `se lever` is found in `lève`, and does not mark every `se`. `get up` is found in `got up`, but not in `get` alone. When split (`look it up`), only a story's note joins it.
- A capital letter chooses between cards only in German. In French and English, `work` as a noun and as a verb shows both cards.

### Drills on your own cards

| Drill | German | French | English |
|---|---|---|---|
| Gender | der/die/das | `le · masculine`, `la · feminine` | – |
| Plural | as today | irregular only (`les` optional) | irregular only |
| Feminine (new) | – | `beau` → `belle` | – |
| Verbs | 3 tenses | 4 tenses, pronoun optional | past and participle: `go` → `went`, `gone` (new) |

- A French noun without `nounGender` is not asked its gender. In the gender drill the word is shown without its article (`école`).
- `suis allé` and `suis allée` are both right.
- The topic editor offers only the drills of the topic's language.
- The web's letter buttons are `é è ê ë à â ç î ï ô ù û œ` for French, and none for English.

## Arabic meanings

*From [How Arabic meanings show inside the English interface](https://github.com/sel-hamr/Lernzeit/issues/81). Prototype: branch [prototype/arabic-meanings](https://github.com/sel-hamr/Lernzeit/tree/prototype/arabic-meanings), variant A.*

Arabic runs right to left and starts at the right edge, under its English. The interface around it stays left to right.

- **Cards:** in a list the meaning is at the right end of its row. On the back of a card the word and its meaning are centred, and the example's translation is aligned right.
- **Stories:** each translation is under its paragraph, aligned right, on a laptop too.
- **Word notes and Sentences:** translation, meaning, tip, rule, why, form and position are aligned right. The tip's icon moves to its right.
- **Grammar:** paragraphs, lists and their bullets run from the right. In a table the first column is the rightmost. Examples and exercises have the English on the left and the Arabic under it on the right.
- **English inside Arabic text** reads as one piece from left to right, also when a word in it is bold: "I am **not** tired", never "tired not I am".
- **What stays left to right:** a table of English forms, the English word and text, `partOfSpeech`, `forms`, buttons, menus and labels.
- **Typing a meaning:** the field runs right to left. After a mistake the wrong letters are marked by the checking rules above, and the whole right answer is shown under them.
- **Font:** Noto Naskh Arabic, bundled on the web and Android. English letters and digits inside Arabic stay in Geist. Arabic is about 16% larger than the English beside it, with a line height of about 1.75 and no letter spacing.
- **English inside Arabic** keeps its own direction, and is bold in notes and rules.
- **Separator:** meanings are stored with `; ` and shown with `؛`: `رحلة؛ سفر`.
- The text is marked `lang="ar"` for screen readers.

## Time, stats and streaks

*From [Today, Goals and streaks with several languages](https://github.com/sel-hamr/Lernzeit/issues/69).*

- **Time is counted all together.** Goals, today's total, Today's sessions, the week, the heatmap, the hours charts, the time stats and the reminders cover every Topic. Switching changes none of them.
- **The streak on the web's Today is the Learning language's** ("3 days · German streak"): the days in a row with any study in it, with or without a Goal. A today without study yet does not break it. A day of only French adds nothing to the German one. Time on Genders and Sentences names no language, so it counts only when all they hold is in this one (`studyDays` in `packages/core/src/activity.ts`).
- **History and Android keep the Topic's streak**, the days in a row its Goal was reached. Android names the Topic next to it.
- **The cards practised on Today** (web) name the language: "0 French cards practised". It adds up today's practice runs in it.
- **The Flashcards box in History** names the language in its title ("French flashcards"). A review log takes its language from its card, and a log whose card is gone is left out.
- **The word of the day and Android's "Your decks"** follow the switch, with today's empty states when a language has no cards.
- **Study time** for Questions, grammar and Sentences still goes to the Topic of the first Deck that has one, whatever its language, so French Questions may count toward "German".

## Voices

*From [Which voices each Learning language offers](https://github.com/sel-hamr/Lernzeit/issues/74) and [Voices for French and English](https://github.com/sel-hamr/Lernzeit/issues/70).*

Each Learning language is spoken by one of the device's own voices, or by OpenRouter if the User picks it. Meanings are never spoken, so no Arabic voice is needed.

- **Default:** a voice of the browser or phone. English is American; British device voices stay in the list.
- **Thorsten is removed** from the web and Android, with its model and saved clips. A User who had it on gets the device voice. Without internet, only saved audio and the device's voices work.
- **The choice** is one value per Learning language, on the device, and does not sync. Today's choice becomes the German one. The speed stays one value for all.
- **No voice for a language:** the app never reads it with another language's voice. A speaker button shows "No French voice on this device" with a link to Settings. Audio that plays by itself stays silent.
- **Android:** by its source, `expo-speech` ignores `de-DE` and `fr-FR` and speaks in the phone's own language. Passing `de`, `fr`, `en` or a voice id avoids it. Saved clips need the voice in their name, so a word spelled the same in two languages does not play the wrong one.

**OpenRouter**

- One key, the owner's, kept as a secret in the Worker. The apps ask the Worker, and the Worker asks OpenRouter.
- The model and the voice for each language are environment variables, set together. With no key, or no voice for a language, it is not offered. There is no Admin page for this.
- Start with `microsoft/mai-voice-2.1-flash`. The owner listens to its voices before setting them.
- If OpenRouter fails, there is no internet, or the limit is reached, the device voice speaks.
- Audio of Library material is made once, saved in the cloud for every User, and copied to the device. A new model or voice makes it again only when someone plays it. Audio of Sentences is saved only on the device.
- Each User gets up to 20,000 characters of new audio a day; saved audio does not count. The owner also sets a spending limit on the key.
- Settings says plainly that text is sent to OpenRouter.

## Claude (MCP)

*From [Claude (MCP) with several languages](https://github.com/sel-hamr/Lernzeit/issues/72). How the tools work today is in [mcp.md](mcp.md).*

**Which language**

- `create_deck`, `create_story`, `create_questions`, `add_grammar` and `create_sentences` take a **required** `language`: `de`, `fr` or `en`. `create_cards` takes none: a card has its Deck's.
- The list tools return the User's current Learning language. An optional `language` reads another one, or `all`. Every answer names the language it read and how much there is in the others, and every item names its language.
- Claude sees the current Learning language but cannot change it. Until a new User has picked one, Claude reads German, and what it saves meanwhile does not stop the first screen from showing.
- `update_sentence` cannot change a Sentence's language, and `move_cards` between languages is refused.
- A name that exists in more than one language is refused, listing the id and language of each. An id always works.

**Fields Claude sees:** the Worker maps neutral names to the stored ones, when reading and writing.

| Stored | In the tools |
|---|---|
| `german` | `text` |
| `english` | `meaning` |
| `exampleDe` / `exampleEn` | `example` / `exampleMeaning` |
| `de` / `en` in grammar | `text` / `meaning` |

The tools also take `nounGender`, `feminine` and the tense `future` on cards, and `nounGender` on word notes. `partOfSpeech` is required on word cards, in all three languages, and stays free text. Sentence and cloze cards do not need it.

**What is refused:** one card that does not fit refuses the whole `create_cards` call, and the error names the card and the fix: "Card 3 (le chien): French nouns use nounGender (m or f), not gender."

| Learning language | Refused on a card |
|---|---|
| German | `gender` other than der/die/das; `nounGender`, `feminine`, `future` |
| French | `gender`; `nounGender` other than `m`/`f`, without an article in `text`, or contradicting it |
| English | `gender`, `nounGender`, `feminine`, `conjugation` |

The script is checked on a card's `meaning` and on the `translation` of a Sentence or story: English material needs Arabic letters there, and German and French must have none. Notes are not checked.

**What Claude is told**

- `lernzeit://guide` stays one resource: a common part, then a section per language. Tool descriptions become neutral, with a short table of the three languages. A prompt attaches the common part and its own language's section.
- French notes cover tense and person, agreement, elision, contractions, the choice of article, and where adjectives and pronouns go. English notes cover the tense and why, the `-s` of he/she/it, `do/does/did`, articles, irregular plurals, prepositions and word order.
- Meanings and explanations of English material:
  - Simple Modern Standard Arabic, never Darija, even when the User chats in Darija. No vowel marks unless they tell two meanings apart.
  - A card's meaning is short, without "ال" (`كلب`), and a verb is in the past form (`ذهب`).
  - Meanings are separated with the Latin `; `.
  - Rules, whys, tips, `form` and `position` are in Arabic too, with English words in **bold**. `baseForm`, `forms`, examples, `partOfSpeech`, a topic's `group`, tags and Deck names stay in English.
- The prompts in the **+** menu lose "German" from their names and take an optional `language`, which defaults to the current one and is written out in the request ("Make 10 French flashcards"). `save_sentence` takes none: Claude tells it from the sentence.

**Existing connections** stay connected. The old field names are not accepted: such a call saves nothing, and its error names the new fields and `language`.

## The story prompt and Claude texts

*From [The story prompt and Claude texts in each language](https://github.com/sel-hamr/Lernzeit/issues/78).*

Each text is one shared template in English, filled in per Learning language.

**The story prompt:** length, plot, how your words are used, the checks and saving are shared. Per language: its name, the grammar of each level, the opening not to use, and how a word may change its form. The save section adds `language`. German's levels stay as they are.

| | French | English |
|---|---|---|
| A1 | présent; pouvoir, vouloir; et, mais, ou, puis | present simple and continuous; can, want to; and, but, or, then |
| A2 | + passé composé, futur proche, `c'était`, `il y avait`; parce que, que, quand, si | + past simple, going to; because, that, when, if |
| B1 | told in passé composé and imparfait; futur simple, polite conditionnel, simple relative clauses | told in past simple and continuous; present perfect in dialogue; will; relative clauses |
| B2 | + plus-que-parfait, passive, conditionnel, subjonctif | + past perfect, passive, conditionals, phrasal verbs |
| C1 | any grammar, with passé simple and reported speech | any grammar, with inversion, mixed conditionals and reported speech |
| C2 | no limits | no limits |

- English uses American spelling, like its voice.
- Every language gets one new line: unless the topic says otherwise, set the story where the language is spoken, and change names that do not fit.

**Themes:** of the 89, 73 are shared. The other 16 are German only, and French and English each get their own instead, in the same groups.

- **German only:** the 8 fairy tales and legends, The detective's first case, The time machine, First contact, The big misunderstanding, Lost in the city, A trip to Berlin, The German course, Oktoberfest.
- **French, for example:** Cendrillon, Le Chat botté, La Belle et la Bête, A trip to Paris, 14 juillet, The French course.
- **English, for example:** Jack and the Beanstalk, Robin Hood, King Arthur, A trip to New York, Thanksgiving, The English course.
- Tales must be old and free to retell. The featured ideas use the language's own themes. Scenes stay in English in every language.

**Explanations in Arabic:** for English only, the story prompt and the grammar page's "Ask Claude" text say "in simple Modern Standard Arabic, not a dialect, with English words in bold". A story's translation and teaching notes are in Arabic. A grammar explanation is in Arabic, and its extra examples and exercises are in English.

**Grammar "Ask Claude"** is one shared text: "I'm learning French grammar: …".

**"Add with Claude"** follows the current Learning language: "Save this French sentence to Lernzeit: ". So does the empty page. If the sentence is really in another of the three languages, Claude saves it in its own language and says so.

**The story form** remembers level, length and picked Decks per Learning language, on the device. What is saved now becomes German's.

## Backups and CSV import

*From [Backups, CSV import, starter levels and first sign-in with several languages](https://github.com/sel-hamr/Lernzeit/issues/79).*

**Backups**

- One file always holds every language, and the User's current Learning language.
- The file becomes **version 2**, so an app that is not updated refuses it. New apps read versions 1 and 2.
- In a version 1 backup everything is German. Its old `learning` setting, from the time of the language packs, is ignored. Restoring one makes German the current Learning language.
- **Restore backup** still replaces the whole Library for every User, and says first what goes: "This backup has no French or English. 145 French cards and 145 English cards will be deleted for everyone." It counts cards, stories, Questions and grammar topics (Decks only for a language without cards), and names the Admin's own Sentences in such a language too. The app syncs before it counts.

**CSV import**

- The whole file is in the current Learning language, and the window says so: "Import French cards". Deck names are looked up, and new Decks made, only in that language. The template to download follows it.
- **Columns that work in every language:** `text`, `meaning`, `example`, `example_meaning`. Language names work too:

| Learning language | Word | Meaning |
|---|---|---|
| German | `german` | `english` |
| French | `french` | `english` |
| English | `english` | `arabic` |

- The short forms follow the same rule (`de`, `fr`, `en`, `ar`, `example_fr` and so on). German files made for today's app keep working.
- A file for another language imports nothing and says which one to switch to. A file names its language by a column only that language has: `german`, `de` or `example_de`; `french`, `fr` or `example_fr`; `arabic`, `ar` or `example_ar` (English). `english` and `en` name none, as they are in two.
- **New columns:** `kind`, `feminine`, `future`. In French, `gender` takes `m`, `f`, `le` or `la` and is saved as `nounGender`. An empty `kind` is accepted. `the`, `a`, `an` and `to` are dropped as the editor does.
- **A row that does not fit** is skipped and listed with its line and the reason:
  - a gender the language does not have;
  - a French noun with a gender but no article, or an article that contradicts it;
  - an English card with no Arabic letters in its meaning, or a German or French one with some.

**A card pack** (`.json`) carries the language on each of its Decks (`"language": "fr"`), and none means German. A Deck matches one here by id, or by name in the same language.

## French and English starters

*From [How the French and English starter material gets into the Library](https://github.com/sel-hamr/Lernzeit/issues/73).*

Each **Starter** is a file next to the German one: `public/starter/french.json` and `public/starter/english.json`. They began as the old packs, in `src/languages/` at `69f84cc^`, with 145 cards in two Decks each. Now French has 885 cards in 49 Decks and English 877 in 48, by theme as in German, with 13 stories and 28 Questions each, and 21 French and 22 English grammar topics, from A1 to B1. German has 1163 cards in 69 Decks, 115 stories, 50 Questions and 31 grammar topics. What changed and why is in [the Starter audit](starters/audit-2026-12-26.md); no native speaker has read them yet. No Deck has the name of one in another language, so Claude can find it by name.

**Getting in**

- The owner runs `npm run cloud:starter -- fr` (or `en`, or `de` for what is new in the German one, and `--local`). It writes to D1 through wrangler, as `cloud:owner` does.
- It adds only records whose id was never in the Library. What an Admin deleted does not come back, what an Admin edited is not overwritten, and it can be run again safely. After Delete all data it adds nothing. The one change it makes to records that are there is to sort the first version's two Decks into the Decks by theme, once ([cloud.md](cloud.md#add-a-starters-new-records)).
- Every Deck, story, Question and grammar topic it writes stores its language. The packs' ids (`fr-0025`) are kept.
- Decks and stories count toward a Topic named "French" or "English". The script uses an existing one with that name, or makes it, each language in a colour of its own. German material goes to the Topic its Decks are in, under any name.
- **A correction to a record that is already there never arrives this way.** An Admin makes it, from the tables in [the Starter audit](starters/audit-2026-12-26.md#corrections-to-apply-by-hand).
- On a new database, `cloud:owner` fills the empty Library with all three Starters.

**The content** is finished before it goes in, because the script never changes a record that is already there:

- **French:** `nounGender` on nouns, `feminine` where it differs, verb forms and four tenses on verbs, irregular plurals.
- **English:** verb forms, irregular plurals, and the Arabic of every example. A verb's meaning is in the past form (`ذهب`), and meanings are separated with `; `.
- Claude completes and proofreads it, an automated test holds the files to the same rules as `create_cards` (`scripts/starters.test.ts`), and the owner reads a review table and approves it: [French](starters/french-review.md), [English](starters/english-review.md). After an edit to a file, `node scripts/starter-review.ts public/starter/french.json docs/starters/french-review.md` writes its table again.
- Each file names its `language` at the top and on every Deck, story, Question and grammar topic, and its `topic`. A word that is both a noun and a verb (`work`) is two cards.

After that, Admins write the rest over time, with Claude or in the app. There is no target size.

## Apps that are not updated, and shipping

*From [What apps that are not updated do with French and English material](https://github.com/sel-hamr/Lernzeit/issues/76).*

An app that is not updated stops syncing until it is, so it never receives French or English material.

- Apps send a sync version number with every request to `/api/sync/*`. The Worker refuses one with no number, or one that is too low, with status `426` and an `error` message. Signing in and out and Claude are not blocked.
- Nothing is lost: the app works offline and its changes wait. The exception is signing out of a blocked app, which clears them after the usual "Sign out anyway?".
- The message is "Update Lernzeit to keep syncing. Your changes are safe on this device." New apps show it in a state of their own, **Update needed**. Installed apps show "Sync failed".
- After the update, sync carries on from its last position, with no cursor reset.
- The number is raised by hand, and only when an older app could damage data.

**The order.** No record may have a language other than German before step 3.

1. The Worker, web and Android are finished together on one branch, not merged to `main` in parts.
2. The new APK is built and tested against a local Worker.
3. The Worker and the web app are deployed. The block starts here.
4. The APK is installed on every phone.
5. The Starters go in, French and English.

## Left to the build

These need no decision from the owner before work starts:

- The names of the new language field, the synced record and the environment variables.
- The full French and English theme lists, and the opening each story prompt avoids.
- The lists of irregular verbs, and of British and American spellings.
- Done: updating the pages that described German only: [README.md](../README.md), [cloud.md](cloud.md), [mcp.md](mcp.md), [grammar.md](grammar.md), [stories.md](stories.md), [questions.md](questions.md), [sentences.md](sentences.md), [voice.md](voice.md) and [android-voice.md](android-voice.md).

The places to change, with file and line, are in [german-assumptions.md](https://github.com/sel-hamr/Lernzeit/blob/research/german-assumptions/docs/research/german-assumptions.md), from [Where the app assumes German](https://github.com/sel-hamr/Lernzeit/issues/71).

**Not verified yet:** no OpenRouter voice was listened to, and the app never called OpenRouter: the owner has not set a key yet, and the tests answer for it. Playing a saved MP3 clip was tried on an Android emulator through Expo Go. The `expo-speech` problem and its fix were tried on an Android emulator (Pixel 6 Pro, [android-voice.md](android-voice.md#tried-on-the-emulator)), not on a real phone. Arabic meanings were looked at on an Android emulator (Pixel 6 Pro) and in Chrome; the switch prototype only in a browser.

## Out of scope

- An Admin page to choose the OpenRouter model and voices.
- Translating the interface into other languages.
- Arabic as a Learning language. Nothing here should block adding a language later.
- Letting a User choose their Meaning language.
