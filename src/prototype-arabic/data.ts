// PROTOTYPE for issue 81: sample text.
export const LIST = [
  { word: 'journey', kind: 'noun', meaning: 'رحلة; سفر' },
  { word: 'school', kind: 'noun', meaning: 'مدرسة' },
  { word: 'give up', kind: 'verb', meaning: 'استسلم; توقف عن' },
]
export const CARD = { word: 'journey', meaning: 'رحلة; سفر', example: ['The ', 'journey', ' takes two hours.'], exampleMeaning: 'تستغرق الرحلة ساعتين.' }
export const TYPED = { word: 'school', typed: 'مدرصه', answer: 'مدرسة' }
export const STORY = [
  { text: ['Last summer, Sara ', 'took', ' the train to a small town by the sea. She didn’t know anyone there.'], meaning: 'في الصيف الماضي، سافرت سارة بالقطار إلى بلدة صغيرة على البحر. لم تكن تعرف أحدًا هناك.' },
  { text: ['On the first morning, she gave up looking for a map and asked an old man for help. “Follow the smell of bread,” he said.'], meaning: 'في الصباح الأول، توقفت عن البحث عن خريطة وطلبت المساعدة من رجل عجوز. قال لها: «اتبعي رائحة الخبز».' },
]
export const NOTE = {
  word: 'took', kind: 'verb', base: 'take', translation: 'ركبت (القطار)',
  meaning: 'مع وسائل النقل، **take** يعني ركب أو سافر بـ: **take a bus**، **take a train**.',
  tip: 'لا تقل **go with the train**، بل **take the train** أو **go by train**.',
  rule: 'الماضي البسيط لفعل شاذ: **take – took – taken**.',
  why: 'الحدث انتهى في وقت محدد (**last summer**)، لذلك نقول **took** وليس **have taken**.',
  example: 'I took a taxi home.', exampleMeaning: 'ركبت سيارة أجرة إلى البيت.',
}
export const SENTENCE = {
  text: ['I ', 'have lived', ' here since 2019.'], meaning: 'أسكن هنا منذ عام 2019.', word: 'have lived', kind: 'verb', base: 'live', translation: 'سكنت وما زلت أسكن',
  form: 'المضارع التام: **have** + التصريف الثالث **lived**. بدأ الفعل في الماضي وما زال مستمرًا.',
  position: 'يأتي **have** بعد الفاعل **I** مباشرة، ثم **lived**.',
  forms: 'live, lived, lived',
}
export const TOPIC = {
  title: 'Am, is, are', meaning: 'فعل الكون: am و is و are',
  rule: `الفعل **to be** يعني يكون، وله ثلاثة أشكال في المضارع:

| الضمير | to be | مثال | المعنى |
|---|---|---|---|
| I | am | I am tired. | أنا متعب. |
| he, she, it | is | She is a doctor. | هي طبيبة. |
| you, we, they | are | They are at home. | هم في البيت. |

- في الكلام نختصر: **I'm**, **he's**, **they're**.
- للنفي نضيف **not**: **I am not tired.**
- للسؤال نقدم الفعل: **Are you a student?**`,
  examples: [['We are late.', 'نحن متأخرون.'], ['Is it cold outside?', 'هل الجو بارد في الخارج؟']],
  question: 'My brothers ___ at school.', answer: 'are', exercise: 'إخوتي في المدرسة.', why: 'الفاعل **my brothers** جمع مثل **they**، لذلك نستعمل **are** وليس **is**.',
}
