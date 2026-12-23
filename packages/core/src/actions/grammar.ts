import { DEFAULT_GROUP, exerciseProblem, normalizeTopic, type TopicInput } from '../grammar'
import { languageOf, type LanguageCode } from '../languages'
import {
  BridgeError,
  MAX_GRAMMAR_EXAMPLES_PER_CALL,
  MAX_GRAMMAR_EXERCISES_PER_CALL,
  MAX_GRAMMAR_TEXT,
  MAX_RULE_CHARS,
  type AddGrammarParams,
  type AddGrammarResult,
  type GrammarTopicDetails,
  type GrammarTopicSummary,
  type ListGrammarTopicsResult,
  type ListParams,
  type ReadGrammarTopicParams,
} from '../protocol'
import type { ExerciseStat, GrammarTopic } from '../types'
import { parseLevel } from '../stories'
import { byId, inChoice, invalid, key, languageName, languageToRead, oneNamed, readIn, requiredLanguage, type ActionContext } from './shared'

/** Saves a topic as the editor does. Exercises that were removed take their scores with them. A topic keeps its language. */
function saveTopic(ctx: ActionContext, input: TopicInput, language: LanguageCode, previous?: GrammarTopic): GrammarTopic {
  const topic: GrammarTopic = {
    ...previous,
    ...normalizeTopic(input),
    id: previous?.id ?? ctx.newId(),
    language: previous ? previous.language : language,
    createdAt: previous?.createdAt ?? ctx.now,
    updatedAt: ctx.now,
  }
  if (topic.language === undefined) delete topic.language
  if (!topic.drill) delete topic.drill
  ctx.store.put('grammarTopics', topic)
  if (previous) {
    const kept = new Set(topic.exercises.map((e) => e.id))
    for (const e of previous.exercises) if (!kept.has(e.id)) ctx.store.remove('exerciseStats', e.id)
  }
  return topic
}

function describeTopic(topic: GrammarTopic): GrammarTopicSummary {
  return { id: topic.id, language: languageOf(topic), title: topic.title, english: topic.english, level: topic.level, group: topic.group, exercises: topic.exercises.length }
}

export async function listGrammarTopics({ language: asked }: ListParams, ctx: ActionContext): Promise<ListGrammarTopicsResult> {
  const language = await languageToRead(ctx, asked)
  const all = await ctx.store.list<GrammarTopic>('grammarTopics')
  return { ...readIn(language, all), topics: all.filter(inChoice(language)).sort((a, b) => a.createdAt - b.createdAt || byId(a, b)).map(describeTopic) }
}

/**
 * Finds grammar topics by id, title or English name, as list_grammar_topics shows them: a function
 * that answers grammar_topic_not_found, listing the real titles, for a name that matches none. With
 * a `language` only its topics are found, even by id; without one, a name used in several languages
 * is refused with each id and language.
 */
export async function grammarTopicFinder(ctx: ActionContext, language?: LanguageCode): Promise<(ref: string) => GrammarTopic> {
  const topics = (await ctx.store.list<GrammarTopic>('grammarTopics')).sort(byId).filter((t) => !language || languageOf(t) === language)
  return (ref) => {
    const named = (match: (t: GrammarTopic) => boolean) => oneNamed(topics.filter(match), 'grammar topic', ref)
    const topic =
      topics.find((t) => t.id === ref.trim()) ?? named((t) => key(t.title) === key(ref)) ?? named((t) => !!t.english && key(t.english) === key(ref))
    if (!topic) {
      const where = language ? `${languageName(language)} grammar topic` : 'grammar topic'
      throw new BridgeError('grammar_topic_not_found', `There is no ${where} "${ref}". Topics: ${topics.map((t) => t.title).join(', ') || 'none'}.`)
    }
    return topic
  }
}

export async function readGrammarTopic({ topic: ref }: ReadGrammarTopicParams, ctx: ActionContext): Promise<GrammarTopicDetails> {
  if (!ref?.trim()) throw invalid('Name the topic: its id or title from list_grammar_topics.')
  const topic = (await grammarTopicFinder(ctx))(ref)
  const stats = new Map((await ctx.store.list<ExerciseStat>('exerciseStats', { topicId: topic.id })).map((s) => [s.id, s]))
  return {
    ...describeTopic(topic),
    summary: topic.summary || undefined,
    rule: topic.rule,
    examples: topic.examples.map(({ de, en }) => ({ text: de, meaning: en })),
    exercises: topic.exercises.map(({ id, text, en, why }) => {
      const stat = stats.get(id)
      return { id, text, meaning: en, why, right: stat?.right, wrong: stat?.wrong }
    }),
    drill: topic.drill && { kind: topic.drill.kind, tense: topic.drill.tense },
  }
}

