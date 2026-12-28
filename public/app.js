// OpenStage Cue - Client Controller, Audio Engine & Show Editor
let ws = null;
let audioCtx = null;
let projectData = null;
let flatCueList = [];
let standbyIndex = 0;
let lastEscTime = 0;
let runningAudios = new Map(); // cueId -> audio
let allActiveAudios = new Set(); // 追蹤所有實際建立並播放中的 HTMLAudioElement 實例
let activeTimers = new Set(); // set of active setTimeout IDs
let activeIntervals = new Set(); // set of active setInterval IDs
let currentMode = 'show'; // 'show' | 'edit'
let mediaFilesList = [];
let auditionAudio = null;
// 第十二輪：進度條、跳著播
const pendingCues = new Set();   // 還在 Pre-wait 等著出來的 cue
const cueRuns = new Map();       // 正在播的 cue id -> { t0, len, loop }
let currentVisualCueId = null;   // 舞台上目前的畫面是哪一個 cue
let barPressed = false;          // 按在進度條上時不要拖動整列

// DOM Elements - Navigation & Transport
const btnModeShow = document.getElementById('btn-mode-show');
const btnModeEdit = document.getElementById('btn-mode-edit');
const transportControls = document.getElementById('transport-controls');
const btnGo = document.getElementById('btn-go');
const btnPanic = document.getElementById('btn-panic');
const btnStop = document.getElementById('btn-stop');
const btnOpenStage = document.getElementById('btn-open-stage');
const stageDot = document.getElementById('stage-status-dot');
const stageText = document.getElementById('stage-status-text');
const clockDisplay = document.getElementById('clock-display');
const projectTitle = document.getElementById('project-title');
const cueListContainer = document.getElementById('cue-list-container');
const toastEl = document.getElementById('toast');
const fileInputProject = document.getElementById('file-input-project');

// Project Launcher DOM Elements
const btnSwitchProject = document.getElementById('btn-switch-project');
const projectLauncherModal = document.getElementById('project-launcher-modal');
const btnCloseLauncherModal = document.getElementById('btn-close-launcher-modal');
const btnLauncherNew = document.getElementById('btn-launcher-new');
const btnLauncherOpen = document.getElementById('btn-launcher-open');

// New Project Modal DOM Elements
const newProjectModal = document.getElementById('new-project-modal');
const btnCloseNewProjectModal = document.getElementById('btn-close-new-project-modal');
const btnCancelNewProject = document.getElementById('btn-cancel-new-project');
const btnConfirmNewProject = document.getElementById('btn-confirm-new-project');
const newProjectTitleInput = document.getElementById('new-project-title-input');
const newProjectFolderInput = document.getElementById('new-project-folder-input');
const btnBrowseNewProjectFolder = document.getElementById('btn-browse-new-project-folder');

// Edit Toolbar DOM Elements
const btnProjNew = document.getElementById('btn-proj-new');
const btnProjOpen = document.getElementById('btn-proj-open');
const btnProjSave = document.getElementById('btn-proj-save');
const btnProjExportQLab = document.getElementById('btn-proj-export-qlab');
const btnToolbarMedia = document.getElementById('btn-toolbar-media');

const btnAddGroup = document.getElementById('btn-add-group');
const btnAddAudio = document.getElementById('btn-add-audio');
const btnAddVideo = document.getElementById('btn-add-video');
const btnAddImage = document.getElementById('btn-add-image');
const btnAddFade = document.getElementById('btn-add-fade');
const btnAddStop = document.getElementById('btn-add-stop');

const btnCueMoveUp = document.getElementById('btn-cue-move-up');
const btnCueMoveDown = document.getElementById('btn-cue-move-down');
const btnCueIndent = document.getElementById('btn-cue-indent');
const btnCueOutdent = document.getElementById('btn-cue-outdent');
const btnCueDuplicate = document.getElementById('btn-cue-duplicate');
const btnCueDelete = document.getElementById('btn-cue-delete');
// 工具列的「試聽 / 停止」已移除 (每個素材在屬性面板裡有自己的試聽鍵，再按一次就停止)
const btnCueAudition = null;
const btnCueAuditionStop = null;

// Inspector Views
const inspShowView = document.getElementById('inspector-show-view');
const inspEditView = document.getElementById('inspector-edit-view');

// Inspector Show View DOM Elements
const inspName = document.getElementById('inspector-name');
const inspType = document.getElementById('inspector-type');
const inspPrewait = document.getElementById('inspector-prewait');
const inspDuration = document.getElementById('inspector-duration');
const inspContinue = document.getElementById('inspector-continue');
const inspTarget = document.getElementById('inspector-target');

// Inspector Edit View DOM Elements
const editCueNumber = document.getElementById('edit-cue-number');
const editCueName = document.getElementById('edit-cue-name');
const editCueNote = document.getElementById('edit-cue-note');
const inspNote = document.getElementById('inspector-note');
const goNoteEl = document.getElementById('go-note');
const editCueType = document.getElementById('edit-cue-type');
const editCuePrewait = document.getElementById('edit-cue-prewait');
const editCueDuration = document.getElementById('edit-cue-duration');
const editCuePostwait = document.getElementById('edit-cue-postwait');
const editCueContinue = document.getElementById('edit-cue-continue');
const editCueGroupMode = document.getElementById('edit-cue-groupmode');
const rowGroupMode = document.getElementById('row-group-mode');
const editCueTarget = document.getElementById('edit-cue-target');
const btnBrowseMedia = document.getElementById('btn-browse-media');
const btnInspAudition = document.getElementById('btn-insp-audition');
const fadeOptionsContainer = document.getElementById('fade-options-container');
const rowCueVolume = document.getElementById('row-cue-volume');
const editCueVolume = document.getElementById('edit-cue-volume');
const editCueVolumeNum = document.getElementById('edit-cue-volume-num');
const editCueVolumeDb = document.getElementById('edit-cue-volume-db');
const inspVolumeRow = document.getElementById('inspector-volume-row');
const inspVolume = document.getElementById('inspector-volume');

// -----------------------------------------------------------------------------
// 底部面板：每一格都可以按 × 關掉，按「↺ 顯示已關閉的面板」叫回來 (記在這台電腦上)
// -----------------------------------------------------------------------------
const inspectorFooter = document.getElementById('inspector-panel');
let closedPanels = new Set();
try { closedPanels = new Set(JSON.parse(localStorage.getItem('cuemaster.closedPanels') || '[]')); } catch (e) {}
let btnRestorePanels = null;

function saveClosedPanels() {
  try { localStorage.setItem('cuemaster.closedPanels', JSON.stringify([...closedPanels])); } catch (e) {}
}

function currentInspectorView() {
  return (inspEditView && inspEditView.style.display !== 'none') ? inspEditView : inspShowView;
}

function refreshPanelRestoreBar() {
  if (!inspectorFooter || !btnRestorePanels) return;
  const view = currentInspectorView();
  const panels = [...view.querySelectorAll('[data-panel-id]')];
  const closedHere = panels.filter(p => closedPanels.has(p.dataset.panelId)).length;
  btnRestorePanels.style.display = closedHere ? '' : 'none';
  btnRestorePanels.textContent = `↺ 顯示已關閉的面板 (${closedHere})`;
  inspectorFooter.classList.toggle('all-panels-closed', panels.length > 0 && closedHere === panels.length);
}

function setPanelClosed(panel, closed) {
  panel.classList.toggle('panel-closed', closed);
  if (closed) closedPanels.add(panel.dataset.panelId);
  else closedPanels.delete(panel.dataset.panelId);
  saveClosedPanels();
  refreshPanelRestoreBar();
}

function initClosablePanels() {
  if (!inspectorFooter) return;
  [['show', inspShowView, '.inspector-section'], ['edit', inspEditView, '.edit-prop-group']].forEach(([prefix, view, sel]) => {
    if (!view) return;
    [...view.children].filter(el => el.matches(sel)).forEach((panel, i) => {
      panel.dataset.panelId = `${prefix}-${i}`;
      panel.classList.add('closable-panel');
      const titleEl = panel.querySelector('.inspector-title');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-close-panel';
      btn.textContent = '×';
      btn.title = `關閉「${titleEl ? titleEl.textContent.trim() : '此面板'}」`;
      btn.addEventListener('click', () => { setPanelClosed(panel, true); btn.blur(); });
      panel.appendChild(btn);
      if (closedPanels.has(panel.dataset.panelId)) panel.classList.add('panel-closed');
    });
  });
  btnRestorePanels = document.createElement('button');
  btnRestorePanels.type = 'button';
  btnRestorePanels.id = 'btn-restore-panels';
  btnRestorePanels.className = 'btn-restore-panels';
  btnRestorePanels.title = '把這個模式下關掉的面板全部叫回來';
  btnRestorePanels.addEventListener('click', () => {
    currentInspectorView().querySelectorAll('[data-panel-id]').forEach(p => {
      p.classList.remove('panel-closed');
      closedPanels.delete(p.dataset.panelId);
    });
    saveClosedPanels();
    refreshPanelRestoreBar();
    btnRestorePanels.blur();
  });
  const bar = document.getElementById('inspector-bar');
  if (bar) bar.appendChild(btnRestorePanels);
  else inspectorFooter.insertBefore(btnRestorePanels, inspectorFooter.firstChild);
  refreshPanelRestoreBar();
}
initClosablePanels();

// -----------------------------------------------------------------------------
// 下方面板總開關：一鍵收起 / 展開整個下半部 (記在這台電腦上)
// -----------------------------------------------------------------------------
const btnToggleInspector = document.getElementById('btn-toggle-inspector');
let inspectorCollapsed = false;
try { inspectorCollapsed = localStorage.getItem('cuemaster.inspectorCollapsed') === '1'; } catch (e) {}
function applyInspectorCollapsed(collapsed, save = true) {
  inspectorCollapsed = !!collapsed;
  if (inspectorFooter) inspectorFooter.classList.toggle('collapsed', inspectorCollapsed);
  if (btnToggleInspector) {
    btnToggleInspector.textContent = inspectorCollapsed ? '▴ 展開下方面板' : '▾ 收起下方面板';
    btnToggleInspector.title = inspectorCollapsed ? '展開下方面板 (目前選取 Cue 的資訊與設定)' : '收起整個下方面板，讓 Cue 清單佔滿畫面';
  }
  if (save) {
    try { localStorage.setItem('cuemaster.inspectorCollapsed', inspectorCollapsed ? '1' : '0'); } catch (e) {}
  }
}
applyInspectorCollapsed(inspectorCollapsed, false);
if (btnToggleInspector) btnToggleInspector.addEventListener('click', () => {
  applyInspectorCollapsed(!inspectorCollapsed);
  btnToggleInspector.blur(); // 避免之後按空白鍵/Enter 又按到這顆
});

// -----------------------------------------------------------------------------
// 工具列下拉選單 (檔案 / 新增 Cue / Cue 結構)
// -----------------------------------------------------------------------------
function closeAllDropdowns(except = null) {
  document.querySelectorAll('.dropdown.open').forEach(d => {
    if (d !== except) {
      d.classList.remove('open');
      const t = d.querySelector('.dropdown-toggle');
      if (t) t.setAttribute('aria-expanded', 'false');
    }
  });
}
function initDropdowns() {
  document.querySelectorAll('.dropdown').forEach(dd => {
    const toggle = dd.querySelector('.dropdown-toggle');
    const menu = dd.querySelector('.dropdown-menu');
    if (!toggle || !menu) return;
    toggle.setAttribute('aria-haspopup', 'true');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !dd.classList.contains('open');
      closeAllDropdowns(dd);
      dd.classList.toggle('open', willOpen);
      toggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      toggle.blur();
    });
    // 選了項目就收起來 (項目自己的動作照常執行)
    menu.addEventListener('click', (e) => {
      if (e.target.closest('.dropdown-item')) {
        closeAllDropdowns();
        const item = e.target.closest('.dropdown-item');
        setTimeout(() => item.blur(), 0);
      }
    });
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('.dropdown')) closeAllDropdowns();
  });
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && document.querySelector('.dropdown.open')) closeAllDropdowns();
  }, true);
}
initDropdowns();
const editFadeMode = document.getElementById('edit-fade-mode');
const rowFadeStopTarget = document.getElementById('row-fade-stop-target');
const editFadeStopTarget = document.getElementById('edit-fade-stop-target');

// Audition Preview Box DOM Elements
const auditionPreviewBox = document.getElementById('audition-preview-box');
const previewVideo = document.getElementById('preview-video');
const previewImage = document.getElementById('preview-image');
const previewTitle = document.getElementById('preview-title');
const btnClosePreview = document.getElementById('btn-close-preview');

// Media Browser Modal DOM Elements
const mediaModal = document.getElementById('media-modal');
const btnCloseMediaModal = document.getElementById('btn-close-media-modal');
const btnCancelMediaModal = document.getElementById('btn-cancel-media-modal');
const mediaSearchInput = document.getElementById('media-search-input');
const mediaFileList = document.getElementById('media-file-list');
const mediaModalCount = document.getElementById('media-modal-count');

// Media Folder Banner DOM Elements
const mediaFolderPath = document.getElementById('media-folder-path');
const btnChangeMediaFolder = document.getElementById('btn-change-media-folder');
const btnApplyMediaFolder = document.getElementById('btn-apply-media-folder');
const btnRefreshMediaFolder = document.getElementById('btn-refresh-media-folder');

// Helper: Normalize & Encode Media URL
function getMediaUrl(fileTarget) {
  if (!fileTarget || fileTarget === '$null') return '';
  const clean = fileTarget.replace(/\\/g, '/').replace(/^\/+/, '');
  return '/media/' + clean.split('/').map(encodeURIComponent).join('/');
}

// Clock Update
setInterval(() => {
  const d = new Date();
  clockDisplay.textContent = d.toTimeString().split(' ')[0];
}, 1000);

// Toast Notification
function showToast(message, duration = 3000) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add('show');
  setTimeout(() => {
    toastEl.classList.remove('show');
  }, duration);
}

// AudioContext Unlock
function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

// Mode Switch Handler
function setMode(mode) {
  currentMode = mode;
  if (mode === 'show') {
    document.body.classList.remove('mode-edit-active');
    document.body.classList.add('mode-show-active');
    btnModeShow.classList.add('active');
    btnModeEdit.classList.remove('active');
    inspShowView.style.display = 'flex';
    inspEditView.style.display = 'none';
  } else {
    document.body.classList.remove('mode-show-active');
    document.body.classList.add('mode-edit-active');
    btnModeEdit.classList.add('active');
    btnModeShow.classList.remove('active');
    inspShowView.style.display = 'none';
    inspEditView.style.display = 'flex';
  }
  document.querySelectorAll('.cue-row').forEach(r => {
    r.title = mode === 'show' ? '雙擊立刻播放 (緊急處置)' : '雙擊可修改名稱，可直接拖拉排順序，Shift+點選可多選';
    r.draggable = mode === 'edit';
  });
  if (mode === 'show' && typeof clearMultiSelect === 'function') clearMultiSelect();
  updateInspector();
  refreshPanelRestoreBar();
}

btnModeShow.addEventListener('click', () => setMode('show'));
btnModeEdit.addEventListener('click', () => setMode('edit'));

// Project Title Rename
projectTitle.addEventListener('click', () => {
  if (currentMode !== 'edit') return;
  const newTitle = prompt('請輸入專案名稱:', projectData ? projectData.title : '');
  if (newTitle && newTitle.trim()) {
    projectData.title = newTitle.trim();
    projectTitle.textContent = projectData.title;
    showToast(`專案更名為: ${projectData.title}`);
  }
});

// Stage Window Opener (支援副螢幕智慧偵測與全螢幕啟動，單螢幕自動 PiP)
btnOpenStage.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/stage/open', { method: 'POST' });
    const data = await res.json();
    if (data && data.success) {
      if (data.isExternal) {
        showToast('🖥️ 舞台已在投影機（副螢幕）全螢幕開啟，整片都是畫面');
      } else {
        showToast('🖥️ 只有一個螢幕：舞台小視窗開在右下角。點一下舞台視窗再按 F11（或雙擊畫面）就全螢幕，Esc 回小視窗', 9000);
      }
      return;
    }
  } catch (e) {}
  // 瀏覽器模式直接彈出視窗：把它拖到投影機上，雙擊畫面或按 F11 全螢幕
  window.open('/stage', 'StageWindow', 'width=1280,height=720');
  showToast('🖥️ 舞台視窗已開：拖到投影機上，雙擊畫面或按 F11 就整片全螢幕', 9000);
});

// Subtitle Deck Opener
const btnOpenSubtitles = document.getElementById('btn-open-subtitles');
if (btnOpenSubtitles) {
  btnOpenSubtitles.addEventListener('click', () => {
    window.open('/subtitle-deck', 'SubtitleWindow', 'width=1100,height=750');
  });
}

// 字幕開關：每個專案各自記住 (專案檔欄位 subtitlesEnabled，按 💾 儲存後保留)
// 關閉時：右側字幕播控台收起、PageDown/PageUp/\ 不推字幕、舞台不顯示任何字幕
const btnSubtitleSwitch = document.getElementById('btn-subtitle-switch');
let subtitlesEnabled = true;

function sendSubtitleSwitchState() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'SUBTITLE_ENABLE', enabled: subtitlesEnabled }));
  }
}

function applySubtitleSwitch(enabled, saveToProject = false) {
  subtitlesEnabled = enabled !== false;
  if (projectData && saveToProject) projectData.subtitlesEnabled = subtitlesEnabled;
  document.body.classList.toggle('subtitles-off', !subtitlesEnabled);
  if (btnSubtitleSwitch) {
    btnSubtitleSwitch.textContent = subtitlesEnabled ? '💬 字幕：開' : '🚫 字幕：關';
    btnSubtitleSwitch.style.background = subtitlesEnabled ? '#16a34a' : '#475569';
    btnSubtitleSwitch.title = subtitlesEnabled ? '目前有字幕，按一下關閉字幕' : '目前沒有字幕，按一下開啟字幕';
  }
  if (btnOpenSubtitles) btnOpenSubtitles.style.display = subtitlesEnabled ? '' : 'none';
  sendSubtitleSwitchState();
}

if (btnSubtitleSwitch) {
  btnSubtitleSwitch.addEventListener('click', () => {
    applySubtitleSwitch(!subtitlesEnabled, true);
    showToast(subtitlesEnabled ? '💬 字幕已開啟（記得按 💾 儲存）' : '🚫 字幕已關閉，舞台不會出現字幕（記得按 💾 儲存）');
  });
}

// Connect WebSocket
function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.onopen = () => {
    console.log('[Control] WebSocket connected');
    ws.send(JSON.stringify({ type: 'REGISTER', role: 'control' }));
    sendSubtitleSwitchState();
    // 清掉舊版留下的黑幕 (以前 STOP 會鎖黑幕，重開程式後可能卡住)
    ws.send(JSON.stringify({ type: 'STAGE_BLACKOUT', on: false }));
  };

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.type === 'SYSTEM_STATUS') {
        if (msg.stageConnected) {
          stageDot.className = 'status-dot online';
          stageText.textContent = '舞台螢幕已連線 (Connected)';
        } else {
          stageDot.className = 'status-dot';
          stageText.textContent = '舞台螢幕等待連線';
        }
      }
      // 即時字幕狀態同步
      else if (msg.type === 'SUBTITLE_STATE_SYNC') {
        if (msg.state) {
          if (Array.isArray(msg.state.script) && msg.state.script.length > 0) {
            mainSubScript = msg.state.script;
            renderSubScriptList();
          }
          mainSubIndex = msg.state.currentIndex ?? -1;
          mainSubVisible = !!msg.state.isVisible;
          updateMainSubHUD();
        }
      }
      else if (msg.type === 'STAGE_VIDEO_ENDED') {
        const cid = stagePlayIds.get(msg.playId);
        if (cid) {
          stagePlayIds.delete(msg.playId);
          endCueRun(cid);
          onMediaCueEnded(cid);
        }
      }
      else if (msg.type === 'STAGE_MEDIA_ERROR') {
        let name = msg.src || '';
        try { name = decodeURIComponent(name).replace(/^\/media\//, ''); } catch (e) {}
        showToast(msg.reason === 'autoplay'
          ? '⚠️ 舞台視窗擋住自動播放：請在舞台視窗上點一下滑鼠再按 GO'
          : `⚠️ 舞台播不出來（找不到或格式不支援）：${name}`, 8000);
      }
      else if (msg.type === 'SUBTITLE_SHOW') {
        mainSubIndex = msg.index ?? mainSubIndex;
        mainSubVisible = true;
        updateMainSubHUD();
      }
      else if (msg.type === 'SUBTITLE_CLEAR' || msg.type === 'STAGE_PANIC') {
        mainSubVisible = false;
        updateMainSubHUD();
      }
    } catch (e) {
      console.error(e);
    }
  };

  ws.onclose = () => {
    setTimeout(connectWebSocket, 1500);
  };
}

// -----------------------------------------------------------------------------
// 素材資料夾檢查：開專案時套用專案記錄的素材資料夾，並列出找不到的檔案
// -----------------------------------------------------------------------------
// 開啟的專案檔完整路徑 (Electron 才拿得到)；💾 會存回這個檔
let projectFilePath = '';

async function trySetMediaFolder(folder) {
  try {
    const res = await fetch('/api/media-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder })
    });
    const data = await res.json();
    return data.success ? data.folder : null;
  } catch (e) {
    return null;
  }
}

