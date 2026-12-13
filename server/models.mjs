import {readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs'
import {dirname} from 'node:path'
export function openModelSettings(file, fallback, url, request=fetch) {
 let selected=fallback
 try {const value=JSON.parse(readFileSync(file,'utf8')).model;if(typeof value==='string'&&value.length>0&&value.length<200)selected=value} catch {}
 return {
  current:()=>selected,
  async installed() {
   const response=await request(`${url}/api/tags`,{signal:AbortSignal.timeout(5000)})
   if(!response.ok)throw new Error('Ollama unavailable')
   const data=await response.json()
   return (data.models??[]).filter(m=>typeof m.name==='string').map(m=>({name:m.name,size:m.size??0}))
  },
  async select(name) {
   if(typeof name!=='string'||!(await this.installed()).some(m=>m.name===name))throw new Error('Choose an installed model')
   mkdirSync(dirname(file),{recursive:true})
   writeFileSync(file+'.tmp',JSON.stringify({model:name}),{mode:0o600});renameSync(file+'.tmp',file)
   selected=name;return selected
  }
 }
}
