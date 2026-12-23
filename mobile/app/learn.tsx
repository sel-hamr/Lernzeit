import { LEARNING_LANGUAGES, materialLine } from '@lernzeit/core/languages'
import { ChevronRight } from 'lucide-react-native'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useOpening } from '../src/data/firstLanguage'
import { setLearningLanguage } from '../src/data/learningLanguage'
import { Pressable } from '../src/motion'
import { useLiveQuery, useLocalLibrary } from '../src/store/live'
import { useTheme } from '../src/theme'

/**
 * "What do you want to learn?": the one thing a new User is asked, once their first sync has come
 * down. It has no Skip and no close. A pick opens the app on Today (the root layout shuts this screen
 * and opens the tabs), and leaving without one asks again next time.
 */
export default function Learn() {
  return useOpening() === 'ask' ? <Question /> : <Waiting />
}

function Waiting() {
  const { colors, type, spacing } = useTheme()
  return (
    <View style={[styles.waiting, { backgroundColor: colors.canvas, gap: spacing.md }]}>
      <ActivityIndicator color={colors.ink} />
      <Text style={[type.body, { color: colors.muted }]} accessibilityLiveRegion="polite">
        Getting your library ready…
      </Text>
    </View>
  )
}

function Question() {
  const { colors, type, spacing, radius } = useTheme()
  const insets = useSafeAreaInsets()
  const library = useLocalLibrary()
  const material = useLiveQuery(
    ['decks', 'cards', 'stories', 'questions', 'grammarTopics'],
    (l) => {
      const all = { decks: l.list<{ id: string }>('decks'), cards: l.list<{ deckId: string }>('cards'), stories: l.list('stories'), questions: l.list('questions'), grammarTopics: l.list('grammarTopics') }
      return LEARNING_LANGUAGES.map(({ code }) => materialLine(all, code))
    },
    [],
  )
  return (
    <ScrollView
      style={{ backgroundColor: colors.canvas }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl, paddingHorizontal: spacing.xl, gap: spacing.lg }]}
    >
      <Text style={[type.title, { color: colors.ink }]} accessibilityRole="header">
        What do you want to learn?
      </Text>
      <View style={{ gap: spacing.md }}>
        {LEARNING_LANGUAGES.map(({ code, name, meaning }, i) => (
          <Pressable
            key={code}
            haptic="select"
            scaleTo={0.98}
            accessibilityRole="button"
            accessibilityLabel={`${name}: explained in ${meaning.name}, ${material[i]}`}
            onPress={() => setLearningLanguage(library, code)}
            style={[styles.choice, { backgroundColor: colors.card, borderRadius: radius.row, padding: spacing.lg, gap: spacing.md }]}
          >
            <View style={styles.words}>
              <Text style={[type.bodyMedium, { color: colors.ink }]}>{name}</Text>
              <Text style={[type.small, { color: colors.ink2 }]}>Explained in {meaning.name}</Text>
              <Text style={[type.small, { color: colors.muted }]}>{material[i]}</Text>
            </View>
            <ChevronRight size={18} strokeWidth={1.8} color={colors.muted} />
          </Pressable>
        ))}
      </View>
      <Text style={[type.body, { color: colors.muted }]}>You can switch any time.</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  waiting: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: { flexGrow: 1, justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center' },
  words: { flex: 1, gap: 2 },
})