async function countMissingMedia() {
  try {
    const res = await fetch('/api/media-files');
    const data = await res.json();
    const have = new Set((data.files || []).map(f => f.path.normalize('NFC').toLowerCase()));
    let missing = 0;
    flatCueList.forEach(c => {
      const t = (c.fileTarget || '').trim();
      if (!t || t === '$null') return;
      const norm = t.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC').toLowerCase();
      if (!have.has(norm)) missing++;
    });
    return missing;
  } catch (e) {
    return Infinity;
  }
}

// 素材資料夾的順序：1. 專案檔 (json) 所在的資料夾  2. 專案裡記的資料夾  3. 這台電腦上次用的
async function syncMediaFolderFromProject() {
  if (!projectData) return;
  const jsonDir = projectFilePath ? projectFilePath.replace(/[\\/][^\\/]*$/, '') : '';
  const wanted = (projectData.mediaBasePath || '').trim();
  const candidates = [];
  // json 放在 media 裡 (跟 V cue、S cue 同層) 就直接用；json 在 media 外面一層也找得到
  if (jsonDir) {
    candidates.push(jsonDir);
    candidates.push(jsonDir + (jsonDir.includes('\\') ? '\\' : '/') + 'media');
  }
  if (wanted && wanted !== jsonDir) candidates.push(wanted);
  if (!jsonDir) {
    console.warn('[Media] 拿不到專案檔所在的資料夾，改用上次的素材資料夾');
  }

  let firstOk = null;
  for (const folder of candidates) {
    const applied = await trySetMediaFolder(folder);
    if (!applied) continue;
    if (!firstOk) firstOk = applied;
    if ((await countMissingMedia()) === 0) {
      projectData.mediaBasePath = applied;
      await checkMissingMedia();
      return;
    }
  }
  if (firstOk) {
    // 都不完整：留在第一個找得到的資料夾 (通常是 json 所在的那層)，下面會列出缺的檔
    await trySetMediaFolder(firstOk);
    projectData.mediaBasePath = firstOk;
  } else if (wanted) {
    showToast(`⚠️ 專案記錄的素材資料夾不存在：${wanted}。請按「📁 素材資料夾」選對資料夾。`, 9000);
  }
  await checkMissingMedia();
}

async function checkMissingMedia() {
  if (!projectData) return;
  try {
    const res = await fetch('/api/media-files');
    const data = await res.json();
    const have = new Set((data.files || []).map(f => f.path.normalize('NFC').toLowerCase()));
    const missing = [];
    flatCueList.forEach(c => {
      const t = (c.fileTarget || '').trim();
      if (!t || t === '$null') return;
      const norm = t.replace(/\\/g, '/').replace(/^\/+/, '').normalize('NFC').toLowerCase();
      if (!have.has(norm)) missing.push(t);
    });
    if (missing.length) {
      console.warn('[Media] 找不到的素材：', missing);
      const eg = missing.slice(0, 3).join('、');
      showToast(`⚠️ 素材資料夾「${data.folder}」裡少了 ${missing.length} 個檔案：${eg}${missing.length > 3 ? ' 等' : ''}。檔名要跟 json 裡的一樣；資料夾不對的話，按「📁 素材資料夾」選放 V cue 和 S cue 的那一層。`, 12000);
    } else {
      showToast(`✅ 素材都找到了（${data.folder}）`);
    }
  } catch (e) {
    console.warn('checkMissingMedia failed', e);
  }
}

// -----------------------------------------------------------------------------
// Project Launcher & Empty State Management
// -----------------------------------------------------------------------------

function showProjectLauncher() {
  if (projectLauncherModal) projectLauncherModal.style.display = 'flex';
}

function hideProjectLauncher() {
  if (projectLauncherModal) projectLauncherModal.style.display = 'none';
}

if (btnSwitchProject) {
  btnSwitchProject.addEventListener('click', showProjectLauncher);
}

if (btnCloseLauncherModal) {
  btnCloseLauncherModal.addEventListener('click', hideProjectLauncher);
}

// 建立全新空白專案程序 (開啟專案名稱與素材資料夾設定對話框)
async function createNewProjectFlow() {
  hideProjectLauncher();
  if (newProjectTitleInput) newProjectTitleInput.value = '未命名劇場專案';
  
  // 取得目前預設素材庫路徑
  try {
    const res = await fetch('/api/media-folder');
    const data = await res.json();
    if (data.success && newProjectFolderInput) {
      newProjectFolderInput.value = data.folder || '';
    }
  } catch (e) {}

  if (newProjectModal) newProjectModal.style.display = 'flex';
  if (newProjectTitleInput) {
    newProjectTitleInput.focus();
    newProjectTitleInput.select();
  }
}

function hideNewProjectModal() {
  if (newProjectModal) newProjectModal.style.display = 'none';
}

if (btnCloseNewProjectModal) btnCloseNewProjectModal.addEventListener('click', hideNewProjectModal);
if (btnCancelNewProject) btnCancelNewProject.addEventListener('click', hideNewProjectModal);

// 在新專案對話框中點選「選擇資料夾」
if (btnBrowseNewProjectFolder) {
  btnBrowseNewProjectFolder.addEventListener('click', async () => {
    showToast('📂 正在開啟系統資料夾挑選對話框...');
    try {
      const res = await fetch('/api/browse-folder', { method: 'POST' });
      const data = await res.json();
      if (data.success && !data.canceled && data.folder) {
        if (newProjectFolderInput) newProjectFolderInput.value = data.folder;
        showToast(`📁 已選擇素材資料夾: ${data.folder}`);
      } else if (data.canceled) {
        showToast('已取消選擇資料夾');
      }
    } catch (e) {
      showToast(`選擇資料夾失敗: ${e.message}`);
    }
  });
}

// 確認建立新專案
if (btnConfirmNewProject) {
  btnConfirmNewProject.addEventListener('click', async () => {
    const title = (newProjectTitleInput.value || '').trim() || '未命名劇場專案';
    const mediaFolder = (newProjectFolderInput.value || '').trim();
    hideNewProjectModal();

    showToast('⏳ 正在建立全新專案...');
    try {
      const res = await fetch('/api/project/new', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, mediaFolder })
      });
      const result = await res.json();
      if (result.success) {
        projectData = result.project;
        projectFilePath = '';
        projectTitle.textContent = projectData.title;
        buildCueList(false);
        setMode('edit');
        if (typeof refreshMediaFiles === 'function') {
          await refreshMediaFiles();
        }
        showToast(`📄 已建立全新專案: ${projectData.title}！`);
      }
    } catch (e) {
      showToast(`建立專案失敗: ${e.message}`);
    }
  });
}

// 渲染無專案空白狀態畫面
function renderEmptyProjectState() {
  cueListContainer.innerHTML = `
    <div class="empty-project-state">
      <div class="empty-icon">🎭</div>
      <div class="empty-title">尚未載入專案</div>
      <div class="empty-desc">請建立新專案，或開啟現有專案檔以開始使用。</div>
      <div class="empty-actions">
        <button class="tool-btn btn-highlight" id="btn-empty-new">📄 建立全新空白專案</button>
        <button class="tool-btn" id="btn-empty-open">📂 開啟現有專案檔</button>
      </div>
    </div>
  `;
  const emptyNew = document.getElementById('btn-empty-new');
  const emptyOpen = document.getElementById('btn-empty-open');
  if (emptyNew) emptyNew.addEventListener('click', createNewProjectFlow);
  if (emptyOpen) emptyOpen.addEventListener('click', () => { fileInputProject.value = ''; fileInputProject.click(); });

  projectTitle.textContent = '尚未載入專案';
  updateInspector();
}

// 綁定 Project Launcher 彈窗按鈕
if (btnLauncherNew) btnLauncherNew.addEventListener('click', createNewProjectFlow);
if (btnLauncherOpen) btnLauncherOpen.addEventListener('click', () => {
  hideProjectLauncher();
  fileInputProject.value = '';
  fileInputProject.click();
});

// Fetch Project from Server or Prompt Launcher
async function loadProject() {
  try {
    const res = await fetch('/api/project');
    const data = await res.json();
    if (data && data.hasProject === false) {
      // 開啟程式時不必預載專案，讓使用者選擇
      projectData = null;
      renderEmptyProjectState();
      showProjectLauncher();
    } else if (data && data.rootCue) {
      projectData = data;
      projectTitle.textContent = projectData.title || '未命名專案';
      buildCueList();
    } else {
      projectData = null;
      renderEmptyProjectState();
      showProjectLauncher();
    }
  } catch (e) {
    console.error('Failed to load project:', e);
    projectData = null;
    renderEmptyProjectState();
    showProjectLauncher();
  }
}

// Build Cue List Tree & Flatten
function buildCueList(preserveSelection = true) {
  const prevSelectedCueId = flatCueList[standbyIndex] ? flatCueList[standbyIndex].id : null;
  cueListContainer.innerHTML = '';
  flatCueList = [];

  const root = projectData ? projectData.rootCue : null;
  if (!root) {
    renderEmptyProjectState();
    return;
  }
  applySubtitleSwitch(projectData.subtitlesEnabled !== false);
  syncAudioOutputs();

  // container：這一列要放進哪個框 (群組各自一個外框)
  // offL / offR：外面幾層框往右縮排、框線一共佔掉多少寬度 (px)，用來讓欄位跟表頭對齊
  // markAncestors：外面有幾層「只做標記」的群組 (這種群組不影響播放，裡面的 cue 照一般 cue 一個一個 GO)
  function traverse(cue, depth = 0, parentCue = null, container = cueListContainer, offL = 0, offR = 0, markAncestors = 0) {
    cue._depth = depth;
    cue._execDepth = depth - markAncestors;
    cue._parent = parentCue;
    // 舊專案檔的 AudioCue 一律當成 SoundCue (類型名稱統一)，存檔時會寫成 SoundCue
    if (cue.type === 'AudioCue') cue.type = 'SoundCue';
    if (cue._collapsed === undefined) cue._collapsed = false;

    flatCueList.push(cue);

    const row = document.createElement('div');
    row.className = 'cue-row';
    row.id = `row-${cue.id}`;
    row.title = currentMode === 'show' ? '雙擊立刻播放 (緊急處置)' : '雙擊可修改名稱，可直接拖拉排順序，Shift+點選可多選';
    if (multiSelIds.has(cue.id)) row.classList.add('multi-selected');
    if (isCueOff(cue)) row.classList.add('cue-off');
    cue._rowEl = row;

    const isGroup = cue.type === 'GroupCue';
    const isMark = isMarkGroup(cue);
    let rowContainer = container;
    let groupBox = null;
    if (isGroup) {
      groupBox = document.createElement('div');
      groupBox.className = 'cue-group-box' + (isMark ? ' mark' : '');
      const color = groupBoxColor(cue);
      if (color) { groupBox.style.setProperty('--box-color', color); groupBox.style.setProperty('--box-name-color', color); }
      groupBox.dataset.cueid = cue.id;
      container.appendChild(groupBox);
      rowContainer = groupBox;
      cue._boxEl = groupBox;
    } else {
      cue._boxEl = null;
    }
    // 群組框：標記群組在外層 (縮排少、框大)，一般群組再往內縮一層
    let rowOffL = offL, rowOffR = offR;
    if (isGroup) {
      const g = isMark ? BOX_GEOMETRY.mark : BOX_GEOMETRY.group;
      groupBox.style.marginLeft = g.indent + 'px';
      rowOffL += g.indent + g.border;
      rowOffR += g.border;
    }
    // 外框與縮排佔掉的寬度：先從左右留白扣，不夠再從最左邊的狀態欄扣，其他欄位才會跟表頭對齊
    if (rowOffL > 0 || rowOffR > 0) {
      row.style.paddingLeft = Math.max(0, 12 - rowOffL) + 'px';
      row.style.paddingRight = Math.max(0, 12 - rowOffR) + 'px';
      const extra = Math.max(0, rowOffL - 12);
      if (extra > 0) row.style.gridTemplateColumns = `${Math.max(12, 36 - extra)}px 64px 64px 68px 68px 56px 1fr 200px 150px`;
    }
    cue._offL = rowOffL;
    cue._offR = rowOffR;
    if (isGroup) row.classList.add('group-head');

    // Type Badge
    let tagClass = 'group';
    let typeLabel = 'GROUP';
    if (isMark) { tagClass = 'mark'; typeLabel = '標記'; }
    if (cue.type === 'SoundCue') { tagClass = 'audio'; typeLabel = 'SOUND'; }
    else if (cue.type === 'VideoCue') { tagClass = 'video'; typeLabel = 'VIDEO'; }
    else if (cue.type === 'ImageCue') { tagClass = 'image'; typeLabel = 'IMAGE'; }
    else if (cue.type === 'FadeCue') { tagClass = 'fade'; typeLabel = 'FADE'; }
    else if (cue.type === 'StopCue') { tagClass = 'stop'; typeLabel = 'STOP'; }

    const numStr = cue.number ? `#${cue.number}` : '';
    const preStr = cue.preWait > 0 ? `${parseFloat(cue.preWait).toFixed(1)}s` : '-';
    const durStr = cue.duration > 0 ? `${parseFloat(cue.duration).toFixed(1)}s` : '-';

    let continueSymbol = '-';
    if (cue.continueMode === 1) continueSymbol = '⏩ 自動';
    else if (cue.continueMode === 2) continueSymbol = cue.duration > 0 ? '⏭️ 接續' : '⏭️ 播完接';

    const hasChildren = cue.children && cue.children.length > 0;
    const arrowIcon = hasChildren ? (cue._collapsed ? '▶' : '▼') : '•';
    if (isMark) continueSymbol = '-';

    row.innerHTML = `
      <div class="cue-status-icon" title="${onOffTitle(cue)}"><span id="status-${cue.id}">⏸️</span></div>
      <div class="cue-number">${numStr}</div>
      <div><span class="cue-tag ${tagClass}">${typeLabel}</span></div>
      <div class="cue-time">${preStr}</div>
      <div class="cue-time">${durStr}</div>
      <div class="cue-continue-badge">${continueSymbol}</div>
      <div class="cue-name" style="padding-left: ${depth * 18}px">
        <span class="collapse-toggle" data-cueid="${cue.id}">${arrowIcon}</span>
        <span class="cue-name-text">${escapeHtml(cue.name || '(未命名)')}</span>
        <span class="cue-note-tag">${cue.note ? '📝 ' + escapeHtml(cue.note) : ''}</span>
      </div>
      <div class="cue-target" title="${escapeHtml(cue.fileTarget || '')}">${escapeHtml(cue.fileTarget || '')}</div>
      <div class="cue-progress" title="點一下：從這一點直接播放"><div class="cue-progress-fill"></div><div class="cue-progress-hover"></div></div>
    `;
    initRowExtras(row, cue);

    // Row Click Selection
    row.addEventListener('click', (e) => {
      // Check if clicking collapse arrow
      if (e.target.classList.contains('collapse-toggle') && hasChildren) {
        cue._collapsed = !cue._collapsed;
        buildCueList(true);
        return;
      }
      if (currentMode === 'edit' && e.shiftKey) {
        selectRangeTo(cue);
        return;
      }
      if (currentMode === 'edit' && (e.ctrlKey || e.metaKey)) {
        toggleMultiSelect(cue);
        return;
      }
      clearMultiSelect();
      setStandbyIndex(flatCueList.indexOf(cue));
    });

    // Double-click: Edit name in edit mode; Emergency play immediately in show mode
    row.addEventListener('dblclick', (e) => {
      if (e.target.classList.contains('collapse-toggle')) return;
      if (currentMode === 'edit') {
        const newName = prompt('修改 Cue 名稱:', cue.name || '');
        if (newName !== null) {
          cue.name = newName;
          updateCueRowUI(cue);
          updateInspector();
        }
      } else {
        // 演出模式 (Show 模式): 滑鼠雙擊任一 Cue -> 緊急處置！
        // 1. 將所有正在執行的狀態清除掉 (包括音訊/視訊/計時器/狀態指示)
        stopRunningStateForEmergency();

        // 2. 待命游標移至該 Cue，並立刻無延遲播放指定 Cue
        if (isCueOff(cue)) { showToast('這個 cue 已關閉，先按最前面的 ⏸️ 打開才能播'); return; }
        const rawIdx = flatCueList.indexOf(cue);
        const cueIdx = rawIdx === -1 ? -1 : resolveExecutableIndex(rawIdx);
        if (cueIdx !== -1) {
          const runCue = flatCueList[cueIdx];
          setStandbyIndex(cueIdx);
          liftStageBlackout();
          executeCue(runCue, true);
          const nextIdx = findGoIndex(getNextExecutableIndex(cueIdx));
          if (nextIdx < flatCueList.length) {
            setStandbyIndex(nextIdx);
          }
        }
      }
    });

    rowContainer.appendChild(row);
    initRowDrag(row, cue);

    // Recursively process children if not collapsed
    // (標記群組收合時子項仍在清單裡，只是藏起來，GO 照樣一個一個走到；走到時自動展開)
    if (hasChildren && (!cue._collapsed || isMark)) {
      if (isMark && cue._collapsed) groupBox.classList.add('collapsed');
      cue.children.forEach(child => traverse(child, depth + 1, cue, groupBox, rowOffL, rowOffR, markAncestors + (isMark ? 1 : 0)));
    }
  }

  let topItems = root.children || [];
  if (topItems.length === 1 && topItems[0].name === 'Main Cue List' && topItems[0].children) {
    topItems[0]._isMainWrapper = true;
    topItems = topItems[0].children;
  }

  topItems.forEach(c => traverse(c, 0, root.children[0] && root.children[0]._isMainWrapper ? root.children[0] : root));
  updateChainTotal();
  prefetchCueLengths();

  // Restore selection
  if (preserveSelection && prevSelectedCueId) {
    const foundIdx = flatCueList.findIndex(c => c.id === prevSelectedCueId);
    if (foundIdx !== -1) {
      setStandbyIndex(foundIdx);
      return;
    }
  }

  if (flatCueList.length > 0) {
    setStandbyIndex(Math.min(standbyIndex, flatCueList.length - 1));
  } else {
    standbyIndex = 0;
    updateInspector();
  }
}

// =============================================================================
// 連播總長：讀每支影片/聲音的實際長度 (不用填秒數)，顯示在上方，以及「播完接」各列的長度欄
// =============================================================================
const mediaLengthCache = new Map(); // url -> 秒數
let chainTotalSeq = 0;

function measureMediaLength(url) {
  if (mediaLengthCache.has(url)) return Promise.resolve(mediaLengthCache.get(url));
  return new Promise(resolve => {
    const el = document.createElement('video');
    el.preload = 'metadata';
    el.muted = true;
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { el.removeAttribute('src'); el.load(); } catch (e) {}
      if (v !== null) mediaLengthCache.set(url, v);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), 15000);
    el.addEventListener('loadedmetadata', () => finish(Number.isFinite(el.duration) ? el.duration : null), { once: true });
    el.addEventListener('error', () => finish(null), { once: true });
    el.src = url;
  });
}

async function getCuePlayLength(driver) {
  const full = await measureMediaLength(getMediaUrl(driver.fileTarget));
  if (full === null) return null;
  const edit = CueClip.getClipEdit(driver);
  const start = edit && edit.trimStart > 0 ? edit.trimStart : 0;
  const end = edit && edit.trimEnd > 0 ? Math.min(edit.trimEnd, full) : full;
  return Math.max(0, end - start);
}

