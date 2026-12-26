# Second check of the German Starter, 26 December 2026

A second, independent reading by Claude of everything the [audit](audit-2026-12-26.md) added or changed in `public/starter/german.json`, against the version before it: 17 Decks, 265 new and 139 changed cards, 8 new and 3 changed stories, 6 new and 44 changed Questions, 4 new and 6 changed grammar topics. No native speaker and no dictionary was consulted.

Nothing was deleted and no id was changed, so the counts stay 69 Decks, 1163 cards, 115 stories, 50 Questions and 31 grammar topics.

## Changes

| Id | Field | Before | After | Why |
| --- | --- | --- | --- | --- |
| de-1111 | conjugation.present | finde statt, findest statt, findet statt, finden statt, findet statt, finden statt | –, –, findet statt, –, –, finden statt | Only the third person exists with this meaning, as on *passieren*; the drill asked for the other persons. |
| de-1111 | conjugation.past | fand statt, fandest statt/fandst statt, fand statt, fanden statt, fandet statt, fanden statt | –, –, fand statt, –, –, fanden statt | Only the third person exists with this meaning, as on *passieren*; the drill asked for the other persons. |
| de-1111 | conjugation.perfect | habe stattgefunden, hast stattgefunden, hat stattgefunden, haben stattgefunden, habt stattgefunden, haben stattgefunden | –, –, hat stattgefunden, –, –, haben stattgefunden | Only the third person exists with this meaning, as on *passieren*; the drill asked for the other persons. |
| de-1128 | conjugation.present | stimme, stimmst, stimmt, stimmen, stimmt, stimmen | –, –, stimmt, –, –, stimmen | *ich stimme* does not exist with the meaning "to be right, to be true" (only "to vote", "to tune"). |
| de-1128 | conjugation.past | stimmte, stimmtest, stimmte, stimmten, stimmtet, stimmten | –, –, stimmte, –, –, stimmten | *ich stimme* does not exist with the meaning "to be right, to be true" (only "to vote", "to tune"). |
| de-1128 | conjugation.perfect | habe gestimmt, hast gestimmt, hat gestimmt, haben gestimmt, habt gestimmt, haben gestimmt | –, –, hat gestimmt, –, –, haben gestimmt | *ich stimme* does not exist with the meaning "to be right, to be true" (only "to vote", "to tune"). |
| de-1136 | conjugation.present | backe, backst, backt, backen, backt, backen | backe, backst/bäckst, backt/bäckt, backen, backt, backen | *du bäckst, er bäckt* is just as right and was marked wrong. |
| de-1123 | conjugation.present | habe, hast, hat, haben, habt, haben | habe Angst, hast Angst, hat Angst, haben Angst, habt Angst, haben Angst | The verb is *Angst haben*: the drill took *habe* and refused *habe Angst*. Now like *spazieren gehen*. |
| de-1123 | conjugation.past | hatte, hattest, hatte, hatten, hattet, hatten | hatte Angst, hattest Angst, hatte Angst, hatten Angst, hattet Angst, hatten Angst | The verb is *Angst haben*: the drill took *habe* and refused *habe Angst*. Now like *spazieren gehen*. |
| de-1123 | conjugation.perfect | habe gehabt, hast gehabt, hat gehabt, haben gehabt, habt gehabt, haben gehabt | habe Angst gehabt, hast Angst gehabt, hat Angst gehabt, haben Angst gehabt, habt Angst gehabt, haben Angst gehabt | The verb is *Angst haben*: the drill took *habe* and refused *habe Angst*. Now like *spazieren gehen*. |
| de-1123 | verbForms | haben – hatte – hat gehabt | Angst haben – hatte Angst – hat Angst gehabt | The verb is *Angst haben*: the drill took *habe* and refused *habe Angst*. Now like *spazieren gehen*. |
| de-1116 | english | to start (doing) something | to start with | *anfangen mit* + noun is "start with", as in the example and the grammar topic; "start doing" is *anfangen zu*. |
| de-1190 | exampleDe | Ich nehme Saft gegen den Husten. | Der Husten wird langsam besser. | *Saft* alone is juice; the medicine is *Hustensaft*. |
| de-1190 | exampleEn | I'm taking syrup for the cough. | The cough is slowly getting better. | Goes with the new example. |
| de-1254 | exampleEn | The head chef is cooking himself today. | The head chef is doing the cooking himself today. | "is cooking himself" reads as if he cooks his own body. |
| cb973eeb-6110-48bc-a393-65c48a127cb1 | exampleEn | We are going out on the lake by boat. | We are taking a boat ride on the lake. | *auf dem See* (dative) is on the lake; "out on the lake" would be *auf den See*. |
| question-0020 | words[4] | kein Sport | keinen Sport | *Ich treibe keinen Sport*: accusative. |
| question-0045 | words[3] | dabei haben | dabeihaben | Spelling: one word. |
| de-grammar-01-09 | text | Wann beginnt der Kurs? (10 Uhr) => Um zehn Uhr. / Der Kurs beginnt um zehn Uhr. / Um 10 Uhr. / Der Kurs beginnt um 10 Uhr. | Wann beginnt der Kurs? (10 Uhr) => Um zehn Uhr. / Der Kurs beginnt um zehn Uhr. / Er beginnt um zehn Uhr. / Um zehn. / Um 10 Uhr. / Der Kurs beginnt um 10 Uhr. / Er beginnt um 10 Uhr. | *Er beginnt …* and *Um zehn* are natural right answers. |
| de-grammar-02 | rule | Many verbs always go with one preposition, and it is often not the English one. | Many verbs go with a fixed preposition, and it is often not the English one. Another preposition can change the meaning: sich freuen **auf** / **über** (look forward to / be happy about). | "always one" was false: the table itself has *sprechen über* and *sprechen mit*. |
| de-grammar-03-05 | text | Ich gehe in die Stadt, {{um\|für\|ohne}} Schuhe zu kaufen. | Ich gehe in die Stadt, {{um\|für\|damit}} Schuhe zu kaufen. | *ohne Schuhe zu kaufen* is correct German too; only one choice may fit. |
| de-grammar-03-06 | text | Er geht, {{ohne\|um\|für}} Tschüss zu sagen. | Er geht, {{ohne\|für\|mit}} Tschüss zu sagen. | *um Tschüss zu sagen* is correct German too; only one choice may fit. |
| de-grammar-03-09 | text | Ich spare. Ich möchte reisen. (um … zu) => Ich spare, um zu reisen. | Ich spare. Ich möchte reisen. (um … zu) => Ich spare, um zu reisen. / Ich spare, um reisen zu können. / Um zu reisen, spare ich. / Um reisen zu können, spare ich. | These are right answers too. |
| de-grammar-04 | rule | - Deshalb and trotzdem count as position 1, so the verb follows at once, then the subject. | - At the start, deshalb and trotzdem count as position 1, so the verb follows at once, then the subject. They can also come after the verb: *Ich arbeite **trotzdem**.* | Not always position 1: *Die beiden Frauen tranken trotzdem lange Tee* is in our own story. |
| grammar-011-14 | text | ~ Ich lege das Buch auf den Tisch. / Das Buch lege ich auf den Tisch. | ~ Ich lege das Buch auf den Tisch. / Das Buch lege ich auf den Tisch. / Auf den Tisch lege ich das Buch. | The third order is right too. |
| de-story-06 | text | Ich hatte ihn im Laden stehen lassen | Ich hatte den Schirm im Laden stehen lassen | After "Er ist letztes Jahr gestorben", *ihn* reads as the husband: she left him in the shop. |
| de-story-06 | translation | I had left it in the shop | I had left the umbrella in the shop | After "Er ist letztes Jahr gestorben", *ihn* reads as the husband: she left him in the shop. |
| de-story-06 | note *wäre*, sentence | Ich hatte ihn im | Ich hatte den Schirm im | Same sentence as in the text. |
| de-story-06 | note *Deshalb*, rule | **Deshalb** is position 1 | At the start, **deshalb** is position 1 | True only at the start of the sentence. |
| de-story-05 | text | Um kurz vor Mitternacht | Kurz vor Mitternacht | *um kurz vor* doubles the preposition; standard German is *kurz vor Mitternacht*. |
| de-story-05 | note *gelaufen*, sentence | Um kurz vor | Kurz vor | Same sentence as in the text. |
| de-story-05 | note *vergessen*, why | So the participle looks like the infinitive | Here the participle looks just like the infinitive | It does not follow from *ver-*: *verkaufen – verkauft*. |

