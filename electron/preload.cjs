// Preload: the only bridge between the web app and the shell. Exposes a small, fixed API.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('hibiq', {
  shell: true,
  onNowPlaying(cb) {
    const h = (_e, line) => cb(line)
    ipcRenderer.on('np', h)
    ipcRenderer.send('np:subscribe')
    return () => {
      ipcRenderer.removeListener('np', h)
      ipcRenderer.send('np:unsubscribe')
    }
  },
  command: (c) => ipcRenderer.invoke('np:cmd', c),
  toggleMini: (on) => ipcRenderer.send('win:mini', on),
  expand: () => ipcRenderer.send('win:expand'),
  pinMini: (on) => ipcRenderer.send('win:mini-pin', !!on),
  ytmSearch: (q, params) => ipcRenderer.invoke('ytm:search', String(q).slice(0, 200), params === undefined ? undefined : String(params).slice(0, 80)),
  ytLink: (o) => ipcRenderer.invoke('yt:link', o),
  ytRefresh: (o) => ipcRenderer.invoke('yt:refresh', o),
  publishStyles: (list, current) => ipcRenderer.send('shell:styles', { list, current }),
  log: (m) => ipcRenderer.send('log', String(m).slice(0, 2000)),
  displayInfo: () => ipcRenderer.invoke('display:info'),
  onDisplay(cb) {
    const h = (_e, info) => cb(info)
    ipcRenderer.on('display', h)
    return () => ipcRenderer.removeListener('display', h)
  },
  shellPrefs: () => ipcRenderer.invoke('shell:prefs'),
  setShellPrefs: (patch) => ipcRenderer.invoke('shell:setPrefs', patch),
  onShellPrefs(cb) {
    const h = (_e, p) => cb(p)
    ipcRenderer.on('shell:prefs', h)
    return () => ipcRenderer.removeListener('shell:prefs', h)
  },
  saveFile: (o) => ipcRenderer.invoke('file:save', o),
  openFile: (o) => ipcRenderer.invoke('file:open', o),
  onShell(cb) {
    const h = (_e, m) => cb(m)
    ipcRenderer.on('shell', h)
    return () => ipcRenderer.removeListener('shell', h)
  },
})