function formatLength(sec) {
  const t = Math.round(sec);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

// 找出最長的一串「播完接」：頭一個 cue 播完後，後面一路自動接到最後一個
function findFollowChain() {
  const top = flatCueList.filter(c => execDepthOf(c) === 0 && !isMarkGroup(c));
  let best = null;
  for (let i = 0; i < top.length; i++) {
    if (!isFollowOnEnd(top[i]) || (i > 0 && isFollowOnEnd(top[i - 1]))) continue;
    let j = i;
    while (j < top.length - 1 && isFollowOnEnd(top[j])) j++;
    const chain = top.slice(i, j + 1);
    if (chain.length >= 2 && (!best || chain.length > best.length)) best = chain;
  }
  return best;
}

async function updateChainTotal() {
  const seq = ++chainTotalSeq;
  // 上方不再顯示連播總長的提示 (她說不要)；只在各列的長度欄填上實際長度
  const oldPill = document.getElementById('chain-total-pill');
  if (oldPill) oldPill.remove();
  const chain = findFollowChain();
  if (!chain) return;

  const lengths = await Promise.all(chain.map(c => {
    const d = getFollowDriver(c);
    return d ? getCuePlayLength(d) : Promise.resolve(null);
  }));
  if (seq !== chainTotalSeq) return;

  chain.forEach((c, i) => {
    const len = lengths[i];
    const row = c._rowEl;
    const times = row ? row.querySelectorAll('.cue-time') : [];
    if (times.length >= 2 && !(c.duration > 0)) times[1].textContent = len === null ? '?' : formatLength(len);
  });
}

// Update single cue row UI without full list rebuild
function updateCueRowUI(cue) {
  if (!cue || !cue._rowEl) return;
  const row = cue._rowEl;

  const numEl = row.querySelector('.cue-number');
  if (numEl) numEl.textContent = cue.number ? `#${cue.number}` : '';

  const tagEl = row.querySelector('.cue-tag');
  if (tagEl) {
    let tagClass = 'group';
    let typeLabel = 'GROUP';
    if (cue.type === 'SoundCue') { tagClass = 'audio'; typeLabel = 'SOUND'; }
    else if (cue.type === 'VideoCue') { tagClass = 'video'; typeLabel = 'VIDEO'; }
    else if (cue.type === 'ImageCue') { tagClass = 'image'; typeLabel = 'IMAGE'; }
    else if (cue.type === 'FadeCue') { tagClass = 'fade'; typeLabel = 'FADE'; }
    else if (cue.type === 'StopCue') { tagClass = 'stop'; typeLabel = 'STOP'; }
    tagEl.className = `cue-tag ${tagClass}`;
    tagEl.textContent = typeLabel;
  }

  const times = row.querySelectorAll('.cue-time');
  if (times.length >= 2) {
    times[0].textContent = cue.preWait > 0 ? `${parseFloat(cue.preWait).toFixed(1)}s` : '-';
    times[1].textContent = cue.duration > 0 ? `${parseFloat(cue.duration).toFixed(1)}s` : '-';
  }

  const contEl = row.querySelector('.cue-continue-badge');
  if (contEl) {
    let continueSymbol = '-';
    if (cue.continueMode === 1) continueSymbol = '⏩ 自動';
    else if (cue.continueMode === 2) continueSymbol = cue.duration > 0 ? '⏭️ 接續' : '⏭️ 播完接';
    contEl.textContent = continueSymbol;
  }

  const nameTextEl = row.querySelector('.cue-name-text');
  if (nameTextEl) nameTextEl.textContent = cue.name || '(未命名)';
  const noteEl = row.querySelector('.cue-note-tag');
  if (noteEl) noteEl.textContent = cue.note ? '📝 ' + cue.note : '';
  row.classList.toggle('cue-off', isCueOff(cue));
  const stEl = row.querySelector('.cue-status-icon');
  if (stEl) stEl.title = onOffTitle(cue);

  const targetEl = row.querySelector('.cue-target');
  if (targetEl) {
    targetEl.textContent = cue.fileTarget || '';
    targetEl.title = cue.fileTarget || '';
  }
}

// Standby & Selected Cue
function setStandbyIndex(idx) {
  if (idx < 0 || idx >= flatCueList.length) return;

  if (flatCueList[standbyIndex] && flatCueList[standbyIndex]._rowEl) {
    flatCueList[standbyIndex]._rowEl.classList.remove('standby', 'selected');
  }

  standbyIndex = idx;
  const cue = flatCueList[standbyIndex];
  // 走到收合的標記群組裡面：自動展開讓操作員看得到
  for (let p = cue ? cue._parent : null; p; p = p._parent) {
    if (isMarkGroup(p) && p._collapsed && p._boxEl) {
      p._collapsed = false;
      p._boxEl.classList.remove('collapsed');
      const tg = p._rowEl && p._rowEl.querySelector('.collapse-toggle');
      if (tg) tg.textContent = '▼';
    }
  }

  if (cue && cue._rowEl) {
    cue._rowEl.classList.add('standby', 'selected');
    cue._rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    updateInspector();
  }
  updateGoNote();
}

// 這個 cue 會播聲音檔嗎？(SoundCue，或掛了聲音檔的群組)
function cueHasSoundFile(cue) {
  if (!cue) return false;
  if (cue.type === 'SoundCue' || cue.type === 'AudioCue') return true;
  const lower = (cue.fileTarget || '').trim().toLowerCase();
  return cue.type === 'GroupCue' && /\.(wav|mp3|m4a|aac)$/.test(lower);
}

// 這個 cue 會出聲音嗎？(聲音檔，或有聲音的視訊檔) → 可以調音量、剪輯
function cueHasEditableMedia(cue) {
  if (!cue) return false;
  if (cueHasSoundFile(cue)) return true;
  const lower = (cue.fileTarget || '').trim().toLowerCase();
  return (cue.type === 'VideoCue' || cue.type === 'GroupCue') && /\.(mp4|mov|webm)$/.test(lower);
}

function fmtClipTime(sec) {
  if (!Number.isFinite(sec)) return '--';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

// 剪輯設定的簡短說明 (例：剪 0:05.0–1:20.0・淡入 1s・音量線 3 點)
function clipEditSummary(cue) {
  const e = CueClip.getClipEdit(cue);
  const parts = [];
  if (e.trimStart > 0 || e.trimEnd > 0) parts.push(`剪 ${fmtClipTime(e.trimStart)}–${e.trimEnd > 0 ? fmtClipTime(e.trimEnd) : '結尾'}`);
  if (e.fadeIn > 0) parts.push(`淡入 ${e.fadeIn}s`);
  if (e.fadeOut > 0) parts.push(`淡出 ${e.fadeOut}s`);
  if (e.envelope.length) parts.push(`音量線 ${e.envelope.length} 點`);
  return parts.join('・');
}

function showVolumeInInspector(cue) {
  const pct = Math.round(getCueVolume(cue) * 100);
  const isSound = cueHasEditableMedia(cue);
  const summary = isSound ? clipEditSummary(cue) : '';
  if (inspVolumeRow) inspVolumeRow.style.display = isSound ? 'flex' : 'none';
  const routeText = (window.AudioRouter && cueHasSoundFile(cue) && (AudioRouter.channelMode(cue) !== 'stereo' || AudioRouter.getOutputs().length))
    ? '・🔊 ' + AudioRouter.describeCue(cue) : '';
  if (inspVolume) inspVolume.textContent = `${pct}% (${volumeToDbText(pct)})${summary ? '・✂️ ' + summary : ''}${routeText}`;
  if (rowCueVolume) rowCueVolume.style.display = isSound ? 'flex' : 'none';
  const rowClip = document.getElementById('row-clip-edit');
  if (rowClip) rowClip.style.display = isSound ? 'flex' : 'none';
  const sumEl = document.getElementById('clip-edit-summary');
  if (sumEl) sumEl.textContent = summary || '未剪輯';
  if (editCueVolume && document.activeElement !== editCueVolume) editCueVolume.value = String(CueClip.pctToSlider(pct));
  if (editCueVolumeNum && document.activeElement !== editCueVolumeNum) editCueVolumeNum.value = String(pct);
  if (editCueVolumeDb) editCueVolumeDb.textContent = volumeToDbText(pct);
}

// Update Inspector (Show & Edit views)
function updateInspector() {
  const cue = flatCueList[standbyIndex];
  if (!cue) {
    inspName.textContent = '尚未選取';
    inspType.textContent = '-';
    inspPrewait.textContent = '0.0s';
    inspDuration.textContent = '0.0s';
    inspContinue.textContent = '-';
    inspTarget.textContent = '-';
    if (inspVolumeRow) inspVolumeRow.style.display = 'none';
    if (rowCueVolume) rowCueVolume.style.display = 'none';
    const rr = document.getElementById('row-audio-route');
    if (rr) rr.style.display = 'none';
    return;
  }

  // Show Mode View
  inspName.textContent = (cue.number ? `#${cue.number} ` : '') + (cue.name || '未命名 Cue');
  inspType.textContent = (cue.disabled === true ? '⏻ 已關閉 (GO 會跳過)　' : '') + (isMarkGroup(cue) ? 'GroupCue (只做標記，不影響播放)' : cue.type + (cue.type === 'GroupCue' && cue.groupMode ? ` (GroupMode: ${cue.groupMode})` : ''));
  if (inspNote) inspNote.textContent = cue.note ? '📝 ' + cue.note : '';
  inspPrewait.textContent = cue.preWait > 0 ? `${parseFloat(cue.preWait).toFixed(1)}s` : '0.0s';
  inspDuration.textContent = cue.duration > 0 ? `${parseFloat(cue.duration).toFixed(1)}s` : '0.0s';

  let contStr = '不接續';
  if (cue.continueMode === 1) contStr = '自動接續 (Auto-Continue)';
  else if (cue.continueMode === 2) contStr = cue.duration > 0 ? '接續後執行 (Auto-Follow)' : '播完就接下一個 (Auto-Follow)';
  inspContinue.textContent = contStr;
  showVolumeInInspector(cue);
  inspTarget.textContent = cue.fileTarget || (cue.type === 'FadeCue' ? ((cue.fadeMode === 'fade-in' || (cue.name || '').includes('淡入')) ? '淡入至 100%' : '淡出至 0%') : '無實體檔案');

  // Edit Mode View
  if (currentMode === 'edit') {
    editCueNumber.value = cue.number || '';
    editCueName.value = cue.name || '';
    if (editCueNote) editCueNote.value = cue.note || '';
    editCueType.value = cue.type || 'GroupCue';
    editCuePrewait.value = parseFloat(cue.preWait || 0);
    editCueDuration.value = parseFloat(cue.duration || 0);
    editCuePostwait.value = parseFloat(cue.postWait || 0);
    editCueContinue.value = String(cue.continueMode || 0);
    editCueGroupMode.value = isMarkGroup(cue) ? 'mark' : String(cue.groupMode === 3 ? 3 : 1);
    editCueTarget.value = cue.fileTarget || '';
    updateAudioRouteInspector(cue);

    // Show/hide type-specific settings
    rowGroupMode.style.display = cue.type === 'GroupCue' ? 'flex' : 'none';
    updateGroupColorRow(cue);
    updateVideoLoopRow(cue);
    fadeOptionsContainer.style.display = cue.type === 'FadeCue' ? 'block' : 'none';
    if (cue.type === 'FadeCue') {
      const mode = cue.fadeMode || ((cue.name || '').includes('淡入') || (cue.name || '').toLowerCase().includes('fade in') ? 'fade-in' : 'fade-out');
      editFadeMode.value = mode;
      editFadeStopTarget.checked = cue.stopTargetWhenDone !== undefined ? !!cue.stopTargetWhenDone : (mode === 'fade-out');
      rowFadeStopTarget.style.display = mode === 'fade-in' ? 'none' : 'inline-flex';
    }
  }
}

// Inspector Form Two-way Binding
function bindInspectorFormInputs() {
  const onFieldChange = () => {
    const cue = flatCueList[standbyIndex];
    if (!cue) return;

    cue.number = editCueNumber.value.trim();
    cue.name = editCueName.value.trim();
    if (editCueNote) {
      const note = editCueNote.value.trim();
      if (note) cue.note = note; else delete cue.note;
    }
    cue.type = editCueType.value;
    cue.preWait = parseFloat(editCuePrewait.value) || 0;
    cue.duration = parseFloat(editCueDuration.value) || 0;
    cue.postWait = parseFloat(editCuePostwait.value) || 0;
    cue.continueMode = parseInt(editCueContinue.value, 10) || 0;
    if (cue.type === 'GroupCue') {
      if (editCueGroupMode.value === 'mark') {
        cue.markOnly = true;
        if (cue.groupMode !== 3 && cue.groupMode !== 1) cue.groupMode = 1;
      } else {
        delete cue.markOnly;
        cue.groupMode = parseInt(editCueGroupMode.value, 10) || 1;
      }
    } else {
      delete cue.markOnly;
    }
    if (cue.type === 'FadeCue') {
      cue.fadeMode = editFadeMode.value;
      cue.stopTargetWhenDone = cue.fadeMode === 'fade-in' ? false : editFadeStopTarget.checked;
      rowFadeStopTarget.style.display = cue.fadeMode === 'fade-in' ? 'none' : 'inline-flex';
    }
    cue.fileTarget = editCueTarget.value.trim();

    // Auto-switch type if GroupCue without children and user typed/pasted a target
    const lower = cue.fileTarget.toLowerCase();
    if (cue.type === 'GroupCue' && (!cue.children || cue.children.length === 0) && lower) {
      if (lower.endsWith('.mp4') || lower.endsWith('.mov') || lower.endsWith('.webm')) {
        cue.type = 'VideoCue';
        editCueType.value = 'VideoCue';
      } else if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp') || lower.endsWith('.bmp') || lower.endsWith('.svg')) {
        cue.type = 'ImageCue';
        editCueType.value = 'ImageCue';
      } else if (lower.endsWith('.wav') || lower.endsWith('.mp3') || lower.endsWith('.m4a') || lower.endsWith('.aac')) {
        cue.type = 'SoundCue';
        editCueType.value = 'SoundCue';
      }
    }

    rowGroupMode.style.display = cue.type === 'GroupCue' ? 'flex' : 'none';
    updateGroupColorRow(cue);
    updateVideoLoopRow(cue);
    fadeOptionsContainer.style.display = cue.type === 'FadeCue' ? 'block' : 'none';
    showVolumeInInspector(cue);
    updateAudioRouteInspector(cue);

    updateCueRowUI(cue);
    if (inspNote) inspNote.textContent = cue.note ? '📝 ' + cue.note : '';
    updateGoNote();
  };

  // 音量控制軸：拉動時立刻寫進 cue，正在播的聲音也跟著變
  const onVolumeChange = (raw) => {
    const cue = flatCueList[standbyIndex];
    if (!cue || !cueHasEditableMedia(cue)) return;
    let pct = Math.round(parseFloat(raw));
    if (!Number.isFinite(pct)) return;
    pct = Math.min(CueClip.MAX_GAIN_PCT, Math.max(0, pct));
    cue.volume = pct;
    applyLiveVolume(cue);
    showVolumeInInspector(cue);
  };
  if (editCueVolume) editCueVolume.addEventListener('input', () => {
    const pct = Math.round(CueClip.sliderToPct(editCueVolume.value));
    if (editCueVolumeNum) editCueVolumeNum.value = String(pct);
    onVolumeChange(pct);
  });
  if (editCueVolumeNum) {
    editCueVolumeNum.addEventListener('input', () => {
      if (editCueVolumeNum.value === '') return;
      onVolumeChange(editCueVolumeNum.value);
      if (editCueVolume) editCueVolume.value = String(CueClip.pctToSlider(Math.round(getCueVolume(flatCueList[standbyIndex]) * 100)));
    });
    editCueVolumeNum.addEventListener('change', () => {
      const cue = flatCueList[standbyIndex];
      if (cue) editCueVolumeNum.value = String(Math.round(getCueVolume(cue) * 100));
    });
  }

  [editCueNumber, editCueName, editCueNote, editCuePrewait, editCueDuration, editCuePostwait, editCueTarget].forEach(input => {
    if (input) input.addEventListener('input', onFieldChange);
  });

  [editCueType, editCueContinue, editCueGroupMode].forEach(sel => {
    sel.addEventListener('change', () => {
      onFieldChange();
      // If type changed, rebuild list to update tag properly
      buildCueList(true);
    });
  });

  editFadeMode.addEventListener('change', () => {
    const cue = flatCueList[standbyIndex];
    if (!cue || cue.type !== 'FadeCue') return;
    cue.fadeMode = editFadeMode.value;
    rowFadeStopTarget.style.display = cue.fadeMode === 'fade-in' ? 'none' : 'inline-flex';
    if (cue.fadeMode === 'fade-in') {
      cue.stopTargetWhenDone = false;
      if (cue.name === '淡出全場畫面' || cue.name === '') {
        cue.name = '淡入全場畫面';
        editCueName.value = '淡入全場畫面';
      }
    } else {
      cue.stopTargetWhenDone = editFadeStopTarget.checked;
      if (cue.name === '淡入全場畫面' || cue.name === '') {
        cue.name = '淡出全場畫面';
        editCueName.value = '淡出全場畫面';
      }
    }
    updateCueRowUI(cue);
  });

  editFadeStopTarget.addEventListener('change', () => {
    const cue = flatCueList[standbyIndex];
    if (!cue || cue.type !== 'FadeCue') return;
    cue.stopTargetWhenDone = editFadeStopTarget.checked;
  });
}
bindInspectorFormInputs();

// -----------------------------------------------------------------------------
// Project Operations (New, Open, Save, Export, Reload Sample)
// -----------------------------------------------------------------------------

// 專案存檔時拿掉畫面用的暫存欄位 (_parent 會造成循環，原本 💾 會存失敗)
function projectToJson() {
  return JSON.stringify(projectData, (k, v) => (typeof k === 'string' && k.startsWith('_') ? undefined : v));
}

// Save Project
async function saveProjectToServer() {
  if (!projectData) return;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (projectFilePath) headers['X-Project-Path'] = encodeURIComponent(projectFilePath);
    const res = await fetch('/api/project', {
      method: 'POST',
      headers,
      body: projectToJson()
    });
    const result = await res.json();
    if (result.success) {
      if (result.path) projectFilePath = result.path;
      showToast(`💾 已儲存：${result.path || ''}`);
    } else {
      showToast(`儲存失敗: ${result.error || '未知錯誤'}`);
    }
  } catch (e) {
    showToast(`儲存失敗: ${e.message}`);
  }
}
btnProjSave.addEventListener('click', saveProjectToServer);

// Export QLab 5
async function exportQLab5() {
  if (!projectData) return;
  showToast('⏳ 正在導出標準 QLab 5 檔案...');
  try {
    const res = await fetch('/api/project/export-qlab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: projectToJson()
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || '導出失敗');
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeTitle = (projectData.title || 'CueMaster_Show').replace(/[\\/:*?"<>|]/g, '_');
    a.download = `${safeTitle}.qlab5`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    a.remove();
    showToast('⬇️ QLab 5 專案檔已成功導出並下載！');
  } catch (e) {
    showToast(`導出 QLab5 失敗: ${e.message}`);
  }
}
btnProjExportQLab.addEventListener('click', exportQLab5);

// New Project
btnProjNew.addEventListener('click', () => {
  if (projectData && !confirm('建立新專案？尚未儲存的變更將會遺失。')) return;
  createNewProjectFlow();
});

// Open Project (via hidden file input)
btnProjOpen.addEventListener('click', async () => {
  // Cue Master 程式裡：用系統開檔視窗，一定拿得到 json 所在的資料夾
  if (window.cueMasterNative && typeof window.cueMasterNative.openProjectFile === 'function') {
    try {
      const r = await window.cueMasterNative.openProjectFile();
      if (!r || r.canceled) return;
      if (r.error) { showToast(`讀不到專案檔：${r.error}`); return; }
      if (r.text !== null && r.text !== undefined) {
        await loadJsonProjectText(r.text, r.path, r.name);
        return;
      }
      if (r.base64) {
        const bin = Uint8Array.from(atob(r.base64), ch => ch.charCodeAt(0));
        await importQlab5Body(new Blob([bin]), r.name);
        return;
      }
    } catch (e) {
      console.warn('native open failed, falling back', e);
    }
  }
  fileInputProject.value = '';
  fileInputProject.click();
});

async function importQlab5Body(body, name) {
  try {
    const res = await fetch('/api/project/import-qlab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body
    });
    const result = await res.json();
    if (result.success) {
      projectData = result.project;
      projectFilePath = '';
      projectTitle.textContent = projectData.title;
      hideProjectLauncher();
      buildCueList(false);
      showToast(`🎉 成功匯入 QLab 5 專案: ${name}`);
    } else {
      showToast(`匯入 QLab 5 失敗: ${result.error}`);
    }
  } catch (err) {
    showToast(`匯入 QLab 5 失敗: ${err.message}`);
  }
}

async function loadJsonProjectText(text, filePath, name) {
  try {
    projectData = JSON.parse(text);
  } catch (err) {
    showToast(`解析專案檔失敗: ${err.message}`);
    return;
  }
  projectFilePath = filePath || '';
  projectTitle.textContent = projectData.title || name;
  hideProjectLauncher();
  buildCueList(false);
  showToast(`🎉 成功載入專案: ${name}`);
  await syncMediaFolderFromProject();
}

fileInputProject.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const fileName = file.name.toLowerCase();
  showToast(`⏳ 正在載入: ${file.name}...`);

  if (fileName.endsWith('.qlab5')) {
    await importQlab5Body(file, file.name);
  } else if (fileName.endsWith('.json') || fileName.endsWith('.cuemaster')) {
    const text = await file.text();
    const p = (window.cueMasterNative && window.cueMasterNative.getPathForFile(file)) || '';
    await loadJsonProjectText(text, p, file.name);
  } else {
    showToast('不支援的檔案格式，請選擇 .qlab5, .cuemaster 或 .json');
  }
});

// -----------------------------------------------------------------------------
// Cue Structure Editing (Add, Delete, Duplicate, Move, Indent, Outdent)
// -----------------------------------------------------------------------------

// 最上層的 cue 清單 (QLab 匯入的專案外面還包一層 Main Cue List)
function topLevelList() {
  const root = projectData.rootCue;
  if (!root.children) root.children = [];
  let list = root.children;
  if (list.length === 1 && list[0].name === 'Main Cue List' && list[0].children) list = list[0].children;
  return list;
}

function getCueParentAndSiblings(cue) {
  if (!cue) return { parent: null, siblings: [] };
  const parent = cue._parent;
  if (!parent) {
    const root = projectData.rootCue;
    let list = root.children;
    if (list.length === 1 && list[0].name === 'Main Cue List' && list[0].children) {
      list = list[0].children;
    }
    return { parent: null, siblings: list };
  }
  return { parent: parent, siblings: parent.children };
}

