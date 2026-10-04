// Focused browser smoke check; all API responses are local fixtures.
// Run after npm run build with CHROME_PATH pointing to a Chromium browser.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
const server = { id: 'test', name: 'Survival Main', software: 'Paper', version: '1.21.8', domain: 'test.local', port: 25565, isOnline: true, isDefault: true, playerCount: 0, maxPlayers: 10 };
const user = { id: 'test', username: 'tester', displayName: 'Test User', role: 'admin', preferences: { theme: 'light', accent: 'green', density: 'comfortable', reducedMotion: true } };
const fixtures = {
  '/api/auth/status': { authenticated: true }, '/api/account': { user },
  '/api/v2/java': { recommended:21, installed:[17,21,25], configuredMajor:21, automatic:true },
  '/api/servers': { servers: [server] }, '/api/servers/switch': { success: true },
  '/api/v2/metrics': { online: true, cpuPercent: 2, cpuThreads: 4, memoryUsedMb: 1000, memoryMaxMb: 4000, tps: 20, restartReasons: [] },
  '/api/worlds': { worlds: [] }, '/api/v2/issues': { issues: [], ai: { enabled: false } },
  '/api/v2/online-players': { online: [], onlineCount: 0 }, '/api/v2/search': { results: [] },
  '/api/config': { motd: 'Survival Server', maxPlayers: 10, difficulty: 'normal', gamemode: 'survival' },
  '/api/v2/software/versions': { versions: ['1.21.8', '1.21.7'] },
  '/api/v2/software': { software: 'Paper', version: '1.21.8', currentBuild: 1, latestBuild: 2, updateAvailable: true, recentBuilds: [] },
  '/api/v2/software/update-status': { update: null },
  '/api/v2/notifications': { items: [
    {id:'notice-1',title:'Server action failed',body:'Survival Main could not start. Open the console to review the error.',priority:true,read:false,url:'/#console',at:new Date().toISOString()},
    {id:'notice-2',title:'Software updated',body:'Paper build 128 is installed and ready for the next start.',priority:false,read:false,url:'/#server-settings/software',at:new Date().toISOString()},
    {id:'notice-3',title:'Backup completed',body:'Your server backup is ready.',priority:false,read:true,url:'/#worlds/backups',at:new Date(Date.now()-86400000).toISOString()}
  ]},
  '/api/plugin-configs/modules': { modules: [] },
  '/api/v2/power/jobs': { jobs: [] },
  '/api/v2/tasks': { items: [] },
  '/api/server/power': { success: true, message: 'Server stop queued.', job:{id:'queued-1',serverId:'test',serverName:'Survival Main',action:'stop',state:'queued',phase:'waiting',requestedAt:new Date().toISOString()} },
  '/api/v2/extensions': { items: Array.from({length:8},(_,i)=>({name:`Plugin ${i}`,filename:`plugin-${i}.jar`,enabled:true,sizeMb:2})) },
  '/api/v2/marketplace': { hits: Array.from({length:16},(_,i)=>({project_id:`plugin-${i}`,title:`Plugin ${i}`,author:'Fixture',description:'A useful server extension with a description that fits the compact tile.',downloads:123456})) },
  '/api/modrinth/project/plugin-0': { title: 'Plugin 0', body: '# Fixture plugin\n\n'+'A detailed plugin description.\n\n'.repeat(120) },
  '/api/modrinth/project/plugin-0/versions': [{id:'version-1',name:'1.0',version_number:'1.0',game_versions:['1.21.8'],loaders:['paper'],files:[{primary:true,url:'https://example.com/plugin.jar'}]}],
  '/api/ports': { host: 'test.local', ports: Array.from({length:3},(_,i)=>({port:25565+i,protocol:'TCP',name:`Game port ${i}`,service:'Paper server',isDefault:true,status:'Allocated',note:'Reserved only. No service is listening on this port.'})) },
  '/api/players': {online:['Notch'],onlineCount:1,maxPlayers:10,ops:[],whitelist:[],banned:[]},
  '/api/files/list': { currentPath: '', items: [{ name: 'plugins', isDirectory: true, sizeBytes: 0, mtime: '2026-09-21', ext: '' }, { name: 'server.properties', isDirectory: false, sizeBytes: 500, mtime: '2026-09-21', ext: '.properties' }] },
  '/api/v2/files/search': { currentPath: '', items: ['plugins/First/config.yml', 'plugins/Second/config.yml'].map(file=>({name:'config.yml',path:file,isDirectory:false,sizeBytes:42,mtime:'2026-10-02',ext:'.yml'})) },
};
const apiCalls=[];
let deletePolls=0;
const consoleStreams=new Set();
const http = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const request={path:url.pathname,method:req.method,query:Object.fromEntries(url.searchParams)};apiCalls.push(request);
    if(url.pathname==='/api/files/list'){
      res.writeHead(200,{'Content-Type':'application/json'});
      return res.end(JSON.stringify(url.searchParams.get('path')?{currentPath:url.searchParams.get('path'),items:[]}:fixtures[url.pathname]));
    }
    if(url.pathname==='/api/files/read'){
      res.writeHead(200,{'Content-Type':'application/json'});
      return res.end(JSON.stringify({path:url.searchParams.get('path'),content:'enabled: true\n'}));
    }
    if(url.pathname==='/api/files/delete'){
      let body='';for await(const chunk of req)body+=chunk;request.body=JSON.parse(body);
      fixtures['/api/v2/tasks'].items=[{id:'delete-fixture',state:'queued',phase:'Creating one safety backup',progress:null,detail:''}];deletePolls=0;
      res.writeHead(202,{'Content-Type':'application/json'});return res.end(JSON.stringify({success:true,task:fixtures['/api/v2/tasks'].items[0]}));
    }
    if(url.pathname==='/api/v2/tasks'&&fixtures[url.pathname].items.length){
      if(++deletePolls>=3)fixtures[url.pathname].items[0]={...fixtures[url.pathname].items[0],state:'complete',phase:'Complete',progress:100,detail:'Deleted 2 items. The safety backup is retained.'};
    }
    if(url.pathname==='/api/files/move'||url.pathname.startsWith('/api/v2/files/upload')){
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const body=Buffer.concat(chunks);request.bytes=body.length;
      if(req.headers['content-type']==='application/json')request.body=JSON.parse(body.toString());
      if(url.pathname==='/api/v2/files/upload'&&url.searchParams.get('filename')==='replace.txt'&&url.searchParams.get('overwrite')==='0'){
        res.writeHead(409,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'replace.txt already exists. Enable replacement or rename the local file.'}));
      }
      res.writeHead(200,{'Content-Type':'application/json'});
      return res.end(JSON.stringify({success:true,batchId:'upload-fixture',sizeBytes:body.length}));
    }
    if(url.pathname==='/api/v2/console/stream'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform'});
      // Delay initial history to exercise replies arriving before SSE history.
      const initial=setTimeout(()=>res.write('data: '+JSON.stringify({type:'initial',lines:['[INFO] Fixture server ready']})+'\n\n'),600);
      const heartbeat=setInterval(()=>res.write('data: '+JSON.stringify({type:'heartbeat'})+'\n\n'),1000);
      consoleStreams.add(res);res.on('close',()=>{clearTimeout(initial);clearInterval(heartbeat);consoleStreams.delete(res);});return;
    }
    if(url.pathname==='/api/v2/console/command'&&req.method==='POST'){
      let body='';for await(const chunk of req)body+=chunk;const {command}=JSON.parse(body);request.command=command;
      await new Promise(resolve=>setTimeout(resolve,250));
      res.writeHead(command==='help'?502:200,{'Content-Type':'application/json'});
      return res.end(JSON.stringify(command==='help'?{error:'Fixture RCON connection failed'}:command==='plugins'?{success:true,response:'',notice:'Command sent. The server returned no text; further output may appear in the live log.'}:{success:true,response:command==='tps'?'TPS from last 1m, 5m, 15m: 19.9, 20.0, 20.0':'First result line\nSecond result line'}));
    }
    if(url.pathname==='/api/v2/notifications' && req.method==='POST'){
      let body='';for await(const chunk of req)body+=chunk;
      const {action,id}=JSON.parse(body);
      fixtures[url.pathname].items=action==='dismiss'?fixtures[url.pathname].items.filter(n=>id&&n.id!==id):fixtures[url.pathname].items.map(n=>!id||n.id===id?{...n,read:true}:n);
      res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({success:true}));
    }
    if(url.pathname==='/api/server/power'&&req.method==='POST')fixtures['/api/v2/power/jobs'].jobs=[fixtures['/api/server/power'].job];
    res.writeHead(fixtures[url.pathname] ? url.pathname === '/api/server/power' ? 202 : 200 : 404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(fixtures[url.pathname] || { error: 'No fixture' }));
  }
  try {
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const body = await readFile(path.resolve('dist', name));
    res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml' })[path.extname(name)] || 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => http.listen(0, '127.0.0.1', resolve));
const profile = await mkdtemp(path.join(tmpdir(), 'atherpanel-ui-check-'));
const browser = spawn(process.env.CHROME_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
let ws, closeBrowser;
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; } catch { await sleep(100); }
  }
  assert.ok(port, 'Browser launched');
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new`, { method: 'PUT' })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  let seq = 0;
  const pending = new Map();
  const runtimeErrors=[];
  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(msg.error) : p.resolve(msg.result); }
    if(msg.method==='Runtime.exceptionThrown')runtimeErrors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);
    if(msg.method==='Runtime.consoleAPICalled'&&msg.params.type==='error')runtimeErrors.push(msg.params.args.map(arg=>arg.value||arg.description).join(' '));
  });
  const call = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
  closeBrowser = () => call('Browser.close');
  await call('Runtime.enable');
  await call('Page.bringToFront');
  const evaluate = async expression => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const until = async expression => {
    for (let i = 0; i < 70; i++) { if (await evaluate(`Boolean(${expression})`)) return; await sleep(75); }
    throw new Error('Timed out: ' + expression + '\n' + await evaluate(`JSON.stringify({hash:location.hash,standalone:navigator.standalone,text:document.body.innerText.slice(0,1400),dialog:document.querySelector('dialog[open]')?.textContent})`)+'\nRecent APIs: '+JSON.stringify(apiCalls.slice(-8))+'\nRuntime errors: '+JSON.stringify(runtimeErrors));
  };
  const clickText = text => evaluate(`[...(document.querySelector('dialog[open]') || document).querySelectorAll('button')].find(e=>e.textContent.trim()===${JSON.stringify(text)})?.click()`);
  const screenshot = async name => {
    if (!process.env.ARTIFACT_DIR) return;
    await evaluate(`document.fonts.ready.then(()=>true)`);
    await sleep(200);
    await mkdir(process.env.ARTIFACT_DIR, { recursive: true });
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(process.env.ARTIFACT_DIR, name + '.png'), Buffer.from(data, 'base64'));
  };
  const touch = async selector => {
    const b = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [b] });
    await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Emulation.setTouchEmulationEnabled', { enabled: true });
  await call('Page.navigate', { url: `http://127.0.0.1:${http.address().port}` });
  await until(`document.querySelector('.pwa-welcome')`);
  await screenshot('install-mobile');
  await clickText('Continue in browser');
  await until(`document.querySelector('.server-card')`);
  assert.match(await evaluate(`document.title`),/Ather/i,'Expected application identity');
  assert.equal(await evaluate(`!!document.querySelector('vite-error-overlay')`),false,'No framework error overlay');
  assert.equal(await evaluate(`!!document.querySelector('[aria-label="Delete Survival Main"]')`), true, 'The original server must expose the same delete confirmation as other servers');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.hub-content h1')).color`), 'rgb(24, 37, 46)');
  await screenshot('servers-mobile');
  await clickText('Open server');
  await until(`document.querySelector('.global-search input')`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.mobile-power-trigger')).display !== 'none' && getComputedStyle(document.querySelector('.desktop-power-control')).display === 'none'`), true);
  assert.equal(await evaluate(`(()=>{const bell=document.querySelector('.ribbon-actions .notification-bell').getBoundingClientRect(),power=document.querySelector('.mobile-power-trigger').getBoundingClientRect();return bell.width>=34&&power.width>=34&&power.left-bell.right>=6&&Math.abs(power.top-bell.top)<3})()`), true);
  await touch('.mobile-power-trigger');
  await until(`document.querySelector('.mobile-power-dialog[open]')`);
  assert.equal(await evaluate(`document.querySelector('.mobile-power-dialog').textContent.includes('Stop server') && document.querySelector('.mobile-power-dialog').textContent.includes('Restart server')`), true);
  await screenshot('power-mobile');
  await evaluate(`document.querySelector('.mobile-power-dialog [aria-label="Close dialog"]').click()`);
  await until(`!document.querySelector('.mobile-power-dialog')`);
  await evaluate(`location.hash='server-settings/properties'`);
  await until(`document.querySelector('.properties-grid .custom-select')`);
  // Physical taps on the same expanded trigger must close, then reopen cleanly.
  const select = '.properties-grid .custom-select';
  await touch(select);
  await until(`document.querySelector('${select}').getAttribute('aria-expanded')==='true'`);
  await touch(select);
  await sleep(200);
  assert.equal(await evaluate(`document.querySelector('${select}').getAttribute('aria-expanded')`), 'false');
  await touch(select);
  await until(`document.querySelector('[role=option]')`);
  await touch('[role=option][data-state=checked]');
  await until(`document.querySelector('${select}').getAttribute('aria-expanded')==='false'`);
  // Search Back and search-result navigation share the normal page history.
  await evaluate(`document.querySelector('.global-search input').focus()`);
  await call('Input.insertText', { text: 'Console' });
  await until(`document.querySelector('.search-results button')`);
  await until(`history.state?.atherpanelSearch`);
  await evaluate(`history.back()`);
  await until(`!document.querySelector('.global-search').classList.contains('search-open')`);
  assert.equal(await evaluate(`location.hash`), '#server-settings/properties');
  await evaluate(`document.querySelector('.global-search input').focus()`);
  await until(`document.querySelector('.search-results button')`);
  await touch('.search-results button');
  await until(`location.hash==='#console'`);
  await evaluate(`history.back()`);
  await until(`location.hash==='#server-settings/properties'`);
  await evaluate(`document.querySelector('.global-search input').focus(); history.back()`);
  await until(`!document.querySelector('.global-search').classList.contains('search-open')`);
  assert.equal(await evaluate(`location.hash`), '#server-settings/properties');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ribbon-settings')).display`), 'none');
  await evaluate(`document.querySelector('.mobile-menu').click()`);
  await until(`document.querySelector('.drawer-open')`);
  assert.ok(await evaluate(`document.querySelector('.workspace-sidebar').getBoundingClientRect().width<=278`));
  await screenshot('sidebar-mobile');
  assert.equal(await evaluate(`!!document.querySelector('.sidebar-brand [aria-label="User settings"]')`), false);
  assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('.drawer-theme')).display`), 'none');
  const layout = await evaluate(`(()=>{const bar=document.querySelector('.save-bar').getBoundingClientRect();return {left:bar.left,right:bar.right,width:innerWidth,rounded:getComputedStyle(document.querySelector('.save-bar')).borderRadius,back:!!document.querySelector('.settings-mobile-header button')}})()`);
  assert.ok(layout.left > 16 && layout.right < layout.width - 16 && layout.rounded !== '0px' && layout.back);
  await evaluate(`document.querySelector('.drawer-close').click(); location.hash='files'`);
  await until(`document.querySelectorAll('.file-row input[type=checkbox]').length===3`);
  assert.equal(await evaluate(`!!document.querySelector('.files-toolbar [aria-label="Refresh"]') && !!document.querySelector('.files-toolbar [aria-label="Add files"]')`),true);
  await screenshot('files-mobile');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.file-row input')).width`), '18px');
  await touch('.file-row:not(.file-head) input');
  assert.equal(await evaluate(`document.querySelector('.file-row:not(.file-head) input').checked`), true);
  // Search from a nested browse folder and operate on duplicate names by their full path.
  await evaluate(`document.querySelector('.file-name[title="plugins"]').click()`);
  await until(`document.querySelector('.breadcrumbs').textContent.includes('plugins') && document.querySelector('.list-footer').textContent==='0 items'`);
  await evaluate(`document.querySelector('.files-toolbar .search input').focus()`);
  await call('Input.insertText',{text:'config.yml'});
  await until(`document.querySelectorAll('.file-row:not(.file-head)').length===2`);
  assert.equal(apiCalls.filter(c=>c.path==='/api/v2/files/search').at(-1).query.q,'config.yml');
  assert.equal(await evaluate(`document.querySelectorAll('.file-name small')[1].textContent`),'plugins/Second/config.yml');
  assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('.file-name small')).display`),'none');
  assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Search fits mobile width');
  await screenshot('files-search-mobile');
  await evaluate(`document.querySelector('.file-name[title="plugins/Second/config.yml"]').click()`);
  await until(`document.querySelector('dialog[open] .code-editor')`);
  assert.equal(await evaluate(`document.querySelector('dialog h2').textContent`),'plugins/Second/config.yml');
  assert.equal(apiCalls.filter(c=>c.path==='/api/files/read').at(-1).query.path,'plugins/Second/config.yml');
  await clickText('Close');
  await evaluate(`document.querySelector('[aria-label="Actions for plugins/Second/config.yml"]').click()`);
  await until(`document.querySelector('details[open] a[download]')`);
  assert.equal(await evaluate(`new URL(document.querySelector('details[open] a[download]').href).searchParams.get('path')`),'plugins/Second/config.yml');
  await evaluate(`[...document.querySelector('details[open]').querySelectorAll('button')].find(button=>button.textContent.trim()==='Rename').click()`);
  await until(`document.querySelector('dialog input[name=name]')`);
  await evaluate(`(()=>{const input=document.querySelector('dialog input[name=name]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'renamed.yml');input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('dialog form').requestSubmit()})()`);
  await until(`!document.querySelector('dialog[open]')`);
  assert.deepEqual(apiCalls.find(c=>c.path==='/api/files/move').body,{sourcePath:'plugins/Second/config.yml',destPath:'plugins/Second/renamed.yml'});
  await call('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
  await screenshot('files-search-desktop');
  // A real browser FileList includes an empty file and preserves folder paths.
  await evaluate(`(()=>{const input=document.querySelector('input[webkitdirectory]'),files=new DataTransfer();for(const [name,content] of [['empty.txt',''],['normal.txt','hello']]){const file=new File([content],name);Object.defineProperty(file,'webkitRelativePath',{value:'upload-folder/nested/'+name});files.items.add(file)}input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await until(`document.querySelector('.upload-dialog[open]')`);
  assert.equal(apiCalls.some(c=>c.path==='/api/v2/files/upload-batch/start'),false,'Choosing files must not start an upload');
  assert.ok(await evaluate(`document.querySelector('.upload-destination').textContent.includes('/plugins')`));
  assert.equal(await evaluate(`document.querySelectorAll('.upload-file-list li').length`),2);
  await screenshot('upload-review-desktop');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.ok(await evaluate(`document.querySelector('.upload-dialog').scrollWidth<=document.querySelector('.upload-dialog').clientWidth`));
  await screenshot('upload-review-mobile');
  await clickText('Upload');
  await until(`document.querySelector('.toast-stack')?.textContent.includes('Upload complete.')`);
  const uploads=apiCalls.filter(c=>c.path==='/api/v2/files/upload');
  assert.deepEqual(uploads.map(c=>({path:c.query.path,name:c.query.filename,bytes:c.bytes})),[
    {path:'plugins/upload-folder/nested',name:'empty.txt',bytes:0},
    {path:'plugins/upload-folder/nested',name:'normal.txt',bytes:5}
  ]);
  assert.equal(apiCalls.some(c=>c.path==='/api/v2/files/upload-batch/finish'),true);
  assert.equal(apiCalls.some(c=>c.path==='/api/v2/files/upload-batch/abort'),false);
  assert.ok(uploads.every(c=>c.query.overwrite==='0'),'Uploads protect existing files by default');
  await clickText('Done');
  await evaluate(`document.querySelector('[aria-label="Server root"]').click()`);
  await until(`document.querySelector('.files-toolbar .search input').value==='' && document.querySelector('.file-name[title="server.properties"]')`);
  await evaluate(`(()=>{const input=document.querySelector('input[type=file][multiple]'),files=new DataTransfer();files.items.add(new File(['changed'],'replace.txt'));input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await until(`document.querySelector('.upload-dialog[open]')`);await clickText('Upload');
  await until(`document.querySelector('.upload-dialog').textContent.includes('replace.txt already exists')`);
  assert.equal(await evaluate(`document.querySelector('.upload-dialog .upload-file-list small').textContent`),'7 B');
  await evaluate(`document.querySelector('.upload-replace input').click()`);await clickText('Upload');
  await until(`document.querySelector('.upload-dialog').textContent.includes('Upload complete')`);await clickText('Done');
  assert.equal(apiCalls.filter(c=>c.path==='/api/v2/files/upload'&&c.query.filename==='replace.txt').at(-1).query.overwrite,'1');
  await evaluate(`document.querySelector('[aria-label="Select all visible files"]').click()`);await clickText('Delete');
  await until(`document.querySelector('dialog[open]')`);await clickText('Delete');
  await until(`document.querySelector('.file-job')`);
  assert.equal(apiCalls.filter(c=>c.path==='/api/files/delete').length,1,'Bulk delete uses one request');
  assert.deepEqual(apiCalls.find(c=>c.path==='/api/files/delete').body,{paths:['plugins','server.properties']});
  await until(`document.querySelector('.file-job').textContent.includes('Delete complete')`);
  await screenshot('files-delete-mobile');
  await evaluate(`location.hash='plugins?search=minekube'`);
  fixtures['/api/v2/extensions']={items:[{name:'connect',filename:'connect-spigot.jar',enabled:true,sizeMb:59,projectId:'PuSyuNRf',modrinth:{title:'Minekube Connect',projectId:'PuSyuNRf'}}]};
  await until(`document.querySelector('.extension-card')?.textContent.includes('Minekube Connect')`);
  fixtures['/api/v2/extensions']={items:Array.from({length:8},(_,i)=>({name:`Plugin ${i}`,filename:`plugin-${i}.jar`,enabled:true,sizeMb:2}))};
  if (process.env.ATHERPANEL_FILES_ONLY === '1') {
    assert.deepEqual(runtimeErrors, [], 'No file-flow runtime errors');
    console.log('PASS: search/edit/download/rename, upload review and conflict retry, empty folder files, one bulk-delete job, Minekube identity. Mobile/desktop, no runtime errors.');
  } else {
  await evaluate(`location.hash='server-settings/software'`);
  await until(`document.querySelector('.software-heading img')`);
  assert.equal(await evaluate(`document.body.textContent.includes('Fixed software')`), false);
  await call('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  assert.equal(await evaluate(`document.querySelector('.ribbon-actions').firstElementChild.classList.contains('ribbon-status')`), true);
  await screenshot('software-desktop');
  await call('Emulation.setDeviceMetricsOverride', {width:1720,height:900,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setTouchEmulationEnabled',{enabled:false});
  await evaluate(`location.hash='plugins'`);await until(`document.querySelector('.extension-card')`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.extension-grid')).gridTemplateColumns.split(' ').length`),4);
  await clickText('Marketplace');await until(`document.querySelector('[aria-label=Category]') && document.querySelectorAll('.extension-card').length===16`);
  assert.equal(await evaluate(`!!document.querySelector('.toolbar [aria-label="Extension actions"]')`),true);
  await screenshot('marketplace-desktop');
  const before=await evaluate(`document.querySelector('.extension-grid').getBoundingClientRect().width`);
  await evaluate(`document.querySelector('[aria-label=Category]').click()`);await until(`document.querySelector('[role=listbox]')`);
  assert.ok(Math.abs(await evaluate(`document.querySelector('.extension-grid').getBoundingClientRect().width`)-before)<1,'Dropdown must preserve page width');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
  await until(`!document.querySelector('[role=listbox]')`);
  await clickText('Details');await until(`document.querySelector('dialog[open]')`);
  await until(`document.querySelector('.markdown h1')`);
  assert.equal(await evaluate(`document.querySelector('.project-dialog .modal-header h2').textContent`), 'Plugin details');
  assert.equal(await evaluate(`document.querySelector('.project-summary-title h2').textContent`), 'Plugin 0');
  assert.equal(await evaluate(`(()=>{const icon=document.querySelector('.project-summary-title .extension-icon').getBoundingClientRect(),name=document.querySelector('.project-summary-title h2').getBoundingClientRect();return Math.abs(icon.top-name.top)<12 && icon.right<=name.left})()`), true);
  assert.equal(await evaluate(`getComputedStyle(document.documentElement).overflow`),'hidden');
  assert.ok(Math.abs(await evaluate(`document.querySelector('.extension-grid').getBoundingClientRect().width`)-before)<1,'Modal must preserve page width');
  await screenshot('marketplace-dialog-desktop');
  assert.ok(await evaluate(`document.querySelector('.project-install').getBoundingClientRect().right<=document.querySelector('dialog').getBoundingClientRect().right`));
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await screenshot('marketplace-dialog-mobile');
  assert.ok(await evaluate(`document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth`));
  await call('Emulation.setDeviceMetricsOverride',{width:1720,height:900,deviceScaleFactor:1,mobile:false});
  await until(`document.querySelector('dialog').getBoundingClientRect().width===1040`);
  const dialogBefore=await evaluate(`(()=>{const r=document.querySelector('dialog').getBoundingClientRect();return {x:r.x,width:r.width}})()`);
  await evaluate(`document.querySelector('dialog .custom-select').click()`);await until(`document.querySelector('[role=listbox]')`);
  const dialogAfter=await evaluate(`(()=>{const r=document.querySelector('dialog').getBoundingClientRect();return {x:r.x,width:r.width}})()`);
  assert.deepEqual(dialogAfter,dialogBefore,'Dropdown within modal must not shift its position');
  assert.equal(await evaluate(`getComputedStyle(document.documentElement).overflow`),'hidden');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
  await until(`!document.querySelector('[role=listbox]')`);
  await evaluate(`document.querySelector('[aria-label="Close dialog"]').click()`);await until(`!document.querySelector('dialog[open]')`);
  await evaluate(`location.hash='server-settings/ports'`);await until(`document.querySelector('.ports-grid .card')`);
  assert.equal(await evaluate(`(()=>{const cards=[...document.querySelectorAll('.ports-grid .card')];return cards.length===3&&cards.every((card,i)=>i===0||card.getBoundingClientRect().top>=cards[i-1].getBoundingClientRect().bottom)})()`), true);
  assert.ok(await evaluate(`document.querySelector('.ports-grid .card').getBoundingClientRect().height<190`));await screenshot('ports-desktop');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  assert.equal(await evaluate(`(()=>{const cards=[...document.querySelectorAll('.ports-grid .card')];return cards.every((card,i)=>i===0||card.getBoundingClientRect().top>=cards[i-1].getBoundingClientRect().bottom)})()`), true);
  await screenshot('ports-mobile');
  await call('Emulation.setDeviceMetricsOverride',{width:1720,height:900,deviceScaleFactor:1,mobile:false});
  await evaluate(`window.serverSettingsNav=document.querySelector('.settings-navigation');location.hash='server-settings/plugin-configs'`);
  await until(`document.querySelector('input[placeholder^="Search plugin settings"]')`);
  assert.equal(await evaluate(`window.serverSettingsNav===document.querySelector('.settings-navigation')`),true,'Server settings navigation must remain mounted');
  assert.equal(await evaluate(`!!document.querySelector('.settings-content [aria-label=Refresh]')`),false);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.settings-page')).animationName`),'none');
  await evaluate(`location.hash='settings/appearance'`);await until(`document.querySelector('[aria-label="Settings categories"]')`);
  await evaluate(`window.userSettingsNav=document.querySelector('.settings-navigation');location.hash='settings/notifications'`);
  await until(`document.querySelector('.notification-settings')`);
  assert.equal(await evaluate(`window.userSettingsNav===document.querySelector('.settings-navigation')`),true,'User settings navigation must remain mounted');
  await evaluate(`location.hash='players'`);await until(`document.querySelector('.player-face img')`);
  await evaluate(`location.hash='console'`);await until(`document.querySelector('[aria-label="Server command"]:not(:disabled)')`);
  await evaluate(`document.querySelector('[aria-label="Server command"]').focus()`);await call('Input.insertText',{text:'/tps'});
  await evaluate(`document.querySelector('[aria-label="Send command"]').click()`);
  await until(`document.querySelector('.log-command')?.textContent==='> tps'`);
  assert.ok(await evaluate(`document.querySelector('[aria-label="Server command"]').disabled`),'Commands echo immediately while pending');
  await until(`document.querySelector('.console-output').textContent.includes('19.9, 20.0, 20.0')`);
  await until(`document.querySelector('.console-output').textContent.includes('Fixture server ready')`);
  assert.equal(await evaluate(`document.querySelectorAll('.log-command').length`),1,'Initial SSE history must retain the command echo');
  assert.ok(await evaluate(`document.querySelector('.console-output').textContent.includes('19.9, 20.0, 20.0')`),'Initial SSE history must retain command output');
  assert.equal(apiCalls.filter(c=>c.path==='/api/v2/console/command').at(-1).command,'tps');
  await evaluate(`document.querySelector('[aria-label="Log level"]').click()`);await until(`document.querySelector('[role=option][data-state]')`);
  await evaluate(`[...document.querySelectorAll('[role=option]')].find(e=>e.textContent==='Info').click()`);
  assert.ok(await evaluate(`document.querySelector('.console-output').textContent.includes('19.9, 20.0, 20.0')`),'Log-level filters must not hide command results');
  await evaluate(`document.querySelector('[aria-label="Server command"]').focus()`);await call('Input.insertText',{text:'version'});await evaluate(`document.querySelector('[aria-label="Send command"]').click()`);
  await until(`document.querySelector('.console-output').textContent.includes('Second result line')`);
  for(const stream of consoleStreams)stream.write('data: '+JSON.stringify({type:'update',lines:['[INFO] Fresh live fixture output']})+'\n\n');
  await until(`document.querySelector('.console-output').textContent.includes('Fresh live fixture output')`);
  await evaluate(`document.querySelector('[aria-label="Server command"]').focus()`);await call('Input.insertText',{text:'plugins'});await evaluate(`document.querySelector('[aria-label="Send command"]').click()`);
  await until(`document.querySelector('.console-output').textContent.includes('server returned no text')`);
  assert.equal(await evaluate(`document.querySelector('.console-output').textContent.includes('Command accepted.')`),false);
  await evaluate(`document.querySelector('[aria-label="Server command"]').focus()`);await call('Input.insertText',{text:'help'});await evaluate(`document.querySelector('[aria-label="Send command"]').click()`);
  await until(`document.querySelector('[aria-label="Server command"]').value==='help' && !document.querySelector('[aria-label="Server command"]').disabled`);
  assert.ok(await evaluate(`document.querySelector('.console-output .log-error')?.textContent.includes('RCON connection failed')`));
  await until(`!document.querySelector('.toast')`);
  await screenshot('console-desktop');
  for(const stream of consoleStreams)stream.write('data: '+JSON.stringify({type:'update',lines:Array.from({length:80},(_,i)=>`[INFO] Resize fixture ${i}: a long console line that wraps across narrow mobile displays and stays readable.`)})+'\n\n');
  await until(`document.querySelector('.console-output').textContent.includes('Resize fixture 79')`);
  const atBottom=`(()=>{const n=document.querySelector('.console-output');return n.scrollHeight-n.clientHeight-n.scrollTop<3})()`;
  await until(atBottom);
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await until(atBottom);
  await call('Emulation.setDeviceMetricsOverride',{width:1720,height:900,deviceScaleFactor:1,mobile:false});await until(atBottom);
  await evaluate(`document.querySelector('.console-output').scrollTop=0`);
  await until(`!document.querySelector('.console-toolbar input[type=checkbox]').checked`);
  for(const stream of consoleStreams)stream.write('data: '+JSON.stringify({type:'update',lines:['[INFO] Output while reading older history']})+'\n\n');
  await until(`document.querySelector('.console-output').textContent.includes('Output while reading older history')`);
  assert.equal(await evaluate(`document.querySelector('.console-output').scrollTop`),0,'Reading older history must not jump to new output');
  await evaluate(`document.querySelector('.console-toolbar input[type=checkbox]').click()`);await until(atBottom);
  const restarting={id:'restart-fixture',serverId:'test',serverName:server.name,action:'restart',state:'running',phase:'restarting',requestedAt:new Date().toISOString()};
  fixtures['/api/v2/power/jobs'].jobs=[restarting];fixtures['/api/v2/metrics'].online=false;
  await evaluate(`window.dispatchEvent(new CustomEvent('panel:power-queued',{detail:${JSON.stringify(restarting)}}))`);
  await until(`document.querySelector('.ribbon-status-label')?.textContent==='Restarting'`);
  assert.equal(await evaluate(`(()=>{const dot=document.querySelector('.ribbon-status .connection-dot').getBoundingClientRect(),label=document.querySelector('.ribbon-status-label').getBoundingClientRect();return dot.right<=label.left})()`),true,'Status dot must not overlap the restart label');
  assert.equal(await evaluate(`document.querySelector('[aria-label="Server command"]').disabled`),true,'Commands disabled throughout restart');
  await until(`document.querySelector('.console-offline')?.textContent.includes('Restarting')`);
  await screenshot('console-restarting-desktop');
  await evaluate(`location.hash='dashboard'`);await until(`document.querySelector('.server-overview .server-state')?.textContent==='Restarting'`);
  await screenshot('dashboard-restarting-desktop');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate(`document.querySelector('.mobile-power-trigger').click()`);await until(`document.querySelector('.mobile-power-dialog')`);
  assert.ok(await evaluate(`document.querySelector('.mobile-power-dialog').textContent.includes('Restarting')`));
  await screenshot('power-restarting-mobile');
  await evaluate(`document.querySelector('.mobile-power-dialog [aria-label="Close dialog"]').click()`);
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true,'Restart status must fit mobile ribbon');
  await evaluate(`location.hash='servers'`);await until(`document.querySelector('.server-card .server-state')?.textContent==='Restarting'`);
  await screenshot('servers-restarting-mobile');
  fixtures['/api/v2/metrics'].online=true;fixtures['/api/v2/power/jobs'].jobs=[{...restarting,state:'complete',phase:'complete'}];
  await until(`document.querySelector('.server-card .server-state')?.textContent==='Online'`);
  await clickText('Open server');await until(`document.querySelector('.global-search')`);
  await call('Emulation.setDeviceMetricsOverride',{width:1720,height:900,deviceScaleFactor:1,mobile:false});
  await until(`document.querySelector('.power-controls > button.desktop-power-control')?.disabled===false`);
  await evaluate(`document.querySelector('.power-controls > button').click()`);await until(`document.querySelector('dialog[open]')`);
  await clickText('Stop server');await until(`document.querySelector('.toast')`);
  assert.ok(await evaluate(`document.querySelector('.toast-stack').getBoundingClientRect().top<30`));
  await until(`document.querySelector('.power-controls > button').textContent.includes('queued')`);
  assert.equal(await evaluate(`document.querySelector('.power-controls > button').disabled`),true);
  await sleep(2700);assert.equal(await evaluate(`!!document.querySelector('.toast')`),false);
  await clickText('Your servers');
  await until(`document.querySelector('.hub-server-list')`);
  await screenshot('servers-desktop');
  await evaluate(`document.documentElement.dataset.theme='dark'; document.querySelector('.notification-bell').click()`);
  await until(`document.querySelectorAll('.notification-entry').length===3`);
  await screenshot('notifications-desktop');
  assert.equal(apiCalls.filter(c=>c.path==='/api/push/subscribe'||c.path==='/api/push/unsubscribe').length,0,'Bell must not toggle push');
  await clickText('Priority');assert.equal(await evaluate(`document.querySelectorAll('.notification-entry').length`),1);
  await clickText('All alerts');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await screenshot('notifications-mobile');
  await clickText('Read all');await until(`!document.querySelector('.notification-entry.unread')`);
  await evaluate(`document.querySelector('[aria-label="Close dialog"]').click()`);
  await call('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
  await clickText('+ New server');await until(`document.querySelector('.create-server-page input[name=name]')`);
  assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`),false);
  assert.equal(await evaluate(`location.hash`),'#create-server');
  assert.ok(await evaluate(`(()=>{const a=document.querySelector('input[name=name]').getBoundingClientRect(),b=document.querySelector('input[name=subdomain]').closest('.input-suffix').getBoundingClientRect();return Math.abs(a.top-b.top)<2&&Math.abs(a.height-b.height)<2})()`),'Creation identity fields align');
  await screenshot('create-desktop-dark');
  await evaluate(`document.documentElement.dataset.theme='light'`);await screenshot('create-desktop-light');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await screenshot('create-mobile');
  assert.equal(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
  await clickText('Cancel');await until(`document.querySelector('.server-card')`);
  await call('Emulation.setDeviceMetricsOverride',{width:1720,height:900,deviceScaleFactor:1,mobile:false});
  await call('Page.reload');await until(`document.querySelector('.pwa-welcome')`);await screenshot('install-desktop');
  fixtures['/api/auth/status']={authenticated:false};
  await call('Page.reload');await until(`document.querySelector('.login-page')`);assert.equal(await evaluate(`!!document.querySelector('.pwa-welcome')`),false);
  fixtures['/api/auth/status']={authenticated:true};
  await call('Page.enable');
  await call('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(navigator,'standalone',{value:true,configurable:true})"});
  await call('Page.reload');await until(`document.querySelector('.server-card')`);assert.equal(await evaluate(`!!document.querySelector('.pwa-welcome')`),false);
  assert.equal(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), true);
  assert.deepEqual(runtimeErrors,[],'No uncaught exceptions or console errors');
  console.log('PASS: recursive Files search, duplicate-path edit/download/rename, empty-file folder upload and browse restoration; console replies/SSE/filters, restart states, creation, notifications, settings, marketplace and navigation. Headless Edge, local fixtures, 390px/1366px/1720px, no runtime errors.');
  }
} finally {
  if (ws?.readyState === WebSocket.OPEN) await Promise.race([
    closeBrowser().catch(() => {}), sleep(1000),
  ]);
  if (ws && ws.readyState !== WebSocket.CLOSED) await new Promise(resolve => {
    const timeout = setTimeout(resolve, 1000);
    ws.addEventListener('close', () => { clearTimeout(timeout); resolve(); }, { once: true });
    ws.close();
  });
  browser.kill();
  for (const stream of consoleStreams) stream.end();
  http.closeAllConnections();
  http.close();
  await sleep(300);
  // Only this script's uniquely created browser profile is removed.
  assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()));
  assert.ok(path.basename(profile).startsWith('atherpanel-ui-check-'));
  await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }).catch(() => {});
}
