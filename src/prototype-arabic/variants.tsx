// PROTOTYPE for issue 81. Each variant lays out the same five places its own way.
import type { ReactNode } from 'react'
import { Lightbulb, Volume2 } from 'lucide-react'
import { parseInline, parseRule } from '@lernzeit/core/grammar'
import { checkAnswer } from '@lernzeit/core/answer'
import { Diff } from '@/components/Diff'
import { CARD, LIST, NOTE, SENTENCE, STORY, TOPIC, TYPED } from './data'

/* ---- Shared scraps: text only, no layout ---- */

/** Arabic text with English in **bold**, each piece kept in its own direction. */
function Rich({ text }: { text: string }) {
  return parseInline(text).map((p, i) => (p.bold ? <bdi key={i} className="font-semibold text-sage-ink">{p.text}</bdi> : <span key={i}>{p.text}</span>))
}
const hasArabic = (s: string) => /\p{Script=Arabic}/u.test(s)
function Ar({ text, className = '', side = 'text-right' }: { text: string; className?: string; side?: string }) {
  return <div className={`${className} ${side}`}><p lang="ar" dir="rtl" className="ar"><Rich text={text} /></p></div>
}
function Place({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mb-9"><h2 className="mb-2.5 text-chip font-medium text-muted">{title}</h2>{children}</section>
}
const Speak = () => <span className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted"><Volume2 size={15} strokeWidth={1.8} /></span>
const Label = ({ children }: { children: ReactNode }) => <span className="text-chip font-medium text-muted">{children}</span>
const Marked = ({ parts }: { parts: string[] }) => parts.map((p, i) => (i === 1 ? <mark key={i} className="rounded-sm bg-sage px-0.5 text-ink">{p}</mark> : p))
const box = 'rounded-section border border-line'
const diff = checkAnswer(TYPED.typed, TYPED.answer).diff

function Table({ rtl, cellSide }: { rtl: boolean; cellSide: (cell: string) => string }) {
  const table = parseRule(TOPIC.rule).find((b) => b.type === 'table')
  if (table?.type !== 'table') return null
  return (
    <div className="overflow-x-auto" dir={rtl ? 'rtl' : 'ltr'}>
      <div className="w-full min-w-max overflow-hidden rounded-row border border-line">
        <table className="w-full border-collapse text-small">
          {[table.header, ...table.rows].map((row, j) => (
            <tbody key={j}><tr className={j ? 'border-t border-line' : 'bg-field font-medium'}>
              {row.map((c, k) => <td key={k} className={`px-3 py-2 ${cellSide(c)}`}>{hasArabic(c) ? <span lang="ar" dir="rtl" className="ar"><Rich text={c} /></span> : <bdi>{c}</bdi>}</td>)}
            </tr></tbody>
          ))}
        </table>
      </div>
    </div>
  )
}
const paragraphs = parseRule(TOPIC.rule)
const intro = paragraphs[0].type === 'paragraph' ? paragraphs[0].text : ''
const bullets = paragraphs.flatMap((b) => (b.type === 'list' ? b.items : []))

/* ---- A: Arabic always starts at the right edge, under its English ---- */

export function VariantA() {
  return (
    <>
      <Place title="Flashcards list">
        <ul className={`${box} divide-y divide-line`}>
          {LIST.map((c) => (
            <li key={c.word} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span><span className="font-medium">{c.word}</span> <span className="text-chip text-muted">{c.kind}</span></span>
              <Ar text={c.meaning} className="text-muted" />
            </li>
          ))}
        </ul>
      </Place>
      <Place title="Back of a card">
        <div className={`${box} mx-auto flex max-w-[520px] flex-col gap-3 p-6`}>
          <div className="text-center text-[30px] font-semibold">{CARD.word}</div>
          <Ar text={CARD.meaning} side="text-center" className="text-[18px] text-muted" />
          <div className="rounded-row border border-line bg-soft p-4">
            <Label>Example</Label>
            <p className="text-[18px]"><Marked parts={CARD.example} /></p>
            <Ar text={CARD.exampleMeaning} className="mt-1 text-[15px] text-muted" />
          </div>
        </div>
      </Place>
      <Place title="Typing a meaning">
        <div className={`${box} mx-auto flex max-w-[520px] flex-col gap-3 p-6`}>
          <div className="text-center text-[26px] font-semibold">{TYPED.word}</div>
          <input dir="rtl" lang="ar" readOnly value={TYPED.typed} aria-label="Meaning" className="ar w-full rounded-row border border-line-strong bg-main px-4 py-2 text-right text-[18px]" />
          <div className="flex items-center justify-between"><Label>Not quite</Label><span lang="ar" dir="rtl" className="text-[18px]"><span className="ar"><Diff parts={diff} /></span></span></div>
          <div className="flex items-center justify-between"><Label>Answer</Label><Ar text={TYPED.answer} className="text-[18px] font-medium text-sage-ink" /></div>
        </div>
      </Place>
      <Place title="Story, with a word note open">
        <div className="flex flex-col gap-5">
          {STORY.map((p) => (
            <div key={p.meaning}>
              <p className="text-[18px] leading-[1.8]"><Marked parts={p.text} /></p>
              <Ar text={p.meaning} className="mt-1 text-muted" />
            </div>
          ))}
        </div>
        <article className={`${box} mt-5 grid shadow-popup @xl:grid-cols-[5fr_6fr]`}>
          <div className="flex flex-col gap-2 p-5">
            <div className="flex justify-between"><h3 className="text-[24px] font-semibold">{NOTE.word}</h3><Speak /></div>
            <p className="text-chip text-muted">{NOTE.kind} · {NOTE.base}</p>
            <Ar text={NOTE.translation} className="text-section font-medium text-sage-ink" />
            <Ar text={NOTE.meaning} className="text-ink-2" />
            <div dir="rtl" className="flex gap-1.5 text-chip text-muted"><Lightbulb size={14} className="mt-1 shrink-0" /><Ar text={NOTE.tip} /></div>
          </div>
          <div className="flex flex-col gap-2 border-t border-line bg-field/50 p-5 @xl:border-t-0 @xl:border-l">
            <Label>Why this form?</Label>
            <Ar text={NOTE.rule} className="font-medium" />
            <Ar text={NOTE.why} className="text-small text-ink-2" />
            <div className="mt-auto border-t border-line pt-2"><p className="text-small font-medium">{NOTE.example}</p><Ar text={NOTE.exampleMeaning} className="text-chip text-muted" /></div>
          </div>
        </article>
      </Place>
      <Place title="Sentence">
        <div className={`${box} flex flex-col gap-3 p-5`}>
          <p className="text-[20px]"><Marked parts={SENTENCE.text} /></p>
          <Ar text={SENTENCE.meaning} className="text-muted" />
          <div className="flex flex-col gap-2 rounded-row border border-line bg-soft p-4">
            <h3 className="text-[20px] font-semibold">{SENTENCE.word}</h3>
            <Ar text={SENTENCE.translation} className="font-medium text-sage-ink" />
            <Label>Form</Label><Ar text={SENTENCE.form} className="text-small text-ink-2" />
            <Label>Position</Label><Ar text={SENTENCE.position} className="text-small text-ink-2" />
            <Label>Forms</Label><p className="text-small">{SENTENCE.forms}</p>
          </div>
        </div>
      </Place>
      <Place title="Grammar">
        <h3 className="text-title font-semibold">{TOPIC.title}</h3>
        <Ar text={TOPIC.meaning} className="mb-4 text-muted" />
        <div className="flex flex-col gap-3">
          <Ar text={intro} />
          <Table rtl cellSide={() => 'text-right'} />
          <ul dir="rtl" className="flex list-disc flex-col gap-1 pr-5 marker:text-muted">{bullets.map((b) => <li key={b}><Ar text={b} /></li>)}</ul>
        </div>
        <ul className="mt-4 divide-y divide-line">{TOPIC.examples.map(([en, ar]) => <li key={en} className="py-2"><p>{en}</p><Ar text={ar} className="text-muted" /></li>)}</ul>
        <div className={`${box} mt-4 flex flex-col gap-2 p-5`}>
          <p className="text-[18px]">{TOPIC.question.split('___')[0]}<b className="text-sage-ink">{TOPIC.answer}</b>{TOPIC.question.split('___')[1]}</p>
          <Ar text={TOPIC.exercise} className="text-muted" /><Label>Why</Label><Ar text={TOPIC.why} />
        </div>
      </Place>
    </>
  )
}

/* ---- B: Arabic sits exactly where English meanings sit today, only its reading order is right to left ---- */

const left = 'text-left [&>p]:text-left'
export function VariantB() {
  return (
    <>
      <Place title="Flashcards list">
        <ul className={`${box} divide-y divide-line`}>
          {LIST.map((c) => <li key={c.word} className="px-4 py-2.5"><span className="font-medium">{c.word}</span> <span className="text-chip text-muted">{c.kind}</span><Ar text={c.meaning} side={left} className="text-small text-muted" /></li>)}
        </ul>
      </Place>
      <Place title="Back of a card">
        <div className={`${box} mx-auto flex max-w-[520px] flex-col items-center gap-2 p-6 text-center`}>
          <div className="text-[30px] font-semibold">{CARD.word}</div>
          <Ar text={CARD.meaning} side="text-center" className="text-[16px] text-muted" />
          <div className="mt-1 w-full rounded-row border border-line bg-soft p-4 text-left"><Label>Example</Label><p className="text-[18px]"><Marked parts={CARD.example} /></p><Ar text={CARD.exampleMeaning} side={left} className="text-[15px] text-muted" /></div>
        </div>
      </Place>
      <Place title="Typing a meaning">
        <div className={`${box} mx-auto flex max-w-[520px] flex-col items-center gap-3 p-6`}>
          <div className="text-[26px] font-semibold">{TYPED.word}</div>
          <input dir="rtl" lang="ar" readOnly value={TYPED.typed} aria-label="Meaning" className="ar w-full rounded-row border border-red-ink bg-main px-4 py-2 text-center text-[18px]" />
          <Ar text={TYPED.answer} side="text-center" className="text-[24px] font-semibold text-sage-ink" />
          <p className="text-small text-muted">Not quite. The right word is shown whole, with no letters marked.</p>
        </div>
      </Place>
      <Place title="Story, with a word note open">
        <div className="flex flex-col gap-5">{STORY.map((p) => <div key={p.meaning}><p className="text-[18px] leading-[1.8]"><Marked parts={p.text} /></p><Ar text={p.meaning} side={left} className="text-muted" /></div>)}</div>
        <article className={`${box} mt-5 flex flex-col gap-2 p-5 shadow-popup`}>
          <div className="flex items-baseline gap-3"><h3 className="text-[24px] font-semibold">{NOTE.word}</h3><Ar text={NOTE.translation} side={left} className="text-section font-medium text-sage-ink" /><span className="ml-auto"><Speak /></span></div>
          <p className="text-chip text-muted">{NOTE.kind} · {NOTE.base}</p>
          <Ar text={NOTE.meaning} side={left} className="text-ink-2" />
          <div className="flex gap-1.5 text-chip text-muted"><Lightbulb size={14} className="mt-1 shrink-0" /><Ar text={NOTE.tip} side={left} /></div>
          <div className="mt-2 border-t border-line pt-3"><Label>Why this form?</Label><Ar text={NOTE.rule} side={left} className="font-medium" /><Ar text={NOTE.why} side={left} className="text-small text-ink-2" /></div>
          <p className="text-small font-medium">{NOTE.example}</p><Ar text={NOTE.exampleMeaning} side={left} className="text-chip text-muted" />
        </article>
      </Place>
      <Place title="Sentence">
        <div className={`${box} flex flex-col gap-2 p-5`}>
          <p className="text-[20px]"><Marked parts={SENTENCE.text} /></p><Ar text={SENTENCE.meaning} side={left} className="text-muted" />
          <div className="rounded-row border border-line bg-soft p-4">
            <h3 className="text-[20px] font-semibold">{SENTENCE.word}</h3><Ar text={SENTENCE.translation} side={left} className="font-medium text-sage-ink" />
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-small"><dt className="text-muted">Form</dt><dd><Ar text={SENTENCE.form} side={left} /></dd><dt className="text-muted">Position</dt><dd><Ar text={SENTENCE.position} side={left} /></dd><dt className="text-muted">Forms</dt><dd>{SENTENCE.forms}</dd></dl>
          </div>
        </div>
      </Place>
      <Place title="Grammar">
        <h3 className="text-title font-semibold">{TOPIC.title}</h3><Ar text={TOPIC.meaning} side={left} className="mb-4 text-muted" />
        <div className="flex flex-col gap-3"><Ar text={intro} side={left} /><Table rtl={false} cellSide={() => 'text-left'} /><ul className="flex list-disc flex-col gap-1 pl-5 marker:text-muted">{bullets.map((b) => <li key={b}><Ar text={b} side={left} /></li>)}</ul></div>
        <ul className="mt-4 divide-y divide-line">{TOPIC.examples.map(([en, ar]) => <li key={en} className="py-2"><p>{en}</p><Ar text={ar} side={left} className="text-muted" /></li>)}</ul>
        <div className={`${box} mt-4 p-5`}><p className="text-[18px]">{TOPIC.question.split('___')[0]}<b className="text-sage-ink">{TOPIC.answer}</b>{TOPIC.question.split('___')[1]}</p><Ar text={TOPIC.exercise} side={left} className="text-muted" /><Label>Why</Label><Ar text={TOPIC.why} side={left} /></div>
      </Place>
    </>
  )
}

/* ---- C: a bilingual page: English in the left column, Arabic in a tinted right column; stacked on a phone ---- */

function Pair({ children, ar, className = '' }: { children: ReactNode; ar: ReactNode; className?: string }) {
  return <div className={`grid overflow-hidden rounded-row border border-line @xl:grid-cols-2 ${className}`}><div className="p-4">{children}</div><div dir="rtl" className="flex flex-col gap-2 border-t border-line bg-soft p-4 @xl:border-t-0 @xl:border-r">{ar}</div></div>
}
export function VariantC() {
  return (
    <>
      <Place title="Flashcards list">
        <div className={`${box} overflow-hidden`}>{LIST.map((c) => <div key={c.word} className="grid grid-cols-2 border-t border-line first:border-t-0"><div className="px-4 py-2.5 font-medium">{c.word} <span className="text-chip font-normal text-muted">{c.kind}</span></div><Ar text={c.meaning} className="bg-soft px-4 py-2" /></div>)}</div>
      </Place>
      <Place title="Back of a card">
        <Pair ar={<><Ar text={CARD.meaning} className="text-[26px] font-semibold" /><Ar text={CARD.exampleMeaning} className="text-muted" /></>}><div className="text-[30px] font-semibold">{CARD.word}</div><p className="mt-2 text-[16px]"><Marked parts={CARD.example} /></p></Pair>
      </Place>
      <Place title="Typing a meaning">
        <Pair ar={<><input dir="rtl" lang="ar" readOnly value={TYPED.typed} aria-label="Meaning" className="ar w-full rounded-row border border-line-strong bg-main px-4 py-2 text-[18px]" /><div className="text-[20px]"><span lang="ar" className="ar"><Diff parts={diff} /></span></div></>}><div className="text-[26px] font-semibold">{TYPED.word}</div><p className="mt-2 text-small text-muted">Not quite: the wrong letters are marked in the word itself.</p></Pair>
      </Place>
      <Place title="Story, with a word note open">
        <div className="flex flex-col gap-3">{STORY.map((p) => <Pair key={p.meaning} ar={<Ar text={p.meaning} className="text-[16px]" />}><p className="text-[17px] leading-[1.75]"><Marked parts={p.text} /></p></Pair>)}</div>
        <Pair className="mt-5 shadow-popup" ar={<><Ar text={NOTE.translation} className="text-section font-medium text-sage-ink" /><Ar text={NOTE.meaning} /><Ar text={NOTE.rule} className="font-medium" /><Ar text={NOTE.why} className="text-ink-2" /><div className="flex gap-1.5 text-small text-muted"><Lightbulb size={14} className="mt-1 shrink-0" /><Ar text={NOTE.tip} /></div><Ar text={NOTE.exampleMeaning} className="mt-auto border-t border-line pt-2 text-small text-muted" /></>}>
          <div className="flex h-full flex-col gap-1"><div className="flex justify-between"><h3 className="text-[24px] font-semibold">{NOTE.word}</h3><Speak /></div><p className="text-chip text-muted">{NOTE.kind} · {NOTE.base}</p><p className="mt-auto pt-3 text-small font-medium">{NOTE.example}</p></div>
        </Pair>
      </Place>
      <Place title="Sentence">
        <Pair ar={<Ar text={SENTENCE.meaning} className="text-[17px]" />}><p className="text-[20px]"><Marked parts={SENTENCE.text} /></p></Pair>
        <Pair className="mt-3" ar={<><Ar text={SENTENCE.translation} className="font-medium text-sage-ink" /><Ar text={SENTENCE.form} className="text-small" /><Ar text={SENTENCE.position} className="text-small" /></>}><h3 className="text-[20px] font-semibold">{SENTENCE.word}</h3><p className="text-chip text-muted">{SENTENCE.kind} · {SENTENCE.forms}</p></Pair>
      </Place>
      <Place title="Grammar">
        <div className="mb-4 flex items-baseline justify-between gap-4"><h3 className="text-title font-semibold">{TOPIC.title}</h3><Ar text={TOPIC.meaning} className="text-muted" /></div>
        <div className="flex flex-col gap-3 rounded-row bg-soft p-4"><Ar text={intro} /><Table rtl={false} cellSide={(c) => (hasArabic(c) ? 'text-right' : 'text-left')} /><ul dir="rtl" className="flex list-disc flex-col gap-1 pr-5 marker:text-muted">{bullets.map((b) => <li key={b}><Ar text={b} /></li>)}</ul></div>
        <div className="mt-4 flex flex-col">{TOPIC.examples.map(([en, ar]) => <div key={en} className="flex justify-between gap-4 border-b border-line py-2"><p>{en}</p><Ar text={ar} className="text-muted" /></div>)}</div>
        <Pair className="mt-4" ar={<><Ar text={TOPIC.exercise} className="text-muted" /><Ar text={TOPIC.why} /></>}><p className="text-[18px]">{TOPIC.question.split('___')[0]}<b className="text-sage-ink">{TOPIC.answer}</b>{TOPIC.question.split('___')[1]}</p></Pair>
      </Place>
    </>
  )
}
