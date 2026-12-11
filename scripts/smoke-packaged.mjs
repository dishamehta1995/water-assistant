import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const source = process.argv[2]
const targetArch = process.argv[3] ?? process.arch
if (!source || !['darwin', 'win32'].includes(process.platform)) {
  throw new Error(
    'Provide a packaged .app (macOS) or water-assistant.exe (Windows) on its native OS.'
  )
}
if (
  !['arm64', 'x64'].includes(targetArch) ||
  (process.platform === 'win32' && targetArch !== process.arch)
) {
  throw new Error(
    'Use a native Windows host/Node architecture, or select arm64/x64 for a macOS app.'
  )
}
const temporary = mkdtempSync(join(tmpdir(), 'water-assistant-smoke-'))
const profile = join(temporary, 'profile')
const app = join(temporary, process.platform === 'darwin' ? 'Water Assistant.app' : 'installed')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const electron = "process.mainModule.require('electron')"
let child, exit, main, page

class Inspector {
  nextId = 0
  pending = new Map()
  requests = []

  constructor(socket) {
    this.socket = socket
    socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data)
      if (message.method === 'Network.requestWillBeSent') {
        this.requests.push(message.params.request.url)
      }
      const request = this.pending.get(message.id)
      if (!request) return
      this.pending.delete(message.id)
      clearTimeout(request.timer)
      if (message.error || message.result.exceptionDetails) {
        request.reject(new Error(JSON.stringify(message)))
      } else {
        request.resolve(message.result)
      }
    })
  }

  static async connect(url) {
    const socket = new WebSocket(url)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Inspector connection timed out.')), 15000)
      socket.addEventListener(
        'open',
        () => {
          clearTimeout(timer)
          resolve()
        },
        { once: true }
      )
      socket.addEventListener(
        'error',
        (error) => {
          clearTimeout(timer)
          reject(error)
        },
        { once: true }
      )
    })
    return new Inspector(socket)
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId
      const timeoutError = new Error(
        `${method} timed out.${params.expression ? ` Expression: ${params.expression.slice(0, 240)}` : ''}`
      )
      const timer = setTimeout(() => reject(timeoutError), 20000)
      this.pending.set(id, { resolve, reject, timer })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate(expression) {
    const response = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true
    })
    return response.result.value
  }
}

async function until(check, label) {
  for (let attempt = 0; attempt < 300; attempt++) {
    if (await check()) return
    await sleep(50)
  }
  throw new Error(`Timed out waiting for ${label}.`)
}

async function launch() {
  const executable =
    process.platform === 'darwin'
      ? join(app, 'Contents', 'MacOS', 'Water Assistant')
      : join(app, basename(source))
  const env = { ...process.env, ELECTRON_RENDERER_URL: 'http://127.0.0.1:9/no-dev-server' }
  delete env.ELECTRON_RUN_AS_NODE
  const args = [
    `--user-data-dir=${profile}`,
    '--inspect=127.0.0.1:0',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0'
  ]
  child = spawn(
    process.platform === 'darwin' ? '/usr/bin/arch' : executable,
    process.platform === 'darwin'
      ? [targetArch === 'x64' ? '-x86_64' : '-arm64', executable, ...args]
      : args,
    { cwd: temporary, env, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  exit = new Promise((resolve) => child.once('exit', resolve))
  const endpoints = await new Promise((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => reject(new Error(`Inspectors did not start: ${output}`)), 90000)
    const receive = (chunk) => {
      output += chunk
      const inspector = output.match(/Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/)
      const renderer = output.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)
      if (inspector && renderer) {
        clearTimeout(timer)
        resolve({ inspector: inspector[1], port: renderer[1] })
      }
    }
    child.stdout.on('data', receive)
    child.stderr.on('data', receive)
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      reject(new Error(`App exited before inspectors were ready (${code}/${signal}): ${output}`))
    })
  })
  main = await Inspector.connect(endpoints.inspector)
  assert.equal(await main.evaluate('process.pid'), child.pid)
  assert.equal(await main.evaluate(`${electron}.app.isPackaged`), true)
  assert.equal(await main.evaluate('process.arch'), targetArch)
  assert.equal(
    realpathSync(await main.evaluate(`${electron}.app.getPath('userData')`)),
    realpathSync(profile)
  )
  await until(async () => {
    const targets = await (await fetch(`http://127.0.0.1:${endpoints.port}/json/list`)).json()
    const target = targets.find((entry) => entry.type === 'page')
    if (!target) return false
    page = await Inspector.connect(target.webSocketDebuggerUrl)
    return true
  }, 'renderer target')
  await until(() => page.evaluate('!!document.querySelector(".pet-window")'), 'renderer')
  assert(
    (
      await main.evaluate(`${electron}.BrowserWindow.getAllWindows()[0].webContents.getURL()`)
    ).startsWith('file://')
  )
  await page.send('Network.enable')
  await main.evaluate(`new Promise((resolve,reject)=>{
    const contents=${electron}.BrowserWindow.getAllWindows()[0].webContents;
    contents.once('did-fail-load',(_event,code,description)=>reject(new Error(code+': '+description)));
    contents.once('did-finish-load',()=>resolve(true));
    contents.reloadIgnoringCache();
  })`)
  await until(() => page.evaluate('!!document.querySelector(".pet-window")'), 'renderer reload')
}

