# Second check of the French Starter

An independent check of every item that [audit-2026-12-26.md](audit-2026-12-26.md) added or changed in `public/starter/french.json`: 22 Decks, 362 cards and 24 changed ones, 8 new Stories and the word notes of the 5 old ones, 12 Questions, 14 new grammar topics and the changes in the 7 old ones. All were read, and compared with the version before the audit.

No item was deleted and no id changed, so the counts stay: 49 Decks, 885 cards, 13 Stories, 28 Questions, 21 grammar topics, 298 nouns with a gender. No spelling, gender, feminine, plural or verb form had to be corrected.

## Changes

In a rule, "before" and "after" show only the part that changed.

| Id | Field | Before | After | Why |
| --- | --- | --- | --- | --- |
| fr-3104 (d'abord) | english | first | first, first of all | "first" alone was also the whole meaning of *premier*, so English to French had two right answers. |
| fr-3279 (premier) | english | first | first, 1st | Same clash with *d'abord*. |
| fr-3258 (léger) | english | light | light, not heavy | "light" alone was also the whole meaning of *la lumière*. |
| fr-3298 (l'orange) | english | orange | orange, an orange | "orange" alone was also the whole meaning of the colour *orange* (fr-1084). |
| fr-3201 (se promener) | english | to go for a walk | to stroll, to go for a walk | *faire une promenade* (fr-3197) had exactly the same meaning, so English to French had two right answers. |
| fr-3128 (elles) | english | they (only women or girls) | they (all feminine) | *elles* is also used for things (*les clés : elles sont ici*), not only for women or girls. |
| fr-3358 (quitter) | english | to leave (not: to quit) | to leave (not: to quit doing something) | "not: to quit" was untrue: *quitter son travail* is to quit a job. Only "to quit doing" is wrong (*arrêter de*). |
| fr-3308 (l'huile) | emoji | 🫒 | (none) | The picture shows an olive, so picture to word asked for *l'olive*. |
| fr-3348 (la librairie) | emoji | 📚 | (none) | A pile of books fits *la bibliothèque* as well: the very mix-up this card is about. |
| fr-grammar-05 | drill | {"kind":"verbs","tense":"perfect"} | (none) | The drill asks every verb, so also *aller* and *venir* with être, which this topic does not teach yet. |
| fr-grammar-06 | drill | (none) | {"kind":"verbs","tense":"perfect"} | Moved here: after this topic both avoir and être are known. |
| fr-grammar-08-03 | why | Prendre loses its d in the plural, and doubles the n: ils prennent. | Prendre loses its d in the plural, and doubles the n with ils: ils prennent. | Only *ils* doubles the n: *nous prenons, vous prenez*. |
| fr-grammar-09-06 | text | Il {{faut\|doit\|est}} réserver une table. | Il {{faut\|a\|est}} réserver une table. | *Il doit réserver une table* is correct French, so there were two right choices. |
| fr-grammar-09-09 | text | Je veux un thé. (more polite) => Je voudrais un thé. | Je veux un thé. (more polite) => Je voudrais un thé. / J'aimerais un thé. | Both are right and polite. |
| fr-grammar-10-06 | text | {{Où>Quand}} est-ce que tu arrives ? – À midi. | {{Où>Quand/À quelle heure}} est-ce que tu arrives ? – À midi. | *À quelle heure* fits the answer "À midi" just as well. |
| fr-grammar-11 | rule | For an amount you do not count, | For an amount you do not say exactly, | *Des légumes* can be counted; what matters is that the amount is not given. |
| fr-grammar-11 | rule | beaucoup **de** gens. | beaucoup **de** gens. After **être** nothing changes: ce n'est pas **du** pain. | As stated, the rule gave the wrong "ce n'est pas de pain". |
| fr-grammar-12 | rule | à **l'**école. | à **l'**école.<br>- A masculine country that starts with a vowel takes **en**: en Irak. | As stated, the table gave the wrong "au Irak". |
| fr-grammar-12-09 | text | ~ Ce soir nous mangeons chez mes parents. / Nous mangeons chez mes parents ce soir. | ~ Ce soir nous mangeons chez mes parents. / Nous mangeons chez mes parents ce soir. / Nous mangeons ce soir chez mes parents. | A third right word order was refused. |
| fr-grammar-12-10 | text | I live in Morocco. => J'habite au Maroc. | I live in Morocco. => J'habite au Maroc. / Je vis au Maroc. | *Vivre* is taught in this Starter (fr-3230) and is right here. |
| fr-grammar-13 | rule | - Some feminines are special: | - An adjective that ends in -s or -x takes no extra -s: des hommes heureux.<br>- Some feminines are special: | "Add -s for plural" gave the wrong "heureuxs". |
| fr-grammar-15 | rule | - Le and la become **l'** before a vowel: je **l'**aime. | - Before a vowel, le and la become **l'**, me **m'** and te **t'**: je **l'**aime, il **m'**attend.<br>- In an order without ne … pas, the pronoun comes after the verb: appelle-**le** ! | The topic's own example has *m'attendre*, and "before the verb" is not true of such orders. |
| fr-grammar-16 | rule | - Only être has a special stem: **ét-** → j'étais. | - Only être has a special stem: **ét-** → j'étais.<br>- Verbs in -ger and -cer: je man**ge**ais, but nous man**gi**ons; je commen**ç**ais, but nous commen**ci**ons. | As stated, the rule gave the wrong "nous mangeions", and the drill asks these forms. |
| fr-grammar-16-03 | text | Il {{faisait}} beau hier. (faire) | Il {{faisait}} beau hier. (faire, imparfait) | *Il a fait beau hier* is right too; the hint now names the tense. |
| fr-grammar-16-05 | text | Il y {{avait}} beaucoup de monde. (avoir) | Il y {{avait}} beaucoup de monde. (avoir, imparfait) | *Il y a eu beaucoup de monde* is right too; the hint now names the tense. |
| fr-grammar-17-03 | text | Les enfants {{se\|les\|leur}} brossent les dents. | Les enfants {{se\|s'\|sont}} brossent les dents. | *Les enfants leur brossent les dents* is correct French, and "their teeth" points to it. |
| fr-grammar-18-04 | text | Ce gâteau est {{meilleur\|plus bon\|mieux}} que l'autre. | Ce gâteau est {{meilleur\|plus bon\|bien}} que l'autre. | *Ce gâteau est mieux que l'autre* is said and accepted, so *mieux* is not a safe wrong choice. |
| fr-grammar-19 | rule | voir → **verr-**. | voir → **verr-**, devoir → **devr-**, vouloir → **voudr-**. Verbs like appeler and acheter change too: j'**appellerai**, j'**achèterai**. | The topic uses *appellerai* three times, but its rule gave the wrong "appelerai". *Devr-* and *voudr-* are needed for the conditionnel. |
| fr-grammar-19-01 | text | Demain, il {{fera\|faisait\|fait}} chaud. | Demain, il {{fera\|faisait\|a fait}} chaud. | *Demain, il fait chaud* is normal French for a forecast. |
| fr-grammar-19-09 | text | ~ Je finirai ce travail demain. / Demain je finirai ce travail. | ~ Je finirai ce travail demain. / Demain je finirai ce travail. / Je finirai demain ce travail. | A third right word order was refused. |
| fr-grammar-21-01 | text | Je {{voudrais\|voulais\|veux}} réserver une chambre, s'il vous plaît. | Je {{voudrais\|voudrait\|voudriez}} réserver une chambre, s'il vous plaît. | *Je voulais réserver…* is polite French too, and *je veux* is correct grammar. |
| fr-grammar-21-01 | why | A polite request: je voudrais. | A polite request, and with je the ending is -ais: je voudrais. | Fits the new choices. |
| fr-grammar-21-09 | text | Je veux un café. (more polite) => Je voudrais un café. | Je veux un café. (more polite) => Je voudrais un café. / J'aimerais un café. | The topic teaches *j'aimerais* as well. |
| fr-grammar-21-09 | why | Vouloir in the conditionnel is polite. | The conditionnel makes the request polite. | Fits both answers. |
| fr-story-10, note on "jamais" | alsoTap | ["ce"] | ["n'"] | The negation is *n' … jamais*; *ce* is "it". |
| fr-story-12, note on "dizaine" | tip | **-aine** means "about": **une vingtaine**, about twenty. | **-aine** often means "about": **une vingtaine**, about twenty. | *Une douzaine* is normally exactly twelve. |
| fr-story-09, note on "voulait" | rule | Wishes and feelings in the past take the **imparfait**. | Wishes and feelings in the past usually take the **imparfait**. | *J'ai voulu, j'ai eu peur* are right too. |
| fr-story-07, note on "chez" | rule | **chez** goes before a person, never before a place. | **chez** goes before a person: at that person's home or practice. | "Never before a place" was untrue: *chez Ikea, chez Renault*. |
| fr-story-06, note on "de" | rule | After **pas**, **un** and **une** become **de**. | After **pas**, **un** and **une** usually become **de**. | Not after être: *ce n'est pas un chien*. |
| fr-story-01, note on "gentils" | rule | An adjective takes **-s** with a plural noun. | Most adjectives take **-s** with a plural noun. | *beaux, heureux* do not. |

`fr-grammar-05`, `fr-grammar-06` and the note in `fr-story-01` belong to items that were there before the audit. In a Library that has them already, an Admin sets the drill on `fr-grammar-06`, not on `fr-grammar-05` as the audit's table says.

## Still in doubt

- **Meanings with a hint in brackets.** The answer check wants the hint typed too: "you" is marked wrong for *tu*, "you (informal)". 33 new and 18 old word cards have no meaning without brackets. This is better solved in `checkMeaning` (`packages/core/src/answer.ts`) than on the cards, and was left alone here.
- **fr-3113 *quand*** means "when", like the older question word fr-1113. Kept, because "when it rains" is a use of its own, but it could be deleted (then 884 cards).
- **fr-3356 *rester en contact*, fr-3357 *passer un examen*:** the verb table holds only *reste* and *passe*. A User who types *reste en contact* in the verb drill may be marked wrong.
- **fr-3295 *le lave-linge*:** the plural is *les lave-linge*; the 1990 spelling *les lave-linges* is right too, but is not on the card.
- **fr-3327 *l'entretien*** means "interview" for a job only. A press interview is *une interview*.
- **fr-3361 *l'occasion*:** the example *C'est une bonne occasion* can also mean "It's a good bargain".
- **Pictures** that hint at another word: 🗣️ for *la tête*, 🧊 for *le frigo*, 🍂 for *tomber*, 🏘️ for *le voisin*.
- **Style in *Le boulanger de nuit*:** *Il faudrait que je guérisse vite* and *tout sentait déjà bon* are correct. *Il faut vite que je guérisse* and *ça sentait déjà bon* are more usual in speech.
- **Near-synonyms** (*puis* and *ensuite*, *habiter* and *vivre*) are still marked wrong when the other one is typed, as the audit says.
