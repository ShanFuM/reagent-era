const path = require('node:path');
const { app, BrowserWindow, dialog, session } = require('electron');
const { ORIGIN, STORAGE_URL, createDesktopHandler } = require('./desktop-protocol.cjs');

const savedKeys = ['reagent-era.progress.v1', 'reagent-era.line.v1', 'reagent-era.muted.v1'];
const migrationKey = 'reagent-era.desktop-migration.v1';

async function migrateSavedGame(win) {
  await win.loadURL(STORAGE_URL);
  if (await win.webContents.executeJavaScript(`localStorage.getItem(${JSON.stringify(migrationKey)})`)) return;
  await win.loadFile(path.join(__dirname, 'index.html'));
  const saved = await win.webContents.executeJavaScript(`Object.fromEntries(${JSON.stringify(savedKeys)}.map(key => [key, localStorage.getItem(key)]))`);
  await win.loadURL(STORAGE_URL);
  await win.webContents.executeJavaScript(`(() => {
    for (const [key, value] of Object.entries(${JSON.stringify(saved)})) {
      if (value !== null && localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
    localStorage.setItem(${JSON.stringify(migrationKey)}, '1');
  })()`);
}

app.setName('试剂纪元');
app.setPath('userData', process.env.REAGENT_ERA_PROFILE ?? path.join(app.getPath('appData'), 'ReagentEra', 'Profile'));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win;
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(async () => {
    const gameSession = session.defaultSession;
    gameSession.protocol.handle('https', createDesktopHandler(path.join(__dirname, 'web'),
      (request) => gameSession.fetch(request, { bypassCustomProtocolHandlers: true, redirect: 'error' })));
    win = new BrowserWindow({
      width: 1360,
      height: 800,
      minWidth: 768,
      minHeight: 480,
      title: '试剂纪元',
      icon: path.join(__dirname, 'game.ico'),
      backgroundColor: '#09101a',
      autoHideMenuBar: true,
      show: false,
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.on('closed', () => { win = null; });
    try { await migrateSavedGame(win); }
    catch (error) { console.warn('Save migration:', error.message); }
    await win.loadURL(`${ORIGIN}/`);
    win.show();
  }).catch((error) => {
    dialog.showErrorBox('试剂纪元', '游戏界面加载失败。\n' + error.message);
    app.exit(1);
  });
  app.on('window-all-closed', () => app.quit());
}