Four of these correct values that the audit gives in its own lists: `cb973eeb…` (*Boot*), `grammar-011-14`, `question-0020` and `question-0045`. Whoever applies those lists by hand should take the values from here.

## Still in doubt

Left as they are; a native speaker or a dictionary should decide.

- **de-1250 der Stock**, plural *die Stockwerke*: commonly taught, but strictly the plural of *das Stockwerk*. With numbers it is *vier Stock*.
- **de-1261 der Rat**, plural *die Ratschläge*: commonly taught, but strictly the plural of *der Ratschlag*; *Rat* (advice) has none of its own.
- **de-1224 der Balkon**: *die Balkons* is as right as *die Balkone*. The card holds only one plural.
- **de-1143 leihen**, "to borrow": clearest as *sich (etwas) leihen*. The example shows only "to lend".
- **de-1050** *Ich bin gegen Penizillin allergisch*: right; *allergisch gegen Penizillin* is at least as common.
- **de-1205** *aufs Amt*: right; *zum Amt* is also common and more neutral in some regions.
- **grammar-005-14**: *Ich gebe das Buch dem Mann* is possible when *dem Mann* is stressed. It is still refused, because the exercise teaches the normal order.
- **4009b20e… nach**: the example has *nach* twice, once in the fixed phrase *nach Hause*, which is not the "to (a city or country)" on the card.
