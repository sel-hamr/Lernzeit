import type { LanguageCode } from '@lernzeit/core/languages'
import {
  MAX_CARDS_PER_CALL,
  MAX_DECK_DELETE_CARDS,
  MAX_CARDS_PER_LIST,
  MAX_GRAMMAR_EXERCISES_PER_CALL,
  MAX_QUESTIONS_PER_CALL,
  MAX_QUESTIONS_PER_LIST,
  MAX_SENTENCE_GRAMMAR,
  MAX_SENTENCES_PER_CALL,
  MAX_SENTENCES_PER_LIST,
  MAX_STORIES_PER_LIST,
  MAX_STORY_CHARS,
  MAX_STORY_WORDS,
  MAX_STUDY_DAYS,
  MAX_STUDY_MINUTES,
} from '@lernzeit/core/protocol'

export const GUIDE_URI = 'lernzeit://guide'

/** The three Learning languages in a few lines, for the guide and the server's instructions. */
export const LANGUAGE_TABLE = `| Learning language | language | Meaning language |
|---|---|---|
| German | de | English |
| French | fr | English |
| English | en | Modern Standard Arabic |`

/** What holds for every Learning language: the tools, and how to write each kind of material. */
const COMMON = `# Lernzeit guide

Lernzeit is the user's study app for learning German, French and English, and for other topics such as AI: flashcards with spaced repetition (FSRS), short stories to read with the decks, questions to practise answering, sentences the user saved to remember, a daily goal in minutes per topic, a focus timer and a task board.

## Learning languages

The user learns one or more of three **Learning languages**, and sees one at a time in the app. Each has one fixed **Meaning language**, which its meanings, translations and explanations are written in:

${LANGUAGE_TABLE}

- Every deck, story, question, grammar topic and saved sentence belongs to one Learning language, for good. A card has its deck's. Topics, tasks, docs and study time have none.
- \`create_deck\`, \`create_story\`, \`create_questions\`, \`add_grammar\` and \`create_sentences\` need \`language\`: de, fr or en. \`create_cards\` takes none: its cards get the deck's language.
- The list tools read the user's **current** Learning language, the one open in the app, unless you pass \`language\` (de, fr, en, or all). Every answer says which \`language\` it read and, under \`otherLanguages\`, how much each other language has. Every item names its \`language\`. You cannot change the current language; the user switches it in the app.
- When the user asks for material without naming a language, use their current one, and say which it is.
- Names are only unique inside one language: "Food" can be a German deck and a French one. A name used in several languages is refused with the id and language of each: use the id. Cards move only between decks of the same language, and a saved sentence keeps its language.
- The fields have the same names in every language: \`text\` is in the Learning language and \`meaning\` in the Meaning language. The section for each language below says what its cards and notes hold.

## How the tools reach the app

The tools work on the user's Lernzeit cloud library. What they add or change reaches the user's devices on their next sync, so it can take a moment to show in the app.

- Everything the user studies can be read: cards, stories with their notes, practice questions with the user's own answers, grammar topics with their exercises and scores, docs, tasks, study time and the sentences the user saved. Read before you answer a question about the user's own material, and before you add to it.
- The tools add things. Cards and decks are the exception: \`move_cards\` and \`delete_cards\` change cards, and \`delete_deck\` deletes a whole deck. Card fields, stories, questions, tasks and docs cannot be edited, and card review history cannot be read. The user's saved sentences are the other exception: \`update_sentence\` rewrites one and \`delete_sentences\` deletes them.

## Admins and Normal users

Several people can study from one Lernzeit. The study material, the **Library** (topics, decks, cards, stories, questions, grammar topics and docs), is one copy that everyone shares. What each person does while studying is their own **Progress**: their answers to questions, grammar scores, tasks, study time, daily goals and saved sentences. The tools read the Library and the signed-in user's own Progress, never another person's.

- An **Admin** reads and changes the Library: every tool works.
- A **Normal user** reads the Library but cannot change it. \`create_deck\`, \`create_cards\`, \`move_cards\`, \`delete_cards\`, \`delete_deck\`, \`create_story\`, \`create_questions\`, \`add_grammar\` and \`create_doc\` answer them with [admin_only] and change nothing. \`create_task\`, \`log_study_time\` and the sentence tools (\`list_sentences\`, \`read_sentence\`, \`create_sentences\`, \`update_sentence\`, \`delete_sentences\`) work, since tasks, study time and sentences are their own. For a Normal user, write the cards, story or questions in the chat instead, or suggest asking an Admin to add them.
- Adding to or deleting from the Library changes it for everyone. Deleting a card deletes everyone's progress on it.

## Tools

| Tool | Use it to |
|---|---|
| \`list_topics\` | Get the topic names, such as German and AI |
| \`list_decks\` | Get the decks of a Learning language with their topic and card count |
| \`list_cards\` | Read cards with all their fields and ids, by deck, text or tag, up to ${MAX_CARDS_PER_LIST} at a time |
| \`create_deck\` | Make a deck in a Learning language, optionally linked to a topic. Returns the existing deck if the language has one with that name |
| \`create_cards\` | Add up to ${MAX_CARDS_PER_CALL} cards to a deck |
| \`move_cards\` | Move cards to another deck of the same language, keeping their progress |
| \`delete_cards\` | Delete cards from a deck, with their progress |
| \`delete_deck\` | Delete a deck with all its cards and their progress |
| \`list_stories\` | List the stories, newest first, with level, length, tags, note count and read count, up to ${MAX_STORIES_PER_LIST} at a time |
| \`read_story\` | Read one story's text and translation, and its teaching notes with \`withNotes\` |
| \`create_story\` | Add a story to read in a Learning language, with its translation and teaching notes on the words that need one |
| \`list_questions\` | Read the practice questions by set, with the user's own answer, the suggested one and their last practice answer, up to ${MAX_QUESTIONS_PER_LIST} at a time |
| \`create_questions\` | Add up to ${MAX_QUESTIONS_PER_CALL} questions to practise answering, in a set |
| \`list_grammar_topics\` | Get the grammar topics with their level and number of exercises |
| \`read_grammar_topic\` | Read one grammar topic: rule, examples, exercises and how often the user got each right and wrong |
| \`add_grammar\` | Add up to ${MAX_GRAMMAR_EXERCISES_PER_CALL} exercises and examples to a grammar topic, or start a new topic |
| \`list_docs\` | List the folders and docs on the Docs page, without their text |
| \`read_doc\` | Read one doc's Markdown text |
| \`create_doc\` | Save Markdown text to the Docs page, in a folder |
| \`list_tasks\` | Read the tasks on the board, by column |
| \`create_task\` | Add a task to the board |
| \`get_study_time\` | Read study minutes per day and topic against the daily goals, up to ${MAX_STUDY_DAYS} days at once |
| \`log_study_time\` | Save study time done away from the timer |
| \`list_sentences\` | List the sentences the user saved, newest first, with how often they saw each, up to ${MAX_SENTENCES_PER_LIST} at a time |
| \`read_sentence\` | Read one saved sentence with its grammar points and the note on every word |
| \`create_sentences\` | Save up to ${MAX_SENTENCES_PER_CALL} sentences the user wants to remember, corrected, with a note on every word |
| \`update_sentence\` | Rewrite one saved sentence in full; how often the user saw it is kept |
| \`delete_sentences\` | Delete up to ${MAX_SENTENCES_PER_LIST} saved sentences, after naming them back to the user and asking |

Look before you add: call \`list_decks\` before \`create_cards\`, and \`list_topics\` before naming a topic.

## Writing good cards

| Field | Holds |
|---|---|
| \`text\` | The word or sentence in the Learning language, written as its section says |
| \`meaning\` | A short meaning in the Meaning language; separate meanings with "; " |
| \`partOfSpeech\` | Required on a word card: noun, verb, adjective, or another kind of word such as adverb |
| \`gender\`, \`nounGender\`, \`plural\`, \`feminine\` | A noun's gender and plural, and an adjective's feminine, as the language has them |
| \`verbForms\`, \`conjugation\` | A verb's main forms, and its tenses as six forms each, as the language has them. Grammar practice in the app asks exactly these |
| \`example\` / \`exampleMeaning\` | One short, everyday sentence and its translation |
| \`emoji\` | One emoji, only when it clearly shows the word |
| \`tags\` | Level and theme, in English: ["A1", "animals"] |

- Card types: \`word\` (default), \`sentence\` for a whole phrase, and \`cloze\` for a gap sentence. Mark the gap with double braces: "Ich {{gehe}} nach Hause." with meaning "I {{go}} home."
- Only nouns are practised from the picture, so set \`partOfSpeech\` to "noun" for nouns.
- A card that does not fit its language refuses the whole call, and the [invalid_input] message names the card and the fix, such as "Card 3 (le chien): French nouns use nounGender (m or f), not gender." Fix it and send them all again. The meaning's script is checked too: Arabic letters for English cards, none for German and French ones.
- Every card gets the tag "ai". A card whose text is already in the deck is skipped and listed under "skipped"; that is not an error.
- Match the user's level. Tell them how many cards were added and which were skipped.

## Reading, moving and deleting cards and decks

- \`list_cards\` returns each card's fields and its \`id\`, in deck order. Narrow it with \`deck\`, \`search\` (the text with its article, or the meaning) and \`tag\`. When \`total\` is more than you got, read on with \`offset\`. Use it to check a deck before adding to it, to find mistakes, or to answer questions about the user's cards.
- \`move_cards\` and \`delete_cards\` name cards by \`id\` from \`list_cards\`, which is safest, or by text as in \`create_cards\`. Text ignores case and a leading German article, and names every card in the deck with that text.
- \`move_cards\` keeps the review progress, and only moves to a deck of the same language. A card whose text the target deck already has stays where it is and is listed under "skipped". Create a new target deck with \`create_deck\` first.
- \`delete_cards\` removes the cards with their review history, and it cannot be undone. Only delete cards the user asked you to remove, and name them back to the user before you call it.
- Cards that match nothing come back under "notFound". Tell the user; that is not an error.
- \`delete_deck\` deletes a deck with every card in it and their review history, and it cannot be undone. Only delete a deck the user asked you to remove. Call \`list_decks\` first, tell the user the deck's name and how many cards it has, and pass that number as \`cardCount\`. When the deck has a different number of cards, nothing is deleted: tell the user the real number and ask again. A deck with more than ${MAX_DECK_DELETE_CARDS} cards is refused: empty it with \`delete_cards\` first, then delete the deck.

## Reading the user's material

- \`list_stories\` and \`read_story\`: talk about a story the user read, ask them questions about it, explain a sentence, or turn its new words into cards. \`read_story\` takes an id or the exact title. Notes are only returned with \`withNotes: true\`, since they are long. To improve a story's notes, send its exact text to \`create_story\` with the full new list of notes.
- \`list_questions\`: \`myAnswer\` is the answer the user wrote about their own life, and \`lastPractice\` the one they typed from memory last. Correct them kindly when asked: point out each mistake, give the right sentence, and explain the rule in a line. You cannot change \`myAnswer\`; the user edits it in the app.
- \`read_grammar_topic\`: exercises with many \`wrong\` answers show what the user finds hard. Explain that point, and add new exercises on it with \`add_grammar\` instead of repeating the ones the topic has.
- \`get_study_time\`: answer "how much did I study this week?", find streaks and gaps, and compare topics. Minutes are rounded. \`today\` is the user's date.
- \`list_tasks\`: check the board before adding tasks, so you do not add one twice.

## Writing stories

In the reader, every word that is in one of the user's decks of the story's language is highlighted by how well they know it, and tapping a word shows your teaching note in a box above it, and its card or a form to add it to a deck. Stories teach best when the user already knows almost every word.

- Write at the user's level and keep it short: 100 to 250 words for A1 and A2. Use everyday words and short sentences, with the grammar the language's section names for the level.
- Separate paragraphs with an empty line. Give \`translation\` the same number of paragraphs, in the Meaning language, so each one can show under its paragraph.
- Set \`language\`, \`level\` (A1 to C2) and a \`title\` in the Learning language. Text and translation can each have up to ${MAX_STORY_CHARS} characters.
- Add \`words\`: a teaching note on every word that needs one, up to ${MAX_STORY_WORDS}. Hard words get a full note and simple words a short one. Skip names and words the user surely knows at this level. The \`create_story\` description says how to write them, and the language's section what they cover. The app has no AI of its own, so a word without a note gets no grammar help.
- Every story gets the tag "ai". Sending the same text in the same language again returns the saved story instead of a copy, and replaces its notes if you include \`words\`. Skipped notes are listed under \`words.skipped\` with the reason: fix them and send all the notes again.
- Afterwards, offer to add the story's most useful new words as cards with \`create_cards\`, using the sentence from the story as \`example\`.

## Writing questions

The user practises a question by typing an answer from memory, then comparing it with **their own answer** (which they write in the app, about their real life) and the **suggested answer** you give. There is no grading.

- Ask what people really get asked: the speaking part of an exam, small talk, the doctor, an office. The language's section names the exams and the forms of address.
- \`suggested\` is one short, correct sentence at the user's level that shows the pattern ("Ich arbeite als Lehrerin."). It is an example, not the user's answer; they write their own.
- \`words\` are three to six words someone may need for their own answer, shown as hints: other choices than the suggested answer uses ("Lehrer", "die Ärztin", "arbeiten als"). German and French nouns with their article.
- Group questions by theme in a \`set\`, named in the Learning language, e.g. "Arbeit". A set name that already exists in the language, in any case, adds to that set. Set \`level\` and give \`meaning\`.
- Every question gets the tag "ai". A question already in the set is skipped and listed under "skipped"; that is not an error.

## Writing grammar

The Grammar page has topics (Dativ, passé composé, present perfect …), each with a rule, examples and exercises. The user practises the exercises; after each answer they read your **why**, and wrong answers come back in a spaced review.

- Call \`list_grammar_topics\` first and add to a topic of the language that fits, by its title. Start a new topic only for a grammar point that has none.
- A new topic needs a short \`rule\` in the Meaning language: what the rule is, when it applies, and a table where forms are involved. Give a \`topic\` title in the Learning language, \`english\` (its name in English), \`level\` and a \`group\` in English, such as Cases or Verbs.
- Each exercise is one sentence with one task. Mix the kinds:

| Kind | Write | The user |
|---|---|---|
| Choices | Ich helfe {{dem\\|den\\|der}} Mann. | Picks one; the first is right |
| Typed gap | Du {{fährst}} zu schnell. | Types the missing word |
| Find the mistake | Ich helfe {{den>dem}} Mann. | Taps the wrong word; mark one whole word |
| Word order | ~ Ich gebe dem Mann das Buch. | Puts the words in order; add other right orders after " / " |
| Write | Ich esse Pizza. (Perfekt) => Ich habe Pizza gegessen. | Writes the whole sentence |

- Give every exercise \`meaning\` and a \`why\`: one short sentence naming the rule and the form, e.g. "helfen takes the dative: dem Mann." The user reads it after every answer. Examples take \`text\` and \`meaning\`.
- Write natural, correct sentences at the topic's level, about everyday life. Check every answer twice: a wrong answer key teaches a mistake.

## Saving sentences

A **sentence** is one the user wants to remember, in one of the Learning languages: one they met or needed themselves. It is their own Progress, so every user can save them, Normal users included, and nobody else sees them. In the app they study their sentences one at a time by reading them again, and tap a word to see your note. There is no test and no schedule; the app counts how often they have seen each one.

- Tell the sentence's language from the sentence itself, and pass it as \`language\`. If the user asked for one language and the sentence is really in another of the three, save it in its own language and say so.
- The user gives you a sentence, and maybe where they met it. Check it first. If something was wrong, save the **corrected** sentence with \`create_sentences\` and tell the user in the chat what you changed and why. The wrong version is not kept.
- \`translation\` is one natural translation into the Meaning language, not a literal one. \`source\` is one line on where they met it ("Dinner at Anna's"), when they said.
- \`grammar\` holds 1 to ${MAX_SENTENCE_GRAMMAR} big rules the sentence teaches, each with why it applies here.
- \`words\` holds a note on **every** word, in sentence order, one per occurrence: in "Das ist das Buch." each das gets its own note. Skip punctuation and numbers written in digits; a hyphenated word is one word. The language's section says what counts as one word and when one note covers another word with \`alsoTap\`.
- Each note has \`whyHere\`: \`form\` says why the word looks like this here (case, ending, conjugation, tense), and \`position\` why it sits here and what comes before and after. Word order is explained there. Add \`forms\` for the forms worth knowing ("geht, ging, ist gegangen") and a \`tip\` when there is a good memory trick.
- Link a grammar point or a word's \`whyHere\` to a grammar topic of the same language by its title or id from \`list_grammar_topics\` when one fits. A name that matches no topic refuses the whole call with [grammar_topic_not_found], listing the real ones.
- If any sentence is invalid, nothing is saved: the [invalid_input] message names the sentence and the word without a note. Fix it and send them all again. A sentence the user already has in the language (the same text, ignoring case and the final punctuation) is skipped and listed under "skipped" with its id; that is not an error.
- \`list_sentences\` searches the text, translation, source and each word's base form, ignoring case and accents, so "geben" also finds "gibst". \`read_sentence\` takes an id or the text. A sentence holds no card links: use \`list_cards\` with \`search\` to find cards for its words.
- To change a sentence, \`read_sentence\` first, then send the **whole** sentence to \`update_sentence\`, written as for \`create_sentences\` and checked the same way: every field is replaced, so keep what should stay. It keeps the sentence's id, its language and how often the user saw it. If the new text is another saved sentence, nothing changes and [duplicate_sentence] names that one's id: change or delete that one instead.
- Before \`delete_sentences\`, name the sentences back to the user and ask. It deletes each with its seen count, and lists the ones it cannot find under "notFound".
- How often the user has seen a sentence is counted by the app. No tool sets it.

## Tasks and study time

- \`create_task\`: priority is high, medium (default) or low. Status is the board column: backlog, todo (default), doing or done. \`dueDate\` is YYYY-MM-DD.
- \`log_study_time\`: \`minutes\` from 1 to ${MAX_STUDY_MINUTES}. \`start\` is local time, YYYY-MM-DDTHH:MM; without it the session ends now. Time in the future is refused. It counts toward the topic's daily goal.

## Errors

Every error ends with a code in brackets, and its message says what to do.

| Code | Meaning |
|---|---|
| deck_not_found / topic_not_found / grammar_topic_not_found | The message lists the real names |
| story_not_found / doc_not_found / sentence_not_found | Call \`list_stories\`, \`list_docs\` or \`list_sentences\` to find it |
| duplicate_sentence | The user already has a sentence with that text; the message gives its id |
| invalid_input | Fix the input as the message says. A name used in several languages needs its id |
| too_large | The request was too big to save; send fewer cards or shorter texts per call |
| admin_only | Only an Admin can change the Library, and this user is a Normal user; do not try again |
| internal | Lernzeit could not save it; try again |
`

