# Training

**Train** is a group of four features on the web: **Genders**, **Story recall**, **Speak** and **Sounds**. Each trains one skill that reading and flashcards leave out, with the material that is already in Lernzeit. They are extras: the day plan does not ask for them. Once every step of the plan is done, Today offers one of them, the one used longest ago that is on, has something to practise and was not used today.

They are in the sidebar and the phone's menu under **Train**, and each can be turned off in **Settings → Features**. Each follows the current [Learning language](languages.md), and a round you started stays in its language. The Android app does not have them.

| | Trains | Needs | German | French | English |
|---|---|---|---|---|---|
| **Genders** `/genders` | The article of a noun, by its ending | Nouns with a gender in the decks | Yes | Yes | No: English nouns have no gender, and the page says so |
| **Story recall** `/recall` | Recalling words inside a story | A story marked as read | Yes | Yes | Yes |
| **Speak** `/speak` | Speaking about a Question without stopping | A Question | Yes | Yes | Yes |
| **Sounds** `/sounds` | Hearing two similar sounds apart | A voice of the language in the browser | 3 contrasts | 4 | 4 |

## What is saved, and where

| | Saved | Where |
|---|---|---|
| Genders | Each answer, in the noun's gender score, the one grammar drills use too | Progress: it syncs |
| Story recall | Per story: when, and how many words were right, in another form, and asked | This browser only |
| Speak | Per Question: when, how long each take was, and how it felt. An answer you type at the end is kept with your other answers in Questions | This browser only; the typed answer is Progress and syncs |
| Sounds | Per contrast: how many were right and asked, with new words counted apart | This browser only |

- **This browser only** means Dexie's `meta` table ([localProgress.ts](../src/data/localProgress.ts)). It never syncs and is not in backups. Signing out and **Reset my Progress** clear it.
- **None of them changes when a flashcard comes back.** The ratings in Review do that.
- **Study time** counts like the feature each belongs to: Genders and Sounds as grammar practice, Story recall as reading, Speak as question practice. The same switches in Settings turn it off, and a day with only Train counts for the streak on Today.

## Genders

The page lists the rules your own nouns follow, such as *-ung → die* or *-eau → le*. A rule is listed once at least 3 of your nouns follow it, with example nouns, the number of exceptions and how many you know. **Start mixed round** mixes all rules; a tap on a rule practises that one.

A round asks up to 12 nouns, answered by tap or keys. About a third break a rule or have none, so an answer is never sure. Feedback marks the ending in the gender's colour. A noun you miss comes back in the round. The end shows how many were right the first time, how many *new* nouns that follow a rule were right, and the rule to practise next.

**Limits**

- The card is always right. A noun that does not follow its ending is shown as an exception.
- Rules are "almost always" or "usually" right. In the Starters, *-ung* is right for 11 of 11 nouns, *-e* for 60 of 69 and *-er* for 22 of 33 ([genderRules.ts](../packages/core/src/genderRules.ts) has the count for every rule). German *-el* and *-en* and French *-on* are left out, because they are right too seldom.
- Plurals and nouns of several words are not asked. Words for people do not count for *-e* and *-er*.
- French nouns in *l'* are asked without the article.

## Story recall

It takes a story you have marked as read and leaves out up to 10 words: nouns, verbs and adjectives that are on exactly one card, asked by the card's meaning. The words you are learning come first. The story seen longest ago is offered first, and one seen today last, because tomorrow asks more of memory.

You type the word as the story has it. The right word in another form (*gehen* for *ging*) is told apart from a miss. Feedback shows the whole sentence with its audio, and **Why this form?** where the story has a note or the card holds the form. A missed word comes back in the round. The end shows how many you recalled, links the missed words to their cards, and offers one next step.

**Limits**

- A story needs at least 3 words that can be left out.
- Helper verbs, split verbs (*steht … auf*), names, and words that are spelled like their meaning are never left out.
- Only 11 of the 115 German Starter stories have word notes, so **Why this form?** is often missing in German. All 13 French and all 13 English ones have some.
- Leaving a round early saves no result.

## Speak

You see a Question from [Questions](questions.md), one never answered first, and think for 60 seconds. Then you answer it out loud three times, each time in less time:

| Level of the Question | Take 1 | Take 2 | Take 3 |
|---|---:|---:|---:|
| A1, or none | 60 s | 45 s | 30 s |
| A2 | 90 s | 60 s | 45 s |
| B1 and up | 120 s | 90 s | 60 s |

After take 1 you compare with your own saved answer, or else the suggested one. At the end the first and last take play side by side, you say whether the last one said more, the same or less, and you can write your answer down. **Same time each take** gives every take the first one's time, to work on mistakes instead of speed. **Finish here** ends after any take.

**Your voice stays on the device.** A recording is held in the page's memory only. It is never saved or sent, and it is gone when you leave. The microphone is released after each take, when the tab is hidden and on leaving. **Record my voice** can be turned off, and without a microphone the timer works alone.

**Limits**

- Nothing checks what you said. You judge yourself.
- A take under 1 second does not count, and one during which the tab was hidden is offered again.
- Text typed at the end is lost if you leave through the menu.

