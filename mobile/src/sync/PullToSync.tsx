import NetInfo from '@react-native-community/netinfo'
import { useState, type ReactElement } from 'react'
import { RefreshControl } from 'react-native'
import { UpdateNeededError } from '../api'
import { haptics } from '../motion'
import { notice } from '../notice'
import { useTheme } from '../theme'
import { useSyncEngine } from './engineContext'
import { useSyncStatus } from './status'

/**
 * Pull a list down to sync now, as in every cloud app: the spinner in the app's colours while it
 * runs, a light tap when the pull catches, and a short toast when there is no network, the app needs an update or it fails.
 * Nothing (no pull) while signed out or without a sync engine.
 */
export function usePullToSync(): ReactElement<typeof RefreshControl> | undefined {
  const engine = useSyncEngine()
  const status = useSyncStatus()
  const { colors } = useTheme()
  const [pulling, setPulling] = useState(false)
  if (!engine || status.state === 'signedOut') return undefined
  const onRefresh = async () => {
    haptics.tap()
    setPulling(true)
    try {
      const net = await NetInfo.fetch().catch(() => undefined)
      if (net?.isConnected === false) {
        notice('You are offline. Your changes sync when you are back online.')
        return
      }
      await engine.syncNow()
    } catch (error) {
      notice(error instanceof UpdateNeededError ? error.message : 'Could not sync just now. It tries again by itself.')
    } finally {
      setPulling(false)
    }
  }
  return <RefreshControl refreshing={pulling} onRefresh={onRefresh} colors={[colors.onAccent]} progressBackgroundColor={colors.accent} tintColor={colors.ink} />
}