function addNewCue(type) {
  // 多選時：「⬇ 下面」加在選取的最後一個後面，「⬆ 上面」加在第一個前面
  const picked = getSelectedCues();
  const selectedCue = picked.length > 1 ? (addCueAbove ? picked[0] : picked[picked.length - 1]) : flatCueList[standbyIndex];
  const { parent, siblings } = getCueParentAndSiblings(selectedCue);

  const newId = `cue_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  let defaultName = '未命名 Cue';
  let defaultDuration = 0.0;
  let defaultGroupMode = 1;

  if (type === 'GroupCue') {
    defaultName = '新群組';
    defaultGroupMode = 3; // Default to simultaneous for theater scenes
  } else if (type === 'SoundCue') {
    defaultName = '新聲音 Cue';
  } else if (type === 'VideoCue') {
    defaultName = '新視訊 Cue';
  } else if (type === 'ImageCue') {
    defaultName = '新圖片 Cue';
  } else if (type === 'FadeCue') {
    defaultName = '淡出全場畫面';
    defaultDuration = 3.0;
  } else if (type === 'StopCue') {
    defaultName = '停止播放';
  }

  const newCue = {
    id: newId,
    type: type,
    number: '',
    name: defaultName,
    preWait: 0.0,
    duration: defaultDuration,
    postWait: 0.0,
    continueMode: 0,
    groupMode: defaultGroupMode,
    fileTarget: '',
    children: []
  };

  if (type === 'FadeCue') {
    newCue.fadeMode = 'fade-out';
    newCue.stopTargetWhenDone = true;
  }

  if (!selectedCue) {
    topLevelList().push(newCue);
  } else if (siblings.length === 0) {
    siblings.push(newCue);
  } else {
    const curIdx = siblings.indexOf(selectedCue);
    if (curIdx !== -1) {
      // 「⬆ 上面」：加在選取的前面 (選第 1 個時就是加在最前面)
      siblings.splice(addCueAbove ? curIdx : curIdx + 1, 0, newCue);
    } else {
      siblings.push(newCue);
    }
  }

  clearMultiSelect();
  buildCueList(false);
  const newIndex = flatCueList.findIndex(c => c.id === newId);
  if (newIndex !== -1) setStandbyIndex(newIndex);
  showToast(`已新增 ${type}: ${defaultName}`);
}

btnAddGroup.addEventListener('click', () => addNewCue('GroupCue'));
btnAddAudio.addEventListener('click', () => addNewCue('SoundCue'));
btnAddVideo.addEventListener('click', () => addNewCue('VideoCue'));
if (btnAddImage) btnAddImage.addEventListener('click', () => addNewCue('ImageCue'));
btnAddFade.addEventListener('click', () => addNewCue('FadeCue'));
btnAddStop.addEventListener('click', () => addNewCue('StopCue'));

// Delete Cue (Shift / Ctrl 多選時一次刪掉全部選取的)
function deleteSelectedCue() {
  const picked = getSelectedCues();
  if (!picked.length) return;
  const label = (c) => `${c.number ? '#' + c.number + ' ' : ''}${c.name || '未命名'}`;
  const msg = picked.length === 1
    ? `確定要刪除 Cue「${label(picked[0])}」嗎？`
    : `確定要刪除選取的 ${picked.length} 個 Cue 嗎？\n\n` + picked.slice(0, 8).map(c => '・' + label(c)).join('\n') + (picked.length > 8 ? `\n…還有 ${picked.length - 8} 個` : '');
  if (!confirm(msg)) return;

  const firstIdx = flatCueList.indexOf(picked[0]);
  picked.forEach(c => {
    const { siblings } = getCueParentAndSiblings(c);
    const idx = siblings.indexOf(c);
    if (idx !== -1) siblings.splice(idx, 1);
  });

  clearMultiSelect();
  const nextIdx = Math.max(0, firstIdx - 1);
  buildCueList(false);
  if (flatCueList.length > 0) {
    setStandbyIndex(Math.min(nextIdx, flatCueList.length - 1));
  }
  showToast(picked.length === 1 ? '已刪除 Cue' : `已刪除 ${picked.length} 個 Cue`);
}
btnCueDelete.addEventListener('click', deleteSelectedCue);

// Duplicate Cue (多選時一起複製，複製品依原順序放在同一層最後一個選取的後面)
function duplicateSelectedCue() {
  const picked = getSelectedCues();
  if (!picked.length) return;

  function cloneNode(node) {
    const copy = JSON.parse(JSON.stringify(node, (k, v) => (typeof k === 'string' && k.startsWith('_') ? undefined : v)));
    (function reid(n, top) {
      n.id = newCueId();
      if (top && n.name) n.name += ' (複製)';
      (n.children || []).forEach(ch => reid(ch, false));
    })(copy, true);
    return copy;
  }

  // 同一層的放在一起：複製品接在那一層最後一個選取的後面
  const byList = new Map();
  picked.forEach(c => {
    const { siblings } = getCueParentAndSiblings(c);
    if (!byList.has(siblings)) byList.set(siblings, []);
    byList.get(siblings).push(c);
  });
  const clones = [];
  byList.forEach((items, siblings) => {
    const copies = items.map(cloneNode);
    const at = Math.max(...items.map(c => siblings.indexOf(c)));
    siblings.splice(at + 1, 0, ...copies);
    clones.push(...copies);
  });

  clearMultiSelect();
  buildCueList(false);
  const newIndex = flatCueList.findIndex(c => c.id === clones[0].id);
  if (newIndex !== -1) setStandbyIndex(newIndex);
  if (clones.length > 1) {
    clones.forEach(c => { multiSelIds.add(c.id); if (c._rowEl) c._rowEl.classList.add('multi-selected'); });
  }
  showToast(clones.length === 1 ? '已複製 Cue' : `已複製 ${clones.length} 個 Cue`);
}
btnCueDuplicate.addEventListener('click', duplicateSelectedCue);

// Move Up
function moveCueUp() {
  const selectedCue = flatCueList[standbyIndex];
  if (!selectedCue) return;
  const { siblings } = getCueParentAndSiblings(selectedCue);
  const idx = siblings.indexOf(selectedCue);
  if (idx > 0) {
    const tmp = siblings[idx - 1];
    siblings[idx - 1] = siblings[idx];
    siblings[idx] = tmp;
    buildCueList(true);
  }
}
btnCueMoveUp.addEventListener('click', moveCueUp);

// Move Down
function moveCueDown() {
  const selectedCue = flatCueList[standbyIndex];
  if (!selectedCue) return;
  const { siblings } = getCueParentAndSiblings(selectedCue);
  const idx = siblings.indexOf(selectedCue);
  if (idx >= 0 && idx < siblings.length - 1) {
    const tmp = siblings[idx + 1];
    siblings[idx + 1] = siblings[idx];
    siblings[idx] = tmp;
    buildCueList(true);
  }
}
btnCueMoveDown.addEventListener('click', moveCueDown);

// Indent (Move into preceding GroupCue)
function indentCue() {
  const selectedCue = flatCueList[standbyIndex];
  if (!selectedCue) return;
  const { siblings } = getCueParentAndSiblings(selectedCue);
  const idx = siblings.indexOf(selectedCue);
  if (idx > 0) {
    const prevSibling = siblings[idx - 1];
    if (prevSibling.type === 'GroupCue') {
      siblings.splice(idx, 1);
      if (!prevSibling.children) prevSibling.children = [];
      prevSibling.children.push(selectedCue);
      prevSibling._collapsed = false;
      buildCueList(true);
      showToast(`已縮排至群組「${prevSibling.name || '未命名'}」中`);
    } else {
      showToast('上一筆項目不是群組，無法縮排');
    }
  }
}
btnCueIndent.addEventListener('click', indentCue);

// Outdent (Move out of current GroupCue)
function outdentCue() {
  const selectedCue = flatCueList[standbyIndex];
  if (!selectedCue || !selectedCue._parent) return;

  const currentParent = selectedCue._parent;
  const { parent: grandParent, siblings: parentSiblings } = getCueParentAndSiblings(currentParent);
  const currentSiblings = currentParent.children;

  const idx = currentSiblings.indexOf(selectedCue);
  if (idx !== -1) {
    currentSiblings.splice(idx, 1);
    const parentIdx = parentSiblings.indexOf(currentParent);
    parentSiblings.splice(parentIdx + 1, 0, selectedCue);
    buildCueList(true);
    showToast('已凸排移出群組');
  }
}
btnCueOutdent.addEventListener('click', outdentCue);

// -----------------------------------------------------------------------------
// Media Browser Modal
// -----------------------------------------------------------------------------

async function refreshMediaFiles() {
  try {
    const res = await fetch('/api/media-files');
    const data = await res.json();
    if (data.success) {
      mediaFilesList = data.files || [];
      if (mediaFolderPath && data.folder) {
        mediaFolderPath.value = data.folder;
      }
    }
  } catch (e) {
    console.error('Fetch media files error:', e);
  }
  renderMediaFileList();
}

async function openMediaModal() {
  mediaModal.style.display = 'flex';
  mediaSearchInput.value = '';

  // 取得目前設定的素材庫路徑
  try {
    const rFolder = await fetch('/api/media-folder');
    const dFolder = await rFolder.json();
    if (dFolder.success && mediaFolderPath) {
      mediaFolderPath.value = dFolder.folder;
    }
  } catch (e) {}

  await refreshMediaFiles();
}

function closeMediaModal() {
  mediaModal.style.display = 'none';
}

btnCloseMediaModal.addEventListener('click', closeMediaModal);
btnCancelMediaModal.addEventListener('click', closeMediaModal);
btnBrowseMedia.addEventListener('click', openMediaModal);
if (btnToolbarMedia) btnToolbarMedia.addEventListener('click', openMediaModal);

// 變更素材資料夾 (呼叫系統原生挑選視窗)
if (btnChangeMediaFolder) {
  btnChangeMediaFolder.addEventListener('click', async () => {
    showToast('📂 正在開啟系統資料夾挑選對話框...');
    try {
      const res = await fetch('/api/browse-folder', { method: 'POST' });
      const data = await res.json();
      if (data.success && !data.canceled && data.folder) {
        if (mediaFolderPath) mediaFolderPath.value = data.folder;
        if (projectData) projectData.mediaBasePath = data.folder;
        await refreshMediaFiles();
        showToast(`📁 已選擇素材資料夾: ${data.folder} (共 ${data.fileCount || 0} 個檔案)`);
        await checkMissingMedia();
      }
    } catch (e) {
      showToast(`變更資料夾失敗: ${e.message}`);
    }
  });
}

// 手動套用輸入的資料夾路徑
if (btnApplyMediaFolder) {
  btnApplyMediaFolder.addEventListener('click', async () => {
    const folder = mediaFolderPath.value.trim();
    if (!folder) return;
    try {
      const res = await fetch('/api/media-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder })
      });
      const data = await res.json();
      if (data.success) {
        if (projectData) projectData.mediaBasePath = data.folder;
        await refreshMediaFiles();
        showToast(`📁 已套用素材資料夾: ${data.folder} (共 ${data.fileCount || 0} 個檔案)`);
        await checkMissingMedia();
      } else {
        showToast(`⚠️ ${data.error || '找不到這個資料夾'}`, 6000);
      }
    } catch (e) {
      showToast(`套用資料夾失敗: ${e.message}`);
    }
  });
}

if (mediaFolderPath) {
  mediaFolderPath.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (btnApplyMediaFolder) btnApplyMediaFolder.click();
    }
  });
}

if (btnRefreshMediaFolder) {
  btnRefreshMediaFolder.addEventListener('click', async () => {
    await refreshMediaFiles();
    showToast('🔄 已重新整理素材檔案清單');
  });
}

let currentFilterCategory = 'all';

document.querySelectorAll('.filter-pill').forEach(pill => {
  pill.addEventListener('click', (e) => {
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    e.target.classList.add('active');
    currentFilterCategory = e.target.dataset.filter;
    renderMediaFileList();
  });
});

mediaSearchInput.addEventListener('input', () => {
  renderMediaFileList();
});

function renderMediaFileList() {
  const query = mediaSearchInput.value.toLowerCase().trim();
  mediaFileList.innerHTML = '';

  const filtered = mediaFilesList.filter(item => {
    // Category match
    if (currentFilterCategory === 'audio') {
      if (!['.wav', '.mp3', '.m4a', '.aac'].includes(item.ext)) return false;
    } else if (currentFilterCategory === 'video') {
      if (!['.mp4', '.mov', '.webm'].includes(item.ext)) return false;
    } else if (currentFilterCategory === 'image') {
      if (!['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.svg'].includes(item.ext)) return false;
    }
    // Search query match
    if (query && !item.path.toLowerCase().includes(query) && !item.name.toLowerCase().includes(query)) {
      return false;
    }
    return true;
  });

  mediaModalCount.textContent = `共 ${filtered.length} 個素材 (總庫存: ${mediaFilesList.length})`;

  filtered.forEach(item => {
    const el = document.createElement('div');
    el.className = 'media-file-item';
    const sizeStr = item.size > 1048576 ? `${(item.size / 1048576).toFixed(1)} MB` : `${(item.size / 1024).toFixed(0)} KB`;
    el.innerHTML = `
      <div class="media-file-path">${item.path}</div>
      <div class="media-file-meta">${item.ext.toUpperCase()} | ${sizeStr}</div>
    `;
    el.addEventListener('click', () => {
      const cue = flatCueList[standbyIndex];
      if (cue) {
        cue.fileTarget = item.path;
        editCueTarget.value = item.path;

        // Auto-switch type if currently GroupCue without children
        if (cue.type === 'GroupCue' && (!cue.children || cue.children.length === 0)) {
          if (['.mp4', '.mov', '.webm'].includes(item.ext)) {
            cue.type = 'VideoCue';
            editCueType.value = 'VideoCue';
          } else if (['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.svg'].includes(item.ext)) {
            cue.type = 'ImageCue';
            editCueType.value = 'ImageCue';
          } else if (['.wav', '.mp3', '.m4a', '.aac'].includes(item.ext)) {
            cue.type = 'SoundCue';
            editCueType.value = 'SoundCue';
          }
        }

        updateCueRowUI(cue);
        updateInspector();
        showToast(`已套用素材: ${item.name} (${cue.type})`);
      }
      closeMediaModal();
    });
    mediaFileList.appendChild(el);
  });
}

// -----------------------------------------------------------------------------
// Playback Engine (GO, Stop, Panic, Fade, Audio, Video)
// -----------------------------------------------------------------------------

// 群組外框：一般群組細框、往內縮一層；標記群組虛線大框、在外層。顏色可在屬性面板選
const BOX_GEOMETRY = {
  group: { indent: 14, border: 1 },
  mark: { indent: 2, border: 2 }
};
const DEFAULT_GROUP_COLOR = '#2b4a7a';
const DEFAULT_MARK_COLOR = '#d946ef';
function groupBoxColor(cue) {
  const c = cue && typeof cue.groupColor === 'string' ? cue.groupColor.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '';
}

// 只做標記的群組：不影響播放，GO 時當作不存在，裡面的 cue 跟外面的 cue 一樣一個一個走
function isMarkGroup(cue) {
  return !!cue && cue.type === 'GroupCue' && cue.markOnly === true;
}

function execDepthOf(cue) {
  return cue && Number.isFinite(cue._execDepth) ? cue._execDepth : (cue ? cue._depth : 0);
}

// 待命停在標記群組上時，真正要 GO 的是它裡面第一個 cue
function resolveExecutableIndex(idx) {
  let i = idx;
  while (i >= 0 && i < flatCueList.length - 1 && isMarkGroup(flatCueList[i]) &&
         flatCueList[i + 1]._parent === flatCueList[i]) {
    i++;
  }
  return i;
}

// 往上找第一個不是標記群組的上層 (標記群組不算一層)
function playbackParent(cue) {
  let p = cue ? cue._parent : null;
  while (p && isMarkGroup(p)) p = p._parent;
  return p;
}

function isInsideSimultaneous(cue) {
  const p = playbackParent(cue);
  return !!p && p.groupMode === 3;
}

function getNextExecutableIndex(currentIdx) {
  const current = flatCueList[currentIdx];
  if (!current) return currentIdx + 1;

  const d = execDepthOf(current);
  for (let i = currentIdx + 1; i < flatCueList.length; i++) {
    if (execDepthOf(flatCueList[i]) <= d) {
      return i;
    }
  }
  return currentIdx + 1;
}

function scheduleTimer(fn, delayMs) {
  const tId = setTimeout(() => {
    activeTimers.delete(tId);
    fn();
  }, delayMs);
  activeTimers.add(tId);
  return tId;
}

// =============================================================================
// 播完就接 (Auto-Follow on end)：continueMode 2 且 duration 0 (沒填秒數) 的 cue，
// 等它的影片/聲音真的播完才接下一個 cue，不靠秒數。
// GroupCue 看 followCueId 指定的子 cue 播完；沒指定就看最後一個影片/聲音子 cue。
// =============================================================================
const endFollows = new Map(); // 要等播完的 cue id -> 播完後要接下去的 cue
const stagePlayIds = new Map(); // 舞台播放編號 -> cue id
let stagePlaySeq = 0;

function isFollowOnEnd(cue) {
  return !!cue && cue.continueMode === 2 && !(cue.duration > 0);
}

function isMediaCue(c) {
  return !!c && (c.type === 'VideoCue' || c.type === 'SoundCue' || c.type === 'AudioCue') &&
    !!c.fileTarget && c.fileTarget !== '$null';
}

// 這個 cue 要等哪一個 cue 播完
function getFollowDriver(cue) {
  if (!cue) return null;
  if (cue.type !== 'GroupCue') return isMediaCue(cue) ? cue : null;
  const kids = [];
  (function walk(c) { (c.children || []).forEach(ch => { kids.push(ch); walk(ch); }); })(cue);
  if (cue.followCueId) {
    const hit = kids.find(k => k.id === cue.followCueId);
    if (hit) return hit;
  }
  const media = kids.filter(k => isMediaCue(k) && !isCueOff(k));
  return media.length ? media[media.length - 1] : null;
}

function clearEndFollows() {
  endFollows.clear();
  stagePlayIds.clear();
}

function markCueDone(c) {
  if (c && c._rowEl) {
    c._rowEl.classList.remove('running');
    const statusIcon = document.getElementById(`status-${c.id}`);
    if (statusIcon) statusIcon.textContent = '✅';
  }
}

// 自動接下一個 cue：執行它，待命移到它的下一個 (之後按 GO 不會重播)
function followToNext(cue) {
  const idx = flatCueList.indexOf(cue);
  if (idx < 0) return;
  const nextIdx = findGoIndex(getNextExecutableIndex(idx));
  if (nextIdx >= flatCueList.length) return;
  const next = flatCueList[nextIdx];
  markCueDone(cue);
  executeCue(next);
  const afterIdx = findGoIndex(getNextExecutableIndex(nextIdx));
  setStandbyIndex(afterIdx < flatCueList.length ? afterIdx : nextIdx);
}

// 某個影片/聲音 cue 播完了
function onMediaCueEnded(cueId) {
  const entry = endFollows.get(cueId);
  if (!entry) return;
  endFollows.delete(cueId);
  followToNext(entry);
}

function executeCue(cue, forceImmediate = false) {
  if (!cue) return;
  if (cue.disabled === true) return; // 關掉的 cue：留在清單上，但不播
  getAudioContext();

  const row = cue._rowEl;
  if (row) {
    row.classList.add('running');
    const statusIcon = document.getElementById(`status-${cue.id}`);
    if (statusIcon) statusIcon.textContent = '▶️';
  }

  const delayMs = forceImmediate ? 0 : ((cue.preWait || 0) * 1000);
  if (delayMs > 0) pendingCues.add(cue.id);
  scheduleTimer(() => {
    pendingCues.delete(cue.id);
    if (isCueOff(cue)) { clearRunningMark(cue); return; } // 等待中被關掉：就不出來
    runCueAction(cue, forceImmediate);
  }, delayMs);
}

// offset：從這個 cue 的第幾秒開始 (點進度條跳著播時用)，0 = 從頭
function runCueAction(cue, forceImmediate = false, offset = 0) {
  startCueRun(cue, offset);
  const ctx = getAudioContext();

  const target = (cue.fileTarget || '').trim();
  const lower = target.toLowerCase();
  const isVideo = lower.endsWith('.mp4') || lower.endsWith('.mov') || lower.endsWith('.webm');
  const isImage = lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
  const isAudio = lower.endsWith('.wav') || lower.endsWith('.mp3') || lower.endsWith('.m4a') || lower.endsWith('.aac');

  if (cue.type === 'GroupCue') {
    if (isMarkGroup(cue)) {
      // 標記群組本身不做事；被上層同時播放的群組帶起來時，裡面的也一起同時播
      if (cue.children && cue.children.length) {
        if (isInsideSimultaneous(cue)) cue.children.forEach(child => executeCue(child, forceImmediate));
        else executeCue(cue.children[0], forceImmediate);
      }
      return;
    }
    if (cue.children && cue.children.length) {
      if (offset > 0) {
        startChildrenAt(cue, offset);
      } else if (cue.groupMode === 3) {
        // GroupMode 3: Start all children simultaneously
        cue.children.forEach(child => executeCue(child, forceImmediate));
      } else {
        // GroupMode 1: Sequential - start the first child
        executeCue(cue.children[0], forceImmediate);
      }
    }
    // FALLBACK: If GroupCue also has a fileTarget, play it!
    if (target && target !== '$null') {
      if (isAudio) playSoundCue(cue, offset);
      else if (isVideo || isImage) playVideoCue(cue, offset);
    }
  }
  else if (cue.type === 'SoundCue' || cue.type === 'AudioCue') {
    playSoundCue(cue, offset);
  }
  else if (cue.type === 'VideoCue') {
    playVideoCue(cue, offset);
  }
  else if (cue.type === 'ImageCue') {
    playImageCue(cue);
  }
  else if (cue.type === 'FadeCue') {
    executeFadeCue(cue);
  }
  else if (cue.type === 'StopCue') {
    executeStopCue(cue);
  }

  // Handle auto-continue (continueMode === 1)
  // 防禦機制：若位於 simultaneous group (groupMode === 3) 內，所有子項目已同步啟動，不進行同層連鎖觸發
  if (cue.continueMode === 1) {
    const isInsideSimultaneousGroup = isInsideSimultaneous(cue);
    if (!isInsideSimultaneousGroup) {
      const postDelayMs = (cue.postWait || 0) * 1000;
      scheduleTimer(() => {
        const nextIdx = findGoIndex(getNextExecutableIndex(flatCueList.indexOf(cue)));
        if (nextIdx < flatCueList.length) {
          setStandbyIndex(nextIdx);
          executeCue(flatCueList[nextIdx]);
        }
      }, postDelayMs);
    }
  }

  // Auto-finish visual indication after duration
  if (cue.duration > 0) {
    scheduleTimer(() => {
      if (cue._rowEl) {
        cue._rowEl.classList.remove('running');
        const statusIcon = document.getElementById(`status-${cue.id}`);
        if (statusIcon) statusIcon.textContent = '✅';
      }
      // Handle auto-follow (continueMode === 2)
      if (cue.continueMode === 2) {
        const isInsideSimultaneousGroup = isInsideSimultaneous(cue);
        if (!isInsideSimultaneousGroup) followToNext(cue);
      }
    }, Math.max(0, cue.duration - offset) * 1000);
  } else if (isFollowOnEnd(cue)) {
    // 沒填秒數：等影片/聲音播完就接下一個
    const isInsideSimultaneousGroup = isInsideSimultaneous(cue);
    const driver = getFollowDriver(cue);
    if (!isInsideSimultaneousGroup && driver) endFollows.set(driver.id, cue);
  }
}

// 聲音 cue 整段音量：專案檔欄位 volume，0–398 (%)，沒寫就是 100 (398% ≈ +12 dB)。
// 淡入會回到這個音量，淡出從目前音量降到 0。
function getCueVolume(cue) {
  const v = parseFloat(cue && cue.volume);
  if (!Number.isFinite(v)) return 1;
  return Math.min(CueClip.MAX_GAIN_PCT, Math.max(0, v)) / 100;
}

function volumeToDbText(percent) {
  if (percent <= 0) return '-∞ dB';
  const db = 20 * Math.log10(percent / 100);
  return `${db.toFixed(1)} dB`;
}

// 調整音量/剪輯時，正在播的這個 cue (含試聽) 立刻跟著變
// (剪輯設定每 40ms 重新讀一次 cue，這裡只是讓它馬上套用)
function applyLiveVolume(cue) {
  const els = [runningAudios.get(cue.id)];
  if (currentAuditionElement && currentAuditionElement._auditionCueId === cue.id) els.push(currentAuditionElement);
  els.forEach(el => {
    if (el && el._clipState && el._clipState.apply) el._clipState.apply();
  });
}

// 把 cue 的剪輯設定 (主音量、音量線、剪頭尾、淡入淡出) 套到播放元素上。
// 之後 element.volume 代表「淡化音量」(淡化 cue 用)，起始 1。
function attachCueClip(el, cue) {
  // 聲音元素才套聲音輸出設定 (聲道、輸出路)；影片的聲音由舞台視窗播放
  const isAudioEl = el && el.tagName === 'AUDIO';
  const route = isAudioEl && window.AudioRouter ? AudioRouter.routeFor(cue) : undefined;
  if (route) getAudioContext();
  CueClip.attachClipEdit(el, () => CueClip.getClipEdit(cue), { audioCtx, route });
  el._baseVolume = 1;
  el.volume = 1;
  return el;
}

function playSoundCue(cue, offset = 0) {
  if (!cue.fileTarget || cue.fileTarget === '$null') return;

  // 若此前已有同 Cue 音訊在播放中，立即停止並釋放舊實例，杜絕聲音重疊堆疊
  if (runningAudios.has(cue.id)) {
    const oldAudio = runningAudios.get(cue.id);
    try {
      oldAudio.pause();
      oldAudio.currentTime = 0;
      oldAudio.src = '';
    } catch (e) {}
    allActiveAudios.delete(oldAudio);
    runningAudios.delete(cue.id);
  }

  const mediaUrl = getMediaUrl(cue.fileTarget);
  const edit = CueClip.getClipEdit(cue);
  const startAt = clipStartTime(cue, edit, offset);
  // 聲音分散到幾個本機位址讀檔：同一個位址瀏覽器最多同時開 6 個檔，
  // 一個 GO 有 7、8 個檔 (分軌＋click＋影片) 時，後面的會排不到 (例如 V26 有聲沒畫面)
  const playUrl = spreadMediaUrl(mediaUrl);
  const audio = new Audio();
  if (playUrl !== mediaUrl) audio.crossOrigin = 'anonymous';
  audio.src = startFragment(playUrl, startAt);
  seekWhenReady(audio, startAt);
  attachCueClip(audio, cue);
  allActiveAudios.add(audio);
  runningAudios.set(cue.id, audio);

  let retried = false;
  audio.onerror = () => {
    // 換位址讀不到時，改回原本的位址再試一次
    if (!retried && playUrl !== mediaUrl && runningAudios.get(cue.id) === audio) {
      retried = true;
      audio.removeAttribute('crossorigin');
      audio.src = startFragment(mediaUrl, startAt);
      seekWhenReady(audio, startAt);
      audio.play().catch(e => console.warn('Audio play error:', e));
      return;
    }
    showToast(`⚠️ 聲音檔播不出來（找不到或格式不支援）：${cue.fileTarget}`, 7000);
  };
  audio.play().catch(e => console.warn('Audio play error:', e));

  audio.onended = () => {
    const isCurrent = runningAudios.get(cue.id) === audio;
    allActiveAudios.delete(audio);
    if (isCurrent) runningAudios.delete(cue.id);
    if (cue._rowEl) {
      cue._rowEl.classList.remove('running');
      const statusIcon = document.getElementById(`status-${cue.id}`);
      if (statusIcon) statusIcon.textContent = '✅';
    }
    if (isCurrent) onMediaCueEnded(cue.id);
  };
}

// 交叉淡化秒數：一按 GO，新畫面淡入、舊畫面淡出，兩者同時進行。
// 專案檔可用 fadeIn 指定每個視訊/圖片 cue 的秒數 (0 = 直接切換)，沒寫就用預設值。
const DEFAULT_CROSSFADE_SECONDS = 1.0;
function getCueCrossfade(cue) {
  const v = parseFloat(cue && cue.fadeIn);
  return Number.isFinite(v) && v >= 0 ? v : DEFAULT_CROSSFADE_SECONDS;
}

function playVideoCue(cue, offset = 0) {
  if (!cue.fileTarget || cue.fileTarget === '$null') return;
  const startAt = clipStartTime(cue, CueClip.getClipEdit(cue), offset);
  currentVisualCueId = cue.id;

  const target = cue.fileTarget.toLowerCase();
  const mediaUrl = getMediaUrl(cue.fileTarget);

  if (target.endsWith('.mp4') || target.endsWith('.mov') || target.endsWith('.webm')) {
    // 播放編號：舞台播完會回報這個編號，用來「播完就接」
    for (const [pid, cid] of stagePlayIds) { if (cid === cue.id) stagePlayIds.delete(pid); }
    const playId = `p${Date.now().toString(36)}_${++stagePlaySeq}`;
    stagePlayIds.set(playId, cue.id);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'STAGE_VIDEO_PLAY',
        src: mediaUrl,
        opacity: 1,
        fadeInDuration: getCueCrossfade(cue),
        clip: CueClip.getClipEdit(cue), // 主音量、音量線、剪頭尾、聲音淡入淡出
        playId,
        loop: cue.loop === true,
        startAt // 從檔案第幾秒開始 (剪頭或點進度條跳著播)
      }));
    }
    // If stage screen is not connected, play audio locally so operator hears it
    const isStageConnected = stageDot && stageDot.classList.contains('online');
    if (!isStageConnected) {
      if (runningAudios.has(cue.id)) {
        const oldAudio = runningAudios.get(cue.id);
        try {
          oldAudio.pause();
          oldAudio.currentTime = 0;
          oldAudio.src = '';
        } catch (e) {}
        allActiveAudios.delete(oldAudio);
        runningAudios.delete(cue.id);
      }

      const audio = new Audio(startFragment(mediaUrl, startAt));
      seekWhenReady(audio, startAt);
      audio.loop = cue.loop === true;
      attachCueClip(audio, cue);
      allActiveAudios.add(audio);
      runningAudios.set(cue.id, audio);

      audio.play().catch(e => console.warn('Local video audio fallback warning:', e));
      audio.onended = () => {
        const isCurrent = runningAudios.get(cue.id) === audio;
        allActiveAudios.delete(audio);
        if (isCurrent) runningAudios.delete(cue.id);
        if (cue._rowEl) {
          cue._rowEl.classList.remove('running');
          const statusIcon = document.getElementById(`status-${cue.id}`);
          if (statusIcon) statusIcon.textContent = '✅';
        }
        if (isCurrent) onMediaCueEnded(cue.id);
      };
    }
  } else if (target.endsWith('.png') || target.endsWith('.jpg') || target.endsWith('.jpeg')) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'STAGE_IMAGE_SHOW',
        src: mediaUrl,
        opacity: 1,
        fadeInDuration: getCueCrossfade(cue)
      }));
    }
  }
}

function playImageCue(cue) {
  if (!cue.fileTarget || cue.fileTarget === '$null') return;
  currentVisualCueId = cue.id;
  const mediaUrl = getMediaUrl(cue.fileTarget);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'STAGE_IMAGE_SHOW',
      src: mediaUrl,
      opacity: 1,
      fadeInDuration: getCueCrossfade(cue)
    }));
  }
}

function executeFadeCue(cue) {
  const isFadeIn = cue.fadeMode === 'fade-in' ||
    (cue.name || '').toLowerCase().includes('fade in') ||
    (cue.name || '').includes('淡入');
  const targetOpacity = isFadeIn ? 1.0 : (cue.targetOpacity !== undefined ? cue.targetOpacity : 0.0);
  const duration = cue.duration || 3.0;
  const stopWhenDone = isFadeIn ? false : (cue.stopTargetWhenDone !== undefined ? cue.stopTargetWhenDone : true);
  // fadeTarget: 'all' (預設，聲音和畫面) / 'audio' (只有聲音) / 'visual' (只有畫面)
  const fadeTarget = cue.fadeTarget === 'audio' || cue.fadeTarget === 'visual' ? cue.fadeTarget : 'all';

  if (fadeTarget !== 'audio' && !isFadeIn && targetOpacity === 0 && stopWhenDone) currentVisualCueId = null;
  if (fadeTarget !== 'audio' && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'STAGE_FADE',
      targetOpacity: targetOpacity,
      duration: duration,
      stopWhenDone: stopWhenDone
    }));
  }

  if (fadeTarget === 'visual') {
    // 只淡化畫面，聲音不動
  } else if (isFadeIn) {
    // Fade in audio: increase volume towards 1.0
    runningAudios.forEach((audio, id) => {
      let currentVol = audio.volume;
      const targetVol = audio._baseVolume !== undefined ? audio._baseVolume : 1.0;
      if (currentVol >= targetVol) return;
      const steps = Math.max(1, Math.floor(duration * 20));
      const step = (targetVol - currentVol) / steps;
      if (audio.paused && allActiveAudios.has(audio)) {
        audio.play().catch(e => console.warn('Audio play failed during fade-in:', e));
      }
      const interval = setInterval(() => {
        // 若已觸發 Panic / Stop，立即終止並註銷計時器，絕不可喚醒已停止聲音
        if (!allActiveAudios.has(audio) || audio.paused) {
          clearInterval(interval);
          activeIntervals.delete(interval);
          return;
        }
        if (audio.volume + step < targetVol) {
          audio.volume += step;
        } else {
          audio.volume = targetVol;
          clearInterval(interval);
          activeIntervals.delete(interval);
        }
      }, 50);
      activeIntervals.add(interval);
    });
  } else {
    // Fade out audio
    // targetCueIds：只淡出這幾個 cue；keepCueIds：這幾個 cue 繼續播，其他都淡出
    const onlyIds = Array.isArray(cue.targetCueIds) && cue.targetCueIds.length ? new Set(cue.targetCueIds) : null;
    const keepIds = Array.isArray(cue.keepCueIds) && cue.keepCueIds.length ? new Set(cue.keepCueIds) : null;
    runningAudios.forEach((audio, id) => {
      if (onlyIds && !onlyIds.has(id)) return;
      if (keepIds && keepIds.has(id)) return;
      let vol = audio.volume;
      const steps = Math.max(1, Math.floor(duration * 20));
      const step = vol / steps;
      const interval = setInterval(() => {
        if (!allActiveAudios.has(audio)) {
          clearInterval(interval);
          activeIntervals.delete(interval);
          return;
        }
        if (audio.volume > step) {
          audio.volume -= step;
        } else {
          audio.volume = 0;
          if (stopWhenDone) {
            audio.pause();
            allActiveAudios.delete(audio);
            runningAudios.delete(id);
          }
          clearInterval(interval);
          activeIntervals.delete(interval);
        }
      }, 50);
      activeIntervals.add(interval);
    });
  }
}

function executeStopCue(cue) {
  resetCueRuns();
  // 1. 清除所有漸層調整排程
  activeIntervals.forEach(id => clearInterval(id));
  activeIntervals.clear();

  // 2. 徹底停止所有音訊
  allActiveAudios.forEach(audio => {
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    } catch (e) {}
  });
  allActiveAudios.clear();
  runningAudios.clear();

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'STAGE_STOP', fadeDuration: 1.0 }));
  }
}

function stopClipEditorPreview() {
  if (typeof window.clipEditorStopPreview === 'function') window.clipEditorStopPreview();
}

function panic() {
  resetCueRuns();
  console.warn('🚨 PANIC TRIGGERED!');
  stopClipEditorPreview();
  // 1. 清除所有計時器與間隔任務
  activeTimers.forEach(id => clearTimeout(id));
  activeTimers.clear();
  clearEndFollows();
  activeIntervals.forEach(id => clearInterval(id));
  activeIntervals.clear();

  // 2. 徹底終止全系統所有 HTMLAudioElement 實例
  allActiveAudios.forEach(audio => {
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    } catch (e) {}
  });
  allActiveAudios.clear();
  runningAudios.clear();

  // 3. 停止試聽與預覽
  if (currentAuditionElement) {
    try {
      currentAuditionElement.pause();
      currentAuditionElement.currentTime = 0;
      currentAuditionElement.src = '';
    } catch (e) {}
    currentAuditionElement = null;
  }
  if (previewVideo) {
    try { previewVideo.pause(); previewVideo.src = ''; } catch (e) {}
  }
  if (auditionPreviewBox) auditionPreviewBox.style.display = 'none';

  // 4. 通知舞台螢幕立即 Panic 歸零
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'STAGE_PANIC' }));
  }

  // 5. 更新所有行 UI
  flatCueList.forEach(c => {
    if (c._rowEl) {
      c._rowEl.classList.remove('running');
      const statusIcon = document.getElementById(`status-${c.id}`);
      if (statusIcon) statusIcon.textContent = '⏹️';
    }
  });
  showToast('🚨 PANIC: 全場緊急煞車！');
}

function stopRunningStateForEmergency() {
  resetCueRuns();
  // 1. 清除所有計時器與間隔任務 (Pre-wait, post-wait, continue, intervals)
  activeTimers.forEach(id => clearTimeout(id));
  activeTimers.clear();
  clearEndFollows();
  activeIntervals.forEach(id => clearInterval(id));
  activeIntervals.clear();

  // 2. 徹底終止全系統所有正在播放的音訊實例
  allActiveAudios.forEach(audio => {
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    } catch (e) {}
  });
  allActiveAudios.clear();
  runningAudios.clear();

  // 3. 停止試聽與預覽
  if (currentAuditionElement) {
    try {
      currentAuditionElement.pause();
      currentAuditionElement.currentTime = 0;
      currentAuditionElement.src = '';
    } catch (e) {}
    currentAuditionElement = null;
  }
  if (previewVideo) {
    try { previewVideo.pause(); previewVideo.src = ''; } catch (e) {}
  }
  if (auditionPreviewBox) auditionPreviewBox.style.display = 'none';

  // 4. 通知舞台螢幕立刻清空先前的畫面殘影 (STAGE_STOP，不影響字幕)
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'STAGE_STOP', fadeDuration: 0 }));
  }

  // 5. 清除所有 Cue 列的 running 執行狀態與圖示
  flatCueList.forEach(c => {
    if (c._rowEl) {
      c._rowEl.classList.remove('running');
      const statusIcon = document.getElementById(`status-${c.id}`);
      if (statusIcon) statusIcon.textContent = '⏸️';
    }
  });
}

function stopAndReset() {
  resetCueRuns();
  stopClipEditorPreview();
  // 1. 清除所有計時器與間隔任務
  activeTimers.forEach(id => clearTimeout(id));
  activeTimers.clear();
  clearEndFollows();
  activeIntervals.forEach(id => clearInterval(id));
  activeIntervals.clear();

  // 2. 徹底終止全系統所有音訊實例
  allActiveAudios.forEach(audio => {
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.src = '';
    } catch (e) {}
  });
  allActiveAudios.clear();
  runningAudios.clear();

  // 3. 停止試聽與預覽
  if (currentAuditionElement) {
    try {
      currentAuditionElement.pause();
      currentAuditionElement.currentTime = 0;
      currentAuditionElement.src = '';
    } catch (e) {}
    currentAuditionElement = null;
  }
  if (previewVideo) {
    try { previewVideo.pause(); previewVideo.src = ''; } catch (e) {}
  }
  if (auditionPreviewBox) auditionPreviewBox.style.display = 'none';

  // 4. 通知舞台螢幕
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'STAGE_PANIC' }));
  }

  // 5. 重設 UI
  flatCueList.forEach(c => {
    if (c._rowEl) {
      c._rowEl.classList.remove('running');
      const statusIcon = document.getElementById(`status-${c.id}`);
      if (statusIcon) statusIcon.textContent = '⏸️';
    }
  });

  // 回到原本的做法：STOP 把畫面和聲音都停掉，舞台自然就是黑的；
  // 不再鎖黑幕，之後按 GO、雙擊 cue、試聽等任何動作都直接播
  liftStageBlackout(true);

  // 停在原本的位置，不跳回第一項
  const here = flatCueList[standbyIndex];
  showToast(here ? `⏹️ 全部停止，停在 ${here.number ? '#' + here.number + ' ' : ''}${here.name || ''}` : '⏹️ 全部停止');
}

function triggerGo() {
  if (standbyIndex < 0 || standbyIndex >= flatCueList.length) return;

  // 待命在標記群組上：GO 它裡面第一個 cue；關掉的 cue 跳過
  const execIdx = findGoIndex(standbyIndex);
  if (execIdx >= flatCueList.length) { showToast('後面沒有可以 GO 的 cue (都關掉了)'); return; }
  if (execIdx !== standbyIndex) setStandbyIndex(execIdx);
  const cueToExecute = flatCueList[standbyIndex];
  liftStageBlackout();

  // GO 就是停掉上一個：取消上一個 GO 還沒跑到的排程 (例如延遲才出的畫面)，
  // 並把上一個 GO 的列標成已結束 (聲音、畫面的淡出由這個 GO 的淡化處理)
  activeTimers.forEach(id => clearTimeout(id));
  activeTimers.clear();
  pendingCues.clear();
  clearEndFollows();
  flatCueList.forEach(c => {
    if (c._rowEl && c._rowEl.classList.contains('running')) {
      c._rowEl.classList.remove('running');
      const statusIcon = document.getElementById(`status-${c.id}`);
      if (statusIcon) statusIcon.textContent = '✅';
    }
  });

  executeCue(cueToExecute);

  const nextIdx = findGoIndex(getNextExecutableIndex(standbyIndex));
  if (nextIdx < flatCueList.length) {
    setStandbyIndex(nextIdx);
  }
}

btnGo.addEventListener('click', triggerGo);

btnPanic.addEventListener('click', panic);
btnStop.addEventListener('click', stopAndReset);

// Audition Controls
let isAuditioning = false;
let currentAuditionElement = null; // HTMLAudioElement or HTMLVideoElement

function stopAudition() {
  if (currentAuditionElement) {
    try {
      currentAuditionElement.pause();
      currentAuditionElement.currentTime = 0;
    } catch (e) {}
    currentAuditionElement = null;
  }
  isAuditioning = false;
  if (btnCueAudition) {
    btnCueAudition.textContent = '▶️ 試聽';
    btnCueAudition.classList.remove('btn-audition-active');
  }
  if (btnInspAudition) {
    btnInspAudition.textContent = '▶️ 試聽選取 Cue';
    btnInspAudition.classList.remove('btn-audition-active');
  }
  if (auditionPreviewBox) {
    if (previewVideo) {
      try { previewVideo.pause(); previewVideo.src = ''; } catch (e) {}
    }
    auditionPreviewBox.style.display = 'none';
  }
  runningAudios.forEach(a => {
    try { a.pause(); } catch (e) {}
  });
  runningAudios.clear();
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'STAGE_PANIC' }));
  }
}

function auditionCue(cue) {
  if (!cue) return;

  if (isAuditioning) {
    stopAudition();
    showToast('⏹️ 已停止試聽');
    return;
  }

  getAudioContext();
  stopAudition();
  liftStageBlackout(); // 試聽要看得到舞台畫面

  const target = (cue.fileTarget || '').trim();
  const lower = target.toLowerCase();

  // If cue is a GroupCue and has children, and no fileTarget: run children immediately
  if (cue.type === 'GroupCue' && cue.children && cue.children.length > 0 && (!target || target === '$null')) {
    isAuditioning = true;
    if (btnCueAudition) {
      btnCueAudition.textContent = '⏹️ 停止試聽';
      btnCueAudition.classList.add('btn-audition-active');
    }
    if (btnInspAudition) {
      btnInspAudition.textContent = '⏹️ 停止試聽';
      btnInspAudition.classList.add('btn-audition-active');
    }
    cue.children.forEach(child => runCueAction(child));
    showToast(`▶️ 試聽群組: ${cue.name || '未命名'}`);
    return;
  }

  if (!target || target === '$null') {
    showToast('⚠️ 此 Cue 尚未設定素材檔案，無法試聽');
    return;
  }

  const mediaUrl = getMediaUrl(target);
  isAuditioning = true;
  if (btnCueAudition) {
    btnCueAudition.textContent = '⏹️ 停止試聽';
    btnCueAudition.classList.add('btn-audition-active');
  }
  if (btnInspAudition) {
    btnInspAudition.textContent = '⏹️ 停止試聽';
    btnInspAudition.classList.add('btn-audition-active');
  }

  const isVideo = (cue.type === 'VideoCue' || lower.endsWith('.mp4') || lower.endsWith('.mov') || lower.endsWith('.webm')) && cue.type !== 'ImageCue';
  const isImage = cue.type === 'ImageCue' || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp') || lower.endsWith('.bmp') || lower.endsWith('.svg');

  // Push to stage screen if stage is open
  if (ws && ws.readyState === WebSocket.OPEN) {
    if (isVideo) {
      ws.send(JSON.stringify({
        type: 'STAGE_VIDEO_PLAY',
        src: mediaUrl,
        opacity: 1,
        fadeInDuration: 0,
        clip: CueClip.getClipEdit(cue)
      }));
    } else if (isImage) {
      ws.send(JSON.stringify({
        type: 'STAGE_IMAGE_SHOW',
        src: mediaUrl,
        opacity: 1,
        fadeInDuration: 0
      }));
    }
  }

  if (isVideo) {
    // Show mini monitor preview box and play video with unmuted audio locally in console
    if (auditionPreviewBox && previewVideo) {
      auditionPreviewBox.style.display = 'flex';
      previewVideo.style.display = 'block';
      if (previewImage) previewImage.style.display = 'none';
      if (previewTitle) previewTitle.textContent = `🎬 監視預覽: ${cue.name || target}`;

      const clipUrl = CueClip.withStartFragment(mediaUrl, CueClip.getClipEdit(cue));
      previewVideo.src = clipUrl;
      attachCueClip(previewVideo, cue);
      previewVideo._auditionCueId = cue.id;
      previewVideo.play().catch(e => {
        console.warn('Video preview play warning:', e);
        const audio = new Audio(clipUrl);
        attachCueClip(audio, cue);
        audio._auditionCueId = cue.id;
        audio.onended = () => stopAudition();
        audio.play().catch(() => {});
        currentAuditionElement = audio;
      });
      currentAuditionElement = previewVideo;

      previewVideo.onended = () => stopAudition();
    } else {
      const audio = new Audio(CueClip.withStartFragment(mediaUrl, CueClip.getClipEdit(cue)));
      attachCueClip(audio, cue);
      audio._auditionCueId = cue.id;
      audio.play().catch(e => console.warn('Audio play error:', e));
      currentAuditionElement = audio;
      audio.onended = () => stopAudition();
    }
    showToast(`▶️ 正在試聽/預覽視訊: ${cue.name || target}`);
  }
  else if (isImage) {
    if (auditionPreviewBox && previewImage) {
      auditionPreviewBox.style.display = 'flex';
      if (previewVideo) { previewVideo.style.display = 'none'; previewVideo.src = ''; }
      previewImage.style.display = 'block';
      previewImage.src = mediaUrl;
      if (previewTitle) previewTitle.textContent = `🖼️ 圖片預覽: ${cue.name || target}`;
    }
    showToast(`🖼️ 正在預覽圖片: ${cue.name || target}`);
  }
  else {
    // Audio file playback
    if (auditionPreviewBox) auditionPreviewBox.style.display = 'none';
    const audio = new Audio(CueClip.withStartFragment(mediaUrl, CueClip.getClipEdit(cue)));
    attachCueClip(audio, cue);
    audio._auditionCueId = cue.id;
    audio.play().catch(e => console.warn('Audio play error:', e));
    currentAuditionElement = audio;
    audio.onended = () => stopAudition();
    showToast(`🎵 正在試聽音訊: ${cue.name || target}`);
  }
}

if (btnCueAudition) btnCueAudition.addEventListener('click', () => {
  auditionCue(flatCueList[standbyIndex]);
});

if (btnInspAudition) {
  btnInspAudition.addEventListener('click', () => {
    auditionCue(flatCueList[standbyIndex]);
  });
}

if (btnCueAuditionStop) btnCueAuditionStop.addEventListener('click', () => {
  stopAudition();
  showToast('⏹️ 停止試聽');
});

if (btnClosePreview) {
  btnClosePreview.addEventListener('click', () => {
    stopAudition();
  });
}

// Keyboard Navigation & Shortcuts
window.addEventListener('keydown', (e) => {
  // If typing in input fields, handle Ctrl+S only
  const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);

  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
    e.preventDefault();
    saveProjectToServer();
    return;
  }

  // 素材剪輯視窗開著時，鍵盤交給剪輯視窗 (避免 Delete 刪掉 Cue、空白鍵 GO)
  if (typeof window.isClipEditorOpen === 'function' && window.isClipEditorOpen()) return;

  if (isTyping) return;

  if (currentMode === 'show') {
    // Show Mode Shortcuts
    if (e.code === 'Space') {
      e.preventDefault();
      triggerGo();
    }
    else if (e.code === 'ArrowDown') {
      e.preventDefault();
      setStandbyIndex(Math.min(flatCueList.length - 1, standbyIndex + 1));
    }
    else if (e.code === 'ArrowUp') {
      e.preventDefault();
      setStandbyIndex(Math.max(0, standbyIndex - 1));
    }
    // 🎭 即時字幕換行與推進 (單人執台快捷鍵: PageDown 下一句, PageUp 上一句)
    else if (e.code === 'PageDown') {
      e.preventDefault();
      mainSubGo();
    }
    else if (e.code === 'PageUp') {
      e.preventDefault();
      mainSubBack();
    }
    else if (e.code === 'Backslash' || e.code === 'Backquote') {
      e.preventDefault();
      mainSubToggleBlank();
    }
    else if (e.code === 'Escape') {
      // Esc = STOP (全部停止＋黑幕，按 GO 解除)；Shift+Esc = PANIC
      e.preventDefault();
      if (e.repeat) return;
      if (e.shiftKey) panic();
      else stopAndReset();
    }
  } else {
    if (e.code === 'Escape' && !e.repeat && !document.querySelector('.modal-backdrop[style*="flex"]')) {
      e.preventDefault();
      if (e.shiftKey) panic(); else stopAndReset();
      return;
    }
    // Edit Mode Shortcuts
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
      e.preventDefault();
      duplicateSelectedCue();
    }
    else if (e.code === 'Delete' || e.code === 'Backspace') {
      e.preventDefault();
      deleteSelectedCue();
    }
    else if (e.altKey && e.code === 'ArrowUp') {
      e.preventDefault();
      moveCueUp();
    }
    else if (e.altKey && e.code === 'ArrowDown') {
      e.preventDefault();
      moveCueDown();
    }
    else if (e.code === 'ArrowDown') {
      e.preventDefault();
      setStandbyIndex(Math.min(flatCueList.length - 1, standbyIndex + 1));
    }
    else if (e.code === 'ArrowUp') {
      e.preventDefault();
      setStandbyIndex(Math.max(0, standbyIndex - 1));
    }
    else if (e.code === 'Space') {
      e.preventDefault();
      // Space in edit mode: audition
      const cue = flatCueList[standbyIndex];
      if (cue) auditionCue(cue);
    }
  }
});

// Utility
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// =============================================================================
// 🎭 即時字幕整合播控模組 (Integrated Live Subtitles Panel System)
// =============================================================================

let mainSubScript = [];
let mainSubIndex = -1;
let mainSubVisible = false;

const panelSubProgress = document.getElementById('panel-sub-progress');
const panelSubFileInput = document.getElementById('panel-sub-file-input');
const panelSubPrevText = document.getElementById('panel-sub-prev-text');
const panelSubOnAirBox = document.getElementById('panel-sub-onair-box');
const panelSubOnAirBadge = document.getElementById('panel-sub-onair-badge');
const panelSubCurrentMain = document.getElementById('panel-sub-current-main');
const panelSubCurrentSub = document.getElementById('panel-sub-current-sub');
const panelSubNextText = document.getElementById('panel-sub-next-text');
const panelSubScriptList = document.getElementById('panel-sub-script-list');
const panelSubGoBtn = document.getElementById('panel-sub-go-btn');
const panelSubBlankBtn = document.getElementById('panel-sub-blank-btn');
const panelSubBlankLabel = document.getElementById('panel-sub-blank-label');
const panelSubBackBtn = document.getElementById('panel-sub-back-btn');

function renderSubScriptList() {
  if (!panelSubScriptList) return;
  panelSubScriptList.innerHTML = '';

  mainSubScript.forEach((item, idx) => {
    const itemEl = document.createElement('div');
    itemEl.className = 'sub-panel-item';
    itemEl.id = `sub-item-${idx}`;

    if (item.align === 'right') {
      itemEl.classList.add('lyrics-right-item');
    } else if (item.align === 'left') {
      itemEl.classList.add('lyrics-left-item');
    }

    const linesHtml = escapeHtml(item.text).split('\n').join('<br/>');

    let badgeHtml = '';
    if (item.align === 'right') {
      badgeHtml = '<span class="sub-tag-align-right">[歌詞靠右]</span>';
    } else if (item.align === 'left') {
      badgeHtml = '<span class="sub-tag-align-left">[歌詞靠左]</span>';
    }

    itemEl.innerHTML = `
      <div class="sub-item-idx">${idx + 1}</div>
      <div class="sub-item-body">
        <div class="sub-item-txt">
          ${badgeHtml}${linesHtml}
        </div>
      </div>
    `;

    itemEl.title = '雙擊此台詞立刻播放 (緊急處置)';

    // 點擊任意行跳轉台詞
    itemEl.addEventListener('click', () => {
      mainSubJumpTo(idx);
    });

    // 雙擊任意字幕行：立刻播放的臨時緊急處置
    itemEl.addEventListener('dblclick', () => {
      mainSubJumpTo(idx);
    });

    panelSubScriptList.appendChild(itemEl);
  });

  updateMainSubHUD();
}

function updateMainSubHUD() {
  if (panelSubProgress) {
    panelSubProgress.textContent = `進度: ${mainSubIndex >= 0 ? mainSubIndex + 1 : 0} / ${mainSubScript.length}`;
  }

  // 清除舊高亮
  if (panelSubScriptList) {
    panelSubScriptList.querySelectorAll('.sub-panel-item').forEach(el => {
      el.classList.remove('current', 'next-up');
    });
  }

  // 上一句
  if (panelSubPrevText) {
    if (mainSubIndex > 0 && mainSubScript[mainSubIndex - 1]) {
      const prevLine = mainSubScript[mainSubIndex - 1].text.split('\n')[0];
      panelSubPrevText.textContent = `${mainSubIndex}. ${prevLine}`;
    } else {
      panelSubPrevText.textContent = '（無上一句）';
    }
  }

  // 當前句 (ON-AIR)
  const cur = mainSubScript[mainSubIndex];
  if (cur) {
    if (panelSubCurrentMain) {
      panelSubCurrentMain.textContent = cur.text;
    }
    if (panelSubCurrentSub) {
      panelSubCurrentSub.style.display = 'none';
    }

    // 當前行滾動並高亮
    const curEl = document.getElementById(`sub-item-${mainSubIndex}`);
    if (curEl) {
      curEl.classList.add('current');
      curEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  } else {
    if (panelSubCurrentMain) {
      panelSubCurrentMain.textContent = mainSubScript.length > 0 ? '請按 [PageDown] 開始' : '請載入字幕檔 (.txt)';
    }
    if (panelSubCurrentSub) panelSubCurrentSub.style.display = 'none';
  }

  // 下一句
  const nextIdx = mainSubIndex + 1;
  if (panelSubNextText) {
    if (nextIdx < mainSubScript.length && mainSubScript[nextIdx]) {
      const nextLine = mainSubScript[nextIdx].text.split('\n')[0];
      panelSubNextText.textContent = `${nextIdx + 1}. ${nextLine}`;
      const nextEl = document.getElementById(`sub-item-${nextIdx}`);
      if (nextEl) nextEl.classList.add('next-up');
    } else {
      panelSubNextText.textContent = '-- 全劇終 --';
    }
  }

  // 狀態徽章與卡片邊框 (區分 一般居中 vs [歌詞靠右] vs [歌詞靠左])
  if (mainSubVisible && cur) {
    if (panelSubOnAirBox) {
      panelSubOnAirBox.classList.remove('blank', 'align-right-mode', 'align-left-mode');
      panelSubOnAirBox.classList.add('active');
      if (cur.align === 'right') {
        panelSubOnAirBox.classList.add('align-right-mode');
      } else if (cur.align === 'left') {
        panelSubOnAirBox.classList.add('align-left-mode');
      }
    }
    if (panelSubOnAirBadge) {
      panelSubOnAirBadge.className = 'badge-onair live';
      if (cur.align === 'right') {
        panelSubOnAirBadge.textContent = 'ON-AIR [歌詞靠右]';
      } else if (cur.align === 'left') {
        panelSubOnAirBadge.textContent = 'ON-AIR [歌詞靠左]';
      } else {
        panelSubOnAirBadge.textContent = 'ON-AIR';
      }
    }
    if (panelSubBlankLabel) panelSubBlankLabel.textContent = 'BLANK 黑幕';
  } else {
    if (panelSubOnAirBox) {
      panelSubOnAirBox.classList.add('blank');
      panelSubOnAirBox.classList.remove('active', 'align-right-mode', 'align-left-mode');
    }
    if (panelSubOnAirBadge) {
      panelSubOnAirBadge.className = 'badge-onair blank-mode';
      panelSubOnAirBadge.textContent = 'BLANK';
    }
    if (panelSubBlankLabel) panelSubBlankLabel.textContent = 'TAKE 亮出';
  }
}

function mainSubGo() {
  if (!subtitlesEnabled) return;
  if (mainSubScript.length === 0) return;
  if (mainSubIndex < mainSubScript.length - 1) {
    mainSubIndex++;
    sendMainSubShow(mainSubIndex);
    mainSubVisible = true;
    updateMainSubHUD();
  }
}

function mainSubBack() {
  if (!subtitlesEnabled) return;
  if (mainSubScript.length === 0) return;
  if (mainSubIndex > 0) {
    mainSubIndex--;
    sendMainSubShow(mainSubIndex);
    mainSubVisible = true;
    updateMainSubHUD();
  }
}

function mainSubJumpTo(idx) {
  if (!subtitlesEnabled) return;
  if (idx < 0 || idx >= mainSubScript.length) return;
  mainSubIndex = idx;
  sendMainSubShow(mainSubIndex);
  mainSubVisible = true;
  updateMainSubHUD();
}

function mainSubToggleBlank() {
  if (!subtitlesEnabled) return;
  if (mainSubScript.length === 0 || mainSubIndex < 0) return;
  const cur = mainSubScript[mainSubIndex];
  if (mainSubVisible) {
    sendMainSubClear();
    mainSubVisible = false;
  } else {
    if (cur) {
      sendMainSubShow(mainSubIndex);
      mainSubVisible = true;
    }
  }
  updateMainSubHUD();
}

function mainSubClear() {
  sendMainSubClear();
  mainSubVisible = false;
  updateMainSubHUD();
}

function sendMainSubShow(idx) {
  if (!subtitlesEnabled) return;
  const line = mainSubScript[idx];
  if (!line) return;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'SUBTITLE_SHOW',
      index: idx,
      text: line.text,
      align: line.align || (isLyricsText(line.text) ? 'right' : 'center')
    }));
  }
}

function sendMainSubClear() {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'SUBTITLE_CLEAR' }));
  }
}

function sendMainSubLoad(newScript) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'SUBTITLE_LOAD',
      script: newScript
    }));
  }
}

function parseScriptLines(rawText) {
  if (!rawText) return [];
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  const parsed = [];
  const hasParagraphs = /\r?\n\s*\r?\n/.test(cleaned);
  const blocks = hasParagraphs ? cleaned.split(/\r?\n\s*\r?\n/) : cleaned.split(/\r?\n/);

  blocks.forEach(block => {
    let blockText = block.trim();
    if (!blockText) return;

    let align = 'center';
    let isLyrics = false;

    if (/(\[|【)歌詞靠右(\]|】)/.test(blockText)) {
      align = 'right';
      isLyrics = true;
      blockText = blockText.replace(/(\[|【)歌詞靠右(\]|】)/g, '').trim();
    } else if (/(\[|【)歌詞靠左(\]|】)/.test(blockText)) {
      align = 'left';
      isLyrics = true;
      blockText = blockText.replace(/(\[|【)歌詞靠左(\]|】)/g, '').trim();
    }

    const lines = blockText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return;

    parsed.push({
      text: lines.join('\n'),
      align,
      isLyrics
    });
  });

  return parsed;
}

function loadScriptIntoMain(rawText, sourceName = '') {
  const parsed = parseScriptLines(rawText);
  if (parsed.length === 0) {
    showToast('⚠️ 未解析到有效台詞行！');
    return;
  }
  mainSubScript = parsed;
  mainSubIndex = -1;
  mainSubVisible = false;
  sendMainSubLoad(mainSubScript);
  renderSubScriptList();
  showToast(`已成功載入劇本 (${sourceName}): 共 ${mainSubScript.length} 句`);
}

// 檔案載入事件
if (panelSubFileInput) {
  panelSubFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      loadScriptIntoMain(evt.target.result, file.name);
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  });
}

// 按鈕事件綁定
if (panelSubGoBtn) panelSubGoBtn.addEventListener('click', mainSubGo);
if (panelSubBlankBtn) panelSubBlankBtn.addEventListener('click', mainSubToggleBlank);
if (panelSubBackBtn) panelSubBackBtn.addEventListener('click', mainSubBack);

// =============================================================================
// ⬛ 舊版的「STOP 黑幕鎖」已拿掉；這裡只負責把舞台上可能殘留的黑幕清掉
// =============================================================================
let stageBlackoutOn = false;
function setStageBlackout(on) {
  stageBlackoutOn = !!on;
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'STAGE_BLACKOUT', on: stageBlackoutOn }));
  }
  let pill = document.getElementById('blackout-pill');
  if (!pill) {
    const host = document.querySelector('.status-info');
    if (!host) return;
    pill = document.createElement('div');
    pill.id = 'blackout-pill';
    pill.className = 'status-pill blackout-pill';
    pill.textContent = '⬛ 黑幕中：按 GO 解除';
    host.insertBefore(pill, host.firstChild);
  }
  pill.style.display = stageBlackoutOn ? '' : 'none';
}
function liftStageBlackout(force) {
  if (stageBlackoutOn || force) setStageBlackout(false);
}

// =============================================================================
// 新增 Cue 的位置：加在選取的上面或下面 (選第 1 個 + 上面 = 加在最前面)
// =============================================================================
let addCueAbove = false;
try { addCueAbove = localStorage.getItem('cuemaster.addAbove') === '1'; } catch (e) {}
const btnAddPosAbove = document.getElementById('btn-add-pos-above');
const btnAddPosBelow = document.getElementById('btn-add-pos-below');
function applyAddPosition(above) {
  addCueAbove = !!above;
  try { localStorage.setItem('cuemaster.addAbove', addCueAbove ? '1' : '0'); } catch (e) {}
  if (btnAddPosAbove) btnAddPosAbove.classList.toggle('on', addCueAbove);
  if (btnAddPosBelow) btnAddPosBelow.classList.toggle('on', !addCueAbove);
}
applyAddPosition(addCueAbove);
if (btnAddPosAbove) btnAddPosAbove.addEventListener('click', (e) => { e.stopPropagation(); applyAddPosition(true); });
if (btnAddPosBelow) btnAddPosBelow.addEventListener('click', (e) => { e.stopPropagation(); applyAddPosition(false); });

// =============================================================================
// 多選 (編輯模式 Shift+點選，同一層) 與「包成標記群組」「解散群組」
// =============================================================================
const multiSelIds = new Set();
function findCueById(id, node = projectData ? projectData.rootCue : null) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const ch of (node.children || [])) {
    const hit = findCueById(id, ch);
    if (hit) return hit;
  }
  return null;
}
function clearMultiSelect() {
  multiSelIds.forEach(id => {
    const c = flatCueList.find(x => x.id === id);
    if (c && c._rowEl) c._rowEl.classList.remove('multi-selected');
  });
  multiSelIds.clear();
}
// Shift+點選：從目前選取的拉到點的這一個 (同一層就選同一層，不同層就照清單順序全選)
function selectRangeTo(cue) {
  const anchor = flatCueList[standbyIndex];
  const idx = flatCueList.indexOf(cue);
  if (!anchor || idx === -1) { clearMultiSelect(); setStandbyIndex(idx); return; }
  let range;
  if (anchor._parent === cue._parent) {
    const { siblings } = getCueParentAndSiblings(anchor);
    const a = siblings.indexOf(anchor), b = siblings.indexOf(cue);
    range = siblings.slice(Math.min(a, b), Math.max(a, b) + 1);
  } else {
    const a = flatCueList.indexOf(anchor);
    range = flatCueList.slice(Math.min(a, idx), Math.max(a, idx) + 1);
  }
  clearMultiSelect();
  range.forEach(c => {
    multiSelIds.add(c.id);
    if (c._rowEl) c._rowEl.classList.add('multi-selected');
  });
}

// Ctrl+點選：一個一個加進 / 拿出多選
function toggleMultiSelect(cue) {
  const anchor = flatCueList[standbyIndex];
  if (multiSelIds.size === 0 && anchor && anchor !== cue) {
    multiSelIds.add(anchor.id);
    if (anchor._rowEl) anchor._rowEl.classList.add('multi-selected');
  }
  if (multiSelIds.has(cue.id)) {
    multiSelIds.delete(cue.id);
    if (cue._rowEl) cue._rowEl.classList.remove('multi-selected');
  } else {
    multiSelIds.add(cue.id);
    if (cue._rowEl) cue._rowEl.classList.add('multi-selected');
  }
}

// 目前選取的 cue (多選時全部，否則就是待命的這一個)，照清單順序；
// 群組和它裡面的子項都選到時只算群組
function getSelectedCues() {
  let list = multiSelIds.size ? flatCueList.filter(c => multiSelIds.has(c.id)) : [flatCueList[standbyIndex]].filter(Boolean);
  const ids = new Set(list.map(c => c.id));
  return list.filter(c => {
    for (let p = c._parent; p; p = p._parent) if (ids.has(p.id)) return false;
    return true;
  });
}

function newCueId() {
  return `cue_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
}

