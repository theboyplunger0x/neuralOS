import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {openReleases} from '../releases.mjs'
test('only a staged APK matching its size and SHA can be published',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'neural-release-'))
 try {
  const releases=openReleases(dir);assert.throws(()=>releases.current())
  const data=Buffer.from('test APK bytes'),sha256=createHash('sha256').update(data).digest('hex')
  const metadata={version_code:10,version_name:'0.5.5',size:data.length,sha256,file:sha256+'.apk'}
  await writeFile(join(dir,metadata.file),data);await writeFile(join(dir,'release.json'),JSON.stringify(metadata))
  assert.equal(releases.current().version_code,10)
  await writeFile(join(dir,'release.json'),JSON.stringify({...metadata,file:'../../private.apk'}));assert.throws(()=>releases.current())
  await writeFile(join(dir,'release.json'),JSON.stringify({...metadata,size:100}));assert.throws(()=>releases.current())
 } finally {await rm(dir,{recursive:true,force:true})}
})
