/*
 * A card's meaning, or another text in the Meaning language (docs/languages.md, "Arabic meanings").
 * An Arabic meaning shows its "; " as "؛ " and runs right to left in Noto Naskh Arabic; an English
 * one is shown as it is.
 */
import { hasArabic, meaningParts, showMeaning } from '@lernzeit/core/meaning'
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native'
import { useLanguage } from '../data/learningLanguage'
import { ARABIC_SCALE, arabicFamily, fontSizeOf, FSI, Inline, PDI, type InlineProps } from './RuleText'

/** A meaning on a line of its own: at the right edge in Arabic, or centred with `align`. */
export function Meaning({ text, style, align, ...props }: InlineProps) {
  const { meaning } = useLanguage()
  const shown = showMeaning(text, meaning.code)
  return <Inline text={shown} style={style} align={align} {...props} />
}

/**
 * A meaning inside a line of English ("noun · رحلة؛ سفر"), nested in that line's Text: isolated, so it
 * keeps its own direction and the line around it keeps its order. `style` is the line's, for the
 * Arabic's weight and size.
 */
export function MeaningRun({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const { meaning } = useLanguage()
  const shown = showMeaning(text, meaning.code)
  if (!hasArabic(shown)) return <>{text}</>
  const arabic = { fontFamily: arabicFamily(StyleSheet.flatten(style)?.fontFamily), fontSize: fontSizeOf(style) * ARABIC_SCALE }
  // English and digits inside it stay in the line's Geist.
  return (
    <Text>
      {FSI}
      {meaningParts(shown).map((part, i) => (part.latin ? <Text key={i}>{part.text}</Text> : <Text key={i} style={arabic}>{part.text}</Text>))}
      {PDI}
    </Text>
  )
}

/** A meaning in a plain string (a joined subtitle, an accessibility label): "؛" for Arabic, isolated from the English around it. */
export function useMeaningString(): (text: string) => string {
  const { meaning } = useLanguage()
  return (text) => {
    const shown = showMeaning(text, meaning.code)
    return hasArabic(shown) ? FSI + shown + PDI : shown
  }
}

const RTL_INPUT: TextStyle = { textAlign: 'right', writingDirection: 'rtl' }

/** The style of a field where a meaning is typed: right to left in Arabic, nothing otherwise. */
export function useMeaningInputStyle(): TextStyle | undefined {
  return useLanguage().meaning.code === 'ar' ? RTL_INPUT : undefined
}
