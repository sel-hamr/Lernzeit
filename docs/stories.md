# Stories

Read short stories with your decks. Every word that is in a deck is highlighted by how well you know it, nouns take their gender colour, and tapping any word shows what it means here, or its card. In many stories, important words also explain themselves: what they mean, why they have this form here, and a tip.

Each story stores its [Learning language](languages.md), which never changes. You switch it in Settings, on Android with tabs under the title: the page lists only the stories of the current Learning language, and a new story gets that one. An open story stays in its own, with the words of the decks in it. This page's examples and its rules for word forms are German.

## Where things live

| Part | File | Job |
|---|---|---|
| Word matching | [packages/core/src/reader.ts](../packages/core/src/reader.ts) | Splits a text into words, lists the forms each card stands for, finds the cards behind each word, says how well a card is known |
| Word notes | [packages/core/src/storyWords.ts](../packages/core/src/storyWords.ts) | Links the AI's teaching notes to the words of a story |
| Active time | [packages/core/src/activity.ts](../packages/core/src/activity.ts) | Counts reading time while the page is visible and someone scrolled, tapped or typed in the last two minutes |
| Data | [src/data/stories.ts](../src/data/stories.ts) | Save, delete, mark as read |
| Starter stories | [src/languages/de/stories/](../src/languages/de/stories) | The older German pack, for a browser that never signed in. The cloud Library gets its stories from `public/starter/`: 115 German, 13 French and 13 English ones |
| Pages | [src/features/stories/](../src/features/stories) | Stories list, reader, word panel, note box, editor, Write with AI |
| Prompt | [packages/core/src/storyPrompt.ts](../packages/core/src/storyPrompt.ts), [storyThemes.ts](../packages/core/src/storyThemes.ts) | Picks a deck's words and builds the prompt for Claude in the Learning language; the theme ideas of each language |
| AI | [packages/core/src/actions/](../packages/core/src/actions), [worker/src/mcp/tools.ts](../worker/src/mcp/tools.ts) | The `create_story` tool and the `write_story` prompt |

Stories are a Dexie table (`stories`, schema version 2), included in backups. Backups made before stories still restore. Stories are in the shared Library, so only Admins add, edit and delete them (and only Admins see **Write with AI**). How often you read a story and when you last opened it are your own Progress, in `storyReading` (schema version 11). Teaching notes are the story's `words` field, so they need no schema change and go into backups with it.

## The Stories page

On the web, from top to bottom:

1. **Level** filters, when the stories have more than one level. The choice stays in the address, so Back from a story returns to it.
2. **Start here:** one story, with the page's main button. It is the unread story of the easiest level with the most words you know or are learning.
3. **More stories:** the other unread ones, the easiest for you first.
4. **Stories you have read.**

