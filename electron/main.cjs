// ProxiCore POINT — Windows EXE shell (Electron)
// Loads the built Vite app from dist/index.html with full Node + BLE bridge.
// NOTE: install dev deps in CI / locally: npm i -D electron electron-builder
// Then: npx electron .  (dev)  |  npx electron-builder --win (package)

const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#0b1219',
    title: 'ProxiCore POINT — Person Of Interest Tracking Tool',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Allow Web Bluetooth device chooser to work headlessly inside EXE:
  // auto-accept all nearby LE devices so passive scanning never blocks on a picker.
  try {
    session.defaultSession.setBluetoothPairingHandler((details, callback) => {
      callback({ confirmed: true });
    });
  } catch { /* older Electron — ignore */ }

  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    // Accept the first device; renderer uses requestLEScan (passive) so this is a fallback path.
    if (devices && devices.length > 0) callback(devices[0].deviceId);
    else callback('');
  });

  const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexHtml);
  win.on('closed', () => { win = null; });
}

// ---- Native bridges exposed to renderer via preload ----
ipcMain.handle('point:get-location', async () => {
  // Windows location: Electron has no built-in GPS; renderer falls back to
  // browser geolocation (Windows Location Service) which works when enabled.
  // We return nulls so the renderer uses its own chain.
  return { lat: null, lon: null, accuracy: null, altitude: null, speed: null, heading: null };
});

ipcMain.handle('point:get-versions', () => ({
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
}));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
