import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openProfile,validateProfile} from '../profile.mjs'
test('profile starts empty and preserves a chosen name and avatar across restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'neural-profile-'))
 try {
  const file=join(dir,'profile.json'),profile=openProfile(file)
  assert.equal(profile.get(),null)
  profile.save({name:'  Test person  ',color:3})
  const saved=openProfile(file).get()
  assert.equal(saved.name,'Test person');assert.equal(saved.avatar,'profile:3');assert.equal(saved.id,'local-user')
  profile.save({name:'Updated person',color:7})
  assert.equal(openProfile(file).get().name,'Updated person')
 } finally {await rm(dir,{recursive:true,force:true})}
})
test('invalid profile names and avatar colors are rejected',()=>{
 for(const input of [{name:'',color:0},{name:'x'.repeat(61),color:0},{name:'Name\nHidden',color:0},{name:'Name',color:8},{name:'Name',color:1.5}]) assert.throws(()=>validateProfile(input))
})