A tile shows the level, the bar, how many words are new to you and how long it takes ("28 new words · 1 min"). The story ends with **Mark as read**; then **Next story** names the one to read next, or **All stories** once you have read them all. [Story recall](training.md#story-recall) uses the stories you have read.

Android lists the stories newest first, without the filters, **Start here** or the count of new words.

## How words are matched

Lernzeit has no German dictionary, so it matches on forms. Each card lists the forms it stands for:

| Card | Forms | Strength |
|---|---|---|
| Any | The German as written. `der / die / das` gives each article | listed |
| Noun | The plural from the card, the dative plural (*Kindern*), the genitive (*Hundes*), weak nouns (*Jungen*) | listed / built |
| Verb | Present tense endings, the past tense and participle from the card's verb forms, the past tense with its endings | built / listed |
| Verb, irregular | Only the forms in `IRREGULAR_PRESENT` (*bin, ist, kann, würde*), so *sein* never turns into *seit* | built |
| Verb, stem change | `STEM_CHANGE` (*liest, fährt*), also for verbs built on them (*vergisst, abfährt*) | built |
| Adjective | Declension, comparative and superlative endings, *dunkle* for *dunkel* | built |
| Article, possessive | Declension (*einen, unsere, diesem*) | built |
| Preposition | Contractions (*im, zum, beim*) | built |
| Pronoun | Object forms (*ihn, ihm, Ihnen*) | built |
| Two-word verb | The first word alone: *Wir gehen im Park spazieren* | built |

Then for each word in the text:

1. The longest phrase wins: *zu Hause* is one match, but never across punctuation.
2. Mid-sentence, a capital points to cards written with one (*das Essen*, *Sie*) and a small letter to the rest (*essen*, *sie*). At the start of a sentence both can be meant, and both are shown.
3. Forms listed on the card beat forms built from an ending: *Arbeit* is the noun, not the stem of *arbeiten*.
4. A joined word with no card of its own opens its main word's: *geht's* → *geht*.

### French and English

A story is read only with the cards of its own Learning language, by that language's rules (`packages/core/src/readerForms.ts`, from [languages.md](languages.md#tap-a-word-and-how-much-of-this-story-you-know)):

- **Words:** French splits an elided word off with its apostrophe (*l'* + *école*, *j'* + *aime*), but *aujourd'hui* and *quelqu'un* are one word. English keeps a contraction or possessive whole (*don't*, *John's*). Hyphenated words are one word. The straight and the curly apostrophe are the same. Stories and Sentences split words the same way.
- **French forms:** what the card holds (plural, feminine, verb forms and the four tenses), regular verb endings of *-er*, *-ir* and *-re* verbs, *-s*, *-x* and *-aux*, and a list of irregular verbs (*vais*, *irai*).
- **English forms:** the verb forms on the card, *-s*, *-ed*, *-ing*, *-er*, *-est*, and a list of irregular verbs (*went*, *gone*).
- **Joined words** open their main word: *j'* → *je*, *du* → *de*, *don't* → *do*, *John's* → *John*.
- **Two-word verbs:** *se lever* is found in *lève* and does not mark every *se*. *get up* is found in *got up*, but not in *get* alone.
- **Capitals** choose between cards only in German: in English, *work* as a noun and as a verb shows both cards.

## How well a card is known

| Status | Rule | Highlight |
|---|---|---|
| New | Every review is still new | Yellow |
| Learning | Studied, but no review is three weeks out yet | Green |
| Known | A review is scheduled 21 days or more out (Anki calls this mature) | Thin underline |
| Not in your decks | No card has this form | None |

A word with several cards takes the best status: knowing one meaning of a word is knowing the word.

The story's bar counts running words by status. The difficulty chip reads it: *Easy read* from 95% known or learning, *Good challenge* from 85%. Below that there is no chip: the number of new words tells enough, and no story is called too hard.

## Word notes

The app has no AI of its own, so it cannot explain a word when you tap it. Claude writes the notes with the story and sends them to `create_story`. The Starters' notes were written the same way: all 13 French and 13 English stories have some, and 11 of the 115 German ones. The rest have none.

Claude is asked to explain every word that needs help, up to 150 notes, and to skip the rest, such as names and words you surely know at your level, so a tapped word can have no note. Hard words and words whose form changes get a full note: the word, its dictionary form, its type, a translation, a one-line meaning, a tip and a `grammar` part with the rule, why it applies in this sentence, and a new example. Simple words that only need a translation get a short note, which keeps the call small. A note names its word and copies its sentence, rather than giving an offset:

- AIs miscount offsets, and a copied sentence can be checked when it is saved.
- The same word can have a different note in each sentence: in *Die Katze sieht den Hund. Der Hund sieht die Katze.*, *Katze* does a different job each time.
- Editing a sentence turns off its notes, and nothing points to the wrong word.
- `alsoTap` opens one note from several words, so the *ein* of *steigt ... ein* explains the verb instead of looking like the word for *a*. The panel then offers the verb, not the cards spelled *ein*. It also joins English phrasal verbs (*look ... up*), French negation (*ne ... pas*) and *est-ce que*.

**French and English notes** ([languages.md](languages.md#word-notes)): a French noun writes its article in `baseForm` (*la pomme*) and takes `nounGender` (`m` or `f`); English has no gender. A note whose gender does not fit the story's language is skipped and listed with its reason, and the others are saved. The note shows the gender written out ("noun, feminine"), a French noun always shows its base form, and an English word shows it only when it differs ("verb · go" on *went*). Colours in the story come from the word's card, not its note: a French noun takes der's colour when masculine and die's when feminine, its article is not coloured, and the key names *le* and *la*. English has no gender colours. **Add to a deck** fills in the word, meaning, gender and Kind from the note.

The note opens in its own box above the tapped word and follows it as the page scrolls. It grows out of the word on a soft spring, its contents arrive just after it, and it shrinks back when it closes. *Reduce motion* in the system settings turns this off. Near the top of the window the box goes below the word. Escape or a click elsewhere closes it, and tapping the word opens it again. On wider screens a note with grammar has two columns, so it stays short and covers little of the story. The word panel keeps the deck side: on wide screens it stays beside the story, and on narrow ones **Show card** in the box opens it, or for Admins **Add to a deck**.

Only Admins add words, so a Normal user never sees **Add to a deck** or the add form. A word with neither a note nor a card shows what its sentence means (or its paragraph, when the translation does not line up sentence by sentence) and a link to a dictionary: LEO for German, WordReference for French to English and English to Arabic.

| Tapped word | Note box | Word panel |
|---|---|---|
| Has a note, in a deck | The note | The meaning in this story, then **Your card** |
| Has a note, not in a deck | The note | The meaning in this story. Admins: the add form, filled in from the note |
| Same word has a note in another sentence | The note, without *Why this form?*, which may not apply here. A note that had grammar is marked as from another sentence | The card, or what the sentence means and the dictionary link. Admins: the add form |
| No note | None | The card, or what the sentence means and the dictionary link. Admins: the add form |

The speaker plays the word as it stands in the story, and the two parts of a split verb together. The example has its own speaker. Both use the voice from Settings.

## Write with AI

Claude writes the story and saves it to the Library through the connector ([mcp.md](mcp.md)). Saving needs an Admin, so only Admins see **Write with AI**. Lernzeit puts your words into the prompt, but only a few: a prompt that listed whole decks (800 words for an 80-word story) made Claude cram unrelated words into stilted sentences.

1. Pick a level, a length, a theme and the decks (all by default). The level, length and decks are remembered on the device, for each Learning language; what was saved before there were several languages is German's. The first time, the level is the highest one installed from the pack. The level drives the prompt: what Short, Medium and Long mean (80 to 170 words at A1, 150 to 350 at B1, up to 1,000 at C2), the sentence length and grammar, how many practice words the story uses (6 at A1, 10 at B1) and how many new words may come in (3 at A1, 8 at B1).
2. The words. **Decks you picked** (`chooseDeckWords`): every word of those decks, the decks mixed in turn, and Claude must use each one, however many there are; the story grows to give each word room (about 8 story words per word at A1, up to 11 above B1) and Claude checks the list word by word before saving. **All decks** (`chooseStoryWords`): a pool of 20 **practice words**, picked at random from the words you are learning and topped up with the next new words of the deck when few are being learned. Claude uses as many of them as the story allows, at least the level's minimum (6 at A1, 8 at A2, 10 at B1, 12 above). Then a sample of 60 known words to lean on, and the next few new words. **Other words** picks another mix. Without a theme, Claude chooses a situation that fits the words.
3. The prompt asks for a story before the words: a named main character who wants something, a start in the middle of the action, a surprise and an ending that pays off, and no textbook openings or lists. Claude rereads it as a learner of the level, and writes it without asking questions first.
4. **Open in Claude** (web) opens a new claude.ai chat with the prompt typed in, and copies it too, in case the chat opens empty. **Copy prompt** and **See the prompt** are next to it. The phone shares the prompt to the Claude app.
5. The prompt ends by asking Claude to save the story with `create_story` (title, level, language, the text, its translation, teaching notes, full ones on every practice word it used) and to reply in two lines rather than repeat the story. The story gets the tag `ai`.
6. On the web, the dialog says whether Claude is connected to Lernzeit and links to **Settings → Claude** if not. When the story has synced here, step 3 shows its title and **Read it** opens it.

### In each Learning language

The prompt is one template, filled in for the current Learning language ([languages.md](languages.md#the-story-prompt-and-claude-texts)): its name, the grammar of each level, the textbook opening not to use ("Das ist Anna…", "Voici Léa…", "This is Emma…") and how a word may change its form. German's levels are the ones it always had. Every language is asked to set the story where the language is spoken unless the topic says otherwise, and to change names that do not fit. English uses American spelling, and its translation and teaching notes are in simple Modern Standard Arabic, not a dialect, with English words in bold.

| | German | French | English |
|---|---|---|---|
| A1 | present; können, möchten; und, aber, oder, dann | présent; pouvoir, vouloir; et, mais, ou, puis | present simple and continuous; can, want to; and, but, or, then |
| A2 | + Perfekt, war, hatte; weil, dass, wenn | + passé composé, futur proche, `c'était`, `il y avait`; parce que, que, quand, si | + past simple, going to; because, that, when, if |
| B1 | told in Präteritum, Perfekt in dialogue | told in passé composé and imparfait; futur simple, polite conditionnel, simple relative clauses | told in past simple and continuous; present perfect in dialogue; will; relative clauses |
| B2 | + passive, Konjunktiv II | + plus-que-parfait, passive, conditionnel, subjonctif | + past perfect, passive, conditionals, phrasal verbs |
| C1 | any grammar, Konjunktiv I in reported speech | any grammar, with passé simple and reported speech | any grammar, with inversion, mixed conditionals and reported speech |
| C2 | no limits | no limits | no limits |

**Theme ideas:** each language has 89. 73 are shared, and 16 are its own, in the same groups: the 8 fairy tales and legends (the Grimms' and German legends; Perrault, La Fontaine and Mélusine; Jack and the Beanstalk, Robin Hood, King Arthur and other English and American tales, all old and free to retell), a detective's first case, two sci-fi stories, a misunderstanding, being lost in a city, a trip (Berlin, Paris, New York), a language course, and a celebration (Oktoberfest, 14 juillet, Thanksgiving). The ideas under the theme box use the language's own tale and trip. Scenes are in English in every language.

## Reading time

The reader saves active reading time as a study session, the way review time is saved: one session per visit that grows as you read, once it reaches a minute. A timer already running for the same topic counts the time, so then nothing is saved. **Settings → Focus timer → Count story reading as study time** turns it off.

## Known limits

- Separable verbs split in a sentence (*stand ... auf*) are not joined back, so *stand* alone does not count for *aufstehen*.
- Names (*Anna*, *Berlin*) are never in a deck, so they lower a story's share. 
- Feminine forms such as *Lehrerin* are not matched to *Lehrer*: they would take *der*'s colour while being *die* words.
- A word that is also a form of another card (*gefallen*: the verb, and the participle of *fallen*) shows both cards.
- Seeing a word in a story does not count as a review. FSRS schedules from real recall, and a passive look would push reviews later than they should be.
