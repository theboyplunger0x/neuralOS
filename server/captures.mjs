import {randomUUID} from 'node:crypto'
const MAX_BYTES=40*1024
const TTL=10*60*1000
/** Latest frames and selected evidence remain in RAM only, never in the report database. */
export function openCaptures(clock=Date.now) {
 const latest=new Map(), evidence=new Map()
 const prune=()=>{for(const map of [latest,evidence])for(const [key,c] of map)if(clock()-c.created>=TTL)map.delete(key)}
 return {
  receive(memberId,capture) {
   prune();latest.delete(memberId)
   if(capture==null)return null
   if(typeof capture.jpeg!=='string'||capture.jpeg.length>Math.ceil(MAX_BYTES/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(capture.jpeg))throw new Error('Invalid capture')
   const data=Buffer.from(capture.jpeg,'base64')
   if(data.length>MAX_BYTES||data.length<4||data[0]!==255||data[1]!==216||data.at(-2)!==255||data.at(-1)!==217)throw new Error('Invalid JPEG')
   // Inspect JPEG SOF without decoding pixels; prohibit oversized image dimensions.
   let valid=false
   for(let p=2;p+4<data.length;) {
    if(data[p]!==255)throw new Error('Invalid JPEG marker')
    const marker=data[p+1];if(marker===0xda)break
    const length=data.readUInt16BE(p+2);if(length<2||p+2+length>data.length)throw new Error('Invalid JPEG segment')
    if([0xc0,0xc1,0xc2].includes(marker)) {
     if(length<8)throw new Error('Invalid JPEG size')
     const h=data.readUInt16BE(p+5),w=data.readUInt16BE(p+7)
     if(w<1||h<1||w>480||h>480)throw new Error('Capture too large')
     valid=true;break
    }
    p+=2+length
   }
   if(!valid)throw new Error('Missing JPEG size')
   const c={id:randomUUID(),data,created:clock()};latest.set(memberId,c);return c.id
  },
  attach(memberId,report,name=memberId) {
   prune();const c=latest.get(memberId)
   if(!c||!report||report.capture_id!==c.id||clock()-report.received_ms>10000)return []
   evidence.set(c.id,c)
   while(evidence.size>128)evidence.delete(evidence.keys().next().value)
   return [{kind:'image',url:`/v1/captures/${c.id}`,caption:name,timestamp_ms:report.timestamp_ms}]
  },
  get(id) {prune();return evidence.get(id)?.data??null}
 }
}
