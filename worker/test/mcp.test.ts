import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { mcpFetch } from '../src/mcp/handler.ts'
import { uniformGoals } from '@lernzeit/core/goals'
import { LIBRARY } from '../src/partition.ts'
import { clearSyncData, seedLibrary, seedOwner, seedUser } from './helpers.ts'

const OWNER = { id: 'owner', role: 'admin' } as const
const SAM = { id: 'sam', role: 'normal' } as const

interface Rpc {
  // The tests read deep into the results, so they are typed loosely.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (method: string, params?: Record<string, unknown>): Promise<any>
}

/** One JSON-RPC call over the Worker's MCP endpoint for `user`, as a 2025-era client sends it. */
const rpcAs =
  (user: { id: string; role: 'admin' | 'normal' }): Rpc =>
  async (method, params = {}) => {
    const response = await mcpFetch(
      new Request('https://x/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      }),
      env,
      user,
    )
    expect(response.status).toBe(200)
    const text = await response.text()
    // A reply is one JSON body or one SSE event.
    const json = text.startsWith('{') ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? text)
    const message = JSON.parse(json) as { result?: unknown; error?: unknown }
    if (message.error) throw new Error(JSON.stringify(message.error))
    return message.result
  }

const rpc = rpcAs(OWNER)
const callAs = (user: { id: string; role: 'admin' | 'normal' }, name: string, args: Record<string, unknown>) => rpcAs(user)('tools/call', { name, arguments: args })
const call = (name: string, args: Record<string, unknown>) => callAs(OWNER, name, args)
const textOf = (result: { content: { text: string }[] }) => result.content.map((c) => c.text).join('\n')

beforeEach(async () => {
  await seedOwner()
  await clearSyncData()
})

