import {readFileSync,statSync,createReadStream} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
/** Explicitly staged, immutable APKs only. No cloud service or arbitrary path serving. */
export function openReleases(dir) {
 let cached=null
 return {
  current() {
   const manifest=JSON.parse(readFileSync(join(dir,'release.json'),'utf8'))
   if(!Number.isSafeInteger(manifest.version_code)||manifest.version_code<1||typeof manifest.version_name!=='string'||!manifest.version_name||!/^([a-f0-9]{64})\.apk$/.test(manifest.file)||manifest.file!==manifest.sha256+'.apk'||manifest.size<1||manifest.size>128*1024*1024)throw new Error('No update published')
   const path=join(dir,manifest.file),stat=statSync(path)
   if(stat.size!==manifest.size)throw new Error('Invalid APK size')
   if(cached?.file!==manifest.file) {
    if(createHash('sha256').update(readFileSync(path)).digest('hex')!==manifest.sha256)throw new Error('Invalid APK checksum')
    cached={file:manifest.file}
   }
   return {...manifest,path}
  },
  stream(release,res) {
   res.writeHead(200,{'Content-Type':'application/vnd.android.package-archive','Content-Length':release.size,'Cache-Control':'no-store'})
   const input=createReadStream(release.path);input.on('error',()=>res.destroy());input.pipe(res)
  }
 }
}
