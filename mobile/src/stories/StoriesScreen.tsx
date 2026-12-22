import type { StoryWithReading } from '@lernzeit/core/types'
import { count } from '@lernzeit/core/text'
import { useRouter } from 'expo-router'
import { BookOpen, Plus, WandSparkles } from 'lucide-react-native'
import { memo, useCallback, useMemo, useState } from 'react'
import { FlatList, Platform, StyleSheet, Text, View } from 'react-native'
import { FadeInUp, Pressable } from '../motion'
import { useTabBarSpace } from '../components/BottomBar'
import { LanguageTabs } from '../components/LanguageTabs'
import { StoryListSkeleton } from '../components/Skeletons'
import { useLanguage } from '../data/learningLanguage'
import { useCanEditLibrary } from '../libraryAccess'
import { usePullToSync } from '../sync/PullToSync'
import { useFirstSync } from '../sync/status'
import { useTheme } from '../theme'
import { Badge, Button, EmptyState } from '../ui'
import { AiStorySheet } from './AiStorySheet'
import { useStories, useVocabulary } from './data'
import { storyTile, type Vocabulary } from './model'
import { CoverageBar, StoryCover } from './parts'

/** The Stories tab: the Learning language tabs, then every story of the current one with its cover, how much of it your decks cover, and how hard it reads now. */
export function StoriesScreen() {
  const { colors, type, spacing } = useTheme()
  const router = useRouter()
  const { name } = useLanguage()
  const stories = useStories()
  const vocabulary = useVocabulary()
  const [ai, setAi] = useState(false)
  const canEdit = useCanEditLibrary()
  const barSpace = useTabBarSpace()
  const read = stories.filter((s) => s.readCount > 0).length
  const firstSync = useFirstSync()
  const refresh = usePullToSync()
  const openStory = useCallback((id: string) => router.push(`/story/${id}`), [router])

  const header = (
    <View style={{ gap: spacing.md, paddingBottom: spacing.sm }}>
      <LanguageTabs />
      <View style={[styles.row, { gap: spacing.sm }]}>
        <Text style={[type.small, styles.grow, { color: colors.muted, paddingHorizontal: 4 }]} numberOfLines={1}>
          {`${count(stories.length, 'story', 'stories')} · ${read} read · tap any word while you read`}
        </Text>
      </View>
      {canEdit ? (
        <View style={[styles.row, { gap: spacing.sm }]}>
          <Button label="Write with AI" icon={<WandSparkles size={16} strokeWidth={1.8} color={colors.onPrimary} />} onPress={() => setAi(true)} style={styles.grow} />
          <Button label="New story" variant="soft" icon={<Plus size={17} strokeWidth={2} color={colors.ink} />} onPress={() => router.push('/story/edit')} style={styles.grow} />
        </View>
      ) : null}
    </View>
  )

  return (
    <View style={[styles.grow, { backgroundColor: colors.canvas }]}>
      <FlatList
        data={stories}
        keyExtractor={storyKey}
        refreshControl={refresh}
        ListHeaderComponent={stories.length ? header : <LanguageTabs />}
        ListEmptyComponent={
          firstSync ? (
            <StoryListSkeleton />
          ) : (
          <FadeInUp>
            <EmptyState
              icon={BookOpen}
              title={`No ${name} stories yet`}
              body={canEdit ? `Read short ${name} stories with your decks. Words you are learning light up, and any word can become a card.` : 'An Admin adds the stories. Words you are learning light up as you read.'}
              action={
                canEdit ? (
                  <View style={{ gap: spacing.sm, alignItems: 'center' }}>
                    <View style={[styles.row, { gap: spacing.sm }]}>
                      <Button label="Write with AI" variant="soft" size="sm" onPress={() => setAi(true)} />
                      <Button label="Write a story" variant="soft" size="sm" onPress={() => router.push('/story/edit')} />
                    </View>
                  </View>
                ) : undefined
              }
            />
          </FadeInUp>
          )
        }
        contentContainerStyle={{ paddingHorizontal: spacing.pageX, paddingTop: spacing.xs, paddingBottom: barSpace, gap: spacing.cardGap }}
        initialNumToRender={6}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        renderItem={({ item, index }) => {
          // Only the first screenful rises in; tiles scrolled to later just show.
          const tile = <StoryTile story={item} vocabulary={vocabulary} onOpen={openStory} />
          return index < 6 ? <FadeInUp index={index}>{tile}</FadeInUp> : tile
        }}
      />
      <AiStorySheet open={canEdit && ai} onClose={() => setAi(false)} onRead={(id) => router.push(`/story/${id}`)} />
    </View>
  )
}

const storyKey = (s: StoryWithReading) => s.id

const StoryTile = memo(function StoryTile({ story, vocabulary, onOpen }: { story: StoryWithReading; vocabulary: Vocabulary; onOpen: (id: string) => void }) {
  const { colors, type, spacing, radius, shadow } = useTheme()
  const tile = useMemo(() => storyTile(story, vocabulary), [story, vocabulary])
  return (
    <Pressable
      onPress={() => onOpen(story.id)}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={[story.title, story.level, tile.difficulty?.label, tile.meta].filter(Boolean).join(', ')}
      style={[styles.row, { alignItems: 'stretch', backgroundColor: colors.card, borderRadius: radius.block, padding: spacing.md, gap: spacing.md }, shadow.card]}
    >
      <StoryCover story={story} initial={tile.initial} />
      <View style={[styles.grow, { gap: 6, justifyContent: 'space-between' }]}>
        <View style={{ gap: 2 }}>
          <Text style={[type.section, { color: colors.ink }]} numberOfLines={1}>
            {story.title}
          </Text>
          <Text style={[type.small, { color: colors.muted }]} numberOfLines={2}>
            {tile.preview}
          </Text>
        </View>
        <View style={{ gap: 6 }}>
          <View style={[styles.row, { gap: spacing.xs, flexWrap: 'wrap' }]}>
            {tile.difficulty ? <Badge label={tile.difficulty.label} tone={tile.difficulty.tone} /> : null}
            {tile.read ? <Badge label={tile.read} tone="neutral" /> : null}
          </View>
          <CoverageBar coverage={tile.coverage} height={5} />
          <Text style={[type.chip, { color: colors.muted }]} numberOfLines={1}>{`${tile.inDecks} · ${tile.meta}`}</Text>
        </View>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
})