/**
 * Adds a grammar topic, or exercises and examples to one. An existing topic
 * keeps its title, section and rule; a rule is only filled in when it has none.
 */
export async function addGrammar(params: AddGrammarParams, ctx: ActionContext): Promise<AddGrammarResult> {
  const { topic: name, english, group, level, summary, rule, examples = [], exercises = [] } = params
  const language = requiredLanguage(params.language)
  const title = name.trim().replace(/\s+/g, ' ')
  if (!title) throw invalid('Name the topic.')
  if (title.length > MAX_GRAMMAR_TEXT) throw invalid(`Keep the topic title under ${MAX_GRAMMAR_TEXT} characters.`)
  if (exercises.length > MAX_GRAMMAR_EXERCISES_PER_CALL) throw invalid(`Send at most ${MAX_GRAMMAR_EXERCISES_PER_CALL} exercises per call.`)
  if (examples.length > MAX_GRAMMAR_EXAMPLES_PER_CALL) throw invalid(`Send at most ${MAX_GRAMMAR_EXAMPLES_PER_CALL} examples per call.`)
  if ((rule?.length ?? 0) > MAX_RULE_CHARS) throw invalid(`Keep the rule under ${MAX_RULE_CHARS} characters.`)
  if (level !== undefined && !parseLevel(level)) throw invalid('level must be one of A1, A2, B1, B2, C1 or C2.')
  exercises.forEach((e, i) => {
    if ([e.text, e.meaning, e.why].some((text) => (text?.length ?? 0) > MAX_GRAMMAR_TEXT)) throw invalid(`Keep exercise ${i + 1} under ${MAX_GRAMMAR_TEXT} characters per field.`)
    const problem = exerciseProblem(e.text)
    if (problem) throw invalid(`Exercise ${i + 1} ("${e.text.trim()}"): ${problem}.`)
  })
  examples.forEach((e, i) => {
    if (!e.text?.trim()) throw invalid(`Example ${i + 1} needs text.`)
    if ([e.text, e.meaning].some((text) => (text?.length ?? 0) > MAX_GRAMMAR_TEXT)) throw invalid(`Keep example ${i + 1} under ${MAX_GRAMMAR_TEXT} characters.`)
  })

  const topics = (await ctx.store.list<GrammarTopic>('grammarTopics')).sort(byId)
  const byRefId = topics.find((t) => t.id === name)
  if (byRefId && languageOf(byRefId) !== language) {
    throw invalid(`"${byRefId.title}" is a ${languageName(languageOf(byRefId))} grammar topic, not ${languageName(language)}. Nothing was saved.`)
  }
  // Titles are unique inside one language: a German and a French topic may share one.
  const existing = byRefId ?? topics.find((t) => languageOf(t) === language && key(t.title) === key(title))
  if (existing && !exercises.length && !examples.length && !rule?.trim()) throw invalid('Send exercises, examples or a rule to add to the topic.')
  if (!existing && !exercises.length && !rule?.trim()) throw invalid('A new topic needs a rule or some exercises.')

  const seen = new Set(existing?.exercises.map((e) => key(e.text)))
  const skipped: string[] = []
  const fresh = exercises.flatMap((e) => {
    if (seen.has(key(e.text))) {
      skipped.push(e.text.trim())
      return []
    }
    seen.add(key(e.text))
    return [{ id: ctx.newId(), text: e.text, en: e.meaning, why: e.why }]
  })
  const knownExamples = new Set(existing?.examples.map((e) => key(e.de)))
  const newExamples = examples
    .filter((e) => !knownExamples.has(key(e.text)) && knownExamples.add(key(e.text)))
    .map((e) => ({ de: e.text, en: e.meaning }))

  const saved = existing
    ? saveTopic(
        ctx,
        {
          ...existing,
          rule: existing.rule.trim() ? existing.rule : (rule ?? ''),
          examples: [...existing.examples, ...newExamples],
          exercises: [...existing.exercises, ...fresh],
        },
        language,
        existing,
      )
    : saveTopic(ctx, { title, english, group: group?.trim() || DEFAULT_GROUP, level, summary, rule: rule ?? '', examples: newExamples, exercises: fresh, drill: undefined }, language)
  return { topic: describeTopic(saved), created: !existing, added: fresh.length, skipped }
}
