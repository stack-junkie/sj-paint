const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('paintDesktop', Object.freeze({
  listFonts: () => ipcRenderer.invoke('paint:list-fonts'),
  primaryDisplayMetrics: () => ipcRenderer.invoke('paint:primary-display-metrics'),
  localAiStatus: () => ipcRenderer.invoke('paint:local-ai-status'),
  localAiProbe: request => ipcRenderer.invoke('paint:local-ai-probe', request),
  localAiRun: request => ipcRenderer.invoke('paint:local-ai-run', request),
  localAiUpscale: request => ipcRenderer.invoke('paint:local-ai-upscale', request),
  localAiCancel: request => ipcRenderer.invoke('paint:local-ai-cancel', request),
  localAiSetupPlan: request => ipcRenderer.invoke('paint:local-ai-setup-plan', request),
  localAiSetup: request => ipcRenderer.invoke('paint:local-ai-setup', request),
  localAiSetupCancel: request => ipcRenderer.invoke('paint:local-ai-setup-cancel', request),
  localAiPrepareSelection: request => ipcRenderer.invoke('paint:local-ai-prepare-selection', request),
  localAiSelectObject: request => ipcRenderer.invoke('paint:local-ai-select-object', request),
  localAiReleaseSelection: request => ipcRenderer.invoke('paint:local-ai-release-selection', request),
  localAiGenerate: request => ipcRenderer.invoke('paint:local-ai-generate', request),
  localAiReleaseGeneration: request => ipcRenderer.invoke('paint:local-ai-release-generation', request),
  localAiRelease: () => ipcRenderer.invoke('paint:local-ai-release'),
  onLocalAiProgress: callback => {
    if (typeof callback !== 'function') throw new TypeError('A progress callback is required.');
    const listener = (_event, value) => callback(value);
    ipcRenderer.on('paint:local-ai-progress', listener);
    return () => ipcRenderer.removeListener('paint:local-ai-progress', listener);
  },
  openImage: (request) => ipcRenderer.invoke('paint:open-image', request),
  listRecent: () => ipcRenderer.invoke('paint:list-recent'),
  openRecent: id => ipcRenderer.invoke('paint:open-recent', id),
  listRecovery: () => ipcRenderer.invoke('paint:list-recovery'),
  readRecovery: id => ipcRenderer.invoke('paint:read-recovery', id),
  writeRecovery: request => ipcRenderer.invoke('paint:write-recovery', request),
  discardRecovery: id => ipcRenderer.invoke('paint:discard-recovery', id),
  saveImage: (request) => ipcRenderer.invoke('paint:save-image', request),
  exportPalette: (request) => ipcRenderer.invoke('paint:export-palette', request),
  exportSvg: (request) => ipcRenderer.invoke('paint:export-svg', request),
  exportFile: (request) => ipcRenderer.invoke('paint:export-file', request),
  openProject: () => ipcRenderer.invoke('paint:open-project'),
  saveProject: (request) => ipcRenderer.invoke('paint:save-project', request),
  savePaint: (request) => ipcRenderer.invoke('paint:save-paint', request),
  setTitle: (title) => ipcRenderer.invoke('paint:set-title', title),
  print: () => ipcRenderer.invoke('paint:print'),
  confirmSaveChanges: () => ipcRenderer.invoke('paint:confirm-save-changes'),
  onCloseRequested: (callback) => {
    if (typeof callback !== 'function') throw new TypeError('A close request callback is required.');
    const listener = (_event, requestId) => {
      if (typeof requestId === 'string') callback(requestId);
    };
    ipcRenderer.on('paint:close-requested', listener);
    return () => ipcRenderer.removeListener('paint:close-requested', listener);
  },
  checkForUpdate: () => ipcRenderer.invoke('paint:check-for-update'),
  updateManagedByStore: () => ipcRenderer.invoke('paint:update-managed-by-store'),
  downloadUpdate: () => ipcRenderer.invoke('paint:download-update'),
  installUpdate: () => ipcRenderer.invoke('paint:install-update'),
  updateInstallFailed: () => ipcRenderer.invoke('paint:update-install-failed'),
  cancelUpdate: () => ipcRenderer.invoke('paint:cancel-update'),
  onUpdateProgress: callback => {
    if (typeof callback !== 'function') throw new TypeError('A progress callback is required.');
    const listener = (_event, percent) => callback(percent);
    ipcRenderer.on('paint:update-progress', listener);
    return () => ipcRenderer.removeListener('paint:update-progress', listener);
  },
  finishClose: (request) => ipcRenderer.invoke('paint:finish-close', request),
}));
