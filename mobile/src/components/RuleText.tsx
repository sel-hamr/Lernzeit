/*
 * A grammar rule as core parses it (parseRule / parseInline): paragraphs, "- " lists, "| a | b |"
 * tables and "### " headings, with **bold** and *italic* inline. Story notes use the inline part.
 * Arabic runs from the right (docs/languages.md, "Arabic meanings"): its paragraphs, bullets and a
 * table's first column.
 */
import { parseInline, parseRule } from '@lernzeit/core/grammar'
import { hasArabic, meaningRuns } from '@lernzeit/core/meaning'
import { Fragment, useMemo, useRef, type ComponentRef } from 'react'
import { ScrollView, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle } from 'react-native'
import { fonts as themeFonts, type as themeType, useTheme } from '../theme'

/** Arabic letters are about 16% larger than the English beside them. */
export const ARABIC_SCALE = 1.16
/** Joined Arabic letters need room: line height as a share of the text's size. */
export const ARABIC_LINE_HEIGHT = 1.75
/** Marks that set a direction without showing (Unicode bidi controls). */
export const RLM = '\u200F'
const LRI = '\u2066'
export const FSI = '\u2068'
export const PDI = '\u2069'

/** The Noto Naskh Arabic weight that matches a Geist family. */
export function arabicFamily(family: unknown): string {
  if (family === themeFonts.semibold) return themeFonts.arabic.semibold
  if (family === themeFonts.medium) return themeFonts.arabic.medium
  return themeFonts.arabic.regular
}

/** The size of a style's text, or the body's. */
export const fontSizeOf = (style: StyleProp<TextStyle>): number => StyleSheet.flatten(style)?.fontSize ?? themeType.body.fontSize

/**
 * Text with **bold** (in the accent ink) and *italic*. Text with Arabic runs right to left, starting at
 * the right edge (or the centre, with `align`): its Arabic in Naskh, and each run of English in Geist,
 * isolated so it keeps its own direction.
 */
export function Inline({ text, style, align, ...props }: InlineProps) {
  const { colors, fonts } = useTheme()
  if (hasArabic(text)) return <ArabicInline text={text} style={style} align={align} {...props} />
  return (
    <Text style={[style, align && { textAlign: align }]} {...props}>
      {parseInline(text).map((part, i) => (
        <Text key={i} style={[part.bold && { fontFamily: fonts.semibold, color: colors.accentInk }, part.italic && { fontStyle: 'italic' }]}>
          {part.text}
        </Text>
      ))}
    </Text>
  )
}

/** What Inline shows, and the Text props it passes on (lines, wrapping, a label). */
export type InlineProps = Omit<TextProps, 'style' | 'children'> & { text: string; style?: StyleProp<TextStyle>; align?: 'center' }

function ArabicInline({ text, style, align, ...props }: InlineProps) {
  const { colors, fonts } = useTheme()
  const flat = StyleSheet.flatten(style) ?? {}
  const size = flat.fontSize ?? themeType.body.fontSize
  const family = arabicFamily(flat.fontFamily)
  return (
    // The mark first, so Android lays out a right-to-left paragraph even when it begins with English.
    <Text style={[style, { textAlign: align ?? 'right', writingDirection: 'rtl', letterSpacing: 0, lineHeight: Math.round(size * ARABIC_LINE_HEIGHT) }]} {...props}>
      {RLM}
      {meaningRuns(text).map((run, i) => (
        <Fragment key={i}>
          {run.latin ? LRI : null}
          {run.parts.map((part, j) => (
            <Text
              key={j}
              style={[
                part.latin ? part.bold && { fontFamily: fonts.semibold } : { fontFamily: part.bold ? fonts.arabic.semibold : family, fontSize: size * ARABIC_SCALE },
                part.bold && { color: colors.accentInk },
                part.italic && { fontStyle: 'italic' },
              ]}
            >
              {part.text}
            </Text>
          ))}
          {run.latin ? PDI : null}
        </Fragment>
      ))}
    </Text>
  )
}

export function RuleText({ text }: { text: string }) {
  const { colors, type, spacing, fonts } = useTheme()
  const blocks = useMemo(() => parseRule(text), [text])
  const rtl = useMemo(() => hasArabic(text), [text])
  // A line of English in an Arabic rule still starts at the right, with the rest.
  const side = rtl ? ({ textAlign: 'right' } as const) : null
  const body = [type.body, { color: colors.ink, lineHeight: 23 }, side]
  return (
    <View style={{ gap: spacing.md }}>
      {blocks.map((block, i) => {
        if (block.type === 'heading') return <Inline key={i} text={block.text} style={[type.bodyMedium, { color: colors.ink, fontFamily: fonts.semibold, paddingTop: spacing.xs }, side]} />
        if (block.type === 'paragraph') return <Inline key={i} text={block.text} style={body} />
        if (block.type === 'list')
          return (
            <View key={i} style={{ gap: 6 }}>
              {block.items.map((item, j) => (
                <View key={j} style={[styles.row, rtl && styles.reverse, { gap: spacing.sm }]}>
                  <View style={[styles.bullet, { backgroundColor: colors.muted }, hasArabic(item) && { marginTop: 11 }]} />
                  <Inline text={item} style={[body, styles.grow]} />
                </View>
              ))}
            </View>
          )
        return <Table key={i} header={block.header} rows={block.rows} rtl={rtl} />
      })}
    </View>
  )
}

/** A rule's table. In Arabic the first column is the rightmost, and a wide table opens at its right end. */
function Table({ header, rows, rtl }: { header: string[]; rows: string[][]; rtl: boolean }) {
  const { colors, type, spacing, radius, fonts } = useTheme()
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} onContentSizeChange={rtl ? () => scroll.current?.scrollToEnd({ animated: false }) : undefined}>
      <View style={{ borderRadius: radius.row, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong, overflow: 'hidden', minWidth: '100%' }}>
        {[header, ...rows].map((row, j) => (
          <Fragment key={j}>
            {j > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }} /> : null}
            <View style={[styles.tableRow, rtl && styles.reverse, { backgroundColor: j === 0 ? colors.raised : 'transparent' }]}>
              {row.map((cell, k) => (
                <View key={k} style={[styles.cell, rtl ? { borderRightWidth: k ? StyleSheet.hairlineWidth : 0 } : { borderLeftWidth: k ? StyleSheet.hairlineWidth : 0 }, { borderColor: colors.line, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }]}>
                  <Inline text={cell} style={[type.small, { color: j === 0 || k === 0 ? colors.ink2 : colors.ink, fontFamily: j === 0 || k === 0 ? fonts.medium : fonts.regular }, rtl && { textAlign: 'right' }]} />
                </View>
              ))}
            </View>
          </Fragment>
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  reverse: { flexDirection: 'row-reverse' },
  bullet: { width: 5, height: 5, borderRadius: 3, marginTop: 9 },
  tableRow: { flexDirection: 'row' },
  // One width for every column, so the rows line up; a wide table scrolls sideways.
  cell: { width: 128 },
})
