import { board } from '@vercel/board'
import { local } from '@vercel/board/backend-local'

/** Internal-only handle: no Board HTTP routes or cloud credentials are exposed. */
export function openTaskBoard(dir, options = {}) {
  const backend = local(options.memory ? { memory: true } : { dir })
  const team = board({ backend })
  const worker = team.as('neural')
  return {
    async start(threadId, requestId, text) {
      const { task } = await team.tasks.create('workspace', { text, id: requestId, labels: { neural_thread: threadId, capability: 'coordinator' } })
      const claim = await worker.tasks.claim(task.id, { lease: 300 })
      return {
        id: task.id,
        async complete(result) {
          await worker.reply(task.id, result)
          await claim.complete(result)
        },
        fail: reason => claim.fail(reason),
      }
    },
    async list() {
      const page = await team.tasks.list({ channel: 'workspace', state: 'all', limit: 50, latest: true })
      return page.tasks.map(({message:t}) => ({ id: t.id, thread_id: t.labels.neural_thread, text: t.text, state: t.task.state, result: t.task.result, reason: t.task.reason }))
    },
    close: () => backend.close(),
  }
}
