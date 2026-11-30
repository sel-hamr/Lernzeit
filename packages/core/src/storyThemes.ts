import { foldText } from './text'

/*
 * Theme ideas for stories written with AI. Each has a short name for its
 * button and a scene for the theme box: people, a place and something that
 * happens, in simple words so it suits every level.
 *
 * The genres come first, since a story you want to finish teaches more than a
 * textbook scene. Fairy tales and legends are old German ones, free to retell,
 * and worth knowing in German; nothing is based on a modern book or film.
 */

export const THEME_GROUPS = [
  'Fairy tales & legends',
  'Fantasy',
  'Mystery & crime',
  'Horror',
  'Sci-fi',
  'Adventure',
  'Love',
  'Funny',
  'Everyday life', 'Food & shopping', 'Travel', 'Work & study', 'Health', 'Family & friends', 'Free time', 'Celebrations & seasons'] as const

export type ThemeGroup = (typeof THEME_GROUPS)[number]

export interface StoryTheme {
  name: string
  group: ThemeGroup
  scene: string
}

export const STORY_THEMES: readonly StoryTheme[] = [
  // Fairy tales & legends: German tales from the Grimms and old legends, all free to retell.
  { group: 'Fairy tales & legends', name: 'Little Red Riding Hood, retold', scene: 'Rotkäppchen takes cake to her grandmother in the forest. A charming wolf asks where she is going, but this time she is clever and the wolf gets a surprise.' },
  { group: 'Fairy tales & legends', name: 'Hansel and Gretel', scene: 'Two hungry children get lost in a dark forest and find a house made of gingerbread. The kind old woman inside is not what she seems, and Gretel must save her brother.' },
  { group: 'Fairy tales & legends', name: 'The Town Musicians of Bremen', scene: 'An old donkey, a dog, a cat and a rooster run away from their masters to become musicians in Bremen. On the way they find a house full of robbers and scare them away.' },
  { group: 'Fairy tales & legends', name: 'Rumpelstiltskin', scene: 'A miller’s daughter must spin straw into gold for the king. A strange little man helps her, but he wants her first child, unless she can guess his name.' },
  { group: 'Fairy tales & legends', name: 'The Frog Prince', scene: 'A princess drops her golden ball into a well. A talking frog brings it back, but only if she lets him eat from her plate and sleep in her room.' },
  { group: 'Fairy tales & legends', name: 'The Pied Piper of Hamelin', scene: 'The town of Hamelin is full of rats. A man in colourful clothes plays his flute and the rats follow him away, but the town does not pay him, and he comes back.' },
  { group: 'Fairy tales & legends', name: 'The Lorelei', scene: 'Sailors on the Rhine hear a beautiful song from a high rock. A young boatman looks up at the woman with golden hair and forgets to watch the dangerous river.' },
  { group: 'Fairy tales & legends', name: 'Till Eulenspiegel’s trick', scene: 'The joker Till Eulenspiegel comes to a town where a greedy baker cheats everyone. Till takes every word the baker says literally, and the whole town laughs.' },

  // Fantasy
  { group: 'Fantasy', name: 'The dragon’s egg', scene: 'A farm girl finds a warm, shining stone in the forest. At night it cracks open, a tiny dragon comes out, and she must hide it from the whole village.' },
  { group: 'Fantasy', name: 'The magic bookshop', scene: 'Leon finds a small bookshop that was not there yesterday. When he opens an old book, he falls into the story and must find the last page to get home.' },
  { group: 'Fantasy', name: 'The wizard’s apprentice', scene: 'A young apprentice tries a spell while the old wizard is away. The broom starts to carry water by itself and will not stop, and the house begins to flood.' },
  { group: 'Fantasy', name: 'The talking cat', scene: 'One morning Mia’s cat says “Good morning” at breakfast. The cat needs her help: the king of the cats has lost his crown somewhere in the city.' },
  { group: 'Fantasy', name: 'Three wishes', scene: 'A poor fisherman catches a fish that can grant three wishes. His first two wishes go wrong in funny ways, and he must think hard about the last one.' },
  { group: 'Fantasy', name: 'The door in the wall', scene: 'Behind the wardrobe in her new flat, Lena finds a small door. It opens into a garden where it is always spring and the flowers can talk.' },

  // Mystery & crime
  { group: 'Mystery & crime', name: 'Who stole the cake?', scene: 'On the morning of the village fair, the prize cake is gone. Young detective Paula asks the baker, the mayor and a nervous neighbour, and finds crumbs in a surprising place.' },
  { group: 'Mystery & crime', name: 'The missing painting', scene: 'A famous painting disappears from a small museum during the night. Inspector Weber has three suspects: the guard, the cleaner and a rich visitor.' },
  { group: 'Mystery & crime', name: 'The stranger on the train', scene: 'On the night train to Vienna, a man leaves his bag and does not come back. Anna looks inside and finds a map, a key and a ticket with her own name on it.' },
  { group: 'Mystery & crime', name: 'The secret letter', scene: 'Jonas finds an old letter in a library book. It is written in a code, and when he solves it, it leads him to a hidden room under the town hall.' },
  { group: 'Mystery & crime', name: 'The detective’s first case', scene: 'A new detective in 1890s Berlin is sent to find a lost dog. It sounds like a small case, but the dog belongs to a man with a big secret.' },

  // Horror: creepy, never gory, so it suits every level.
  { group: 'Horror', name: 'The haunted flat', scene: 'Sophie moves into a cheap old flat. Every night at three o’clock she hears footsteps in the empty room next door, and one morning the furniture has moved.' },
  { group: 'Horror', name: 'The last bus', scene: 'Max takes the last bus home through the forest. The bus is empty except for an old woman who knows his name, and the bus does not stop at his street.' },
  { group: 'Horror', name: 'The doll in the attic', scene: 'Two children find an old doll in their grandmother’s attic. They put it in the living room, but every morning it is back upstairs, sitting at the window.' },
  { group: 'Horror', name: 'The castle at night', scene: 'Four friends stay one night in a ruined castle for a dare. The candles go out, the door locks by itself, and a voice asks them why they have come.' },
  { group: 'Horror', name: 'The monster from the lab', scene: 'A young scientist in an old town builds a man from parts in his lab. When the creature opens its eyes, it only wants a friend, but the town is afraid of it.' },
  { group: 'Horror', name: 'The phone call', scene: 'Late at night Lisa’s phone rings. The caller says he can see her and tells her what she is wearing, and the call comes from inside the house.' },

  // Sci-fi
  { group: 'Sci-fi', name: 'The robot who wanted a job', scene: 'An old kitchen robot is replaced by a new model. It goes into the city to find a new job, tries to be a waiter, a teacher and a taxi driver, and finds a surprising friend.' },
  { group: 'Sci-fi', name: 'Life on Mars', scene: 'Emma is the first child born on Mars. On her tenth birthday she goes outside the base for the first time, and finds something in the red sand that nobody expected.' },
  { group: 'Sci-fi', name: 'The time machine', scene: 'A student builds a time machine in her garage. She wants to see her grandparents young, but she lands in 1989 on the day the Berlin Wall opens.' },
  { group: 'Sci-fi', name: 'First contact', scene: 'A small spaceship lands in a cornfield in Bavaria. The alien inside is very polite, but it only speaks German from an old textbook, and the farmer must help it.' },
  { group: 'Sci-fi', name: 'The smart home', scene: 'Tom’s new smart flat does everything for him: it cooks, cleans and chooses his clothes. But one day the flat decides that Tom should not go out.' },

  // Adventure
  { group: 'Adventure', name: 'The treasure map', scene: 'Two cousins find an old treasure map in their grandfather’s boat. They sail to a small island in the North Sea, follow the clues, and the tide starts to come in.' },
  { group: 'Adventure', name: 'Lost in the desert', scene: 'Their jeep breaks down in the desert. Sam and his guide have little water, they walk at night by the stars, and they meet a family of travelling traders.' },
  { group: 'Adventure', name: 'Pirates of the Baltic', scene: 'A cabin boy on a trading ship in 1400 sees pirate sails on the horizon. The captain is ill, and the boy has an idea to save the ship.' },
  { group: 'Adventure', name: 'Into the jungle', scene: 'A young photographer goes into the jungle to find a rare bird. Her guide disappears, it rains for days, and the bird finds her first.' },
  { group: 'Adventure', name: 'The race to the top', scene: 'Two climbers want to be the first on a mountain that nobody has climbed. Near the top a storm comes, and they must choose between winning and helping each other.' },

  // Love
  { group: 'Love', name: 'Love at the library', scene: 'Every Tuesday Clara and a stranger want the same book at the library. They start leaving notes for each other in it, but they have never seen each other.' },
  { group: 'Love', name: 'The wrong number', scene: 'Ben sends a message to the wrong number by mistake. The woman who answers is funny, they write every day, and then they agree to meet in a café.' },
  { group: 'Love', name: 'A summer in Italy', scene: 'Nina works for one summer in an ice cream shop by the sea. She falls for a fisherman’s son, but in September she must go home.' },
  { group: 'Love', name: 'Second chance', scene: 'Fifty years after they last saw each other, two old school sweethearts meet again at a class reunion. They dance, and they talk about why they said goodbye.' },

  // Funny
  { group: 'Funny', name: 'The worst holiday', scene: 'The Müller family goes on holiday, and everything goes wrong: the hotel is a building site, the car breaks down, and Dad gets lost on a camel.' },
  { group: 'Funny', name: 'The dog who ate the homework', scene: 'Tim tells his teacher that the dog ate his homework. The teacher does not believe him, so Tim brings the dog to school, and the dog eats something else.' },
  { group: 'Funny', name: 'The big misunderstanding', scene: 'A tourist learns German from an old book. At the bakery, at the hotel and at the station he says very strange things, and people react in funny ways.' },
  { group: 'Funny', name: 'Grandma goes online', scene: 'Grandma Erika gets her first smartphone. She sends voice messages to the wrong people, joins a gaming group by mistake, and becomes a star on the internet.' },
  { group: 'Funny', name: 'The secret chef', scene: 'Felix tells his new girlfriend that he is a great cook. Now she is coming for dinner, he cannot cook at all, and his neighbour helps through the kitchen window.' },

  // Everyday life
  { group: 'Everyday life', name: 'A busy morning', scene: 'Jonas wakes up late on a Monday. He looks for his keys, drinks his coffee too fast, runs to the bus stop and just catches the bus.' },
  { group: 'Everyday life', name: 'Looking for a flat', scene: 'A young couple looks for their first flat in the city. They visit two flats, compare the rooms and the rent, and choose one near a park.' },
  { group: 'Everyday life', name: 'New neighbours', scene: 'A family moves into the flat next door. Clara brings them a cake, shows them the way to the bakery and invites them for coffee.' },
  { group: 'Everyday life', name: 'Lost in the city', scene: 'A tourist loses her phone in a big German city. She asks people for directions, takes the wrong bus, and a kind stranger helps her find her hotel.' },
  { group: 'Everyday life', name: 'At the post office', scene: 'Ben wants to send a parcel to his sister in Spain. He waits in a long line, fills in a form, pays for the stamps and has a funny talk with the clerk.' },
  { group: 'Everyday life', name: 'Cleaning day', scene: 'Three flatmates clean their flat together on Saturday. They share the jobs, find old things under the sofa, and order pizza when they are done.' },

  // Food & shopping
  { group: 'Food & shopping', name: 'At the market', scene: 'Anna goes to the Saturday market with her little brother. They buy fruit and vegetables for a family lunch, ask the prices, and the friendly vendor gives them a free apple.' },
  { group: 'Food & shopping', name: 'At the café', scene: 'Two old school friends meet in a small café after many years. They order coffee and cake, talk about their jobs and families, and plan a trip together.' },
  { group: 'Food & shopping', name: 'At the bakery', scene: 'Every morning Mr Weber buys bread at the same bakery. One day the baker is ill, a new young baker is there, and she gets his order wrong.' },
  { group: 'Food & shopping', name: 'In a restaurant', scene: 'Lisa takes her parents to a restaurant for their anniversary. They read the menu, order three dishes, and the waiter brings the wrong soup.' },
  { group: 'Food & shopping', name: 'Shopping for clothes', scene: 'Mia needs new clothes for a job interview. She tries on trousers and jackets in two shops, asks the shop assistant for help, and finds the right size.' },
  { group: 'Food & shopping', name: 'Cooking for friends', scene: 'Leon invites friends for dinner for the first time. He buys everything at the supermarket, follows his grandmother’s recipe, and the kitchen gets very messy.' },

  // Travel
  { group: 'Travel', name: 'A trip to Berlin', scene: 'Tom visits Berlin for a weekend. He takes the train, finds his hotel, visits the Brandenburg Gate and a museum, and gets lost on the way back.' },
  { group: 'Travel', name: 'At the train station', scene: 'Paul wants to visit his grandmother, but his train is late. He buys a ticket, waits on the platform, talks to an old man, and finally catches another train.' },
  { group: 'Travel', name: 'At the hotel', scene: 'A couple arrives at a hotel in the mountains late at night. Their room is not ready, the receptionist finds a solution, and they get a room with a great view.' },
  { group: 'Travel', name: 'A day at the lake', scene: 'Four friends cycle to a lake on a hot summer day. They swim, eat sandwiches, play cards, and ride home when a storm starts.' },
  { group: 'Travel', name: 'Camping trip', scene: 'A father and his two children go camping for the first time. They put up the tent, cook on a small fire, and hear strange noises at night.' },
  { group: 'Travel', name: 'At the airport', scene: 'Nina flies to visit her friend in Vienna. She checks in her suitcase, goes through security, and almost misses her flight because of a long line.' },

  // Work & study
  { group: 'Work & study', name: 'First day at work', scene: 'Max starts a new job in an office. He meets his colleagues, learns where everything is, makes a small mistake and gets help from a friendly coworker.' },
  { group: 'Work & study', name: 'A job interview', scene: 'Sofia has a job interview at a hotel. She is nervous, answers questions about her experience, asks about the working hours, and gets a call the next day.' },
  { group: 'Work & study', name: 'The German course', scene: 'Students from many countries meet in a German course. They introduce themselves, practise a dialogue in pairs, and go for a drink after class.' },
  { group: 'Work & study', name: 'Exam day', scene: 'Emre has an important exam at university. He studies all night, forgets his pen in the morning, borrows one from a stranger and passes the exam.' },
  { group: 'Work & study', name: 'Working from home', scene: 'Julia works from home for a week. Her cat walks over the keyboard in a video call, the internet stops working, and she goes to a café to finish her work.' },

  // Health
  { group: 'Health', name: 'At the doctor', scene: 'Lena feels ill and goes to the doctor. She describes her headache and fever, the doctor asks questions, and she gets medicine and advice to rest.' },
  { group: 'Health', name: 'At the pharmacy', scene: 'Herr Klein has a cold and goes to the pharmacy. He explains how he feels, the pharmacist recommends tea and tablets, and tells him to stay in bed.' },
  { group: 'Health', name: 'A sports accident', scene: 'During a football game David falls and hurts his foot. His friends take him to the hospital, he gets an X-ray, and he must rest for two weeks.' },
  { group: 'Health', name: 'A healthy new start', scene: 'Marie wants to live more healthily. She starts to run in the park every morning, cooks more vegetables, and meets a new friend at the running club.' },
  { group: 'Health', name: 'At the dentist', scene: 'Felix is afraid of the dentist, but he has a toothache. The dentist is very kind, explains everything, and Felix is surprised how fast it goes.' },

  // Family & friends
  { group: 'Family & friends', name: 'Family dinner', scene: 'A family cooks dinner together on Sunday. Everyone has a job in the kitchen, something goes wrong with the soup, and they laugh about it at the table.' },
  { group: 'Family & friends', name: 'Visiting grandma', scene: 'Two children spend the weekend at their grandmother’s house in the country. They feed the chickens, bake a cake with her, and listen to old stories.' },
  { group: 'Family & friends', name: 'A new pet', scene: 'The Schmidt family gets a puppy from an animal shelter. The children choose a name, buy food and a bed, and the puppy eats a shoe on the first day.' },
  { group: 'Family & friends', name: 'An old friend', scene: 'On the tram, Petra sees a woman she knows from school twenty years ago. They talk, exchange phone numbers, and meet again the next weekend.' },
  { group: 'Family & friends', name: 'Babysitting', scene: 'Tim looks after his little cousins for an evening. They do not want to sleep, they build a tent from blankets, and he tells them a story.' },

  // Free time
  { group: 'Free time', name: 'A rainy weekend', scene: 'It rains all weekend, so a family stays at home. They play board games, bake a cake, watch a film, and go outside when the sun comes out on Sunday evening.' },
  { group: 'Free time', name: 'At the cinema', scene: 'Two friends want to see a film, but they cannot agree which one. They buy popcorn, watch a comedy, and talk about it in a bar afterwards.' },
  { group: 'Free time', name: 'A hike in the mountains', scene: 'A group of friends hikes up a mountain. The weather changes, they find a small hut, drink hot chocolate, and see the sunset from the top.' },
  { group: 'Free time', name: 'A football match', scene: 'Luca goes to his first football match in a big stadium with his dad. They sing with the fans, eat a sausage, and their team scores in the last minute.' },
  { group: 'Free time', name: 'The music festival', scene: 'Three friends go to a summer music festival. They put up their tent, dance in the rain, lose each other in the crowd, and meet again at the main stage.' },
  { group: 'Free time', name: 'A new hobby', scene: 'After many years Katrin starts to play the guitar again. She takes lessons, practises every evening, and plays a song at her friend’s party.' },

  // Celebrations & seasons
  { group: 'Celebrations & seasons', name: 'A birthday party', scene: 'Sara plans a surprise party for her best friend. She invites friends, buys a cake and decorations, and almost gives away the secret.' },
  { group: 'Celebrations & seasons', name: 'Christmas market', scene: 'On a cold December evening a family visits the Christmas market. They drink hot punch, buy small presents, and the children ride the carousel.' },
  { group: 'Celebrations & seasons', name: 'New Year’s Eve', scene: 'Friends celebrate New Year’s Eve in a small flat. They cook together, play games, watch the fireworks from the balcony, and make plans for the new year.' },
  { group: 'Celebrations & seasons', name: 'A wedding', scene: 'Jana’s brother gets married in a small village. She helps with the flowers, gives a speech, and everyone dances until late at night.' },
  { group: 'Celebrations & seasons', name: 'Oktoberfest', scene: 'Two friends from abroad visit the Oktoberfest in Munich. They try on traditional clothes, eat a big pretzel, and learn a German song in the tent.' },
  { group: 'Celebrations & seasons', name: 'The first snow', scene: 'It snows for the first time this winter. The children of a small street build a snowman together, have a snowball fight, and drink hot cocoa.' },
]

/** The ideas shown under the theme box before "More themes": a mix of genres and everyday scenes. */
export const FEATURED_THEMES: readonly StoryTheme[] = [
  'The dragon’s egg',
  'Who stole the cake?',
  'The haunted flat',
  'Little Red Riding Hood, retold',
  'The time machine',
  'The worst holiday',
  'At the café',
  'A trip to Berlin',
].map((name) => STORY_THEMES.find((t) => t.name === name)!)

/** The theme after picking an idea: its scene, or nothing when that scene is already the theme. */
export function pickTheme(current: string, scene: string): string {
  return current.trim() === scene ? '' : scene
}

/** The idea whose scene is the theme, if the theme is one. */
export const themeOf = (theme: string): StoryTheme | undefined => STORY_THEMES.find((t) => t.scene === theme.trim())

/** The ideas in `group` (or every group) whose name or scene holds every word of `query`, ignoring case and accents. */
export function findThemes(query: string, group?: ThemeGroup): StoryTheme[] {
  const words = foldText(query).split(/\s+/).filter(Boolean)
  return STORY_THEMES.filter((t) => (!group || t.group === group) && words.every((w) => foldText(`${t.name} ${t.scene}`).includes(w)))
}
