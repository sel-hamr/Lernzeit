/*
 * Whether Claude is connected to the User's cloud, and how to connect it: what Stories' Write with
 * AI and Sentences' Add with Claude check first, since what Claude saves only arrives through the
 * Lernzeit connector. The web's counterpart is src/features/settings/claudeConnection.ts; the phone
 * has no Settings → Claude, so the steps to connect are shown where they are needed.
 */
import { useEffect, useState } from 'react'
import { Share, StyleSheet, Text, View } from 'react-native'
import type { Api } from '../api'
import { createServices } from '../services'
import { useTheme } from '../theme'
import { Button } from '../ui'

/** A new chat on claude.ai with the prompt already typed in. */
export const claudeUrl = (prompt: string) => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`

/** The calls made to the cloud: whether Claude is connected, and the address to connect it. */
export type Connector = Pick<Api, 'mcpInfo' | 'connectedApps'>

/** Whether Claude can save to the cloud: `unknown` when the cloud could not say (offline). */
export type ClaudeConnection = { state: 'checking' } | { state: 'connected'; apps: string[] } | { state: 'missing'; url?: string } | { state: 'unknown' }

function appConnector(): Connector | undefined {
  try {
    return createServices().api
  } catch {
    return undefined
  }
}

/**
 * Asks the cloud whether Claude is connected while `active`, and again on `recheck`. Not connected,
 * it also fetches the connector's address. The client is looked up once per mount.
 */
export function useClaudeConnection(active: boolean, connector?: Connector): ClaudeConnection & { recheck: () => void } {
  const [api] = useState(() => connector ?? appConnector())
  const [connection, setConnection] = useState<ClaudeConnection>(() => (api ? { state: 'checking' } : { state: 'unknown' }))
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!active || !api) return
    let current = true
    api.connectedApps().then(
      (apps) => {
        if (!current) return
        if (apps.length) return setConnection({ state: 'connected', apps: apps.map((a) => a.clientName) })
        setConnection({ state: 'missing' })
        api.mcpInfo().then(
          ({ url }) => current && setConnection({ state: 'missing', url }),
          () => {},
        )
      },
      () => current && setConnection({ state: 'unknown' }),
    )
    return () => {
      current = false
    }
  }, [active, api, version])
  const recheck = () => {
    setConnection({ state: 'checking' })
    setVersion((v) => v + 1)
  }
  return { ...connection, recheck }
}

/**
 * How to connect Claude, once: the steps, the address to paste and Check again. `why` says what
 * waits for it ("Claude saves the story straight into your library").
 */
export function ConnectClaude({ url, why, onRecheck, testID = 'claude-connect' }: { url?: string; why: string; onRecheck: () => void; testID?: string }) {
  const { colors, type, spacing, radius } = useTheme()
  return (
    <View style={{ gap: spacing.md, borderWidth: 1, borderColor: colors.line, borderRadius: radius.block, padding: spacing.lg }} testID={testID}>
      <Text style={[type.section, { color: colors.ink }]}>Connect Claude first</Text>
      <Text style={[type.body, { color: colors.muted }]}>{`${why}, so it needs the Lernzeit connector. It takes a minute, once:`}</Text>
      <Text style={[type.body, { color: colors.ink }]}>1. In the Claude app, open Settings → Connectors → Add custom connector.</Text>
      <Text style={[type.body, { color: colors.ink }]}>2. Paste this address:</Text>
      {url ? (
        <Text selectable style={[type.small, styles.box, { color: colors.ink, backgroundColor: colors.raised, borderRadius: radius.block, padding: spacing.md }]} testID={`${testID}-url`}>
          {url}
        </Text>
      ) : null}
      <Text style={[type.body, { color: colors.ink }]}>3. Sign in with your Lernzeit email and password.</Text>
      <View style={[styles.row, { gap: spacing.sm }]}>
        {url ? <Button label="Share address" variant="soft" size="sm" onPress={() => void Share.share({ message: url }).catch(() => {})} /> : null}
        <Button label="Check again" variant="outline" size="sm" onPress={onRecheck} testID={`${testID}-recheck`} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center' },
})
