const {app, BrowserWindow, Menu, dialog, shell, utilityProcess} = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const proxy = require('http-proxy').createProxyServer({target:'http://127.0.0.1:8798', ws:true});
const backend = 'http://127.0.0.1:8798';
let mainWindow, webServer, child, quitting = false;
const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'ui', 'dist');
const port = Number(process.env.NEURAL_DESKTOP_PORT || 18778);
app.setName('Neural Board');
app.setPath('userData',path.join(app.getPath('appData'),'Neural Board Desktop'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if(mainWindow) { if(mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
  app.whenReady().then(start).catch(error => { dialog.showErrorBox('Neural could not start', error.message); app.quit(); });
}
async function healthy() {
  try { const r = await fetch(backend + '/v1/health', {signal:AbortSignal.timeout(800)}); return r.ok && (await r.json()).orchestrator === 'Neural'; }
  catch { return false; }
}
async function start() {
  if (!fs.existsSync(path.join(publicDir, 'index.html'))) throw new Error('Build the interface first: npm run build');
  if (!(await healthy())) {
    const dataDir = path.join(app.getPath('userData'),'coordinator');
    const targetDb = path.join(dataDir,'neuralos.db');
    const originalDb = path.join(root,'server','data','neuralos.db');
    if(!fs.existsSync(targetDb) && fs.existsSync(originalDb)) {
      fs.mkdirSync(dataDir,{recursive:true});
      const {DatabaseSync,backup} = require('node:sqlite');
      const original = new DatabaseSync(originalDb,{readOnly:true});
      try { await backup(original,targetDb); } finally { original.close(); }
    }
    child = utilityProcess.fork(path.join(root,'server','index.mjs'), [], {
      serviceName:'Neural Coordinator', stdio:'pipe',
      env:{...process.env, HOST:'127.0.0.1', PORT:'8798',
        NEURAL_DATA_DIR:path.join(app.getPath('userData'),'coordinator'),
        OLLAMA_URL:process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
        OLLAMA_MODEL:process.env.OLLAMA_MODEL || 'qwen3.5:2b'}
    });
    child.stdout?.on('data',data => console.log(String(data).trim()));
    child.stderr?.on('data',data => console.error(String(data).trim()));
    child.on('exit',code => { child = null; if(!quitting && code) console.error('Coordinator exited:',code); });
    let ready = false;
    for(let i=0;i<60;i++) { if(await healthy()) { ready=true; break; } await new Promise(resolve=>setTimeout(resolve,250)); }
    if(!ready) throw new Error('The local coordinator did not start. Check port 8798 and the application logs.');
  }
  proxy.on('error',(_error,_request,response) => {
    if(response?.writeHead) { response.writeHead(502,{'Content-Type':'text/plain'}); response.end('Coordinator unavailable'); }
    else response?.destroy();
  });
  webServer = http.createServer((request,response) => {
    const pathname = new URL(request.url,'http://localhost').pathname;
    if(pathname.startsWith('/v1/')) return proxy.web(request,response);
    if(pathname === '/desktop-info') {
      const addresses = Object.values(os.networkInterfaces()).flat().filter(x=>x && x.family==='IPv4' && !x.internal).map(x=>`http://${x.address}:${port}`);
      response.writeHead(200,{'Content-Type':'application/json'}); return response.end(JSON.stringify({version:app.getVersion(),addresses}));
    }
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { response.writeHead(400); return response.end(); }
    const candidate = path.resolve(publicDir, '.' + decoded);
    if(candidate !== publicDir && !candidate.startsWith(publicDir + path.sep)) { response.writeHead(403); return response.end(); }
    const file = fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : path.join(publicDir,'index.html');
    const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
    response.writeHead(200,{'Content-Type':mime[path.extname(file)] || 'application/octet-stream',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws:",
      'X-Content-Type-Options':'nosniff'});
    fs.createReadStream(file).pipe(response);
  });
  webServer.on('upgrade',(request,socket,head) => {
    if(new URL(request.url,'http://localhost').pathname !== '/ws') return socket.destroy();
    proxy.ws(request,socket,head);
  });
  await new Promise((resolve,reject)=>{webServer.once('error',reject);webServer.listen(port,'0.0.0.0',resolve);});
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Neural',submenu:[{role:'about'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]},
    {role:'editMenu'}, {role:'viewMenu'}, {role:'windowMenu'}
  ]));
  createWindow();
  app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();});
}
function createWindow() {
  mainWindow = new BrowserWindow({width:1280,height:840,minWidth:760,minHeight:560,
    title:'Neural',backgroundColor:'#101010',titleBarStyle:'hiddenInset',trafficLightPosition:{x:18,y:20},
    webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
  mainWindow.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\//.test(url))shell.openExternal(url);return{action:'deny'};});
  mainWindow.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==`http://127.0.0.1:${port}`)event.preventDefault();});
  mainWindow.loadURL(`http://127.0.0.1:${port}`);
  mainWindow.on('closed',()=>{mainWindow=null;});
}
app.on('before-quit',()=>{quitting=true;webServer?.close();proxy.close();child?.kill();});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
