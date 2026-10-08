// Preload bridge: exposes a minimal, safe API to the POINT renderer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pointNative', {
  platform: 'windows',
  getLocation: () => ipcRenderer.invoke('point:get-location'),
  getVersions: () => ipcRenderer.invoke('point:get-versions'),
  // Windows BLE scan delegates to Web Bluetooth inside Electron (unthrottled,
  // no HTTPS needed, device chooser auto-handled in main). Native Node BLE
  // (noble) can be plugged here later without touching renderer code.
  startBleScan: (_handler) => {
    // Signal renderer to use Web Bluetooth path with EXE privileges.
    window.dispatchEvent(new CustomEvent('point:exe-ble-start'));
  },
  stopBleScan: () => {
    window.dispatchEvent(new CustomEvent('point:exe-ble-stop'));
  },
});
