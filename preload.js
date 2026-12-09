// The only bridge between the screens and the app's core. Screens never touch files or the network directly.
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, arg) => ipcRenderer.invoke(ch, arg);

contextBridge.exposeInMainWorld('api', {
  getState: () => call('state:get'),
  onState: (fn) => ipcRenderer.on('state', (_e, st) => fn(st)),
  addPackage: (input, name) => call('pkg:add', { input, name }),
  refresh: (id) => call('pkg:refresh', id),
  refreshAll: () => call('pkg:refreshAll'),
  remove: (id) => call('pkg:remove', id),
  rename: (id, name) => call('pkg:rename', { id, name }),
  saveSettings: (s) => call('settings:save', s),
  testKey: (provider, number) => call('key:test', { provider, number }),
  importCustom: (text) => call('custom:import', text),
  clearCustom: () => call('custom:clear'),
  getCustom: () => call('custom:get'),
  importTheme: (text) => call('themes:import', text),
  deleteTheme: (id) => call('themes:delete', id),
  openThemesFolder: () => call('themes:openFolder'),
  copy: (text) => call('clipboard:write', text),
  openExternal: (url) => call('open:external', url),
  openMini: () => call('mini:open'),
  showMain: () => call('main:show'),
  emailSave: (cfg) => call('email:save', cfg),
  emailCheck: () => call('email:check'),
  emailOptions: (o) => call('email:options', o),
  emailDisconnect: () => call('email:disconnect'),
  emailPaste: (text) => call('email:paste', text),
  trackLive: (id) => call('pkg:trackLive', id),
  setTitleBar: (color, symbolColor) => call('titlebar:set', { color, symbolColor })
});