function wrapSelectionInMarkGroup() {
  const sel = flatCueList[standbyIndex];
  if (!sel) return;
  const { siblings } = getCueParentAndSiblings(sel);
  let items = siblings.filter(c => multiSelIds.has(c.id));
  if (!items.length) items = [sel];
  const at = siblings.indexOf(items[0]);
  const group = {
    id: newCueId(), type: 'GroupCue', number: '', name: '標記群組',
    preWait: 0, duration: 0, postWait: 0, continueMode: 0, groupMode: 1,
    markOnly: true, fileTarget: '', children: []
  };
  items.forEach(c => siblings.splice(siblings.indexOf(c), 1));
  group.children = items;
  siblings.splice(at, 0, group);
  clearMultiSelect();
  buildCueList(false);
  const gi = flatCueList.indexOf(group);
  if (gi !== -1) setStandbyIndex(gi);
  showToast(`🏷️ 已把 ${items.length} 個 Cue 包成標記群組 (不影響播放)，雙擊可改名`);
}

function ungroupSelected() {
  const sel = flatCueList[standbyIndex];
  if (!sel || sel.type !== 'GroupCue') { showToast('請先選一個群組'); return; }
  const kids = sel.children || [];
  if (!confirm(`解散群組「${sel.name || '未命名'}」？裡面的 ${kids.length} 個 Cue 會留在原位置，只拿掉群組框。`)) return;
  const { siblings } = getCueParentAndSiblings(sel);
  const at = siblings.indexOf(sel);
  siblings.splice(at, 1, ...kids);
  buildCueList(false);
  const first = kids[0] ? flatCueList.indexOf(kids[0]) : Math.min(at, flatCueList.length - 1);
  if (first >= 0) setStandbyIndex(first);
  showToast('📤 已解散群組');
}
const btnCueWrapMark = document.getElementById('btn-cue-wrap-mark');
if (btnCueWrapMark) btnCueWrapMark.addEventListener('click', wrapSelectionInMarkGroup);
const btnCueUngroup = document.getElementById('btn-cue-ungroup');
if (btnCueUngroup) btnCueUngroup.addEventListener('click', ungroupSelected);

