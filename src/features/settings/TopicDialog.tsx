import { useState } from 'react'
import clsx from 'clsx'
import { Archive, Check, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { DurationInput, Field, Input, Switch } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import type { TopicColor, TopicWithGoal, WeekGoals } from '@lernzeit/core/types'
import { createPrivateTopic, createTopic, deleteTopic, updateTopic } from '@/data/topics'
import { useLanguage, useTopics } from '@/data/hooks'
import { nextTopicColor, TOPIC_COLOR_NAME, TOPIC_COLORS, topicVars } from '@/lib/colors'
import { uniformGoals } from '@lernzeit/core/goals'
import { WEEKDAY_LONG, WEEKDAYS } from '@lernzeit/core/time'
import { useCanEditLibrary, useCanMakePrivateTopics } from '@/app/libraryAccess'

/**
 * Adds or edits a topic. Library Topics are changed only by those who change the Library; for a
 * Normal user one opens to set its daily goal only: no name, colour, archive or delete. A Private
 * topic (`makePrivate` to add one) is the User's own, so every signed-in User adds, renames,
 * archives and deletes theirs.
 */
export function TopicDialog({ topicId, makePrivate = false, open, onClose }: { topicId: string | null; makePrivate?: boolean; open: boolean; onClose: () => void }) {
  const topics = useTopics(true)
  const canEdit = useCanEditLibrary()
  const canMakePrivate = useCanMakePrivateTopics()
  const topic = topicId ? topics.find((t) => t.id === topicId) : undefined
  const isPrivate = topic ? !!topic.private : makePrivate
  const goalOnly = !!topic && !canEdit && !isPrivate
  const canOpen = topicId ? !!topic : isPrivate ? canMakePrivate : canEdit
  const title = goalOnly ? `Daily goal for ${topic.name}` : `${topic ? 'Edit' : 'New'} ${isPrivate ? 'private topic' : 'topic'}`
  const description = goalOnly ? 'How long you want to study it each day.' : isPrivate ? 'Only you see a private topic. It has a colour and a daily goal.' : 'A topic has a colour and a daily goal.'
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description}>
      {open && canOpen && <TopicForm key={topicId ?? 'new'} topic={topic} isPrivate={isPrivate} goalOnly={goalOnly} usedColors={topics.map((t) => t.color)} onDone={onClose} />}
    </Dialog>
  )
}

function TopicForm({ topic, isPrivate, goalOnly, usedColors, onDone }: { topic?: TopicWithGoal; isPrivate: boolean; goalOnly: boolean; usedColors: TopicColor[]; onDone: () => void }) {
  const language = useLanguage()
  const { toast, confirm } = useFeedback()
  const [name, setName] = useState(topic?.name ?? '')
  const [color, setColor] = useState<TopicColor>(topic?.color ?? nextTopicColor(usedColors))
  const [goals, setGoals] = useState<WeekGoals>(topic?.goalMinutes ?? uniformGoals(60))
  const [perDay, setPerDay] = useState(() => (topic ? new Set(Object.values(topic.goalMinutes)).size > 1 : false))
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Give the topic a name')
      return
    }
    const finalGoals = perDay ? goals : uniformGoals(goals.mon)
    if (topic && goalOnly) await updateTopic(topic.id, { goals: finalGoals })
    else if (topic) await updateTopic(topic.id, { name, color, goals: finalGoals })
    else if (isPrivate) await createPrivateTopic({ name, color, goals: finalGoals })
    else await createTopic({ name, color, goals: finalGoals })
    toast(topic ? 'Topic saved' : 'Topic added')
    onDone()
  }

  const archive = async () => {
    if (!topic) return
    await updateTopic(topic.id, { archived: !topic.archived })
    toast(topic.archived ? 'Topic restored' : 'Topic archived. Its history is kept.')
    onDone()
  }

  const remove = async () => {
    if (!topic) return
    const ok = await confirm({
      title: `Delete “${topic.name}”?`,
      body: 'All of its study sessions are deleted too. To keep the history, archive the topic instead.',
      confirmLabel: 'Delete topic',
      danger: true,
    })
    if (!ok) return
    await deleteTopic(topic.id)
    toast('Topic deleted')
    onDone()
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      {!goalOnly && (
        <>
          <Field label="Name" htmlFor="topic-name" error={error}>
            <Input
              id="topic-name"
              autoFocus={!topic}
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setError('')
              }}
              placeholder={language.name}
              maxLength={40}
            />
          </Field>
          <Field label="Colour">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">
              {TOPIC_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={color === c}
                  aria-label={TOPIC_COLOR_NAME[c]}
                  title={TOPIC_COLOR_NAME[c]}
                  onClick={() => setColor(c)}
                  style={topicVars(c)}
                  className={clsx(
                    'flex size-9 items-center justify-center rounded-full border-2 bg-(--t-soft) transition-transform hover:scale-105',
                    color === c ? 'border-(--t-dot)' : 'border-transparent',
                  )}
                >
                  <span className="flex size-4 items-center justify-center rounded-full bg-(--t-dot)">{color === c && <Check size={11} strokeWidth={3} className="text-main" />}</span>
                </button>
              ))}
            </div>
          </Field>
        </>
      )}
      <div className="flex flex-col gap-3 rounded-row bg-field px-4 py-3.5">
        <Switch label="Different goal per weekday" description={`For example more ${language.name} on Saturdays.`} checked={perDay} onChange={setPerDay} />
        {perDay ? (
          <div className="flex flex-col gap-2 pt-1">
            {WEEKDAYS.map((d) => (
              <div key={d} className="flex items-center justify-between gap-3">
                <span className="text-body">{WEEKDAY_LONG[d]}</span>
                <DurationInput minutes={goals[d]} onChange={(m) => setGoals((g) => ({ ...g, [d]: m }))} />
              </div>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-body">Every day</span>
            <DurationInput minutes={goals.mon} onChange={(m) => setGoals(uniformGoals(m))} />
          </div>
        )}
      </div>
      {topic && <p className="-mt-2 text-chip text-muted">Goal changes apply from today. Past days keep the goal they had.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {topic && !goalOnly && (
          <>
            <Button variant="ghost" icon={<Archive size={15} strokeWidth={1.8} />} onClick={() => void archive()}>
              {topic.archived ? 'Restore' : 'Archive'}
            </Button>
            <Button variant="ghost" iconOnly aria-label="Delete topic" className="text-red-ink hover:text-red-ink" onClick={() => void remove()}>
              <Trash2 size={16} strokeWidth={1.8} />
            </Button>
          </>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            {topic ? 'Save' : isPrivate ? 'Add private topic' : 'Add topic'}
          </Button>
        </div>
      </div>
    </form>
  )
}
