// 讓主控台可以知道使用者開啟的專案檔放在哪個資料夾 (Electron 40 不再提供 file.path)
const { contextBridge, webUtils, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cueMasterNative', {
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch (e) {
      return '';
    }
  },
  // 用系統開檔視窗開專案檔 (回傳路徑與內容)
  openProjectFile: () => ipcRenderer.invoke('open-project-file')
});
