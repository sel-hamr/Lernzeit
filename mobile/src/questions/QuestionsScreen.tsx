/*
 * The Questions page, as the web's: the Learning language tabs, then its questions in sets, like the
 * speaking part of an exam. Write your own answer once, then answer from memory and compare. Practise
 * one set or all of them.
 */
import { count } from '@lernzeit/core/text'
import type { QuestionWithAnswer } from '@lernzeit/core/types'
import { useRouter } from 'expo-router'
import { ChevronDown, MessageCircleQuestionMark, Play, Plus } from 'lucide-react-native'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { LanguageTabs } from '../components/LanguageTabs'
import { MeaningRun } from '../components/Meaning'
import { Screen } from '../components/Screen'
import { useLanguage } from '../data/learningLanguage'
import { FadeInUp, listEnter, listExit, listLayout, Pressable, RollingNumber, springs } from '../motion'
import { useCanEditLibrary } from '../libraryAccess'
import { numbers, useTheme } from '../theme'
import { Badge, Button, Card, EmptyState, GroupedList, IconButton, Row } from '../ui'
import { useQuestions, useResponses } from './data'
import { answerCounts, questionSets } from './model'
import { QuestionSheet } from './QuestionSheet'

export function QuestionsScreen() {
  const { colors, type, spacing } = useTheme()
  const router = useRouter()
  const language = useLanguage()
  const questions = useQuestions()
  const responses = useResponses()
  const [editing, setEditing] = useState<{ question?: QuestionWithAnswer; set?: string } | null>(null)
  // Two Learning languages can have a set of the same name, so an open set is kept with its language.
  const [expanded, setExpanded] = useState<string[]>([])
  const canEdit = useCanEditLibrary()
  const sets = useMemo(() => questionSets(questions), [questions])
  const answers = useMemo(() => answerCounts(responses), [responses])
  const prepared = questions.filter((q) => q.myAnswer).length
  const practise = (set?: string) => router.push({ pathname: '/questions/practice', params: set ? { set } : {} })

  return (
    <Screen
      title="Questions"
      right={
        canEdit ? <IconButton icon={Plus} label="New question" onPress={() => setEditing({})} /> : undefined
      }
    >
      <LanguageTabs />
      {!questions.length ? (
        <FadeInUp>
          <EmptyState
            icon={MessageCircleQuestionMark}
            title={`No ${language.name} questions yet`}
            body={canEdit ? `Practise answering ${language.name} questions, like in the speaking part of an exam. Write your own answer once, then answer from memory and compare.` : 'An Admin adds the questions. Then you practise answering them, like in the speaking part of an exam.'}
            action={
              canEdit ? <Button label="Write a question" variant="soft" size="sm" onPress={() => setEditing({})} /> : undefined
            }
          />
        </FadeInUp>
      ) : (
        <>
          <FadeInUp index={0}>
            <Card style={{ gap: spacing.md }}>
              <Text style={[type.small, { color: colors.muted }]}>Your questions</Text>
              <View style={[styles.row, { gap: spacing.sm, alignItems: 'baseline' }]}>
                <RollingNumber value={String(questions.length)} style={[type.hero, { color: colors.ink }]} />
                <Text style={[type.body, numbers, { color: colors.muted }]}>{`${count(sets.length, 'set')} · ${prepared} with your answer`}</Text>
              </View>
              <Button label="Practise all" icon={<Play size={14} color={colors.onPrimary} fill={colors.onPrimary} />} onPress={() => practise()} haptic="tap" />
            </Card>
          </FadeInUp>
          {sets.map(({ set, questions: items, line }, i) => {
            const key = `${language.code}:${set}`
            const open = expanded.includes(key)
            return (
              <Animated.View key={key} layout={listLayout}>
              <FadeInUp index={1 + i} style={{ gap: spacing.sm }}>
                <Card style={{ gap: spacing.md }}>
                  <View style={[styles.row, { gap: spacing.md }]}>
                    <View style={[styles.grow, { gap: 2 }]}>
                      <Text style={[type.section, { color: colors.ink }]}>{set}</Text>
                      <Text style={[type.small, numbers, { color: colors.muted }]}>{line}</Text>
                    </View>
                    {canEdit ? <IconButton icon={Plus} label={`Add a question to ${set}`} variant="raised" size={40} onPress={() => setEditing({ set })} /> : null}
                  </View>
                  <View style={[styles.row, { gap: spacing.sm }]}>
                    <Button label="Practise" size="sm" icon={<Play size={13} color={colors.onPrimary} fill={colors.onPrimary} />} onPress={() => practise(set)} style={styles.grow} />
                    <Pressable
                      onPress={() => setExpanded(open ? expanded.filter((k) => k !== key) : [...expanded, key])}
                      accessibilityRole="button"
                      accessibilityLabel={open ? 'Hide questions' : 'Show questions'}
                      accessibilityState={{ expanded: open }}
                      hitSlop={4}
                      style={[styles.row, styles.toggle, { gap: 4, backgroundColor: colors.chip, borderRadius: 999, paddingHorizontal: spacing.lg }]}
                    >
                      <Text style={[type.small, { color: colors.ink }]}>{open ? 'Hide' : 'Show'}</Text>
                      <Turn open={open}>
                        <ChevronDown size={15} strokeWidth={1.8} color={colors.ink} />
                      </Turn>
                    </Pressable>
                  </View>
                </Card>
                {open ? (
                  <Animated.View entering={listEnter} exiting={listExit}>
                    <GroupedList>
                      {items.map((q) => (
                        <Row
                          key={q.id}
                          onPress={() => setEditing({ question: q })}
                          title={
                            <Text style={[type.bodyMedium, { color: colors.ink }]} numberOfLines={2}>
                              {q.question}
                            </Text>
                          }
                          subtitle={<QuestionLine english={q.english} answers={answers.get(q.id)} />}
                          right={<Badge label={q.myAnswer ? 'Your answer' : 'No answer yet'} tone={q.myAnswer ? 'accent' : 'neutral'} />}
                        />
                      ))}
                    </GroupedList>
                  </Animated.View>
                ) : null}
              </FadeInUp>
              </Animated.View>
            )
          })}
        </>
      )}
      <QuestionSheet open={!!editing} answerOnly={!canEdit} question={editing?.question} set={editing?.set} sets={sets.map((s) => s.set)} onClose={() => setEditing(null)} />
    </Screen>
  )
}

/** A chevron that turns over on a spring when its section opens. */
/** Under a question in the list: its meaning, isolated so an Arabic one keeps its direction, and how often it was answered. */
function QuestionLine({ english, answers }: { english?: string; answers?: number }) {
  const { colors, type } = useTheme()
  const answered = answers ? count(answers, 'answer') : ''
  if (!english && !answered) return null
  return (
    <Text style={[type.small, { color: colors.muted }]} numberOfLines={2}>
      {english ? <MeaningRun text={english} style={type.small} /> : null}
      {english && answered ? ' · ' : ''}
      {answered}
    </Text>
  )
}

function Turn({ open, children }: { open: boolean; children: ReactNode }) {
  const reduced = useReducedMotion()
  const turn = useSharedValue(open ? 1 : 0)
  useEffect(() => {
    turn.value = reduced ? (open ? 1 : 0) : withSpring(open ? 1 : 0, springs.snappy)
  }, [open, reduced, turn])
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  toggle: { height: 40 },
})