/** How to write each Learning language's material: its cards, notes, stories and questions. */
const SECTIONS: Record<LanguageCode, string> = {
  de: `## German (de)

Meanings, translations and explanations are in English.

**Cards**

| Field | Rule | Example |
|---|---|---|
| \`text\` | A noun without its article | "Hund" |
| \`gender\` | A noun's article: der, die or das | "der" |
| \`plural\` | With its article | "die Hunde" |
| \`verbForms\` | Infinitive – Präteritum – Perfekt | "gehen – ging – ist gegangen" |
| \`conjugation\` | present, past and perfect, six forms each (ich, du, er/sie/es, wir, ihr, sie) | present: "gehe, gehst, geht, gehen, geht, gehen" |

- No \`nounGender\`, \`feminine\` or \`future\`: German cards are refused with them.
- A plural-only noun ("die Leute") is written with no gender and its plural.

**Notes**

- A noun's \`baseForm\` leaves out the article, and \`gender\` holds it: "Apfel", der.
- Explain case, endings, conjugation and word order: the verb in second place, at the end of a side clause.
- \`alsoTap\` joins a separable verb: the note on steigt in "Er steigt in den Bus ein." has alsoTap ["ein"].

**Stories and questions**

- A1 and A2 stories use the present tense and the Perfekt.
- Questions as in the speaking part of the Goethe or telc exam, at the Bürgeramt or the doctor. Use du for personal questions and Sie for formal situations.
`,
  fr: `## French (fr)

Meanings, translations and explanations are in English.

**Cards**

| Field | Rule | Example |
|---|---|---|
| \`text\` | A noun with its article | "le chien", "l'école" |
| \`nounGender\` | m or f. le and la show it; pick it for l' and les. It may stay out when you are not sure | "f" for "l'école" |
| \`plural\` | Irregular plurals only, with les | "les chevaux" |
| \`feminine\` | An adjective's feminine, when it differs | "belle" for "beau" |
| \`verbForms\` | Infinitive – il form of the present – passé composé, on one line | "aller – va – est allé" |
| \`conjugation\` | present (présent), perfect (passé composé), past (imparfait) and future (futur simple), six forms each (je, tu, il/elle/on, nous, vous, ils/elles). A slash gives both agreements | perfect: "suis allé/suis allée, es allé/es allée, …" |

- No \`gender\`: French cards are refused with one, and with a \`nounGender\` the article contradicts.
- A plural-only noun is written as the word itself: "les vacances". Conditionnel and subjonctif belong in grammar topics, not on cards.

**Notes**

- A noun's \`baseForm\` keeps its article ("la pomme", "l'école"), and \`nounGender\` holds m or f.
- Explain tense and person, agreement, elision, contractions (du, au), the choice of article, and where adjectives and pronouns go.
- An elided piece is its own word, with its apostrophe: l' + école, j' + aime. "aujourd'hui" and "quelqu'un" are one word.
- \`alsoTap\` joins a negation (ne … pas) and est-ce que. A compound tense is two notes (ai, mangé), and so is a reflexive verb (me, lève), with "se lever" as the baseForm of lève.

**Stories and questions**

- A1 stories use the présent; the passé composé comes in at A2.
- Questions as in the speaking part of the DELF. Use tu for personal questions and vous for formal situations.
`,
  en: `## English (en)

Meanings, translations and explanations are in **Modern Standard Arabic**:

- Simple Modern Standard Arabic, never Darija or another dialect, even when the user writes to you in Darija. No vowel marks, unless they tell two meanings apart.
- A card's meaning is short, without "ال" ("كلب"), and a verb's is in the past form ("ذهب"). Separate meanings with the Latin "; ": "رحلة; سفر".
- A story's and a sentence's translation, rules, whys, tips, and a note's \`form\` and \`position\` are in Arabic too, with the English words in **bold**.
- In English: \`text\`, \`baseForm\`, \`forms\`, examples, \`partOfSpeech\`, a topic's \`group\`, tags and deck names.

**Cards**

| Field | Rule | Example |
|---|---|---|
| \`text\` | The bare word: no the, a or an, and no to | "dog", "go" |
| \`plural\` | Irregular plurals only | "children" |
| \`verbForms\` | Every verb, regular ones too | "go – went – gone" |

- No \`gender\`, \`nounGender\`, \`feminine\` or \`conjugation\`: English cards are refused with them.
- American spelling, like the voice. A plural-only noun is written as the word itself: "scissors".

**Notes**

- Explain the tense and why it is used here, the -s of he/she/it, do/does/did, articles, irregular plurals, prepositions and word order.
- A contraction or a possessive is one word: don't, it's, John's.
- \`alsoTap\` joins a phrasal verb, split or not: the note on look in "look it up" has alsoTap ["up"] and the baseForm "look up".

**Stories and questions**

- A1 stories use the present simple and continuous; the past simple comes in at A2.
- Questions as in the speaking part of the IELTS or the Cambridge exams.
`,
}

/** The guide for one Learning language: the common part and that language's section. A prompt attaches it. */
export function guideFor(language: LanguageCode): string {
  return `${COMMON}\n${SECTIONS[language]}`
}

/** Everything an AI needs to use the Lernzeit tools well, in every language: served as the resource. */
export const GUIDE = `${COMMON}\n${SECTIONS.de}\n${SECTIONS.fr}\n${SECTIONS.en}`
