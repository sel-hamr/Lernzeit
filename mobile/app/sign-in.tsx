import { count } from '@lernzeit/core/text'
import { StatusBar } from 'expo-status-bar'
import { Eye, EyeOff } from 'lucide-react-native'
import { useEffect, useRef, useState } from 'react'
import { Alert, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { Easing, FadeIn, FadeInDown, ReduceMotion, useReducedMotion, useSharedValue, useAnimatedStyle, withTiming, cancelAnimation } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg'
import bamberg from '../assets/login/bamberg.jpg'
import bremen from '../assets/login/bremen.jpg'
import dresden from '../assets/login/dresden.jpg'
import neuschwanstein from '../assets/login/neuschwanstein.jpg'
import { failureMessage, OtherAccountError, useAccountService } from '../src/account'
import { useLocalLibrary } from '../src/store/live'
import { useTheme } from '../src/theme'
import { Button, IconButton } from '../src/ui'

/** What the removal confirmation says: how much is lost, and that it cannot be undone. */
export function removalWarning(waiting: number): string {
  const lost = waiting > 0 ? `${count(waiting, 'change is', 'changes are')} not uploaded and will be lost for good.` : 'Nothing is waiting to be uploaded, so nothing unsynced is lost.'
  return `${lost} This can’t be undone. Your data in the cloud stays.`
}

/** The web login's photos and proverbs (src/features/login/LoginSlides.tsx). Photos from Pexels (free licence) by Muhammed Hanefi, Levent Simsek, 0xd1ma and Snapwire. */
export const SLIDES = [
  { photo: bremen, place: 'Bremen', german: 'Übung macht den Meister.', english: 'Practice makes perfect.' },
  { photo: dresden, place: 'Dresden', german: 'Aller Anfang ist schwer.', english: 'Every beginning is hard.' },
  { photo: bamberg, place: 'Bamberg', german: 'Wer rastet, der rostet.', english: 'Whoever rests, rusts.' },
  { photo: neuschwanstein, place: 'Neuschwanstein', german: 'Morgenstund hat Gold im Mund.', english: 'The morning hour has gold in its mouth.' },
] as const

const SLIDE_MS = 7000
const WHITE = '#FFFFFF'
/** The web's photo veil colour (#0c1412). */
const VEIL = '#0C1412'
const MARK = 'M23 4H41A19 19 0 0 1 60 23V41A19 19 0 0 1 41 60H23A19 19 0 0 1 4 41V23A19 19 0 0 1 23 4ZM27 21A4 4 0 0 1 31 25V36A4 4 0 0 1 23 36V25A4 4 0 0 1 27 21ZM42 21A4 4 0 0 1 46 25V36A4 4 0 0 1 38 36V25A4 4 0 0 1 42 21Z'

/**
 * Sign-in to the Lernzeit cloud, laid out like the web's phone login: German city photos that
 * crossfade behind a proverb, story bars and the white logo on top, and the form in a rounded sheet
 * below. Once the account is stored the root layout leaves this screen by itself. The password lives
 * only in this field's state while typing: never logged, never saved.
 */
export default function SignIn() {
  const { colors, type, spacing, radius, fonts } = useTheme()
  const insets = useSafeAreaInsets()
  const service = useAccountService()
  const library = useLocalLibrary()
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [focus, setFocus] = useState<'email' | 'password'>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  // Set when another account's data is still on this phone: the way out is to remove it.
  const [otherAccount, setOtherAccount] = useState<string>()

  const ready = email.trim() !== '' && password !== ''

  async function submit() {
    if (busy || !ready) return
    setBusy(true)
    setError(undefined)
    setOtherAccount(undefined)
    try {
      await service.signIn(email, password)
      setPassword('')
    } catch (failure) {
      setError(failureMessage(failure))
      if (failure instanceof OtherAccountError) setOtherAccount(failure.lastAccount)
    }
    setBusy(false)
  }

  // A 401 signed this phone out but kept its data; there is no Settings to sign out from, so it is removed here, after a confirmation.
  function removeData(owner: string) {
    Alert.alert(`Remove ${owner}’s data from this phone?`, removalWarning(library.outboxSize()), [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove data',
        style: 'destructive',
        onPress: () => {
          service.signOut({ force: true }).then(
            () => {
              setOtherAccount(undefined)
              setError(undefined)
            },
            (failure: unknown) => setError(failureMessage(failure)),
          )
        },
      },
    ])
  }

  const field = (focused: boolean) => [styles.field, type.body, { color: colors.ink, backgroundColor: colors.raised, borderColor: focused ? colors.ink : 'transparent', borderRadius: radius.row }]

  return (
    <View style={[styles.page, { backgroundColor: VEIL }]}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <Slides topInset={insets.top} />
        <View style={[styles.sheet, { backgroundColor: colors.card, paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }]}>
          <View style={{ gap: 6, paddingBottom: spacing.sm }}>
            <Text style={[styles.title, { color: colors.ink, fontFamily: fonts.semibold }]} accessibilityRole="header">
              Willkommen zurück
            </Text>
            <Text style={[type.body, { color: colors.muted }]}>Sign in to carry on with your German.</Text>
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[type.small, { color: colors.ink2, fontFamily: fonts.medium }]}>Email</Text>
            <TextInput
              style={field(focus === 'email')}
              selectionColor={colors.ink}
              cursorColor={colors.ink}
              value={email}
              onChangeText={(text) => {
                setEmail(text)
                setError(undefined)
                setOtherAccount(undefined)
              }}
              onFocus={() => setFocus('email')}
              onBlur={() => setFocus(undefined)}
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              editable={!busy}
              accessibilityLabel="Email"
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={[type.small, { color: colors.ink2, fontFamily: fonts.medium }]}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                ref={passwordRef}
                style={[field(focus === 'password'), styles.passwordField]}
                selectionColor={colors.ink}
                cursorColor={colors.ink}
                value={password}
                onChangeText={(text) => {
                  setPassword(text)
                  setError(undefined)
                }}
                onFocus={() => setFocus('password')}
                onBlur={() => setFocus(undefined)}
                secureTextEntry={!shown}
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={submit}
                editable={!busy}
                accessibilityLabel="Password"
              />
              <View style={styles.toggle}>
                <IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide password' : 'Show password'} variant="ghost" size={44} iconSize={18} onPress={() => setShown((value) => !value)} />
              </View>
            </View>
            {error ? (
              <Text style={[type.small, { color: colors.dangerInk, paddingTop: 2 }]} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
          </View>

          {otherAccount ? <Button label="Remove this phone’s data" variant="danger" size="sm" haptic="warning" onPress={() => removeData(otherAccount)} /> : null}

          <Button label="Sign in" size="lg" haptic="tap" disabled={!ready} busy={busy} onPress={() => void submit()} style={{ marginTop: spacing.sm }} />
        </View>
      </KeyboardAvoidingView>
    </View>
  )
}

/** The photo area: crossfading photos under a dark veil, story bars and the logo on top, the proverb at the bottom. */
function Slides({ topInset }: { topInset: number }) {
  const { fonts } = useTheme()
  const reduced = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [below, setBelow] = useState<number>()
  const slide = SLIDES[index]

  const show = (next: number) => {
    setBelow(index)
    setIndex(next)
  }

  useEffect(() => {
    if (reduced) return
    const timer = setTimeout(() => show((index + 1) % SLIDES.length), SLIDE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, reduced])

  return (
    <View style={styles.photos}>
      {/* The old photo stays underneath while the new one fades in on top. */}
      {below !== undefined && below !== index ? <Animated.Image source={SLIDES[below].photo} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
      <Animated.Image key={index} source={slide.photo} entering={FadeIn.duration(1200).reduceMotion(ReduceMotion.System)} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <LinearGradient id="veil" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={VEIL} stopOpacity={0.55} />
            <Stop offset="0.5" stopColor={VEIL} stopOpacity={0.3} />
            <Stop offset="1" stopColor={VEIL} stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#veil)" />
      </Svg>

      <View style={[styles.photoContent, { paddingTop: topInset + 14 }]}>
        <View style={{ gap: 10 }}>
          <View style={styles.bars}>
            {SLIDES.map((s, i) => (
              <Pressable key={s.place} onPress={() => i !== index && show(i)} accessibilityRole="button" accessibilityLabel={`Show ${s.place}`} accessibilityState={{ selected: i === index }} hitSlop={{ top: 10, bottom: 10 }} style={styles.barHit}>
                <View style={styles.barTrack}>{i === index ? <BarFill key={`${index}-${reduced}`} running={!reduced} /> : null}</View>
              </Pressable>
            ))}
          </View>
          <View style={styles.logo}>
            <Svg width={26} height={26} viewBox="0 0 64 64">
              <Path d={MARK} fill={WHITE} fillRule="evenodd" />
            </Svg>
            <Text style={[styles.logoText, { fontFamily: fonts.semibold }]}>Lernzeit</Text>
          </View>
        </View>

        <Animated.View key={index} entering={FadeInDown.duration(700).reduceMotion(ReduceMotion.System)} style={{ gap: 6 }}>
          <Text style={[styles.place, { fontFamily: fonts.medium }]}>{slide.place.toUpperCase()}</Text>
          <Text style={[styles.proverb, { fontFamily: fonts.semibold }]}>{`„${slide.german}“`}</Text>
          <Text style={[styles.english, { fontFamily: fonts.regular }]}>{slide.english}</Text>
        </Animated.View>
      </View>
    </View>
  )
}

/** The active story bar: fills over the slide's 7 seconds, or stays full when slides do not move. */
function BarFill({ running }: { running: boolean }) {
  const progress = useSharedValue(running ? 0 : 1)
  useEffect(() => {
    if (running) progress.value = withTiming(1, { duration: SLIDE_MS, easing: Easing.linear })
    return () => cancelAnimation(progress)
  }, [running, progress])
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }))
  return <Animated.View style={[styles.barFill, fill]} />
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  photos: { flex: 1, minHeight: 200, overflow: 'hidden' },
  photoContent: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 52, gap: 24 },
  bars: { flexDirection: 'row', gap: 6 },
  barHit: { flex: 1, height: 24, justifyContent: 'center' },
  barTrack: { height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.3)' },
  // Grows from its left edge: scaleX around a left origin.
  barFill: { height: 3, borderRadius: 2, backgroundColor: WHITE, transformOrigin: 'left' },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoText: { color: WHITE, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  place: { color: WHITE, opacity: 0.85, fontSize: 12, lineHeight: 16, letterSpacing: 0.8 },
  proverb: { color: WHITE, fontSize: 30, lineHeight: 33, letterSpacing: -0.75 },
  english: { color: WHITE, opacity: 0.9, fontSize: 15, lineHeight: 21 },
  sheet: { marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 28 },
  title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.6 },
  field: { borderWidth: 1.5, paddingHorizontal: 16, height: 52 },
  passwordRow: { justifyContent: 'center' },
  passwordField: { paddingRight: 56 },
  toggle: { position: 'absolute', right: 4 },
})
