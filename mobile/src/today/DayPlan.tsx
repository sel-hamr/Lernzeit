import { useRouter } from 'expo-router'
import { ArrowRight, BookA, BookOpen, Check, Copy, MessageCircleQuestionMark, type LucideIcon } from 'lucide-react-native'
import type { PlanStepId } from '@lernzeit/core/dayPlan'
import { StyleSheet, Text, View } from 'react-native'
import { useLanguage } from '../data/learningLanguage'
import { AnimatedBar, Skeleton, SkeletonBlock } from '../motion'
import { numbers, useTheme } from '../theme'
import { Button, Row, Tile } from '../ui'
import { describeStep, type DayPlanStep } from './planSteps'
import { useDayPlan } from './useDayPlan'

const ICONS: Record<PlanStepId, LucideIcon> = { review: Copy, story: BookOpen, grammar: BookA, questions: MessageCircleQuestionMark }

/**
 * What to study today in the Learning language, in order. The first step that waits has the screen's one
 * main button; the others open with a tap on their row, so there is always one clear next thing to do.
 */
export function DayPlan() {
  const { colors, type, spacing, radius, shadow } = useTheme()
  const { name } = useLanguage()
  const plan = useDayPlan()
  const card = [{ backgroundColor: colors.card, borderRadius: radius.card, padding: spacing.xl, gap: spacing.md }, shadow.card]
  if (!plan) return <DayPlanSkeleton />
  if (!plan.length) return null
  const next = plan.find((step) => step.status === 'todo')
  const counted = plan.filter((step) => step.status !== 'none')
  const done = counted.filter((step) => step.status === 'done').length
  return (
    <View testID="day-plan" style={card}>
      <View style={styles.header}>
        <Text style={[type.section, styles.grow, { color: colors.ink }]} accessibilityRole="header">
          {counted.length > 0 && !next ? `${name} is done for today` : `Your ${name} today`}
        </Text>
        {counted.length > 0 ? <Text style={[type.small, numbers, { color: colors.muted }]}>{`${done} of ${counted.length} steps`}</Text> : null}
      </View>
      {counted.length > 0 ? <AnimatedBar value={done / counted.length} height={6} label="Today's plan progress" /> : null}
      <View>
        {plan.map((step, i) => (
          <View key={step.id}>
            {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }} /> : null}
            <PlanRow step={step} isNext={step === next} />
          </View>
        ))}
      </View>
    </View>
  )
}

function PlanRow({ step, isNext }: { step: DayPlanStep; isNext: boolean }) {
  const { colors, type, spacing } = useTheme()
  const { code } = useLanguage()
  const router = useRouter()
  const { title, detail, action, href } = describeStep(step, code)
  const done = step.status === 'done'
  const Icon = done ? Check : ICONS[step.id]
  const tile = isNext ? { bg: colors.accent, fg: colors.onAccent } : done ? { bg: colors.accentSoft, fg: colors.accentInk } : { bg: colors.raised, fg: step.status === 'todo' ? colors.ink2 : colors.muted }
  const open = () => router.navigate(href)
  return (
    <>
      <Row
        testID={`plan-${step.id}`}
        onPress={open}
        chevron={!isNext}
        accessibilityLabel={`${title}, ${detail}${done ? ', done' : ''}`}
        left={
          <Tile bg={tile.bg}>
            <Icon size={18} strokeWidth={done ? 2.4 : 1.8} color={tile.fg} />
          </Tile>
        }
        title={<Text style={[type.bodyMedium, { color: step.status === 'todo' ? colors.ink : colors.muted }]}>{title}</Text>}
        subtitle={
          <Text style={[type.small, numbers, { color: colors.muted }]} numberOfLines={2}>
            {detail}
          </Text>
        }
      />
      {isNext ? <Button label={action} icon={<ArrowRight size={16} strokeWidth={2} color={colors.onPrimary} />} onPress={open} style={{ marginBottom: spacing.lg }} /> : null}
    </>
  )
}

/** The plan's shape until it is known, so what is below does not jump. */
function DayPlanSkeleton() {
  const { colors, spacing, radius, shadow } = useTheme()
  return (
    <Skeleton testID="day-plan-loading" label="Loading today's plan" style={[{ backgroundColor: colors.card, borderRadius: radius.card, padding: spacing.xl, gap: spacing.xl }, shadow.card]}>
      <SkeletonBlock width="55%" height={18} radius={8} />
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.header, { justifyContent: 'flex-start' }]}>
          <SkeletonBlock width={40} height={40} radius={14} />
          <View style={[styles.grow, { gap: spacing.sm }]}>
            <SkeletonBlock width="50%" height={14} radius={7} />
            <SkeletonBlock width="35%" height={12} radius={6} />
          </View>
        </View>
      ))}
    </Skeleton>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  grow: { flex: 1 },
})
