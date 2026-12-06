/*
 * Private topics through the cloud, as on the web (src/sync/privateTopics.test.ts): Sam, a Normal
 * user, on two phones, and the Admin on a third. A Private topic is Sam's Progress: it reaches Sam's
 * phones only, shows next to the Library's Topics, and Sam may make, rename and delete it.
 */
import { uniformGoals } from '@lernzeit/core/goals'
import type { Session } from '@lernzeit/core/types'
import { createPrivateTopic, createTopic, deletePrivateTopic, readTopics, updateTopic } from '../../src/data/topics'
import { startTimer, stopTimer } from '../../src/timer/timerStore'
import { createCloud, createPhone, type Cloud, type Phone } from './phone'

const TODAY = '2026-12-01'

/** The Admin's phone and two of Sam's, all synced once, with one Library Topic. */
async function phones(cloud: Cloud): Promise<{ admin: Phone; sam: Phone; samTablet: Phone }> {
  const admin = createPhone(cloud, { user: { id: 'owner', role: 'admin' } })
  const sam = createPhone(cloud, { user: { id: 'sam', role: 'normal' } })
  const samTablet = createPhone(cloud, { user: { id: 'sam', role: 'normal' } })
  createTopic(admin.library, { name: 'Deutsch', color: 'blue', goals: uniformGoals(30) }, TODAY)
  for (const phone of [admin, sam, samTablet]) await phone.engine.syncNow()
  return { admin, sam, samTablet }
}

const names = (phone: Phone) => readTopics(phone.library).map((t) => (t.private ? `${t.name} (private)` : t.name))

describe('Private topics', () => {
  it("a Normal user's Private topic reaches their other phone, next to the Library's Topics, and no other User", async () => {
    const cloud = createCloud()
    const { admin, sam, samTablet } = await phones(cloud)

    createPrivateTopic(sam.library, { name: 'Gym', color: 'clay', goals: uniformGoals(20) }, TODAY)
    for (const phone of [sam, samTablet, admin]) await phone.engine.syncNow()

    expect(names(sam)).toEqual(['Deutsch', 'Gym (private)'])
    expect(names(samTablet)).toEqual(['Deutsch', 'Gym (private)'])
    expect(readTopics(samTablet.library).find((t) => t.name === 'Gym')?.goalMinutes).toEqual(uniformGoals(20))
    expect(names(admin)).toEqual(['Deutsch'])
    // It is Progress, not a Library change, so the Normal user's push was taken.
    expect(sam.library.outbox()).toEqual([])
  })

  it("one made on a phone before its first sync is kept: the first sign-in's merge carries it up", async () => {
    const cloud = createCloud()
    const { sam } = await phones(cloud)
    const fresh = createPhone(cloud, { user: { id: 'sam', role: 'normal' } })
    createPrivateTopic(fresh.library, { name: 'Gym', color: 'clay', goals: uniformGoals(20) }, TODAY)
    await fresh.engine.syncNow()
    await sam.engine.syncNow()
    expect(names(fresh)).toEqual(['Deutsch', 'Gym (private)'])
    expect(names(sam)).toEqual(['Deutsch', 'Gym (private)'])
  })

  it('a Normal user renames and deletes their Private topic on every phone of theirs', async () => {
    const cloud = createCloud()
    const { sam, samTablet } = await phones(cloud)
    const gym = createPrivateTopic(sam.library, { name: 'Gym', color: 'clay', goals: uniformGoals(20) }, TODAY)
    await sam.engine.syncNow()
    await samTablet.engine.syncNow()

    updateTopic(samTablet.library, gym.id, { name: 'Fitness', color: 'teal' }, TODAY)
    await samTablet.engine.syncNow()
    await sam.engine.syncNow()
    expect(readTopics(sam.library)).toMatchObject([{ name: 'Deutsch' }, { name: 'Fitness', color: 'teal', private: true }])

    deletePrivateTopic(sam.library, gym.id)
    await sam.engine.syncNow()
    await samTablet.engine.syncNow()
    expect(names(samTablet)).toEqual(['Deutsch'])
    expect(sam.library.outbox()).toEqual([])
    expect(samTablet.library.outbox()).toEqual([])
  })

  it('timer minutes on a Private topic reach the User’s other devices, and no other User', async () => {
    const cloud = createCloud()
    const { admin, sam, samTablet } = await phones(cloud)
    const gym = createPrivateTopic(sam.library, { name: 'Gym', color: 'clay', goals: uniformGoals(20) }, TODAY)
    const start = new Date(`${TODAY}T10:00:00`).getTime()
    startTimer(sam.library, { topicId: gym.id, mode: 'free' }, start)
    stopTimer(sam.library, start + 25 * 60_000)
    for (const phone of [sam, samTablet, admin]) await phone.engine.syncNow()

    expect(samTablet.library.list<Session>('sessions').map((s) => [s.topicId, Math.round(s.minutes)])).toEqual([[gym.id, 25]])
    expect(admin.library.list<Session>('sessions')).toEqual([])
    expect(sam.library.outbox()).toEqual([])
  })
})
