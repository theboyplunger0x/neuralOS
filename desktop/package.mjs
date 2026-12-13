import {packager} from '@electron/packager'
import {fileURLToPath} from 'node:url'
import {resolve,dirname} from 'node:path'
const root = resolve(dirname(fileURLToPath(import.meta.url)),'..')
const output = await packager({
  dir:root, name:'neural preview', appBundleId:'org.neural.desktop.board', executableName:'neural preview',
  platform:'darwin', arch:'arm64', out:resolve(root,'output/desktop'), overwrite:true,
  icon:resolve(root,'desktop/icon.icns'), prune:true,
  ignore:[/^\/\.git(?:\/|$)/,/^\/\.gradle/,/^\/app(?:\/|$)/,/^\/gradle(?:\/|$)/,/^\/build(?:\/|$)/,/^\/output(?:\/|$)/,
    /^\/ui\/(?!dist(?:\/|$))/,/^\/server\/data(?:\/|$)/,/^\/tools(?:\/|$)/,/^\/local.properties$/]
})
console.log(output.join('\n'))
