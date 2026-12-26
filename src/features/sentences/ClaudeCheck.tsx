import { Link } from 'react-router'
import { ExternalLink, WandSparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { CLAUDE_ID } from '@/features/settings/ClaudeGroup'
import { claudeUrl, useClaudeConnection } from '@/features/settings/claudeConnection'
import { useLanguage } from '@/data/hooks'
import { saveSentencePrompt } from '@lernzeit/core/sentences'

const SETTINGS_CLAUDE = `/settings#${CLAUDE_ID}`

/** Opens Claude with saveSentencePrompt in the current language. The User finishes it with their sentence, and where they met it if they like. */
function openClaude(prompt: string) {
  window.open(claudeUrl(prompt), '_blank', 'noopener')
}

/**
 * The header's way to add a Sentence once there is one, so the next is as easy to add as the first.
 * Without Claude connected it says so, and leads to where that is done.
 */
export function AddWithClaudeButton() {
  const connection = useClaudeConnection()
  const { code } = useLanguage()
  if (connection === 'none') {
    return (
      <Link to={SETTINGS_CLAUDE} className={buttonClass({ variant: 'outline' })}>
        Connect Claude to add more
      </Link>
    )
  }
  return (
    <Button variant="outline" icon={<WandSparkles size={15} strokeWidth={1.8} />} onClick={() => openClaude(saveSentencePrompt(code))}>
      Add with Claude
    </Button>
  )
}

/** The one way on while there is no Sentence: Connect Claude, or Open Claude once it is connected. The same check as Stories' Write with AI. */
export function ClaudeCheck() {
  const connection = useClaudeConnection()
  const prompt = saveSentencePrompt(useLanguage().code)
  if (!connection) return <div className="h-(--control-lg)" aria-busy="true" />
  if (connection === 'none') {
    return (
      <div className="flex flex-col items-center gap-2">
        <Link to={SETTINGS_CLAUDE} className={buttonClass({ variant: 'primary', size: 'lg' })}>
          Connect Claude
        </Link>
        <p className="text-small text-muted">You do this once. It takes about a minute.</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-center gap-2">
      <Button variant="primary" size="lg" icon={<ExternalLink size={15} strokeWidth={1.8} />} onClick={() => openClaude(prompt)}>
        Open Claude
      </Button>
      <p className="text-small text-pretty text-muted">Claude opens with “{prompt.trim()}”. Finish it with your sentence.</p>
      {connection === 'unknown' && (
        <p className="text-small text-muted">
          Not connected yet?{' '}
          <Link to={SETTINGS_CLAUDE} className="font-medium text-accent-ink underline-offset-2 hover:underline">
            Connect Claude
          </Link>
        </p>
      )}
    </div>
  )
}