// =============================================================================
// 拖拉：編輯模式可以直接拖 cue 排順序 (拖到群組中間 = 放進群組)，
//       也可以把檔案從檔案總管直接拖進清單
// =============================================================================
let dragCueId = null;

function isFileDrag(e) {
  const t = e.dataTransfer && e.dataTransfer.types;
  return !!t && Array.from(t).includes('Files');
}

function isDescendant(node, maybeChild) {
  if (!node || !node.children) return false;
  return node.children.some(c => c === maybeChild || isDescendant(c, maybeChild));
}

function dropPositionFor(e, row, cue) {
  const r = row.getBoundingClientRect();
  const f = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
  if (cue.type === 'GroupCue') {
    if (f < 0.3) return 'before';
    const open = cue.children && cue.children.length && (!cue._collapsed || isMarkGroup(cue));
    if (open) return 'into-first';
    return f > 0.7 ? 'after' : 'into';
  }
  return f < 0.5 ? 'before' : 'after';
}

function clearDropMarks() {
  document.querySelectorAll('.drop-before, .drop-after, .drop-into').forEach(el => {
    el.classList.remove('drop-before', 'drop-after', 'drop-into');
  });
}

function markDrop(row, pos) {
  clearDropMarks();
  if (pos === 'before') row.classList.add('drop-before');
  else if (pos === 'after') row.classList.add('drop-after');
  else row.classList.add('drop-into');
}

