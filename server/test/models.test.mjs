import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openModelSettings} from '../models.mjs'
test('only installed models can be selected and selection persists',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'neural-models-'))
 try {
  const file=join(dir,'model.json')
  const request=async()=>Response.json({models:[{name:'test:small',size:100},{name:'test:large',size:200}]})
  const settings=openModelSettings(file,'test:small','http://local',request)
  assert.equal(settings.current(),'test:small')
  await assert.rejects(()=>settings.select('not-installed'))
  await settings.select('test:large')
  assert.equal(openModelSettings(file,'test:small','http://local',request).current(),'test:large')
  assert.equal((await settings.installed()).length,2)
 } finally {await rm(dir,{recursive:true,force:true})}
})
test('unreachable Ollama does not change the selected model',async()=>{
 const settings=openModelSettings('/nonexistent/neural-settings.json','test:small','http://local',async()=>{throw new Error('unavailable')})
 await assert.rejects(()=>settings.select('test:large'))
 assert.equal(settings.current(),'test:small')
})