describe('the MCP endpoint', () => {
  it('introduces the server without any word about a browser', async () => {
    const result = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    expect(result.serverInfo).toMatchObject({ name: 'lernzeit', version: '1.0.0' })
    expect(result.instructions).toMatch(/cloud library/)
    expect(result.instructions).not.toMatch(/browser|AI connection/i)
  })

  it('offers the twenty-eight tools, none with a browser field', async () => {
    const { tools } = await rpc('tools/list')
    expect(tools.map((t: { name: string }) => t.name)).toEqual([
      'list_topics',
      'list_decks',
      'list_cards',
      'create_deck',
      'create_cards',
      'move_cards',
      'delete_cards',
      'delete_deck',
      'list_stories',
      'read_story',
      'create_story',
      'list_questions',
      'create_questions',
      'list_grammar_topics',
      'read_grammar_topic',
      'add_grammar',
      'list_docs',
      'read_doc',
      'create_doc',
      'list_tasks',
      'create_task',
      'get_study_time',
      'log_study_time',
      'list_sentences',
      'read_sentence',
      'create_sentences',
      'update_sentence',
      'delete_sentences',
    ])
    expect(JSON.stringify(tools)).not.toMatch(/browser/i)
    const destructive = tools.filter((t: { annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean } }) => !t.annotations?.readOnlyHint && t.annotations?.destructiveHint !== false)
    expect(destructive.map((t: { name: string }) => t.name)).toEqual(['delete_cards', 'delete_deck', 'update_sentence', 'delete_sentences'])
    const deleteDeck = tools.find((t: { name: string }) => t.name === 'delete_deck')
    expect(deleteDeck.description).toMatch(/more than 500 cards.*delete_cards first/)
    const deleteSentences = tools.find((t: { name: string }) => t.name === 'delete_sentences')
    expect(deleteSentences.description).toMatch(/name the sentences back to the user and ask first/i)
  })

  it('serves a guide that mentions every tool and no browser', async () => {
    const { tools } = await rpc('tools/list')
    const { contents } = await rpc('resources/read', { uri: 'lernzeit://guide' })
    const guide: string = contents[0].text
    for (const { name } of tools as { name: string }[]) expect(guide, name).toContain(`\`${name}\``)
    expect(guide).not.toMatch(/browser|AI connection|list_browsers/i)
  })

  it('offers the seven prompts, which carry the guide and the request', async () => {
    const { prompts } = await rpc('prompts/list')
    expect(prompts.map((p: { name: string }) => p.name)).toEqual(['make_cards', 'write_story', 'make_questions', 'make_grammar', 'plan_tasks', 'save_sentence', 'help'])
    const { messages } = await rpc('prompts/get', { name: 'make_cards', arguments: { theme: 'kitchen', count: '5' } })
    expect(messages[0].content.resource.uri).toBe('lernzeit://guide')
    expect(messages[1].content.text).toMatch(/Make 5 German flashcards about "kitchen" at level A2/)
    const save = await rpc('prompts/get', { name: 'save_sentence', arguments: { sentence: 'Kannst du mir das Salz geben?', source: "Dinner at Anna's" } })
    expect(save.messages[0].content.resource.uri).toBe('lernzeit://guide')
    expect(save.messages[1].content.text).toMatch(/Kannst du mir das Salz geben\?[\s\S]*Dinner at Anna's[\s\S]*create_sentences/)
    const help = await rpc('prompts/get', { name: 'help' })
    expect(JSON.stringify(help)).not.toMatch(/list_browsers/)
  })

  it('creates a deck and lists it, in the shared Library', async () => {
    const created = await call('create_deck', { language: 'de', name: 'Küche' })
    expect(created.isError).toBeUndefined()
    expect(JSON.parse(textOf(created))).toMatchObject({ created: true })
    const listed = JSON.parse(textOf(await call('list_decks', {})))
    expect(JSON.stringify(listed)).toContain('Küche')
    const row = await env.DB.prepare("SELECT owner FROM records WHERE tbl = 'decks'").first<{ owner: string }>()
    expect(row?.owner).toBe(LIBRARY)
  })

  it('answers a bad input and an unknown deck as tool errors', async () => {
    const bad = await call('create_deck', { language: 'de', name: '' })
    expect(bad.isError).toBe(true)
    const missing = await call('create_cards', { deck: 'Nowhere', cards: [{ text: 'Hund', meaning: 'dog', partOfSpeech: 'noun' }] })
    expect(missing.isError).toBe(true)
    expect(textOf(missing)).toMatch(/Nowhere.*\[deck_not_found\]/s)
  })

  it('answers a commit that is too large as a tool error that says to split the request', async () => {
    await call('create_deck', { language: 'de', name: 'Big' })
    const filler = 'x'.repeat(7_500)
    const cards = Array.from({ length: 100 }, (_, i) => ({ text: `Wort${i}`, meaning: 'word', partOfSpeech: 'noun', example: filler, exampleMeaning: filler, tags: [filler] }))
    const result = await call('create_cards', { deck: 'Big', cards })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/too large.*Split the request/s)
  })
})