// 把 node 放到 target 的 pos (before / after / into / into-first)；target 為 null = 放到清單最後
function placeCueAt(node, target, pos) {
  if (!target) {
    topLevelList().push(node);
    return true;
  }
  if (pos === 'into' || pos === 'into-first') {
    if (!target.children) target.children = [];
    if (pos === 'into') target.children.push(node); else target.children.unshift(node);
    target._collapsed = false;
    return true;
  }
  const { siblings } = getCueParentAndSiblings(target);
  const i = siblings.indexOf(target);
  if (i === -1) { siblings.push(node); return true; }
  siblings.splice(pos === 'before' ? i : i + 1, 0, node);
  return true;
}

function moveCueTo(dragId, target, pos) {
  const node = flatCueList.find(c => c.id === dragId) || findCueById(dragId);
  if (!node || node === target) return;
  if (target && isDescendant(node, target)) { showToast('不能把群組拖進它自己裡面'); return; }
  const from = getCueParentAndSiblings(node).siblings;
  const i = from.indexOf(node);
  if (i === -1) return;
  from.splice(i, 1);
  placeCueAt(node, target, pos);
  clearMultiSelect();
  buildCueList(false);
  const ni = flatCueList.indexOf(node);
  if (ni !== -1) setStandbyIndex(ni);
}

function initRowDrag(row, cue) {
  row.draggable = currentMode === 'edit';
  row.addEventListener('dragstart', (e) => {
    if (currentMode !== 'edit' || barPressed) { e.preventDefault(); return; }
    dragCueId = cue.id;
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/x-cue-id', cue.id); } catch (err) {}
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => {
    dragCueId = null;
    row.classList.remove('dragging');
    clearDropMarks();
  });
  row.addEventListener('dragover', (e) => {
    const files = isFileDrag(e);
    if (!files && !dragCueId) return;
    e.preventDefault();
    e.stopPropagation();
    if (currentMode !== 'edit') { e.dataTransfer.dropEffect = 'none'; return; }
    e.dataTransfer.dropEffect = files ? 'copy' : 'move';
    markDrop(row, dropPositionFor(e, row, cue));
  });
  row.addEventListener('drop', (e) => {
    const files = isFileDrag(e);
    if (!files && !dragCueId) return;
    e.preventDefault();
    e.stopPropagation();
    const pos = dropPositionFor(e, row, cue);
    clearDropMarks();
    if (currentMode !== 'edit') { showToast('請先切到 ✏️ 專案編輯 再拖拉'); return; }
    if (files) importDroppedFiles(e.dataTransfer.files, cue, pos);
    else if (dragCueId) moveCueTo(dragCueId, cue, pos);
    dragCueId = null;
  });
}

// 清單空白處：放到最後
cueListContainer.addEventListener('dragover', (e) => {
  if (!isFileDrag(e) && !dragCueId) return;
  e.preventDefault();
  if (currentMode !== 'edit') { e.dataTransfer.dropEffect = 'none'; return; }
  e.dataTransfer.dropEffect = isFileDrag(e) ? 'copy' : 'move';
  clearDropMarks();
});
cueListContainer.addEventListener('drop', (e) => {
  if (!isFileDrag(e) && !dragCueId) return;
  e.preventDefault();
  clearDropMarks();
  if (currentMode !== 'edit') { showToast('請先切到 ✏️ 專案編輯 再拖拉'); return; }
  if (!projectData) { showToast('請先開啟或新增專案'); return; }
  if (isFileDrag(e)) importDroppedFiles(e.dataTransfer.files, null, 'end');
  else if (dragCueId) moveCueTo(dragCueId, null, 'end');
  dragCueId = null;
});
// 檔案拖到視窗其他地方：不要讓程式把檔案打開 (會蓋掉控制台)
window.addEventListener('dragover', (e) => { if (isFileDrag(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (isFileDrag(e)) e.preventDefault(); });

const DROP_AUDIO = /\.(wav|mp3|m4a|aac)$/i;
const DROP_VIDEO = /\.(mp4|mov|webm)$/i;
const DROP_IMAGE = /\.(png|jpe?g|webp|bmp|svg)$/i;

async function importDroppedFiles(fileList, target, pos) {
  if (!projectData) { showToast('請先開啟或新增專案'); return; }
  const files = Array.from(fileList || []).filter(f => DROP_AUDIO.test(f.name) || DROP_VIDEO.test(f.name) || DROP_IMAGE.test(f.name));
  const skipped = (fileList ? fileList.length : 0) - files.length;
  if (!files.length) { showToast('⚠️ 只能拖聲音 (wav/mp3/m4a/aac)、影片 (mp4/mov/webm) 或圖片檔'); return; }

  const native = window.cueMasterNative && typeof window.cueMasterNative.getPathForFile === 'function';
  const paths = files.map(f => native ? window.cueMasterNative.getPathForFile(f) : '');
  let results = [];
  if (paths.every(p => p)) {
    try {
      const check = await (await fetch('/api/media/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths, copy: false })
      })).json();
      results = check.results || [];
      const outside = results.filter(r => r && !r.inside);
      if (outside.length) {
        const ok = confirm(`${outside.length} 個檔案不在素材資料夾裡。\n要複製到素材資料夾裡的「拖入的素材」資料夾嗎？\n(選「取消」就只加入在素材資料夾裡的檔案)`);
        if (ok) {
          showToast('📥 複製檔案中…', 10000);
          const done = await (await fetch('/api/media/import', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ paths, copy: true })
          })).json();
          results = done.results || [];
        } else {
          results = results.map(r => (r && r.inside ? r : null));
        }
      }
    } catch (e) {
      showToast('⚠️ 無法讀取拖進來的檔案位置');
      return;
    }
  } else {
    // 不是在 Cue Master 程式裡 (例如瀏覽器)：用檔名到素材資料夾裡找
    await refreshMediaFiles();
    results = files.map(f => {
      const hits = mediaFilesList.filter(m => m.name === f.name);
      return hits.length === 1 ? { inside: true, rel: hits[0].path } : null;
    });
  }

  const created = [];
  let anchor = target;
  let anchorPos = pos === 'end' ? null : pos;
  files.forEach((f, i) => {
    const r = results[i];
    if (!r || !r.rel) return;
    const type = DROP_AUDIO.test(f.name) ? 'SoundCue' : DROP_VIDEO.test(f.name) ? 'VideoCue' : 'ImageCue';
    const cue = {
      id: newCueId(), type, number: '', name: f.name.replace(/\.[^.]+$/, ''),
      preWait: 0, duration: 0, postWait: 0, continueMode: 0, groupMode: 1,
      fileTarget: r.rel, children: []
    };
    if (!anchor) placeCueAt(cue, null, 'end');
    else placeCueAt(cue, anchor, anchorPos);
    // 下一個檔案接在這一個後面，保持拖進來的順序
    anchor = cue;
    anchorPos = 'after';
    created.push(cue);
  });
  if (!created.length) { showToast('⚠️ 沒有加入任何檔案 (找不到檔案或沒有複製)'); return; }
  buildCueList(false);
  const ni = flatCueList.indexOf(created[0]);
  if (ni !== -1) setStandbyIndex(ni);
  refreshMediaFiles().catch(() => {});
  const miss = files.length - created.length;
  showToast(`📥 已加入 ${created.length} 個 Cue${miss ? `，${miss} 個沒加入` : ''}${skipped ? `，${skipped} 個不是影音圖片檔` : ''}`, 5000);
}

// =============================================================================
// 群組外框顏色 (一般群組與標記群組各自可選)
// =============================================================================
const rowGroupColor = document.getElementById('row-group-color');
const editGroupColor = document.getElementById('edit-group-color');
const btnGroupColorReset = document.getElementById('btn-group-color-reset');
function updateGroupColorRow(cue) {
  if (!rowGroupColor) return;
  const show = !!cue && cue.type === 'GroupCue';
  rowGroupColor.style.display = show ? 'flex' : 'none';
  if (!show) return;
  if (document.activeElement !== editGroupColor) {
    editGroupColor.value = groupBoxColor(cue) || (isMarkGroup(cue) ? DEFAULT_MARK_COLOR : DEFAULT_GROUP_COLOR);
  }
}
function applyGroupColor(cue) {
  if (cue && cue._boxEl) {
    const c = groupBoxColor(cue);
    if (c) { cue._boxEl.style.setProperty('--box-color', c); cue._boxEl.style.setProperty('--box-name-color', c); }
    else { cue._boxEl.style.removeProperty('--box-color'); cue._boxEl.style.removeProperty('--box-name-color'); }
  }
}
if (editGroupColor) editGroupColor.addEventListener('input', () => {
  const cue = flatCueList[standbyIndex];
  if (!cue || cue.type !== 'GroupCue') return;
  cue.groupColor = editGroupColor.value;
  applyGroupColor(cue);
});
if (btnGroupColorReset) btnGroupColorReset.addEventListener('click', () => {
  const cue = flatCueList[standbyIndex];
  if (!cue || cue.type !== 'GroupCue') return;
  delete cue.groupColor;
  applyGroupColor(cue);
  updateGroupColorRow(cue);
});

// =============================================================================
// 🔁 影片循環播放 (cue.loop)
// =============================================================================
const rowVideoLoop = document.getElementById('row-video-loop');
const editVideoLoop = document.getElementById('edit-video-loop');
function isVideoTarget(cue) {
  const t = String((cue && cue.fileTarget) || '').toLowerCase();
  return !!cue && cue.type !== 'ImageCue' && (cue.type === 'VideoCue' || /\.(mp4|mov|webm)$/.test(t));
}
function updateVideoLoopRow(cue) {
  if (!rowVideoLoop) return;
  const show = isVideoTarget(cue);
  rowVideoLoop.style.display = show ? 'flex' : 'none';
  if (show && editVideoLoop) editVideoLoop.checked = cue.loop === true;
}
if (editVideoLoop) editVideoLoop.addEventListener('change', () => {
  const cue = flatCueList[standbyIndex];
  if (!isVideoTarget(cue)) return;
  if (editVideoLoop.checked) cue.loop = true; else delete cue.loop;
  updateCueRowUI(cue);
});

// =============================================================================
// 🔊 聲音輸出：輸出路設定視窗 + 聲音 cue 的聲道 / 送到哪一路
// =============================================================================
let lastAudioOutputsJson = null;
function syncAudioOutputs(force = false) {
  if (!window.AudioRouter || !projectData) return;
  const list = Array.isArray(projectData.audioOutputs) ? projectData.audioOutputs : [];
  const json = JSON.stringify(list);
  if (!force && json === lastAudioOutputsJson) return;
  lastAudioOutputsJson = json;
  AudioRouter.configure(getAudioContext(), list).catch(e => console.warn('[AudioRouter] configure', e));
}
if (window.AudioRouter) AudioRouter.setWarn(msg => showToast(msg, 7000));

const audioOutputsModal = document.getElementById('audio-outputs-modal');
const aoTable = document.getElementById('ao-table');
const aoStatus = document.getElementById('ao-status');
let aoDevices = [];

// 讀輸出路設定；create = true 才會在專案裡建立欄位 (沒用到就不寫進專案檔)
function getProjectOutputs(create = false) {
  if (!projectData) return [];
  if (!Array.isArray(projectData.audioOutputs)) {
    if (!create) return [];
    projectData.audioOutputs = [];
  }
  return projectData.audioOutputs;
}

function deviceDisplayName(d, i) {
  return d.label || (d.deviceId === 'default' ? '系統預設' : `聲音裝置 ${i + 1}`);
}

async function refreshAoDevices() {
  aoDevices = (await AudioRouter.listDevices()).filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications');
  const noName = aoDevices.length > 0 && aoDevices.every(d => !d.label);
  if (aoStatus) aoStatus.textContent = aoDevices.length
    ? `找到 ${aoDevices.length} 個聲音裝置${noName ? '（沒有名稱，可按「讀取裝置名稱」）' : ''}`
    : '只看得到系統預設裝置';
}

