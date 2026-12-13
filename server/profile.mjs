import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {dirname} from 'node:path'
export function validateProfile(input) {
  const name = typeof input?.name==='string' ? input.name.trim() : ''
  if(!name || name.length>60 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('Enter a name (1–60 characters)')
  const color=Number(input.color)
  if(!Number.isInteger(color)||color<0||color>7) throw new Error('Choose an avatar color')
  return {id:'local-user',name,avatar:`profile:${color}`,kind:'human',status:'online',battery:null,color}
}
export function openProfile(file) {
 let current=null
 try {const data=JSON.parse(readFileSync(file,'utf8'));current=validateProfile(data)} catch {}
 return {
  get:()=>current,
  save(input) {
   const next=validateProfile(input)
   mkdirSync(dirname(file),{recursive:true})
   writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});renameSync(file+'.tmp',file)
   current=next;return next
  }
 }
}