async function quit() {
  try {
    if (main) {
      await main.evaluate(`setTimeout(() => ${electron}.app.quit(), 100); true`)
    }
  } finally {
    page?.socket.close()
    main?.socket.close()
    page = main = undefined
    if (child && child.exitCode === null) {
      if (!(await Promise.race([exit.then(() => true), sleep(5000).then(() => false)]))) {
        child.kill()
      }
      await exit
    }
  }
}

const snapshot = () => page.evaluate('window.waterAssistant.getSnapshot()')
const phase = (name) => until(async () => (await snapshot()).reminder.phase === name, name)
try {
  if (process.platform === 'darwin') {
    execFileSync('ditto', [resolve(source), app])
  } else {
    cpSync(dirname(resolve(source)), app, { recursive: true, verbatimSymlinks: true })
  }
  await launch()
  assert.equal((await snapshot()).reminder.phase, 'hidden')
  const assets = await main.evaluate(`(()=>{
    const fs=process.mainModule.require('node:fs'),path=process.mainModule.require('node:path');
    const folder=path.join(${electron}.app.getAppPath(),'out','renderer','assets');
    return fs.readdirSync(folder).filter(name=>/^my-avatar-.*\\.png$/.test(name)).map(name=>path.join(folder,name));
  })()`)
  assert.equal(assets.length, 1)
  const urls = assets.map((path) => pathToFileURL(path).href)
  assert.equal(
    await page.evaluate(`Promise.all(${JSON.stringify(urls)}.map(async src=>{
    const image=new Image();image.src=src;await image.decode();
    const cell=image.naturalWidth/8;
    if(!Number.isInteger(cell)||cell<128||cell>512||image.naturalHeight!==cell*6)throw Error('Incorrect sprite-sheet grid');
    const canvas=document.createElement('canvas');canvas.width=canvas.height=cell;
    const context=canvas.getContext('2d');let count=0;
    for(const [row,frames] of [4,8,8,6,8,6].entries()){
      for(let column=0;column<frames;column++){
        context.clearRect(0,0,cell,cell);
        context.drawImage(image,column*cell,row*cell,cell,cell,0,0,cell,cell);
        const pixels=context.getImageData(0,0,cell,cell).data;
        if(!pixels.some((value,index)=>index%4===3&&value>0))throw Error('Empty sprite frame');
        count++;
      }
    }
    return count;
  })).then(counts=>counts.reduce((sum,count)=>sum+count,0))`),
    40
  )
  const flags = await main.evaluate(`(()=>{
    const w=${electron}.BrowserWindow.getAllWindows()[0];
    return {top:w.isAlwaysOnTop(),movable:w.isMovable()};
  })()`)
  assert.equal(flags.top, true)
  assert.equal(flags.movable, false)
  await page.evaluate('window.waterAssistant.setSettingsOpen(true)')
  await until(() => page.evaluate('!!document.querySelector(".settings-panel")'), 'Settings')
  const draftInterval = await page.evaluate(`(()=>{
    const input=document.querySelector('.settings-panel input[type="number"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'37');
    input.dispatchEvent(new Event('input',{bubbles:true}));
    return input.value;
  })()`)
  await page.evaluate('window.waterAssistant.minimizeSettings()')
  await until(
    () => main.evaluate(`${electron}.BrowserWindow.getAllWindows()[0].isMinimized()`),
    'native Settings minimization'
  )
  await snapshot()
  assert.equal(
    await main.evaluate(`${electron}.BrowserWindow.getAllWindows()[0].isMinimized()`),
    true,
    'Snapshot broadcasts must not restore minimized Settings'
  )
  await main.evaluate(`${electron}.BrowserWindow.getAllWindows()[0].restore(); true`)
  await until(
    async () =>
      !(await main.evaluate(`${electron}.BrowserWindow.getAllWindows()[0].isMinimized()`)),
    'native Settings restore'
  )
  assert.equal(
    await page.evaluate(`document.querySelector('.settings-panel input[type="number"]').value`),
    draftInterval,
    'Restoring Settings must preserve unsaved edits'
  )
  await page.evaluate('window.waterAssistant.minimizeSettings()')
  await page.evaluate('window.waterAssistant.setSettingsOpen(true)')
  await until(
    async () =>
      !(await main.evaluate(`${electron}.BrowserWindow.getAllWindows()[0].isMinimized()`)),
    'tray Settings restore'
  )
  const uploaded = []
  for (const name of ['First avatar', 'Second avatar']) {
    const sourcePath = join(temporary, `${name}.png`)
    await main.evaluate(`(()=>{
      const fs=process.mainModule.require('node:fs');
      fs.copyFileSync(${JSON.stringify(assets[0])},${JSON.stringify(sourcePath)});
      globalThis.smokeOpenDialog=${electron}.dialog.showOpenDialog;
      ${electron}.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(sourcePath)}]});
      return true;
    })()`)
    try {
      await page.evaluate(`(()=>{
        [...document.querySelectorAll('button')].find(button=>button.textContent==='Upload sprite sheet PNG').click();
        return true;
      })()`)
      await until(
        async () =>
          (await page.evaluate('window.waterAssistant.listAvatars()')).length ===
          uploaded.length + 1,
        'saved avatar upload'
      )
      await until(
        () =>
          page.evaluate(
            `document.querySelector('.settings-panel select').options.length===${uploaded.length + 2} && !document.querySelector('.settings-panel fieldset').disabled`
          ),
        'avatar dropdown update'
      )
      uploaded.push(
        (await page.evaluate('window.waterAssistant.listAvatars()')).find(
          (avatar) => avatar.name === name
        )
      )
    } finally {
      await main.evaluate(
        `${electron}.dialog.showOpenDialog=globalThis.smokeOpenDialog; delete globalThis.smokeOpenDialog; true`
      )
    }
  }
  await page.evaluate(`(()=>{
    const select=document.querySelector('.settings-panel select');
    select.value=${JSON.stringify(uploaded[0].id)};
    select.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
  })()`)
  await page.evaluate(`document.querySelector('.settings-panel').requestSubmit(); true`)
  await until(
    async () => (await snapshot()).preferences.customAvatar?.id === uploaded[0].id,
    'saved avatar selection'
  )
  await until(() => page.evaluate('!document.querySelector(".settings-panel")'), 'Settings save')
  await page.evaluate('window.waterAssistant.setSettingsOpen(true)')
  await until(
    () =>
      page.evaluate(
        `!![...document.querySelectorAll('button')].find(button=>button.textContent==='Delete selected avatar') && !document.querySelector('.settings-panel fieldset').disabled`
      ),
    'avatar deletion controls'
  )
  await page.evaluate(
    `[...document.querySelectorAll('button')].find(button=>button.textContent==='Delete selected avatar').click(); true`
  )
  assert.equal((await page.evaluate('window.waterAssistant.listAvatars()')).length, 2)
  await page.evaluate(
    `[...document.querySelectorAll('button')].find(button=>button.textContent==='Delete avatar permanently').click(); true`
  )
  await until(
    async () => (await page.evaluate('window.waterAssistant.listAvatars()')).length === 1,
    'avatar deletion'
  )
  assert.equal((await snapshot()).preferences.selectedAvatar, 'my-pet')
  assert.equal((await snapshot()).preferences.customAvatar, null)
  assert.equal(
    await main.evaluate(
      `process.mainModule.require('node:fs').existsSync(${JSON.stringify(join(temporary, 'First avatar.png'))})`
    ),
    true
  )
  assert.equal((await page.evaluate('window.waterAssistant.getLoginSettings()')).available, false)
  assert(
    await page.evaluate('window.waterAssistant.setLoginSettings(true).then(()=>false,()=>true)')
  )
  for (const side of ['left', 'right']) {
    await page.evaluate(`(async()=>{
      const s=await window.waterAssistant.getSnapshot();
      await window.waterAssistant.savePreferences({...s.preferences,screenPosition:{side:'${side}',x:null,y:null}});
    })()`)
    const placement = await main.evaluate(`(()=>{
      const e=${electron};return {bounds:e.BrowserWindow.getAllWindows()[0].getBounds(),area:e.screen.getPrimaryDisplay().workArea};
    })()`)
    const { bounds, area } = placement
    assert.equal(bounds.x, side === 'left' ? area.x : area.x + area.width - bounds.width)
    assert.equal(bounds.y + bounds.height, area.y + area.height)
    assert(bounds.width <= area.width && bounds.height <= area.height)
  }
  await page.evaluate('window.waterAssistant.setSettingsOpen(false)')
  await page.evaluate('window.waterAssistant.remindNow()')
  await phase('awaiting')
  await until(
    () => page.evaluate('!!document.querySelector(".sprite-avatar .is-current")?.naturalWidth'),
    'avatar'
  )
  assert.equal(await page.evaluate('!!document.querySelector("[role=alert]")'), false)
  assert.equal(
    await main.evaluate(`(async()=>{
      const image=await ${electron}.BrowserWindow.getAllWindows()[0].webContents.capturePage({x:0,y:0,width:1,height:1});
      return image.toBitmap()[3];
    })()`),
    0,
    'Empty renderer pixels must remain transparent'
  )
  await page.evaluate(`(async()=>{
    const s=await window.waterAssistant.getSnapshot();await window.waterAssistant.snooze(s.reminder.reminderId);
  })()`)
  await phase('leaving')
  assert.equal(await page.evaluate('!!document.querySelector(".speech-bubble")'), false)
  await phase('hidden')
  const saved = await snapshot()
  assert.equal(saved.reminder.snoozeCount, 1)
  assert(!page.requests.some((url) => /^https?:/.test(url)))
  await quit()
  await launch()
  assert.deepEqual((await snapshot()).preferences, saved.preferences)
  assert.deepEqual((await snapshot()).reminder, saved.reminder)
  assert.deepEqual(await page.evaluate('window.waterAssistant.listAvatars()'), [uploaded[1]])
  console.log(
    `PASS ${process.platform}/${targetArch}: standalone launch, 40 sprite frames, native minimize/restore, multiple avatars, confirmed deletion and fallback, both corners, snooze and restart persistence; no HTTP.`
  )
  console.log(
    'System login registration was not changed; verify opt-in login manually in an installed app.'
  )
} finally {
  try {
    await quit()
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}
