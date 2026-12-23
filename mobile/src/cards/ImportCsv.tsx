import { csvColumns, csvTemplate, parseCardsCsv, type CsvPreview } from '@lernzeit/core/csv'
import { count } from '@lernzeit/core/text'
import { tensesOf } from '@lernzeit/core/wordCards'
import * as DocumentPicker from 'expo-document-picker'
import { File, Paths } from 'expo-file-system'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Sharing from 'expo-sharing'
import { Check, Download, FileSpreadsheet, FileUp } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Screen } from '../components/Screen'
import { useLanguage } from '../data/learningLanguage'
import { FadeInUp, haptics } from '../motion'
import { useLocalLibrary } from '../store/live'
import { numbers, useTheme } from '../theme'
import { Badge, Button, Card, SelectRow, Tile } from '../ui'
import { importCsvRows } from './csvImport'
import { useDecks } from './data'
import { KeepCardLanguage } from './KeepCardLanguage'


/** Import cards from a CSV file in one Learning language: pick it, see what it holds, choose the deck for rows without one. */
export function ImportCsv() {
  const { deckId, language } = useLocalSearchParams<{ deckId?: string; language?: string }>()
  return (
    <KeepCardLanguage deckId={deckId} language={language}>
      <Import />
    </KeepCardLanguage>
  )
}

function Import() {
  const language = useLanguage()
  const { deckId } = useLocalSearchParams<{ deckId?: string }>()
  const library = useLocalLibrary()
  const router = useRouter()
  const decks = useDecks()
  const { colors, type, spacing, radius, fonts } = useTheme()
  const [deck, setDeck] = useState(deckId && decks.some((d) => d.id === deckId) ? String(deckId) : (decks[0]?.id ?? ''))
  const [preview, setPreview] = useState<CsvPreview>()
  const [name, setName] = useState('')
  const [message, setMessage] = useState<string>()

  const pick = async () => {
    setMessage(undefined)
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'], copyToCacheDirectory: true })
      const asset = result.canceled ? undefined : result.assets[0]
      if (!asset) return
      const read = parseCardsCsv(await new File(asset.uri).text(), language.code)
      setPreview(read.otherLanguage ? undefined : read)
      setName(asset.name)
      if (read.otherLanguage) setMessage(read.otherLanguage.message)
    } catch {
      setMessage('Could not read that file.')
    }
  }
  const run = () => {
    if (!preview) return
    try {
      const done = importCsvRows(library, preview.rows, deck, language.code)
      setMessage(`Imported ${count(done.cards, 'card')}${done.newDecks ? ` and ${count(done.newDecks, 'new deck')}` : ''}.`)
      setPreview(undefined)
      haptics.success()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'The import failed.')
    }
  }
  const shareTemplate = async () => {
    setMessage(undefined)
    try {
      const file = new File(Paths.cache, `lernzeit-${language.name.toLowerCase()}-template.csv`)
      if (file.exists) file.delete()
      file.create()
      file.write(csvTemplate(language.code))
      if (!(await Sharing.isAvailableAsync())) return setMessage(`Template saved to ${file.uri}.`)
      await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: `${language.name} CSV template` })
    } catch {
      setMessage('Could not make the template.')
    }
  }
  const names = csvColumns(language.code)
  const [word, meaning] = names
  // English verbs have verb forms only, so its file has no tense columns.
  const extra = ['type', 'verb_forms', ...tensesOf(language.code)].join(', ')
  const columns = `${names.join(', ')} (also ${extra}). Only ${word} and ${meaning} are needed.`
  const imported = message?.startsWith('Imported')
  return (
    <Screen
      title={`Import ${language.name} cards`}
      footer={
        preview ? (
          <Button label={`Import ${count(preview.rows.length, 'card')}`} size="lg" disabled={preview.rows.length === 0 || (!deck && decks.length === 0 && preview.rows.some((r) => !r.deck))} onPress={run} />
        ) : imported ? (
          <Button label="Back to cards" size="lg" onPress={() => router.dismissTo('/flashcards')} />
        ) : undefined
      }
    >
      <FadeInUp index={0}>
        <Card>
          <View style={[styles.row, { gap: spacing.md }]}>
            <Tile bg={colors.accentSoft} size={48}>
              <FileSpreadsheet size={22} strokeWidth={1.8} color={colors.accentInk} />
            </Tile>
            <View style={[styles.grow, { gap: 2 }]}>
              <Text style={[type.section, { color: colors.ink }]}>{`A CSV file of ${language.name} cards`}</Text>
              <Text style={[type.small, { color: colors.muted }]}>One card per row, a header row first</Text>
            </View>
          </View>
          <Text style={[type.body, { color: colors.ink2 }]}>{`Columns: ${columns}`}</Text>
          <Button label={preview ? 'Choose another file' : 'Choose a CSV file'} variant={preview ? 'soft' : 'primary'} icon={<FileUp size={16} color={preview ? colors.ink : colors.onPrimary} />} onPress={() => void pick()} />
          <Button label="Share the template" variant="ghost" icon={<Download size={16} color={colors.ink} />} onPress={() => void shareTemplate()} />
        </Card>
      </FadeInUp>
      {preview ? (
        <FadeInUp index={1}>
          <Card>
            <Text style={[type.small, { color: colors.muted }]} numberOfLines={1}>
              {name}
            </Text>
            <View style={[styles.row, { gap: spacing.sm, alignItems: 'baseline' }]}>
              <Text style={[type.hero, { color: colors.ink }]}>{preview.rows.length}</Text>
              <Text style={[type.bodyMedium, { color: colors.muted }]}>{`${preview.rows.length === 1 ? 'card' : 'cards'} ready${preview.skipped.length ? `, ${count(preview.skipped.length, 'row')} skipped` : ''}`}</Text>
            </View>
            {preview.deckNames.length ? (
              <View style={[styles.row, { gap: spacing.xs, flexWrap: 'wrap' }]}>
                <Text style={[type.small, { color: colors.muted }]}>Decks in the file:</Text>
                {preview.deckNames.map((d) => (
                  <Badge key={d} label={d} tone="neutral" />
                ))}
              </View>
            ) : null}
            {preview.skipped.slice(0, 5).map((s) => (
              <Text key={s.line} style={[type.small, numbers, { color: colors.dangerInk }]}>{`Line ${s.line}: ${s.reason}`}</Text>
            ))}
            <SelectRow label="Deck for rows without one" value={deck} display={decks.find((d) => d.id === deck)?.name ?? 'No deck'} options={decks.map((d) => ({ value: d.id, label: d.name }))} onChange={setDeck} />
          </Card>
        </FadeInUp>
      ) : null}
      {message ? (
        <FadeInUp index={0}>
          <View style={[styles.row, { gap: spacing.md, padding: spacing.lg, borderRadius: radius.block, backgroundColor: imported ? colors.accentSoft : colors.dangerSoft }]}>
            {imported ? <Check size={20} strokeWidth={2.2} color={colors.accentInk} /> : null}
            <Text style={[type.bodyMedium, styles.grow, { color: imported ? colors.accentInk : colors.dangerInk, fontFamily: fonts.medium }]} accessibilityLiveRegion="polite">
              {message}
            </Text>
          </View>
        </FadeInUp>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({ grow: { flex: 1 }, row: { flexDirection: 'row', alignItems: 'center' } })