function renderAudioOutputs() {
  if (!aoTable) return;
  const outs = getProjectOutputs();
  aoTable.innerHTML = '';
  if (!outs.length) {
    aoTable.innerHTML = '<div class="ao-empty">目前沒有開任何一路：所有聲音照舊從系統預設喇叭、立體聲播放。</div>';
    return;
  }
  const head = document.createElement('div');
  head.className = 'ao-row ao-head';
  head.innerHTML = '<div>路</div><div>名稱</div><div>聲音硬體</div><div>送到</div><div>音量 dB</div><div></div>';
  aoTable.appendChild(head);
  outs.forEach((o, i) => {
    const row = document.createElement('div');
    row.className = 'ao-row';
    const devOptions = ['<option value="">系統預設裝置</option>']
      .concat(aoDevices.map((d, j) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(deviceDisplayName(d, j))}</option>`));
    const known = !o.deviceId || aoDevices.some(d => d.deviceId === o.deviceId);
    if (!known) devOptions.push(`<option value="${escapeHtml(o.deviceId)}">⚠️ 找不到：${escapeHtml(o.deviceLabel || '之前選的裝置')}</option>`);
    row.innerHTML = `
      <div class="ao-idx">${i + 1}</div>
      <div><input type="text" class="form-input ao-name" value="${escapeHtml(o.name || '')}"></div>
      <div><select class="form-select ao-dev">${devOptions.join('')}</select></div>
      <div><select class="form-select ao-ch">
        <option value="LR">左右兩聲道 (立體)</option>
        <option value="L">只有左聲道 (L)</option>
        <option value="R">只有右聲道 (R)</option>
      </select></div>
      <div><input type="number" class="form-input ao-gain" min="-60" max="12" step="0.5" value="${Number.isFinite(+o.gainDb) ? +o.gainDb : 0}"></div>
      <div class="ao-btns">
        <button class="tool-btn ao-test" title="在這一路放一聲測試音">🔈 測試</button>
        <button class="tool-btn btn-danger ao-del" title="刪除這一路">✕</button>
      </div>`;
    row.querySelector('.ao-dev').value = o.deviceId || '';
    row.querySelector('.ao-ch').value = o.channel === 'L' || o.channel === 'R' ? o.channel : 'LR';
    row.querySelector('.ao-name').addEventListener('input', (e) => { o.name = e.target.value; aoChanged(false); });
    row.querySelector('.ao-dev').addEventListener('change', (e) => {
      o.deviceId = e.target.value;
      const d = aoDevices.find(x => x.deviceId === o.deviceId);
      o.deviceLabel = d ? d.label : '';
      aoChanged(true);
    });
    row.querySelector('.ao-ch').addEventListener('change', (e) => { o.channel = e.target.value; aoChanged(true); });
    row.querySelector('.ao-gain').addEventListener('change', (e) => {
      const v = parseFloat(e.target.value);
      o.gainDb = Number.isFinite(v) ? Math.max(-60, Math.min(12, v)) : 0;
      e.target.value = String(o.gainDb);
      aoChanged(true);
    });
    row.querySelector('.ao-test').addEventListener('click', async () => {
      await AudioRouter.configure(getAudioContext(), getProjectOutputs());
      lastAudioOutputsJson = JSON.stringify(getProjectOutputs());
      AudioRouter.testTone(o.id);
    });
    row.querySelector('.ao-del').addEventListener('click', () => {
      if (!confirm(`刪除「${o.name || '這一路'}」？送到這一路的聲音會改送第一路。`)) return;
      outs.splice(outs.indexOf(o), 1);
      aoChanged(true);
      renderAudioOutputs();
    });
    aoTable.appendChild(row);
  });
}

function aoChanged(reconnect) {
  if (reconnect) syncAudioOutputs();
  updateInspector();
}

async function openAudioOutputs() {
  if (!projectData) { showToast('請先開啟專案'); return; }
  getAudioContext();
  audioOutputsModal.style.display = 'flex';
  await refreshAoDevices();
  renderAudioOutputs();
}

function closeAudioOutputs() {
  audioOutputsModal.style.display = 'none';
  if (projectData && Array.isArray(projectData.audioOutputs) && !projectData.audioOutputs.length) delete projectData.audioOutputs;
  syncAudioOutputs();
  updateInspector();
}

const btnAudioOutputs = document.getElementById('btn-audio-outputs');
if (btnAudioOutputs) btnAudioOutputs.addEventListener('click', openAudioOutputs);
['btn-close-audio-outputs', 'btn-ao-done'].forEach(id => {
  const b = document.getElementById(id);
  if (b) b.addEventListener('click', closeAudioOutputs);
});
const btnAoAdd = document.getElementById('btn-ao-add');
if (btnAoAdd) btnAoAdd.addEventListener('click', () => {
  const outs = getProjectOutputs(true);
  let n = outs.length + 1;
  while (outs.some(o => o.id === `bus_${n}`)) n++;
  outs.push({ id: `bus_${n}`, name: `第 ${outs.length + 1} 路`, deviceId: '', deviceLabel: '', channel: 'LR', gainDb: 0 });
  aoChanged(true);
  renderAudioOutputs();
});
const btnAoRefresh = document.getElementById('btn-ao-refresh');
if (btnAoRefresh) btnAoRefresh.addEventListener('click', async () => { await refreshAoDevices(); renderAudioOutputs(); syncAudioOutputs(true); });
const btnAoLabels = document.getElementById('btn-ao-labels');
if (btnAoLabels) btnAoLabels.addEventListener('click', async () => {
  const ok = await AudioRouter.unlockDeviceLabels();
  await refreshAoDevices();
  renderAudioOutputs();
  if (!ok) showToast('讀不到裝置名稱（這台電腦沒有麥克風或沒有允許），裝置還是可以照編號選');
});

// 屬性面板：聲道 / 送到哪一路
const rowAudioRoute = document.getElementById('row-audio-route');
const editCueChannel = document.getElementById('edit-cue-channel');
const editCueBus = document.getElementById('edit-cue-bus');
const editCueBusL = document.getElementById('edit-cue-bus-l');
const editCueBusR = document.getElementById('edit-cue-bus-r');
const routeBusOne = document.getElementById('route-bus-one');
const routeBusSplit = document.getElementById('route-bus-split');

function cueHasSoundForRouting(cue) {
  return !!cue && cueHasSoundFile(cue);
}

function fillBusSelect(sel, value) {
  if (!sel) return;
  const outs = getProjectOutputs();
  const opts = outs.length
    ? outs.map((o, i) => `<option value="${escapeHtml(o.id)}">${i + 1}. ${escapeHtml(o.name || '')}</option>`)
    : ['<option value="">系統預設喇叭</option>'];
  sel.innerHTML = opts.join('');
  const has = outs.some(o => o.id === value);
  sel.value = has ? value : (outs[0] ? outs[0].id : '');
  sel.disabled = !outs.length;
  sel.title = outs.length ? '' : '到上方「🔊 聲音輸出」新增輸出路，才能分送到不同硬體';
}

function updateAudioRouteInspector(cue) {
  if (!rowAudioRoute) return;
  const show = currentMode === 'edit' && cueHasSoundForRouting(cue);
  rowAudioRoute.style.display = show ? 'flex' : 'none';
  if (!show) return;
  const mode = AudioRouter.channelMode(cue);
  if (document.activeElement !== editCueChannel) editCueChannel.value = mode;
  routeBusOne.style.display = mode === 'split' ? 'none' : 'inline-flex';
  routeBusSplit.style.display = mode === 'split' ? 'inline-flex' : 'none';
  fillBusSelect(editCueBus, cue.outputBus);
  fillBusSelect(editCueBusL, cue.outputBusL);
  fillBusSelect(editCueBusR, cue.outputBusR !== undefined ? cue.outputBusR : cue.outputBusL);
}

function onRouteFieldChange() {
  const cue = flatCueList[standbyIndex];
  if (!cue || !cueHasSoundForRouting(cue)) return;
  const mode = editCueChannel.value;
  if (mode === 'stereo') delete cue.audioChannelMode; else cue.audioChannelMode = mode;
  const outs = getProjectOutputs();
  const setBus = (key, sel) => {
    if (!outs.length || !sel) { delete cue[key]; return; }
    cue[key] = sel.value;
  };
  if (mode === 'split') {
    setBus('outputBusL', editCueBusL);
    setBus('outputBusR', editCueBusR);
  } else {
    setBus('outputBus', editCueBus);
  }
  updateAudioRouteInspector(cue);
  showVolumeInInspector(cue);
}
[editCueChannel, editCueBus, editCueBusL, editCueBusR].forEach(sel => {
  if (sel) sel.addEventListener('change', onRouteFieldChange);
});

// Initialize
connectWebSocket();
loadProject();


// =============================================================================
// 第十二輪：關閉 cue、進度條、點進度條直接播、GO 下方的備註、讀檔位址分散
// =============================================================================

// ---- 關閉的 cue：留在清單上，GO 跳過 ----
function isCueOff(cue) {
  for (let c = cue; c; c = c._parent) {
    if (c.disabled === true) return true;
  }
  return false;
}

// 跳過整個 cue (含它裡面的子項)
function skipSubtree(i) {
  const c = flatCueList[i];
  if (!c) return i + 1;
  let j = i + 1;
  while (j < flatCueList.length && flatCueList[j]._depth > c._depth) j++;
  return j;
}

// 從 idx 開始，找真正要 GO 的那一個：關掉的跳過，標記群組進到裡面第一個
function findGoIndex(idx) {
  let i = idx;
  let guard = 0;
  while (i >= 0 && i < flatCueList.length && guard++ < 100000) {
    const c = flatCueList[i];
    if (isCueOff(c)) { i = skipSubtree(i); continue; }
    if (isMarkGroup(c) && i + 1 < flatCueList.length && flatCueList[i + 1]._parent === c) { i++; continue; }
    return i;
  }
  return i;
}

function toggleCueOff(cue) {
  if (!cue) return;
  const targets = (multiSelIds.size > 1 && multiSelIds.has(cue.id)) ? getSelectedCues() : [cue];
  const turnOff = cue.disabled !== true;
  targets.forEach(c => { if (turnOff) c.disabled = true; else delete c.disabled; });
  // 不重建清單 (播放中也不會干擾)：只更新這幾列和它們的子項
  targets.forEach(c => (function walk(n) { updateCueRowUI(n); (n.children || []).forEach(walk); })(c));
  // 待命剛好在關掉的 cue 上：往後找下一個能 GO 的
  const sbCue = flatCueList[standbyIndex];
  if (turnOff && sbCue && isCueOff(sbCue)) {
    const nx = findGoIndex(standbyIndex);
    if (nx < flatCueList.length) setStandbyIndex(nx);
  }
  updateInspector();
  updateGoNote();
  const what = targets.length === 1 ? `「${cueShortLabel(targets[0])}」` : `${targets.length} 個 cue`;
  showToast(turnOff ? `⏸️ 已關閉 ${what}：留在清單上，GO 會跳過（正在播的不會被切掉）` : `▶️ 已打開 ${what}`);
}

const btnCueToggleOff = document.getElementById('btn-cue-toggle-off');
if (btnCueToggleOff) btnCueToggleOff.addEventListener('click', () => {
  const picked = getSelectedCues();
  if (picked.length) toggleCueOff(picked[0]);
});

// ---- GO 下方：下一個 GO 的 cue 與它的備註 ----
function cueShortLabel(cue) {
  if (!cue) return '';
  const m = (cue.name || '').match(/[VS]\d+[A-Za-z]?\d*/);
  if (m) return m[0];
  return cue.number ? '#' + cue.number : (cue.name || '');
}

function cueNoteOf(cue) {
  if (!cue) return '';
  if (cue.note) return cue.note;
  let found = '';
  (function walk(c) {
    (c.children || []).forEach(ch => {
      if (found || ch.disabled === true) return;
      if (ch.note) found = ch.note;
      else walk(ch);
    });
  })(cue);
  return found;
}

function updateGoNote() {
  if (!goNoteEl) return;
  if (!projectData || !flatCueList.length) { goNoteEl.innerHTML = ''; return; }
  const cue = flatCueList[findGoIndex(standbyIndex)];
  if (!cue) { goNoteEl.innerHTML = ''; goNoteEl.title = '後面沒有可以 GO 的 cue'; return; }
  const note = cueNoteOf(cue);
  goNoteEl.innerHTML = `<b>${escapeHtml(cueShortLabel(cue))}</b>${note ? escapeHtml(note) : '<span style="opacity:.55">（沒有備註）</span>'}`;
  goNoteEl.title = `下一個 GO：${cue.number ? '#' + cue.number + ' ' : ''}${cue.name || ''}${note ? '\n備註：' + note : ''}`;
}

// ---- 長度 ----
function cachedPlayLength(cue) {
  if (!isMediaCue(cue)) return null;
  const full = mediaLengthCache.get(getMediaUrl(cue.fileTarget));
  if (full === undefined || full === null) return null;
  const edit = CueClip.getClipEdit(cue);
  const start = edit && edit.trimStart > 0 ? edit.trimStart : 0;
  const end = edit && edit.trimEnd > 0 ? Math.min(edit.trimEnd, full) : full;
  return Math.max(0, end - start);
}

// 一個 cue 從開始到結束多長 (秒)；群組 = 子項裡最晚結束的 (含 Pre-wait)
async function cueLengthOf(cue) {
  if (!cue) return null;
  if (cue.type === 'FadeCue') return cue.duration > 0 ? cue.duration : 3;
  if (cue.type === 'StopCue') return 0;
  if (cue.type === 'GroupCue') {
    if (isMarkGroup(cue)) return null;
    if (cue.duration > 0) return cue.duration;
    const kids = (cue.children || []).filter(k => k.disabled !== true);
    const lens = await Promise.all(kids.map(k => cueLengthOf(k)));
    let total = null;
    if (cue.groupMode === 3) {
      kids.forEach((k, i) => {
        if (lens[i] === null) return;
        const end = (k.preWait || 0) + lens[i];
        if (total === null || end > total) total = end;
      });
    } else {
      kids.forEach((k, i) => { total = (total || 0) + (k.preWait || 0) + (lens[i] || 0); });
    }
    if (isMediaCue(cue)) {
      const own = await getCuePlayLength(cue);
      if (own !== null && (total === null || own > total)) total = own;
    }
    return total;
  }
  if (isMediaCue(cue)) return getCuePlayLength(cue);
  return null;
}

// 開專案後在背景把每個檔案的長度讀起來 (一次兩個，不搶播放)
let prefetchSeq = 0;
function prefetchCueLengths() {
  const seq = ++prefetchSeq;
  const urls = [...new Set(flatCueList.filter(isMediaCue).map(c => getMediaUrl(c.fileTarget)))]
    .filter(u => !mediaLengthCache.has(u));
  let next = 0;
  const worker = async () => {
    while (seq === prefetchSeq && next < urls.length) {
      const u = urls[next++];
      await measureMediaLength(u);
    }
  };
  setTimeout(() => { worker(); worker(); }, 1500);
}

// ---- 進度 ----
function startCueRun(cue, offset = 0) {
  if (!cue || isMarkGroup(cue) || cue.type === 'StopCue') return;
  const run = { t0: performance.now() - (offset || 0) * 1000, len: null, loop: cue.loop === true };
  if (cue.type === 'FadeCue') run.len = cue.duration > 0 ? cue.duration : 3;
  cueRuns.set(cue.id, run);
  if (run.len === null) {
    cueLengthOf(cue).then(len => { if (cueRuns.get(cue.id) === run) run.len = len; }).catch(() => {});
  }
}

function endCueRun(id) {
  const run = cueRuns.get(id);
  const c = findCueById(id);
  if (run && !(c && c.loop === true)) cueRuns.delete(id);
}

function resetCueRuns() {
  cueRuns.clear();
  pendingCues.clear();
  currentVisualCueId = null;
  updateProgressBars();
}

// 這個 cue 現在還在播嗎？播到哪 (0–1)？
function cueRunState(cue, now, memo) {
  if (memo.has(cue.id)) return memo.get(cue.id);
  let st = { active: false, frac: 0 };
  memo.set(cue.id, st);
  const run = cueRuns.get(cue.id);
  const pending = pendingCues.has(cue.id);
  if (run) {
    const elapsed = (now - run.t0) / 1000;
    const len = run.len;
    const el = runningAudios.get(cue.id);
    if (cue.type === 'GroupCue') {
      let kidActive = false;
      (function walk(c) {
        (c.children || []).forEach(ch => {
          if (kidActive) return;
          if (pendingCues.has(ch.id) || cueRunState(ch, now, memo).active) kidActive = true;
          else walk(ch);
        });
      })(cue);
      if (el) kidActive = true;
      const within = !(len > 0) || elapsed < len + 0.5;
      st = { active: kidActive && within, frac: len > 0 ? Math.min(1, elapsed / len) : 0 };
    } else if (el) {
      const edit = CueClip.getClipEdit(cue);
      const base = edit && edit.trimStart > 0 ? edit.trimStart : 0;
      const pos = Math.max(0, (Number(el.currentTime) || 0) - base);
      st = { active: true, frac: len > 0 ? Math.min(1, pos / len) : 0 };
    } else if (cue.type === 'SoundCue' || cue.type === 'AudioCue') {
      st = { active: false, frac: 0 };
    } else if (cue.type === 'VideoCue') {
      const onStage = currentVisualCueId === cue.id;
      const done = len > 0 && !run.loop && elapsed >= len + 0.5;
      st = { active: onStage && !done, frac: len > 0 ? (run.loop ? (elapsed % len) / len : Math.min(1, elapsed / len)) : 0 };
    } else if (cue.type === 'ImageCue') {
      st = { active: currentVisualCueId === cue.id, frac: 1 };
    } else if (cue.type === 'FadeCue') {
      st = { active: elapsed < (len || 0), frac: len > 0 ? Math.min(1, elapsed / len) : 1 };
    }
  } else if (pending) {
    st = { active: true, frac: 0, pending: true };
  }
  memo.set(cue.id, st);
  return st;
}

const filledRows = new Set();
function updateProgressBars() {
  const now = performance.now();
  const memo = new Map();
  const shown = new Set();
  cueRuns.forEach((run, id) => {
    const cue = findCueById(id);
    if (!cue) { cueRuns.delete(id); return; }
    const st = cueRunState(cue, now, memo);
    if (!st.active) { cueRuns.delete(id); return; }
    const fill = cue._rowEl && cue._rowEl.querySelector('.cue-progress-fill');
    if (fill) { fill.style.width = (Math.max(0, Math.min(1, st.frac)) * 100).toFixed(2) + '%'; shown.add(cue._rowEl); }
  });
  filledRows.forEach(row => {
    if (!shown.has(row)) {
      const fill = row.querySelector('.cue-progress-fill');
      if (fill) fill.style.width = '0';
    }
  });
  filledRows.clear();
  shown.forEach(r => filledRows.add(r));
}
setInterval(updateProgressBars, 100);

// ---- 點進度條：從那一點直接播 ----
function markRunning(c) {
  if (c && c._rowEl) {
    c._rowEl.classList.add('running');
    const statusIcon = document.getElementById(`status-${c.id}`);
    if (statusIcon) statusIcon.textContent = '▶️';
  }
}

function clipStartTime(cue, edit, offset) {
  const base = edit && edit.trimStart > 0 ? edit.trimStart : 0;
  if (!(offset > 0)) return base;
  let o = offset;
  if (cue && cue.loop === true) {
    const len = cachedPlayLength(cue);
    if (len > 0) o = o % len;
  }
  return base + o;
}

function startFragment(url, t) {
  const bare = (url || '').split('#')[0];
  return t > 0 ? `${bare}#t=${t.toFixed(3)}` : bare;
}

// #t= 沒作用時，讀到檔頭再跳過去
function seekWhenReady(el, t) {
  if (!(t > 0)) return;
  el.addEventListener('loadedmetadata', () => {
    if (Math.abs((Number(el.currentTime) || 0) - t) > 0.3) {
      try { el.currentTime = t; } catch (e) {}
    }
  }, { once: true });
}

// 群組從第 T 秒開始：已經過了的淡化/停止跳過，還沒到的照剩下的時間等，正在播的從中間開始
function startChildrenAt(group, T) {
  const kids = (group.children || []).filter(k => k.disabled !== true);
  if (group.groupMode !== 3 && !isMarkGroup(group)) {
    if (kids[0]) { markRunning(kids[0]); runCueAction(kids[0], false, T); }
    return;
  }
  kids.forEach(child => {
    const d = child.preWait || 0;
    if (T < d) {
      markRunning(child);
      pendingCues.add(child.id);
      scheduleTimer(() => {
        pendingCues.delete(child.id);
        if (isCueOff(child)) { clearRunningMark(child); return; }
        runCueAction(child, false, 0);
      }, (d - T) * 1000);
      return;
    }
    if (child.type === 'FadeCue' || child.type === 'StopCue') return;
    const into = T - d;
    const len = child.type === 'GroupCue' ? null : cachedPlayLength(child);
    if (len !== null && len > 0 && into >= len && child.loop !== true) return; // 這一個已經播完了
    markRunning(child);
    runCueAction(child, false, into);
  });
}

async function playFromProgressBar(cue, frac) {
  if (!projectData || !cue) return;
  if (isCueOff(cue)) { showToast('這個 cue 已關閉，先按最前面的 ⏸️ 打開才能播'); return; }
  if (isMarkGroup(cue)) { showToast('標記群組不能跳著播，請點裡面 cue 的進度條'); return; }
  const len = await cueLengthOf(cue);
  let t = len > 0 ? frac * len : 0;
  // 點的是群組裡的子項：換算成整個 GO 的時間，整組一起跳過去
  // (例如點 V26 的進度條，歌也從同一點一起播，不會只剩畫面)
  let top = cue;
  for (let p = playbackParent(top); p && p !== projectData.rootCue && !p._isMainWrapper && p.type === 'GroupCue'; p = playbackParent(top)) {
    if (p.groupMode !== 3) break;
    t += (top.preWait || 0);
    top = p;
  }
  if (top !== cue) await cueLengthOf(top); // 先把同組每個檔的長度讀好
  stopRunningStateForEmergency();
  const idx = flatCueList.indexOf(top);
  if (idx === -1) return;
  setStandbyIndex(idx);
  liftStageBlackout();
  markRunning(top);
  if (t > 0) runCueAction(top, false, t);
  else runCueAction(top, false, 0);
  const nextIdx = findGoIndex(getNextExecutableIndex(idx));
  if (nextIdx < flatCueList.length) setStandbyIndex(nextIdx);
  showToast(`▶️ ${cueShortLabel(top)} 從 ${formatLength(t)} 開始播` + (len > 0 ? '' : '（讀不到長度，從頭播）'));
}

function initRowExtras(row, cue) {
  const en = row.querySelector('.cue-status-icon');
  if (en) {
    en.addEventListener('mousedown', e => e.stopPropagation());
    en.addEventListener('click', e => { e.stopPropagation(); toggleCueOff(cue); });
    en.addEventListener('dblclick', e => e.stopPropagation());
  }
  const bar = row.querySelector('.cue-progress');
  if (!bar) return;
  const hover = bar.querySelector('.cue-progress-hover');
  const fracOf = (e) => {
    const r = bar.getBoundingClientRect();
    return r.width > 0 ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
  };
  bar.addEventListener('mousedown', e => { barPressed = true; e.stopPropagation(); });
  bar.addEventListener('dblclick', e => e.stopPropagation());
  bar.addEventListener('mouseenter', () => { cueLengthOf(cue).then(l => { cue._barLen = l; }).catch(() => {}); });
  bar.addEventListener('mousemove', e => {
    const f = fracOf(e);
    if (hover) hover.style.left = (f * 100).toFixed(1) + '%';
    const l = cue._barLen;
    bar.title = l > 0 ? `點一下：從 ${formatLength(f * l)} 開始播 (全長 ${formatLength(l)})` : '點一下：從這一點直接播放';
  });
  bar.addEventListener('click', e => {
    e.stopPropagation();
    playFromProgressBar(cue, fracOf(e));
  });
}
document.addEventListener('mouseup', () => { barPressed = false; });

// ---- 讀檔位址分散 ----
// 瀏覽器對同一個位址最多同時開 6 個檔。上太空那個 GO 有 6 軌分軌＋click＋影片，
// 舞台的 V26 排不到，就會有歌沒畫面。所以聲音分散到幾個本機位址 (都是這台電腦)，
// 舞台影片另外用自己的位址。讀不到時自動改回原本的位址。
const SPREAD_HOSTS = ['a1.localhost', 'a2.localhost', 'a3.localhost'];
let spreadSeq = 0;
function spreadMediaUrl(url) {
  if (!url || !url.startsWith('/media/')) return url;
  const h = location.hostname;
  if (h !== 'localhost' && h !== '127.0.0.1') return url;
  const host = SPREAD_HOSTS[spreadSeq++ % SPREAD_HOSTS.length];
  return `${location.protocol}//${host}${location.port ? ':' + location.port : ''}${url}`;
}


function onOffTitle(cue) {
  return isCueOff(cue)
    ? '已關閉：GO 會跳過。點一下打開 (播放中也可以按)'
    : '點一下關閉：留在清單上不刪除，GO 會跳過 (播放中也可以按)';
}

function clearRunningMark(c) {
  if (c && c._rowEl) {
    c._rowEl.classList.remove('running');
    const statusIcon = document.getElementById(`status-${c.id}`);
    if (statusIcon) statusIcon.textContent = '⏸️';
  }
}
