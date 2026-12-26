# Second check of the English Starter, 26 December 2026

A second check of every item of `public/starter/english.json` that is new or changed since the snapshot `before-audit-2026-12-26` (see [audit-2026-12-26.md](audit-2026-12-26.md)): 351 new cards and the changed ones, 8 new stories, the word notes of all 13, 12 Questions and 22 grammar topics. Another Claude agent did it, not a native speaker.

No item was deleted and no id was changed, so the counts stay 48 Decks, 877 cards, 13 stories, 28 Questions and 22 grammar topics.

## Changes

45 fields were changed.

| Id | Field | Before | After | Why |
| --- | --- | --- | --- | --- |
| en-3009 | english | حقا؟ أخبرني أكثر! | حقا؟ أخبرني بالمزيد! | "أخبرني أكثر" copies the English word for word. |
| en-3021 | english | هل فهمت ذلك جيدا؟ | هل فهمت ذلك بشكل صحيح؟ | "correctly" is not "well" (جيدا). |
| en-3081 | english | هل هو بعيد من هنا؟ | هل هو بعيد عن هنا؟ | The usual preposition after بعيد is عن. |
| en-3106 | english | شغل | شغل; أشعل | A light is أشعل; شغل is for a machine. |
| en-3106 | exampleEn | شغل الضوء من فضلك. | أشعل الضوء من فضلك. | Natural verb with ضوء, and the same root as on the card "light" (الضوء مشتعل). |
| en-3140 | exampleDe | I meet my friends on Saturday. | I meet my friends on Saturdays. | The present simple here is a habit, so "on Saturdays". |
| en-3140 | exampleEn | ألتقي بأصدقائي يوم السبت. | ألتقي بأصدقائي أيام السبت. | Follows the English. |
| en-3169 | english | كان من الأفضل أن | من الأفضل أن; ينبغي أن | With كان it means "should have", not "should". |
| en-3191 | exampleEn | أحب الفاكهة، مثلا التفاح. | أحب الفاكهة، كالتفاح مثلا. | Natural word order in Arabic. |
| en-3214 | exampleDe | These shoes are new. | These books are new. | The Arabic had a singular (هذا الحذاء), so the example did not show هذه for a plural. |
| en-3214 | exampleEn | هذا الحذاء جديد. | هذه الكتب جديدة. | Now shows the meaning on the card. |
| en-3225 | english | بما يكفي; كاف | كاف; بما يكفي | The sense of the example comes first. |
| en-3225 | partOfSpeech | adverb | determiner | In "enough food" it is a determiner. |
| en-3225 | tags | A2, adverb | A2, determiner | Follows the Kind. |
| en-3227 | partOfSpeech | adverb | determiner | In "less sugar" it is a determiner. |
| en-3227 | tags | A2, adverb | A2, determiner | Follows the Kind. |
| en-3227 | exampleEn | كل سكرا أقل. | تناول سكرا أقل. | Without vowel marks كل reads as "every". |
| en-3317 | exampleEn | مفاتيحي على الأرضية. | مفاتيحي على الأرض. | Arabic says على الأرض for things lying on the floor. |
| en-story-12 | translation | منذ ثلاثين سنة كان مارتن يصنع خبز القرية. | كان مارتن يصنع خبز القرية منذ ثلاثين سنة. | The old order can be read as "thirty years ago". |
| en-story-12 | translation | وعندما يستيقظ الآخرون تكون رائحة الشارع كله رائعة. | وعندما كان الآخرون يستيقظون كانت رائحة الشارع كله رائعة. | The English is in the past. |
| en-story-08 | translation | ورن الجرس. | ودق الجرس. | رن is what the bell does; a person دق الجرس. |
| en-story-08 | note "rang" translation | رن | دق (الجرس) | Same error in the word note. |
| en-story-08 | note "gave" translation | أعطى | أعطوا | The subject is "they"; the text has أعطوه. |
| en-story-08 | note "back" translation | عاد | عودا | An order to two people, as in the text. |
| en-story-09 | note "stopped" grammar.rule | الفعل القصير يضاعف الحرف الأخير قبل **-ed**. | إذا انتهى فعل قصير بحرف علة واحد ثم حرف ساكن واحد، نضاعف الحرف الأخير قبل **-ed**. | Not true for every short verb: rained, helped, cooked. |
| en-story-01 | note "called" translation | اسمه | اسمها | The cat is feminine in the translation (اسم القطة). |
| en-story-01 | note "called" tip | **is called** = اسمه. | **is called** = اسمه أو اسمها. | Same. |
| en-story-01 | note "sleeps" translation | ينام | تنام | The translation has لاكي تنام. |
| en-grammar-05-07 | text | I read a book. (now) => I am reading a book. / I'm reading a book. | I read a book. (now) => I am reading a book. / I'm reading a book. / I am reading a book now. | Refused a right answer that uses the word in the prompt. Old text. |
| en-grammar-07-09 | text | There is a problem. (negative) => There isn't a problem. / There is not a problem. | There is a problem. (negative) => There isn't a problem. / There is not a problem. / There is no problem. | Refused a right answer. |
| en-grammar-16-07 | text | ~ This is the oldest house in the village. | ~ This is the oldest house in the village. / This house is the oldest in the village. | The same words make a second right sentence. |
| en-grammar-17-04 | text | {{While\|During\|Because}} we were waiting, we drank coffee. | {{While\|During\|For}} we were waiting, we drank coffee. | "Because we were waiting" is right English too. |
| en-grammar-17-05 | meaning | كانت تقود إلى البيت في السادسة. | كانت تقود السيارة إلى البيت في السادسة. | قاد needs its object. |
| en-grammar-17-08 | text | I am working. (at five yesterday) => I was working at five yesterday. / At five yesterday I was working. / Yesterday at five I was working. | I am working. (at five yesterday) => I was working at five yesterday. / At five yesterday I was working. / Yesterday at five I was working. / I was working yesterday at five. | Refused a right order. |
| en-grammar-18-05 | text | Have you {{ever\|never\|yet}} ridden a horse? | Have you {{ever\|for\|ago}} ridden a horse? | "Have you never ridden a horse?" is right English too. |
| en-grammar-18-09 | text | I ate breakfast. (present perfect, with already) => I have already eaten breakfast. / I've already eaten breakfast. | I ate breakfast. (present perfect, with already) => I have already eaten breakfast. / I've already eaten breakfast. / I have eaten breakfast already. | Refused a right order. |
| en-grammar-18-09 | why | already بين have والتصريف الثالث. | المكان المعتاد لـ already هو بين have والتصريف الثالث. | Already can also stand at the end. |
| en-grammar-20 | rule | إذا جاء بعده فاعل آخر يمكن أن نحذفه: | إذا جاء بعد who أو which أو that فاعل آخر يمكن أن نحذف الاسم الموصول: | Not true for where and whose, which are in the table above it. |
| en-grammar-21-07 | text | She finished {{work>working}} at six. | He avoids {{drive>driving}} at night. | "She finished work at six" has no mistake: work is a noun there. |
| en-grammar-21-07 | meaning | انتهت من العمل في السادسة. | يتجنب القيادة في الليل. | New sentence. |
| en-grammar-21-07 | why | بعد finish نستعمل ing. | بعد avoid نستعمل ing. | New sentence; avoid is in the rule table. |
| en-grammar-21-08 | text | ~ I don't want to go out tonight. | ~ I don't want to go out tonight. / Tonight I don't want to go out. | Refused a right order. |
| en-grammar-21-09 | text | We go to the shops on Saturdays. (go + shop) => We go shopping on Saturdays. | We go to the shops on Saturdays. (go + shop) => We go shopping on Saturdays. / On Saturdays we go shopping. | Refused a right order. |
| en-grammar-22-04 | text | The picture was painted {{by\|from\|with}} my sister. | The picture was painted {{by\|from\|at}} my sister. | "painted with my sister" is possible English. |
| en-grammar-22-09 | text | Someone stole my phone. (My phone …) => My phone was stolen. | Someone stole my phone. (My phone …) => My phone was stolen. / My phone was stolen by someone. | Refused a right answer. |

## Still in doubt

Right as they are, but a native speaker should decide.

| Id | Doubt |
| --- | --- |
| en-3049 | "How often do I take this medicine?" is right, but "How often should I take it?" is more usual. |
| en-3125 | "get along with" is more American; British English often has "get on with". The cards are British. |
| en-3124 | نفد منه has the thing as subject, while in English the person is the subject. The example makes it clear. |
| en-3168 | وجب عليه follows the habit of giving verbs in the past; learners meet يجب أن first. |
| en-3281 | في نفس المكتب is common; strict style prefers في المكتب نفسه. |
| en-3259 | "I do homework" is right; "I do my homework" is heard more. |
| en-story-07 | The joke with the name Small is lost in the Arabic text; only the note on "tall" explains it. |
| en-story-09, en-story-12 | لا أحد أراد and لا أحد كان are correct; لم يرد أحد and لم يكن أحد are more classical. Kept because they match the note on "nobody". |
| en-grammar-16-01 | القسم for a school class is used in Morocco; الصف is wider known. |
