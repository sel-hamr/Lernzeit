import { readLanguageCode } from '@lernzeit/core/languages'
import { formatPracticeDay, wordCount } from '@lernzeit/core/practiceDays'
import type { Card } from '@lernzeit/core/types'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { CalendarDays, Play } from 'lucide-react-native'
import { useState } from 'react'
import { Text } from 'react-native'
import { GermanLine } from '../cards/CardPicture'
import { useDecks } from '../cards/data'
import { Meaning, useMeaningString } from '../components/Meaning'
import { Screen } from '../components/Screen'
import { KeepLanguage, useLanguage } from '../data/learningLanguage'
import { useToday } from '../data/useToday'
import { FadeInUp } from '../motion'
import { numbers, useTheme } from '../theme'
import { Button, EmptyState, GroupedList, Row } from '../ui'
import { useDayWords } from './days'

/** Words listed before "Show more", so a day of hundreds of words opens quickly. */
const PAGE = 80

/** One practice day in the Learning language of the list it was opened from: all its words, and Practise all to go over them again together. */
export function PracticeDay() {
  const { language } = useLocalSearchParams<{ language?: string }>()
  return (
    <KeepLanguage language={language ? readLanguageCode(language) : undefined}>
      <Day />
    </KeepLanguage>
  )
}

function Day() {
  const { code } = useLanguage()
  const { day = '' } = useLocalSearchParams<{ day?: string }>()
  const { colors, type } = useTheme()
  const router = useRouter()
  const today = useToday()
  const words = useDayWords(String(day))
  const decks = useDecks()
  const [shown, setShown] = useState(PAGE)
  const deckCount = new Set(words.map((c) => c.deckId)).size
  const deckName = deckCount === 1 ? decks.find((d) => d.id === words[0]?.deckId)?.name : undefined

  return (
    <Screen
      title={day ? formatPracticeDay(String(day), today) : 'Practice day'}
      footer={
        words.length ? (
          <Button
            label={`Practise all ${words.length.toLocaleString('en')}`}
            size="lg"
            icon={<Play size={15} color={colors.onPrimary} fill={colors.onPrimary} />}
            onPress={() => router.push({ pathname: '/practice', params: { day, language: code } })}
            haptic="tap"
          />
        ) : undefined
      }
    >
      {words.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No words on this day" body="The cards you practised on this day were deleted." />
      ) : (
        <>
          <Text style={[type.small, numbers, { color: colors.muted, paddingHorizontal: 4 }]}>
            {[wordCount(words.length), deckCount > 1 ? `${deckCount} decks` : deckName].filter(Boolean).join(' · ')}
          </Text>
          <FadeInUp>
            <GroupedList>
              {words.slice(0, shown).map((card) => (
                <WordRow key={card.id} card={card} onPress={() => router.push({ pathname: '/card/[id]', params: { id: card.id } })} />
              ))}
            </GroupedList>
          </FadeInUp>
          {words.length > shown ? <Button label={`Show more · ${words.length - shown} left`} variant="outline" onPress={() => setShown((n) => n + PAGE)} /> : null}
        </>
      )}
    </Screen>
  )
}

function WordRow({ card, onPress }: { card: Card; onPress: () => void }) {
  const { colors, type } = useTheme()
  const meaningString = useMeaningString()
  return <Row title={<GermanLine card={card} numberOfLines={1} style={[type.bodyMedium, { color: colors.ink }]} />} subtitle={<Meaning text={card.english} numberOfLines={2} style={[type.small, { color: colors.muted }]} />} chevron onPress={onPress} accessibilityLabel={`${card.german}, ${meaningString(card.english)}`} />
}