describe("Claude follows the User's role", () => {
  const today = new Date().toISOString().slice(0, 10)
  const session = (id: string, minutes: number) => ({ id, topicId: 't1', start: Date.now() - minutes * 60_000, end: Date.now(), minutes, date: today, source: 'timer' })
  const goal = (minutes: number) => ({ id: 't1', goalMinutes: uniformGoals(minutes), goalHistory: [], updatedAt: 1 })
  const libraryRows = async () => (await env.DB.prepare('SELECT tbl, id, data, deleted FROM records WHERE owner = ? ORDER BY tbl, id').bind(LIBRARY).all()).results

  beforeEach(async () => {
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
    await seedLibrary('owner', {
      topics: [{ id: 't1', name: 'German', color: 'sage', archived: false, order: 0, createdAt: 1 }],
      decks: [
        { id: 'd1', name: 'Küche', topicId: 't1', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 },
      ],
      cards: [{ id: 'c1', deckId: 'd1', type: 'word', german: 'Löffel', english: 'spoon', tags: [], createdAt: 1 }],
      questions: [{ id: 'q1', set: 'Arbeit', question: 'Was machst du?', tags: [], createdAt: 1, updatedAt: 1 }],
      answers: [{ id: 'q1', text: 'Ich bin Admin.', updatedAt: 1 }],
      tasks: [{ id: 'task-admin', title: 'Admin task', priority: 'medium', status: 'todo', order: 0, createdAt: 1 }],
      sessions: [session('s-admin', 30)],
      goals: [goal(60)],
    })
    await seedLibrary('sam', {
      answers: [{ id: 'q1', text: 'Ich lerne Deutsch.', updatedAt: 1 }],
      tasks: [{ id: 'task-sam', title: 'Sam task', priority: 'medium', status: 'todo', order: 0, createdAt: 1 }],
      sessions: [session('s-sam', 10)],
      goals: [goal(20)],
    })
  })

  it.each([
    ['create_deck', { language: 'de', name: 'Bad' }],
    ['create_cards', { deck: 'Küche', cards: [{ text: 'Gabel', meaning: 'fork', partOfSpeech: 'noun' }] }],
    ['move_cards', { deck: 'Küche', to: 'Bad', cards: ['c1'] }],
    ['delete_cards', { deck: 'Küche', cards: ['c1'] }],
    ['delete_deck', { deck: 'Küche', cardCount: 1 }],
    ['create_story', { language: 'de', title: 'Im Café', text: 'Ich trinke Kaffee.' }],
    ['create_questions', { language: 'de', set: 'Arbeit', questions: [{ question: 'Wo arbeitest du?' }] }],
    ['add_grammar', { language: 'de', topic: 'Dativ', rule: 'helfen takes the dative.' }],
    ['create_doc', { body: '# Notes' }],
  ])("a Normal user's Claude is refused %s, as a tool error that says why, and the Library stays as it was", async (tool, args) => {
    const before = await libraryRows()
    const refused = await callAs(SAM, tool, args)
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toMatch(/Only an Admin can change the Library.*create_sentences.*\[admin_only\]/s)
    expect(await libraryRows()).toEqual(before)
  })

  it("an Admin's Claude still changes the Library", async () => {
    expect((await call('create_cards', { deck: 'Küche', cards: [{ text: 'Gabel', meaning: 'fork', partOfSpeech: 'noun' }] })).isError).toBeUndefined()
    expect((await call('delete_cards', { deck: 'Küche', cards: ['c1'] })).isError).toBeUndefined()
  })

  it("a Normal user's Claude reads the Library with their own answers, never another User's", async () => {
    const { questions } = JSON.parse(textOf(await callAs(SAM, 'list_questions', {})))
    expect(questions).toMatchObject([{ id: 'q1', question: 'Was machst du?', myAnswer: 'Ich lerne Deutsch.' }])
    expect(JSON.parse(textOf(await call('list_questions', {}))).questions[0].myAnswer).toBe('Ich bin Admin.')
    expect(JSON.parse(textOf(await callAs(SAM, 'list_cards', {}))).cards).toMatchObject([{ text: 'Löffel', language: 'de' }])
  })

  it("a Normal user's Claude reads their own Tasks, study time and Goals only", async () => {
    const { tasks } = JSON.parse(textOf(await callAs(SAM, 'list_tasks', {})))
    expect(tasks.map((task: { title: string }) => task.title)).toEqual(['Sam task'])
    const time = JSON.parse(textOf(await callAs(SAM, 'get_study_time', {})))
    expect(time.totalMinutes).toBe(10)
    expect(time.days.at(-1)).toMatchObject({ date: today, minutes: 10, goalMinutes: 20 })
  })

  it("a Normal user's Claude adds Tasks and study time to their own Progress", async () => {
    expect((await callAs(SAM, 'create_task', { title: 'Read a story', topic: 'German' })).isError).toBeUndefined()
    expect((await callAs(SAM, 'log_study_time', { topic: 'German', minutes: 15 })).isError).toBeUndefined()
    const sams = (await env.DB.prepare("SELECT tbl FROM records WHERE owner = 'sam' AND tbl IN ('tasks', 'sessions')").all<{ tbl: string }>()).results
    expect(sams.filter((row) => row.tbl === 'tasks')).toHaveLength(2)
    expect(sams.filter((row) => row.tbl === 'sessions').length).toBeGreaterThan(1)
    const { tasks } = JSON.parse(textOf(await call('list_tasks', {})))
    expect(tasks.map((task: { title: string }) => task.title)).toEqual(['Admin task'])
  })

  describe('Private topics', () => {
    const privateTopic = (id: string, name: string) => ({ id, name, color: 'clay', archived: false, order: 0, createdAt: 1 })
    const names = (result: { content: { text: string }[] }) => JSON.parse(textOf(result)).map((t: { name: string }) => t.name)

    beforeEach(async () => {
      await seedLibrary('sam', { privateTopics: [privateTopic('pt-gym', 'Gym')] })
      await seedLibrary('owner', { privateTopics: [privateTopic('pt-chess', 'Chess')] })
    })

    it("each User's Claude lists their own Private topics after the Library's, never another User's", async () => {
      expect(names(await callAs(SAM, 'list_topics', {}))).toEqual(['German', 'Gym'])
      expect(names(await call('list_topics', {}))).toEqual(['German', 'Chess'])
    })

    it("a Normal user's Claude adds a Task and logs study time against their Private topic, as their Progress", async () => {
      expect((await callAs(SAM, 'create_task', { title: 'Leg day', topic: 'Gym' })).isError).toBeUndefined()
      expect((await callAs(SAM, 'log_study_time', { topic: 'gym', minutes: 45 })).isError).toBeUndefined()

      const { tasks } = JSON.parse(textOf(await callAs(SAM, 'list_tasks', {})))
      expect(tasks).toEqual(expect.arrayContaining([expect.objectContaining({ title: 'Leg day', topic: 'Gym' })]))
      const time = JSON.parse(textOf(await callAs(SAM, 'get_study_time', {})))
      expect(time.topics).toEqual(expect.arrayContaining([expect.objectContaining({ topic: 'Gym', minutes: 45 })]))
      expect(time.days.at(-1).topics).toMatchObject({ Gym: 45 })
    })

    it("another User's Private topic cannot be found", async () => {
      const refused = await callAs(SAM, 'log_study_time', { topic: 'Chess', minutes: 10 })
      expect(refused.isError).toBe(true)
      expect(textOf(refused)).toMatch(/No topic named "Chess"/)
    })

    it('a Library item cannot count toward a Private topic', async () => {
      const refused = await call('create_deck', { language: 'de', name: 'Openings', topic: 'Chess' })
      expect(refused.isError).toBe(true)
      expect(textOf(refused)).toMatch(/No topic named "Chess"/)
    })
  })

  describe('Sentences', () => {
    const note = (word: string) => ({
      word,
      baseForm: word.toLowerCase(),
      partOfSpeech: 'word',
      translation: word,
      meaning: `What ${word} means.`,
      whyHere: { form: 'Its form.', position: 'Its place.' },
    })
    const sentence = {
      text: 'Wo ist der Bahnhof?',
      translation: 'Where is the station?',
      grammar: [{ rule: 'A W-question starts with the question word.', why: 'Wo asks for a place.' }],
      words: ['Wo', 'ist', 'der', 'Bahnhof'].map(note),
    }

    it("a Normal user's Claude saves a Sentence to their own Progress and reads it back, and no other User sees it", async () => {
      const created = await callAs(SAM, 'create_sentences', { language: 'de', sentences: [sentence] })
      expect(created.isError).toBeUndefined()
      const { saved } = JSON.parse(textOf(created))
      expect(saved).toEqual([{ id: expect.any(String), text: 'Wo ist der Bahnhof?' }])
      const row = await env.DB.prepare("SELECT owner FROM records WHERE tbl = 'sentences'").first<{ owner: string }>()
      expect(row?.owner).toBe('sam')

      expect(JSON.parse(textOf(await callAs(SAM, 'list_sentences', {}))).sentences).toMatchObject([{ id: saved[0].id, text: 'Wo ist der Bahnhof?', seenCount: 0 }])
      expect(JSON.parse(textOf(await callAs(SAM, 'read_sentence', { sentence: 'wo ist der bahnhof' }))).words).toHaveLength(4)
      expect(JSON.parse(textOf(await call('list_sentences', {})))).toMatchObject({ total: 0, sentences: [] })
      const missing = await call('read_sentence', { sentence: saved[0].id })
      expect(textOf(missing)).toMatch(/list_sentences.*\[sentence_not_found\]/s)
    })

    it('answers a Sentence without a note on every word as a tool error that names the word', async () => {
      const refused = await callAs(SAM, 'create_sentences', { language: 'de', sentences: [{ ...sentence, words: sentence.words.slice(0, 3) }] })
      expect(refused.isError).toBe(true)
      expect(textOf(refused)).toMatch(/Sentence 1.*"Bahnhof".*\[invalid_input\]/s)
    })

    it("a Normal user's Claude changes and deletes their own Sentences, the seen count kept and the study record deleted with it", async () => {
      const { saved } = JSON.parse(textOf(await callAs(SAM, 'create_sentences', { language: 'de', sentences: [sentence] })))
      const id = saved[0].id
      await seedLibrary('sam', { sentenceStudy: [{ id, seenCount: 2, seenAt: 1, updatedAt: 1 }] })

      const updated = await callAs(SAM, 'update_sentence', { sentence: id, ...sentence, translation: 'Where is the train station?' })
      expect(updated.isError).toBeUndefined()
      expect(JSON.parse(textOf(updated))).toMatchObject({ id, translation: 'Where is the train station?', seenCount: 2 })
      const other = await call('update_sentence', { sentence: id, ...sentence })
      expect(textOf(other)).toMatch(/\[sentence_not_found\]/)

      const deleted = await callAs(SAM, 'delete_sentences', { sentences: ['wo ist der bahnhof', 'Gibt es nicht.'] })
      expect(JSON.parse(textOf(deleted))).toEqual({ deleted: [{ id, text: 'Wo ist der Bahnhof?' }], notFound: ['Gibt es nicht.'] })
      const live = await env.DB.prepare("SELECT tbl FROM records WHERE tbl IN ('sentences', 'sentenceStudy') AND deleted = 0").all()
      expect(live.results).toEqual([])
    })

    it('refuses to change a Sentence into German another one has, naming it', async () => {
      const whereAreYou = { ...sentence, text: 'Wo bist du?', words: ['Wo', 'bist', 'du'].map(note) }
      const { saved } = JSON.parse(textOf(await callAs(SAM, 'create_sentences', { language: 'de', sentences: [sentence, whereAreYou] })))
      const refused = await callAs(SAM, 'update_sentence', { sentence: saved[1].id, ...sentence })
      expect(refused.isError).toBe(true)
      expect(textOf(refused)).toContain(saved[0].id)
      expect(textOf(refused)).toMatch(/\[duplicate_sentence\]/)
    })
  })

  it('serves a guide that says what each role can do', async () => {
    const { contents } = await rpcAs(SAM)('resources/read', { uri: 'lernzeit://guide' })
    const guide: string = contents[0].text
    expect(guide).toMatch(/## Admins and Normal users/)
    expect(guide).toMatch(/\[admin_only\]/)
  })

  it("tells a Normal user's Claude that it can read but not change the Library", async () => {
    const hello = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } }
    const normal = await rpcAs(SAM)('initialize', hello)
    expect(normal.instructions).toMatch(/Normal user/)
    expect(normal.instructions).toMatch(/create_task, log_study_time and the Sentence tools/)
    expect(normal.instructions).toMatch(/create_sentences, update_sentence, delete_sentences/)
    expect((await rpc('initialize', hello)).instructions).not.toMatch(/Normal user/)
  })
})