## Sounds

Two words differ in one sound: *Bruder* or *Brüder*. You hear one and pick which it was. There are 11 contrasts with 8 pairs each. A round has 16 questions: 12 with feedback, from 6 pairs, then 4 without, from the 2 pairs kept apart as new words. So the end can show whether your ear carries over to words you did not train.

The words are said by the browser's own voices of the language, a different one for each question when there are several. **These sound the same to me** is not counted, and the round goes on without that voice if there is another. Regional accents that may say a pair alike are used only when nothing else is installed. Without the internet, only voices that work offline are used.

**Limits**

- The voices are computer voices, and they differ from one device to the next. The app cannot tell whether a voice says a pair clearly.
- With one voice on the device, the page says so.
- German *ch* / *sch* is left out: *Kirche* / *Kirsche* is the only pair of common words. English *pen* / *pin* is left out, because many Americans say both alike.

### Hear before release

**Nobody has listened to these pairs yet.** A person has to hear all 88 in real voices. Start with these, which are the most likely to fail:

| Language | Pairs |
|---|---|
| German | *Tour / Tür*, *wurde / würde*, *fordern / fördern*, *Beet / Bett*, *Höhle / Hölle* |
| French | All pairs of *on or an* and *in or an*; *dessus / dessous*, *dessert / désert*, *cesse / seize*, *chausse / chose*, *bu / bout* |
| English | *cup / cub*, *cap / cab*, *rip / rib*, *leaf / leave*, *proof / prove*, *belief / believe*, *pill / bill*, *spell / spill* |

Check too that the two words of a pair, played one after the other after an answer, have a clear pause between them.

Delete a pair that fails from [soundPairs.ts](../packages/core/src/soundPairs.ts). A contrast with fewer than 6 pairs to train or 2 new ones needs a replacement, because the tests hold it to those numbers.

## What research says

The features are **based on research into** learning a second language. None is proven: Lernzeit itself was not tested. Most of the papers were checked by their abstract only.

**Genders.** For French, studies found that learning ending rules, with feedback, helps learners choose the right gender: [Presson et al. 2014](https://doi.org/10.1017/S0142716412000550), and [Lyster 2004](https://doi.org/10.1017/S0272263104263021) with 179 pupils. In a dictionary of 9,961 French nouns, about 80% had an ending that predicts the gender: [Lyster 2006](https://doi.org/10.1017/S0959269506002304). For German, endings are a useful clue, but we know of no study that tested this kind of practice.

**Story recall.** Recalling words helps you remember them, better than rereading on average: [Rowland 2014](https://doi.org/10.1037/a0037559). Studies of recall inside stories have had mixed results. [Barcroft 2015](https://doi.org/10.1111/flan.12139) found more learning when 74 learners wrote the word while reading. [Van den Broek et al. 2022](https://doi.org/10.1111/cogs.13135) found recall inside a story worse than a helpful context, or equal once feedback was added. Neither tested gaps in a story read on an earlier day.

**Speak.** In small studies, repeating the same talk made speech more fluent. It does not reliably make it more correct: [Nation 1989](https://doi.org/10.1016/0346-251X(89)90010-9), [de Jong & Perfetti 2011](https://doi.org/10.1111/j.1467-9922.2010.00620.x), [Boers 2014](https://doi.org/10.1177/0033688214546964). Shrinking time helped fluency most, while constant time gave modest gains in accuracy and complexity: [Thai & Boers 2016](https://doi.org/10.1002/tesq.232), 20 students. That is why **Same time each take** exists. No study of takes as short as 30 to 60 seconds was found.

**Sounds.** Practice with similar sounds helps people hear the difference: [Logan et al. 1991](https://doi.org/10.1121/1.1894649), with six listeners, and [Lively et al. 1994](https://doi.org/10.1121/1.410149), where the gains were kept for months. Most studies used recorded people; early studies with computer voices are promising, and one found that the gain did not carry over to new words ([Vlahou et al. 2026](https://doi.org/10.12688/openreseurope.24222.1)). Many voices are not clearly better than one ([Brekelmans et al. 2022](https://doi.org/10.1016/j.jml.2022.104352)). No study of a browser's voices was found.

## Where things live

| Part | Rules, tested | Pages |
|---|---|---|
| Genders | [genderRules.ts](../packages/core/src/genderRules.ts) | [src/features/genders/](../src/features/genders) |
| Story recall | [storyRecall.ts](../packages/core/src/storyRecall.ts) | [src/features/recall/](../src/features/recall) |
| Speak | [speakRounds.ts](../packages/core/src/speakRounds.ts), [recorder.ts](../src/lib/recorder.ts) | [src/features/speak/](../src/features/speak) |
| Sounds | [soundPairs.ts](../packages/core/src/soundPairs.ts) | [src/features/sounds/](../src/features/sounds) |
| Which one Today offers | `extraPractice` in [activity.ts](../packages/core/src/activity.ts) | [ExtraPractice.tsx](../src/features/today/ExtraPractice.tsx) |
