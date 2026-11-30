import { MAX_TASKS_PER_LIST, type CreateTaskParams, type ListTasksParams, type ListTasksResult, type TaskSummary } from '../protocol'
import type { Task, TaskStatus, Topic } from '../types'
import { byOrder, findTopic, invalid, localDateTime, page, type ActionContext } from './shared'

const COLUMNS: readonly TaskStatus[] = ['backlog', 'todo', 'doing', 'done']

export async function listTasks({ status, topic, limit, offset }: ListTasksParams, ctx: ActionContext): Promise<ListTasksResult> {
  const range = page(limit, offset, MAX_TASKS_PER_LIST)
  if (status !== undefined && !COLUMNS.includes(status)) throw invalid('status must be backlog, todo, doing or done.')
  const linked = topic ? await findTopic(ctx, topic) : undefined
  const [tasks, topics] = await Promise.all([ctx.store.list<Task>('tasks', status ? { status } : undefined), ctx.store.list<Topic>('topics')])
  const names = new Map(topics.map((t) => [t.id, t.name]))
  const matches = tasks
    .filter((t) => !linked || t.topicId === linked.id)
    .sort((a, b) => COLUMNS.indexOf(a.status) - COLUMNS.indexOf(b.status) || byOrder(a, b))
  return {
    total: matches.length,
    offset: range.offset,
    tasks: matches.slice(range.offset, range.offset + range.limit).map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      topic: t.topicId ? names.get(t.topicId) : undefined,
      createdAt: localDateTime(ctx, t.createdAt),
      doneAt: t.doneAt ? localDateTime(ctx, t.doneAt) : undefined,
    })),
  }
}

export const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/

export async function createTask(
  { title, description, priority = 'medium', status = 'todo', dueDate, topic }: CreateTaskParams,
  ctx: ActionContext,
): Promise<TaskSummary> {
  if (!title.trim()) throw invalid('A task needs a title.')
  if (dueDate && (!DATE_KEY_RE.test(dueDate) || Number.isNaN(Date.parse(dueDate)))) throw invalid('dueDate must be a date like 2026-10-20.')
  const linked = topic ? await findTopic(ctx, topic) : undefined
  // A new task goes on top of its column, as on the task board.
  const column = await ctx.store.list<Task>('tasks', { status })
  const task: Task = {
    title: title.trim(),
    description: description?.trim() || undefined,
    topicId: linked?.id,
    priority,
    status,
    dueDate,
    id: ctx.newId(),
    order: column.reduce((min, t) => Math.min(min, t.order), 0) - 1,
    createdAt: ctx.now,
    doneAt: status === 'done' ? ctx.now : undefined,
  }
  ctx.store.put('tasks', task)
  return { id: task.id, title: task.title, status: task.status, priority: task.priority, dueDate: task.dueDate, topic: linked?.name }
}
