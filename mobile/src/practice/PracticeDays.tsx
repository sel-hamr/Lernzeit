import { formatPracticeDay, monthOf, wordCount } from '@lernzeit/core/practiceDays'
import { stripCloze } from '@lernzeit/core/german'
import { cardText } from '@lernzeit/core/wordCards'
import { parseDateKey, weekdayOf, WEEKDAY_SHORT } from '@lernzeit/core/time'
import { useRouter } from 'expo-router'
import { CalendarDays, Play } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'
import { Screen } from '../components/Screen'
import { useLanguage } from '../data/learningLanguage'
import { useToday } from '../data/useToday'
import { FadeInUp } from '../motion'
import { numbers, useTheme } from '../theme'
import { Button, EmptyState, GroupedList, Row } from '../ui'
import { usePracticeDays, type DayWords } from './days'

/** Days listed before "Show older days", so a long history opens quickly. */
const PAGE = 45

const monthLabel = (day: string) => parseDateKey(day).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

/** Every day you practised flashcards of the current Learning language, one row each, by month: open a day for its words, or practise today again. */
export function PracticeDays() {
  const { colors, spacing } = useTheme()
  const router = useRouter()
  const { code, name } = useLanguage()
  const days = usePracticeDays()
  const today = useToday()
  const [shown, setShown] = useState(PAGE)
  const todays = days.find((d) => d.day === today)

  const months: { month: string; days: DayWords[] }[] = []
  for (const entry of days.slice(0, shown)) {
    const month = monthOf(entry.day)
    const last = months.at(-1)
    if (last?.month === month) last.days.push(entry)
    else months.push({ month, days: [entry] })
  }

  return (
    <Screen
      title="Practice days"
      footer={
        todays ? (
          <Button
            label={`Practise today · ${todays.words.length.toLocaleString('en')}`}
            size="lg"
            icon={<Play size={15} color={colors.onPrimary} fill={colors.onPrimary} />}
            onPress={() => router.push({ pathname: '/practice', params: { day: today, language: code } })}
            haptic="tap"
          />
        ) : undefined
      }
    >
      {days.length === 0 ? (
        <FadeInUp>
          <EmptyState icon={CalendarDays} title={`No ${name} practice days yet`} body="Every word you practise is added to that day, so you can practise the whole day again later." />
        </FadeInUp>
      ) : (
        <>
          {months.map((group, i) => (
            <FadeInUp key={group.month} index={i} style={{ gap: spacing.sm }}>
              <MonthHeader label={monthLabel(group.days[0].day)} days={group.days} />
              <GroupedList>
                {group.days.map((d) => (
                  <DayRow key={d.day} entry={d} today={today} onPress={() => router.push({ pathname: '/practice-day', params: { day: d.day, language: code } })} />
                ))}
              </GroupedList>
            </FadeInUp>
          ))}
          {days.length > shown ? <Button label={`Show older days · ${days.length - shown}`} variant="outline" onPress={() => setShown((n) => n + PAGE)} /> : null}
        </>
      )}
    </Screen>
  )
}

function MonthHeader({ label, days }: { label: string; days: DayWords[] }) {
  const { colors, type, fonts } = useTheme()
  const words = days.reduce((n, d) => n + d.words.length, 0)
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 }}>
      <Text style={[type.small, { color: colors.ink2, fontFamily: fonts.semibold }]}>{label}</Text>
      <Text style={[type.chip, numbers, { color: colors.muted }]}>{`${days.length} ${days.length === 1 ? 'day' : 'days'} · ${wordCount(words)}`}</Text>
    </View>
  )
}

/** A date badge, the day's name, a line of its words and how many. */
function DayRow({ entry, today, onPress }: { entry: DayWords; today: string; onPress: () => void }) {
  const { colors, type, fonts } = useTheme()
  const { code } = useLanguage()
  const isToday = entry.day === today
  const label = formatPracticeDay(entry.day, today)
  const preview = entry.words
    .slice(0, 6)
    .map((c) => stripCloze(cardText(c, code)))
    .join(', ')
  return (
    <Row
      title={label}
      subtitle={
        <Text style={[type.small, { color: colors.muted }]} numberOfLines={1}>
          {preview}
        </Text>
      }
      chevron
      onPress={onPress}
      accessibilityLabel={`${label}: ${wordCount(entry.words.length)}`}
      left={
        <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: isToday ? colors.accentSoft : colors.raised }}>
          <Text style={[type.bodyMedium, numbers, { fontFamily: fonts.semibold, lineHeight: 18, color: isToday ? colors.accentInk : colors.ink }]}>{parseDateKey(entry.day).getDate()}</Text>
          <Text style={{ fontFamily: fonts.medium, fontSize: 10, lineHeight: 12, color: isToday ? colors.accentInk : colors.muted }}>{WEEKDAY_SHORT[weekdayOf(entry.day)].toUpperCase()}</Text>
        </View>
      }
      right={<Text style={[type.small, numbers, { color: colors.muted }]}>{wordCount(entry.words.length)}</Text>}
    />
  )
}
