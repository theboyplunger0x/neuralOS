import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openCaptures} from '../captures.mjs'
const jpeg=readFileSync(new URL('./fixtures/capture.jpg',import.meta.url)).toString('base64')
test('capture matches its report and only requested evidence is retrievable',()=>{
 let now=10000;const cache=openCaptures(()=>now)
 const id=cache.receive('cam1',{jpeg})
 assert.equal(cache.get(id),null)
 assert.deepEqual(cache.attach('cam2',{capture_id:id,received_ms:now,timestamp_ms:now}),[])
 const at=cache.attach('cam1',{capture_id:id,received_ms:now,timestamp_ms:now},'Phone')[0]
 assert.equal(at.url,'/v1/captures/'+id)
 assert.ok(cache.get(id).length>0)
 cache.receive('cam1',{jpeg})
 assert.deepEqual(cache.attach('cam1',{capture_id:id,received_ms:now,timestamp_ms:now}),[])
 assert.ok(cache.get(id),'selected evidence survives new reports')
 now+=600001;assert.equal(cache.get(id),null)
})
test('stale reports, missing captures and malformed images do not attach',()=>{
 const cache=openCaptures(()=>20000);const id=cache.receive('cam1',{jpeg})
 assert.deepEqual(cache.attach('cam1',{capture_id:id,received_ms:1,timestamp_ms:1}),[])
 assert.throws(()=>cache.receive('cam1',{jpeg:'invalid'}))
 assert.throws(()=>cache.receive('cam1',{jpeg:'A'.repeat(60000)}))
 assert.equal(cache.receive('cam1',null),null)
 assert.deepEqual(cache.attach('cam1',{capture_id:id,received_ms:20000,timestamp_ms:20000}),[])
})
