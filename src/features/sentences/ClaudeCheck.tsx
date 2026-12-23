import { Link, useNavigate } from 'react-router'
import { ExternalLink, WandSparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useFeedback } from '@/components/ui/feedback'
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
 * The header's way to add a Sentence, there on every visit so the second one is as easy to add as the
 * first. It does what the empty state does: opens Claude, or sends you to connect it first.
 */
export function AddWithClaudeButton() {
  const connection = useClaudeConnection()
  const { code } = useLanguage()
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const add = () => {
    if (connection !== 'none') {
      openClaude(saveSentencePrompt(code))
      return
    }
    navigate(SETTINGS_CLAUDE)
    toast('Connect Claude first, so it can save your sentences here.')
  }
  return (
    <Button variant="outline" icon={<WandSparkles size={15} strokeWidth={1.8} />} onClick={add}>
      Add with Claude
    </Button>
  )
}

/** Whether Claude can save a Sentence here, with the way to it: Connect Claude, or Open Claude. The same check as Stories' Write with AI. */
export function ClaudeCheck() {
  const connection = useClaudeConnection()
  const prompt = saveSentencePrompt(useLanguage().code)
  const connect = (
    <Link to={SETTINGS_CLAUDE} className="font-medium text-sage-ink underline-offset-2 hover:underline">
      Connect Claude
    </Link>
  )
  const open = (
    <Button variant="primary" icon={<ExternalLink size={15} strokeWidth={1.8} />} onClick={() => openClaude(prompt)}>
      Open Claude
    </Button>
  )
  return (
    <div className="flex flex-col items-center gap-3 text-small text-ink-2">
      {connection === 'none' && <p>Claude is not connected yet, so it cannot save your sentences here. {connect} first; it takes a minute.</p>}
      {connection === 'connected' && (
        <>
          {open}
          <p className="text-muted">Claude opens with “{prompt.trim()}”. Finish it with your sentence.</p>
        </>
      )}
      {connection === 'unknown' && (
        <>
          {open}
          <p className="text-muted">Claude saves it through the Lernzeit connector, and it shows up here after the next sync. {connect}</p>
        </>
      )}
      <p className="text-muted">
        In Claude you can also pick the <code className="rounded-sm bg-field px-1 text-chip">save_sentence</code> prompt from the connector’s menu.
      </p>
    </div>
  )
}
