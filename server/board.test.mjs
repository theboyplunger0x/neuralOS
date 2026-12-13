import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openTaskBoard} from './board.mjs'
import {board} from '@vercel/board'
import {local} from '@vercel/board/backend-local'

test('coordinator tasks persist completed results and failures across reopening',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'neural-board-'))
  let b=openTaskBoard(dir)
  try {
    const first=await b.start('th_one','req_one','Find a cup')
    assert.equal((await b.list())[0].state,'claimed')
    await first.complete('A cup on the table')
    const second=await b.start('th_two','req_two','Find a phone')
    await second.fail('Model unavailable')
    await b.close()
    b=openTaskBoard(dir)
    const tasks=await b.list()
    assert.equal(tasks.find(t=>t.thread_id==='th_one').result,'A cup on the table')
    assert.equal(tasks.find(t=>t.thread_id==='th_two').state,'failed')
    assert.equal(tasks.find(t=>t.thread_id==='th_two').reason,'Model unavailable')
  } finally {await b.close();await rm(dir,{recursive:true,force:true})}
})
test('only one worker claims a task and released owners cannot settle it',async()=>{
  const backend=local({memory:true})
  try {
    const team=board({backend})
    const {task}=await team.tasks.create('work','Observe')
    const results=await Promise.allSettled(['one','two'].map(id=>team.as(id).tasks.claim(task.id)))
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    const winner=results.find(r=>r.status==='fulfilled').value
    await winner.release()
    const next=await team.as('three').tasks.claim(task.id)
    await assert.rejects(()=>winner.complete('Late result'))
    await next.complete('Current result')
    assert.equal((await team.thread(task.id)).message.task.result,'Current result')
  } finally {await backend.close()}
})
