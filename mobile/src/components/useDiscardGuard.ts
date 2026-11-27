import { usePreventRemove } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert } from 'react-native'
import { haptics } from '../motion'

/**
 * Leaving an editor with unsaved changes (back button, Android back, the swipe) asks first instead
 * of dropping what was typed. Leave on purpose (after Save or Delete) through the returned `leave`:
 * it turns the guard off, and once that has taken effect it runs the navigation it was given.
 */
export function useDiscardGuard(dirty: boolean): (go: () => void) => void {
  const [leaving, setLeaving] = useState<{ go: () => void }>()
  usePreventRemove(dirty && !leaving, ({ repeat }) => {
    haptics.warning()
    Alert.alert('Discard your changes?', 'What you changed here is not saved yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => setLeaving({ go: repeat }) },
    ])
  })
  // Runs after the guard above saw `leaving`, so the navigation is no longer held back.
  useEffect(() => {
    leaving?.go()
  }, [leaving])
  return (go) => setLeaving({ go })
}
