const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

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
    win.once('ready-to-show', () => win?.show());
    win.on('closed', () => { win = null; });
    await win.loadFile(path.join(__dirname, 'index.html'));
  }).catch((error) => {
    dialog.showErrorBox('试剂纪元', '游戏界面加载失败。\n' + error.message);
    app.exit(1);
  });
  app.on('window-all-closed', () => app.quit());
}