describe('Claude with several Learning languages', () => {
  it('refuses the old field names, saving nothing, and names the new ones and language', async () => {
    await call('create_deck', { language: 'de', name: 'Küche' })
    const old = await call('create_cards', { deck: 'Küche', cards: [{ german: 'Löffel', english: 'spoon', exampleDe: 'Ein Löffel.', partOfSpeech: 'noun' }] })
    expect(old.isError).toBe(true)
    expect(textOf(old)).toMatch(/send text instead of german, meaning instead of english, example instead of exampleDe\. Nothing was saved\./)
    const sentence = await call('create_sentences', { sentences: [{ german: 'Ich bin da.', translation: 'I am here.', grammar: [], words: [] }] })
    expect(textOf(sentence)).toMatch(/send text instead of german, and name the Learning language in language \(de, fr or en\)/)
    const grammar = await call('add_grammar', { language: 'de', topic: 'Dativ', rule: 'mir', examples: [{ de: 'Hilf mir.', en: 'Help me.' }] })
    expect(textOf(grammar)).toMatch(/send text instead of de, meaning instead of en/)
    const question = await call('create_questions', { language: 'de', set: 'Arbeit', questions: [{ question: 'Wo?', english: 'Where?' }] })
    expect(textOf(question)).toMatch(/send meaning instead of english/)
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM records WHERE tbl IN ('cards', 'sentences', 'grammarTopics', 'questions')").first('n')).toBe(0)
  })

  it('needs language on the tools that add material', async () => {
    const result = await call('create_story', { title: 'Im Café', text: 'Ich trinke Kaffee.' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toMatch(/language/)
  })

  it("reads the user's current Learning language, synced in their Progress, and says how much the others hold", async () => {
    await call('create_deck', { language: 'de', name: 'Küche' })
    await call('create_deck', { language: 'fr', name: 'Cuisine' })
    expect(JSON.parse(textOf(await call('list_decks', {})))).toMatchObject({ language: 'de', otherLanguages: { fr: 1, en: 0 }, decks: [{ name: 'Küche', language: 'de' }] })
    await seedLibrary(OWNER.id, { kv: [{ key: 'learningLanguage', value: 'fr' }] } as never)
    expect(JSON.parse(textOf(await call('list_decks', {})))).toMatchObject({ language: 'fr', otherLanguages: { de: 1, en: 0 }, decks: [{ name: 'Cuisine', language: 'fr' }] })
    expect(JSON.parse(textOf(await call('list_decks', { language: 'all' }))).decks).toHaveLength(2)
  })
})

describe('what Claude is told about the Learning languages', () => {
  it('serves one guide with a common part and a section per language, with the rules for Arabic meanings', async () => {
    const { contents } = await rpc('resources/read', { uri: 'lernzeit://guide' })
    const guide: string = contents[0].text
    const [common] = guide.split('## German (de)')
    expect(common).toMatch(/\| English \| en \| Modern Standard Arabic \|/)
    for (const section of ['## German (de)', '## French (fr)', '## English (en)']) expect(guide).toContain(section)
    const english = guide.slice(guide.indexOf('## English (en)'))
    expect(english).toMatch(/never Darija/)
    expect(english).toMatch(/without "ال"/)
    expect(english).toMatch(/past form \("ذهب"\)/)
    expect(guide.slice(guide.indexOf('## French (fr)'), guide.indexOf('## English (en)'))).toMatch(/elision/)
  })

  it('tells Claude about the three languages without assuming German', async () => {
    const result = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    expect(result.instructions).toMatch(/\| French \| fr \| English \|/)
    expect(result.instructions).not.toMatch(/German sentences|German cards|flashcards for German/)
    const { tools } = await rpc('tools/list')
    expect(JSON.stringify(tools)).not.toMatch(/German unless|English unless|German sentences|German questions|Check the German/)
  })

  it('names the prompts without German, with an optional language except on save_sentence', async () => {
    const { prompts } = await rpc('prompts/list')
    const titles = prompts.map((p: { title: string }) => p.title)
    expect(titles.filter((t: string) => /German/.test(t))).toEqual([])
    const withLanguage = prompts.filter((p: { arguments?: { name: string; required?: boolean }[] }) => p.arguments?.some((a) => a.name === 'language' && !a.required))
    expect(withLanguage.map((p: { name: string }) => p.name)).toEqual(['make_cards', 'write_story', 'make_questions', 'make_grammar'])
  })

  it('writes the language into the request and attaches only its section, the current one by default', async () => {
    const french = await rpc('prompts/get', { name: 'make_cards', arguments: { theme: 'kitchen', language: 'fr' } })
    expect(french.messages[1].content.text).toMatch(/^Make 10 French flashcards about "kitchen"/)
    expect(french.messages[1].content.text).toMatch(/language "fr"/)
    expect(french.messages[0].content.resource.text).toContain('## French (fr)')
    expect(french.messages[0].content.resource.text).not.toContain('## English (en)')

    await seedLibrary(OWNER.id, { kv: [{ key: 'learningLanguage', value: 'en' }] } as never)
    const story = await rpc('prompts/get', { name: 'write_story', arguments: { theme: 'the market' } })
    expect(story.messages[1].content.text).toMatch(/^Write an English story of about 150 words/)
    expect(story.messages[1].content.text).toMatch(/simple Modern Standard Arabic/)
    expect(story.messages[0].content.resource.text).toContain('## English (en)')

    const sentence = await rpc('prompts/get', { name: 'save_sentence', arguments: { sentence: 'Je suis là.' } })
    expect(sentence.messages[1].content.text).toMatch(/Tell its Learning language \(German, French or English\) from the sentence/)
  })
})

describe('the tools that refuse old field names', () => {
  it('still show Claude their real fields', async () => {
    const { tools } = await rpc('tools/list')
    const schema = (name: string) => tools.find((t: { name: string }) => t.name === name).inputSchema
    expect(schema('create_cards').properties.cards.items.properties).toHaveProperty('text')
    expect(schema('create_cards').properties.cards.items.properties).toHaveProperty('nounGender')
    expect(schema('create_cards').required).toEqual(['deck', 'cards'])
    expect(schema('create_sentences').properties.language.enum).toEqual(['de', 'fr', 'en'])
    expect(schema('create_questions').properties.questions.items.properties).toHaveProperty('meaning')
    expect(schema('add_grammar').properties.examples.items.properties).toHaveProperty('text')
    expect(schema('update_sentence').properties).toHaveProperty('text')
    expect(schema('list_decks').properties.language.enum).toEqual(['de', 'fr', 'en', 'all'])
  })

  it('skip only the story note whose gender does not fit, saving the story', async () => {
    const text = 'Je mange la pomme.'
    const note = { word: 'pomme', sentence: text, baseForm: 'la pomme', partOfSpeech: 'noun', translation: 'apple' }
    const result = await call('create_story', { language: 'fr', title: 'La pomme', text, words: [{ ...note, gender: 'le' }, { ...note, word: 'mange', baseForm: 'manger', partOfSpeech: 'verb', translation: 'eat' }] })
    expect(result.isError).toBeUndefined()
    expect(JSON.parse(textOf(result)).words).toMatchObject({ saved: 1, skipped: [{ word: 'pomme', reason: expect.stringMatching(/French nouns use nounGender/) }] })
  })
})
