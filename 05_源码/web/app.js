/* ============================================================
 * 提词器 · 交互与滚动引擎
 * 依赖 core.js（window.TeleprompterCore）
 * ============================================================ */
(function () {
  'use strict';

  var C = window.TeleprompterCore;
  if (!C) {
    console.error('[提词器] core.js 未加载');
    return;
  }

  /* ==================== 常量 ==================== */

  var KEYS = {
    text: 'tp.text.v1',
    settings: 'tp.settings.v1',
    progress: 'tp.progress.v1',
    history: 'tp.history.v1'
  };

  var DEMO_TEXT =
    '提词器演示文稿\n\n' +
    '各位好，欢迎使用这款为平板设计的提词器。点击屏幕空白处，文字就会按当前速度向上滚动；再点一次，滚动暂停。\n\n' +
    '滚动速度以“字/分钟”为单位，和字号大小无关，所以放大文字也不会打乱你的朗读节奏。\n\n' +
    '屏幕下方会实时显示剩余时间。它是根据当前速度和剩余文稿长度计算出来的；拖动速度滑块，剩余时间会立刻变化。\n\n' +
    '如果使用提词器的分光镜，可以打开“镜像”，文字会左右翻转，而控制按钮保持正常方向，方便你在镜子前操作。\n\n' +
    '现在，点击屏幕，开始你的第一次提词吧。';

  /* ==================== DOM ==================== */

  function byId(id) { return document.getElementById(id); }

  var els = {
    editView: byId('editView'),
    scriptInput: byId('scriptInput'),
    charCount: byId('charCount'),
    estimate: byId('estimate'),
    saveState: byId('saveState'),
    pasteBtn: byId('pasteBtn'),
    clearBtn: byId('clearBtn'),
    startBtn: byId('startBtn'),

    historyList: byId('historyList'),
    historyEmpty: byId('historyEmpty'),
    historyCount: byId('historyCount'),
    saveCurrentBtn: byId('saveCurrentBtn'),
    clearHistoryBtn: byId('clearHistoryBtn'),

    stageView: byId('stageView'),
    scriptViewport: byId('scriptViewport'),
    mover: byId('mover'),
    mirrorLayer: byId('mirrorLayer'),
    scriptText: byId('scriptText'),
    progressFill: byId('progressFill'),
    statusBadge: byId('statusBadge'),
    remainingPill: byId('remainingPill'),
    remainingTime: byId('remainingTime'),

    controls: byId('controls'),
    playBtn: byId('playBtn'),
    fontRange: byId('fontRange'),
    fontDown: byId('fontDown'),
    fontUp: byId('fontUp'),
    fontValue: byId('fontValue'),
    speedRange: byId('speedRange'),
    speedDown: byId('speedDown'),
    speedUp: byId('speedUp'),
    controlsGrip: byId('controlsGrip'),
    speedValue: byId('speedValue'),
    lineHeightRange: byId('lineHeightRange'),
    lineHeightValue: byId('lineHeightValue'),
    sideMarginRange: byId('sideMarginRange'),
    sideMarginValue: byId('sideMarginValue'),
    colorBtn: byId('colorBtn'),
    mirrorBtn: byId('mirrorBtn'),
    eyeLineBtn: byId('eyeLineBtn'),
    eyeLine: byId('eyeLine'),
    eyeLineHandle: byId('eyeLineHandle'),
    restartBtn: byId('restartBtn'),
    hideControlsBtn: byId('hideControlsBtn'),
    backBtn: byId('backBtn'),
    showControlsBtn: byId('showControlsBtn'),
    remoteBtn: byId('remoteBtn'),
    scanRemoteBtn: byId('scanRemoteBtn'),
    importBtn: byId('importBtn'),
    importFile: byId('importFile'),
    headerStatsSlot: byId('headerStatsSlot'),
    footerStatsSlot: byId('footerStatsSlot'),
    remoteStageBtn: byId('remoteStageBtn'),

    quickControls: byId('quickControls'),
    quickSpeedValue: byId('quickSpeedValue'),
    quickFontValue: byId('quickFontValue'),
    quickSpeedUp: byId('quickSpeedUp'),
    quickSpeedDown: byId('quickSpeedDown'),
    quickFontUp: byId('quickFontUp'),
    quickFontDown: byId('quickFontDown'),

    colorPanel: byId('colorPanel'),
    bgSwatches: byId('bgSwatches'),
    fgSwatches: byId('fgSwatches'),
    bgPicker: byId('bgPicker'),
    fgPicker: byId('fgPicker'),
    resetThemeBtn: byId('resetThemeBtn'),
    closeColorBtn: byId('closeColorBtn'),

    toast: byId('toast')
  };

  /* ==================== 状态 ==================== */

  var state = {
    view: 'edit',
    text: '',
    settings: C.sanitizeSettings(),
    history: [],
    playing: false,
    completed: false,
    pausedByUser: false,
    offset: 0,
    metrics: { textHeight: 0, charCount: 0, pxPerSec: 0 },
    previewLinesVersion: 0,
    colorPanelOpen: false,
    controlsHidden: false,
    demo: false,
    storageAvailable: true,
    lastRemainingUpdate: 0
  };

  var rafId = null;
  var lastFrameTs = 0;
  var textSaveTimer = null;
  var settingsSaveTimer = null;
  var previewLinesTimer = null;
  var toastTimer = null;
  var resizeTimer = null;
  var gesture = null;
  var wakeLock = null;
  var remoteAutoHidden = false;
  var safeBottomCache = null;

  /* ==================== 工具 ==================== */

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function hashText(text) {
    var hash = 5381;
    var i = text.length;
    while (i) {
      hash = ((hash * 33) ^ text.charCodeAt(--i)) >>> 0;
    }
    return hash.toString(36);
  }

  function getSafeBottom() {
    if (safeBottomCache !== null) return safeBottomCache;
    var probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden;';
    document.body.appendChild(probe);
    safeBottomCache = probe.getBoundingClientRect().height || 0;
    document.body.removeChild(probe);
    return safeBottomCache;
  }

  function invalidateSafeInsets() {
    safeBottomCache = null;
  }

  /* ==================== 存储 ==================== */

  function nativeStorage() {
    var bridge = window.TeleprompterStorage;
    if (bridge &&
        typeof bridge.getItem === 'function' &&
        typeof bridge.setItem === 'function') {
      return bridge;
    }
    return null;
  }

  function lsGet(key) {
    try {
      var bridge = nativeStorage();
      if (bridge) return bridge.getItem(key);
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function lsSet(key, value) {
    try {
      var bridge = nativeStorage();
      if (bridge) return !!bridge.setItem(key, String(value));
      localStorage.setItem(key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function lsRemove(key) {
    try {
      var bridge = nativeStorage();
      if (bridge) {
        bridge.removeItem(key);
        return;
      }
      localStorage.removeItem(key);
    } catch (e) {}
  }

  function detectStorage() {
    try {
      var bridge = nativeStorage();
      if (bridge) {
        var ok = bridge.setItem('tp.probe', '1');
        bridge.removeItem('tp.probe');
        return ok !== false;
      }
      localStorage.setItem('tp.probe', '1');
      localStorage.removeItem('tp.probe');
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadInitialState() {
    var savedText = lsGet(KEYS.text);
    if (typeof savedText === 'string') state.text = savedText;

    var savedSettings = null;
    var rawSettings = lsGet(KEYS.settings);
    if (rawSettings) {
      try { savedSettings = JSON.parse(rawSettings); } catch (e) { savedSettings = null; }
    }
    state.settings = C.sanitizeSettings(savedSettings, C.DEFAULTS);
    state.history = readHistory();
  }

  function saveTextNow() {
    if (state.demo) return;
    if (!state.storageAvailable) return;
    var ok = lsSet(KEYS.text, state.text);
    if (!ok) {
      state.storageAvailable = false;
      updateSaveState();
    }
  }

  function scheduleSaveText() {
    if (state.demo) return;
    clearTimeout(textSaveTimer);
    textSaveTimer = setTimeout(function () {
      saveTextNow();
    }, 400);
  }

  function scheduleSaveSettings() {
    if (state.demo) return;
    clearTimeout(settingsSaveTimer);
    settingsSaveTimer = setTimeout(function () {
      lsSet(KEYS.settings, JSON.stringify(state.settings));
    }, 200);
  }

  function saveProgress() {
    if (state.demo) return;
    var T = state.metrics.textHeight;
    if (!(T > 0)) return;
    var ratio = clamp(state.offset / T, 0, 1);
    lsSet(KEYS.progress, JSON.stringify({
      ratio: ratio,
      textHash: hashText(state.text),
      completed: state.completed,
      updatedAt: Date.now()
    }));
  }

  function readProgress() {
    var raw = lsGet(KEYS.progress);
    if (!raw) return null;
    try {
      var p = JSON.parse(raw);
      return p && typeof p === 'object' ? p : null;
    } catch (e) {
      return null;
    }
  }

  function readHistory() {
    var raw = lsGet(KEYS.history);
    if (!raw) return [];
    try {
      return C.sanitizeHistory(JSON.parse(raw), C.HISTORY_LIMIT);
    } catch (e) {
      return [];
    }
  }

  function saveHistory() {
    if (state.demo) return;
    if (!state.storageAvailable) return;
    var ok = lsSet(KEYS.history, JSON.stringify(state.history));
    if (!ok) {
      showToast('历史记录保存失败：本机存储空间不足', 3200);
    }
  }

  function mergeNativeHistory(raw) {
    if (state.demo) return;
    if (raw === undefined && window.TeleprompterNativeHistory) {
      try { raw = window.TeleprompterNativeHistory.read(); } catch (e) { raw = null; }
    }
    if (typeof raw === 'string') {
      try { raw = JSON.parse(raw); } catch (e) { return; }
    }
    if (!Array.isArray(raw)) return;
    var changed = false;
    raw.forEach(function (entry) {
      if (!entry || typeof entry.text !== 'string' || !entry.text.trim()) return;
      state.history = C.pushHistory(state.history, { text: entry.text }, C.HISTORY_LIMIT);
      changed = true;
    });
    if (!changed) return;
    saveHistory();
    if (state.view === 'edit') renderHistory();
  }

  /* ==================== 提示 ==================== */

  function showToast(message, duration) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    els.toast.style.animation = 'none';
    // 强制重排，保证重复显示时动画可重播
    void els.toast.offsetWidth;
    els.toast.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.hidden = true;
    }, duration || 2600);
  }

  function clearToast() {
    clearTimeout(toastTimer);
    els.toast.hidden = true;
  }

  /* ==================== 设置同步 ==================== */

  function applyThemeVars() {
    var s = state.settings;
    els.stageView.style.setProperty('--tp-bg', s.bg);
    els.stageView.style.setProperty('--tp-fg', s.fg);
    els.stageView.style.setProperty('--stage-font-size', s.fontSize + 'px');
    els.stageView.style.setProperty('--stage-line-height', String(s.lineHeight));
    els.stageView.style.setProperty('--stage-side-margin', s.sideMargin + '%');
    els.mirrorLayer.classList.toggle('is-mirrored', s.mirror);
    els.remainingPill.classList.toggle('is-mirrored', s.mirror);
    els.mirrorBtn.setAttribute('aria-pressed', s.mirror ? 'true' : 'false');
    updateEyeLine();
  }

  function updateEyeLine() {
    if (!els.eyeLine) return;
    var on = !!state.settings.eyeLine;
    els.eyeLine.hidden = !on;
    els.eyeLine.classList.toggle('is-mirrored', !!state.settings.mirror);
    if (els.eyeLineBtn) {
      els.eyeLineBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (!on) return;
    var H = els.stageView.clientHeight || window.innerHeight;
    var ratio = clamp(Number(state.settings.eyeLineY) || 0.42, 0.05, 0.95);
    els.eyeLine.style.top = (ratio * H) + 'px';
  }

  function setEyeLine(enabled) {
    state.settings.eyeLine = !!enabled;
    updateEyeLine();
    scheduleSaveSettings();
    showToast(state.settings.eyeLine ? '眼线已开启' : '眼线已关闭', 1400);
  }

  function setEyeLineY(value) {
    state.settings.eyeLineY = clamp(Number(value) || 0.42, 0.05, 0.95);
    updateEyeLine();
    scheduleSaveSettings();
  }

  function syncSettingsUI() {
    var s = state.settings;
    els.fontRange.value = String(s.fontSize);
    els.fontValue.textContent = String(s.fontSize);
    els.speedRange.value = String(s.cpm);
    els.speedValue.textContent = s.cpm + ' 字/分';
    els.lineHeightRange.value = String(s.lineHeight);
    els.lineHeightValue.textContent = Number(s.lineHeight).toFixed(1);
    els.sideMarginRange.value = String(s.sideMargin);
    els.sideMarginValue.textContent = s.sideMargin + '%';
    els.quickSpeedValue.textContent = String(s.cpm);
    els.quickFontValue.textContent = String(s.fontSize);
    els.bgPicker.value = s.bg;
    els.fgPicker.value = s.fg;
    if (state.colorPanelOpen) renderSwatches();
  }

  function applySettings() {
    applyThemeVars();
    syncSettingsUI();
  }

  function updateSaveState() {
    if (!state.storageAvailable) {
      els.saveState.textContent = '当前浏览器无法自动保存，请注意备份文稿';
      return;
    }
    els.saveState.textContent = state.demo
      ? '演示模式 · 不会写入本机存储'
      : '文本自动保存在本机浏览器';
  }

  /* ==================== 编辑页 ==================== */

  function updateDocStats() {
    var n = C.countChars(state.text);
    els.charCount.textContent = n + ' 字';
    var secs = C.estimateReadingSeconds(n, state.settings.cpm);
    els.estimate.textContent = '预计 ' + C.formatDuration(secs);
    els.estimate.title = '按 ' + state.settings.cpm + ' 字/分估算';
    els.startBtn.disabled = n === 0;
  }

  function rtfToPlain(raw) {
    var src = String(raw || '');
    var out = [];
    var bytes = [];
    var codepage = 1252;
    var ucSkip = 1;
    var pendingSkip = 0;
    var skip = false;
    var stack = [];
    var DEST = {fonttbl:1,colortbl:1,stylesheet:1,info:1,pict:1,object:1,header:1,footer:1,headerl:1,headerr:1,footerl:1,footerr:1,fldinst:1,themedata:1,datastore:1,latentstyles:1,xmlnstbl:1,listtable:1,listoverridetable:1,rsidtbl:1,generator:1};
    function decoderLabel() {
      if (codepage === 936) return 'gbk';
      if (codepage === 950) return 'big5';
      if (codepage === 65001) return 'utf-8';
      return 'windows-1252';
    }
    function flush() {
      if (!bytes.length) return;
      var text;
      try { text = new TextDecoder(decoderLabel()).decode(new Uint8Array(bytes)); }
      catch (e) { text = String.fromCharCode.apply(null, bytes); }
      out.push(text);
      bytes = [];
    }
    function emitChar(ch) {
      if (pendingSkip > 0) { pendingSkip -= 1; return; }
      if (skip) return;
      flush();
      out.push(ch);
    }
    function emitByte(b) {
      if (pendingSkip > 0) { pendingSkip -= 1; return; }
      if (skip) return;
      bytes.push(b);
    }
    var i = 0;
    while (i < src.length) {
      var c = src.charAt(i);
      if (c === '{') {
        stack.push(skip);
        i += 1;
        continue;
      }
      if (c === '}') {
        flush();
        skip = stack.length ? !!stack.pop() : false;
        i += 1;
        continue;
      }
      if (c === '\\') {
        i += 1;
        if (i >= src.length) break;
        var n = src.charAt(i);
        if (n === '\\' || n === '{' || n === '}') {
          emitChar(n);
          i += 1;
          continue;
        }
        if (n === '~') {
          emitChar('\u00a0');
          i += 1;
          continue;
        }
        if (n === '*') {
          skip = true;
          i += 1;
          continue;
        }
        if (n === "'") {
          var hex = src.substr(i + 1, 2);
          var b = parseInt(hex, 16);
          if (!isNaN(b)) emitByte(b);
          i += 3;
          continue;
        }
        if (n === '\r' || n === '\n') {
          i += 1;
          continue;
        }
        if (n === '-') {
          i += 1;
          continue;
        }
        var m = i;
        while (m < src.length && /[a-zA-Z]/.test(src.charAt(m))) m += 1;
        var word = src.slice(i, m);
        var sign = '';
        if (src.charAt(m) === '-') { sign = '-'; m += 1; }
        var numStart = m;
        while (m < src.length && /[0-9]/.test(src.charAt(m))) m += 1;
        var param = numStart < m ? parseInt(sign + src.slice(numStart, m), 10) : null;
        if (src.charAt(m) === ' ') m += 1;
        i = m;
        if (!word) continue;
        if (DEST[word]) { skip = true; continue; }
        if (word === 'ansicpg' && param !== null) { codepage = param; continue; }
        if (word === 'uc' && param !== null) { ucSkip = Math.max(0, param); continue; }
        if (word === 'u' && param !== null) {
          var code = param < 0 ? param + 65536 : param;
          emitChar(String.fromCharCode(code));
          pendingSkip = ucSkip;
          continue;
        }
        if (word === 'par' || word === 'line' || word === 'row') { emitChar('\n'); continue; }
        if (word === 'tab' || word === 'cell') { emitChar('\t'); continue; }
        if (word === 'emdash') { emitChar('\u2014'); continue; }
        if (word === 'endash') { emitChar('\u2013'); continue; }
        if (word === 'bullet') { emitChar('\u2022'); continue; }
        if (word === 'bin' && param !== null && param > 0) { i += param; continue; }
        continue;
      }
      if (c === '\r' || c === '\n') { i += 1; continue; }
      emitChar(c);
      i += 1;
    }
    flush();
    return out.join('').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function readScriptFile(file) {
    var name = (file.name || '').toLowerCase();
    if (name.endsWith('.txt')) return file.text();
    if (name.endsWith('.rtf')) return file.text().then(rtfToPlain);
    if (name.endsWith('.docx')) {
      if (!window.mammoth) return Promise.reject(new Error('DOCX 解析库未加载'));
      return file.arrayBuffer().then(function (buffer) {
        return window.mammoth.extractRawText({ arrayBuffer: buffer });
      }).then(function (result) { return result.value || ''; });
    }
    if (name.endsWith('.doc')) {
      if (!window.WordExtractor) return Promise.reject(new Error('DOC 解析库未加载'));
      return file.arrayBuffer().then(function (buffer) {
        var extractor = new window.WordExtractor();
        return extractor.extract(window.Buffer.from(buffer));
      }).then(function (doc) { return doc.getBody() || ''; });
    }
    return Promise.reject(new Error('不支持的文档格式'));
  }

  function applyImportedText(text, autoStart) {
    var value = String(text || '').replace(/\r\n?/g, '\n');
    if (!value.trim()) return false;
    if (state.view === 'stage') exitStage();
    state.text = value;
    state.offset = 0;
    state.completed = false;
    state.playing = false;
    els.scriptInput.value = value;
    updateDocStats();
    scheduleSaveText();
    updateSaveState();
    if (autoStart) {
      enterStage({ autoPlay: true });
    }
    return true;
  }

  function receiveNativeDocument(name, base64) {
    try {
      var binary = atob(base64);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      var file = new File([bytes], name || 'document.txt');
      readScriptFile(file).then(function (text) {
        if (applyImportedText(text)) showToast('文档已导入');
      }).catch(function (err) {
        showToast(err && err.message ? err.message : '文档解析失败');
      });
    } catch (e) {
      showToast('文档读取失败');
    }
  }

  function insertTextAtCursor(text) {
    var input = els.scriptInput;
    var focused = document.activeElement === input;
    var value = input.value;
    var start = focused && typeof input.selectionStart === 'number' ? input.selectionStart : value.length;
    var end = focused && typeof input.selectionEnd === 'number' ? input.selectionEnd : value.length;
    if (start > end) { var t = start; start = end; end = t; }

    input.value = value.slice(0, start) + text + value.slice(end);
    var caret = start + text.length;
    input.selectionStart = caret;
    input.selectionEnd = caret;
    state.text = input.value;
    updateDocStats();
    scheduleSaveText();
    if (!focused) input.focus();
  }

  function pasteViaExecCommand() {
    var input = els.scriptInput;
    input.focus();
    var before = input.value;
    var ok = false;
    try { ok = document.execCommand('paste'); } catch (e) { ok = false; }
    if (ok && input.value !== before) {
      state.text = input.value;
      updateDocStats();
      scheduleSaveText();
      showToast('已粘贴');
      return true;
    }
    return false;
  }

  function promptManualPaste() {
    els.scriptInput.focus();
    showToast('请长按编辑区，在系统菜单里选择「粘贴」', 2800);
  }

  function handlePasteClick() {
    clearToast();

    // Android 原生壳：优先使用系统剪贴板桥（无需网络权限）。
    var nativeBridge = window.TeleprompterAndroid;
    if (nativeBridge && typeof nativeBridge.getClipboardText === 'function') {
      try {
        var nativeText = nativeBridge.getClipboardText();
        if (nativeText) {
          insertTextAtCursor(nativeText);
          showToast('已粘贴 ' + C.countChars(nativeText) + ' 个字符');
          return;
        }
      } catch (err) {
        // 继续尝试浏览器 Clipboard API。
      }
    }

    var supported = window.isSecureContext &&
      navigator.clipboard &&
      typeof navigator.clipboard.readText === 'function';

    if (!supported) {
      if (!pasteViaExecCommand()) promptManualPaste();
      return;
    }

    navigator.clipboard.readText().then(function (text) {
      if (!text) {
        showToast('剪贴板里没有可粘贴的文本');
        return;
      }
      insertTextAtCursor(text);
      showToast('已粘贴 ' + text.length + ' 个字符');
    }).catch(function () {
      if (!pasteViaExecCommand()) promptManualPaste();
    });
  }

  function handleClear() {
    if (!els.scriptInput.value) return;
    var ok = window.confirm('确定清空全部提词稿吗？此操作无法撤销。');
    if (!ok) return;
    var oldText = state.text;
    els.scriptInput.value = '';
    state.text = '';
    var saved = C.countChars(oldText) > 0 ? addHistory(oldText) : false;
    updateDocStats();
    saveTextNow();
    showToast(saved ? '已清空提词稿，原稿已存入历史记录' : '已清空提词稿');
    els.scriptInput.focus();
  }

  /* ==================== 历史记录 ==================== */

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatHistoryTime(ts) {
    var d = new Date(Number(ts) || Date.now());
    var now = new Date();
    var date = pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    var time = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return d.getFullYear() === now.getFullYear()
      ? date + ' ' + time
      : d.getFullYear() + '-' + date + ' ' + time;
  }

  function historySummary(text) {
    var t = String(text).replace(/\s+/g, ' ').trim();
    return t.length > 80 ? t.slice(0, 80) + '…' : t;
  }

  function addHistory(text) {
    if (state.demo) return false;
    if (!text || C.countChars(text) === 0) return false;
    state.history = C.pushHistory(state.history, { text: text }, C.HISTORY_LIMIT);
    saveHistory();
    if (state.view === 'edit') renderHistory();
    return true;
  }

  function renderHistory() {
    els.historyList.innerHTML = '';
    var list = state.history;
    els.historyCount.textContent = list.length + ' / ' + C.HISTORY_LIMIT;
    els.historyList.hidden = list.length === 0;
    els.historyEmpty.hidden = list.length > 0;

    list.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'history-item';

      var main = document.createElement('button');
      main.type = 'button';
      main.className = 'history-item-main';
      main.title = '载入这条文稿';

      var meta = document.createElement('span');
      meta.className = 'history-item-meta';
      meta.textContent = formatHistoryTime(item.updatedAt || item.createdAt) +
        ' · ' + item.chars + ' 字';

      var preview = document.createElement('span');
      preview.className = 'history-preview';
      preview.textContent = historySummary(item.text);

      main.appendChild(meta);
      main.appendChild(preview);
      main.addEventListener('click', function () {
        restoreHistory(item);
      });

      var actions = document.createElement('div');
      actions.className = 'history-actions';

      var restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn btn-ghost';
      restoreBtn.textContent = '恢复';
      restoreBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        restoreHistory(item);
      });

      var deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-ghost btn-danger';
      deleteBtn.textContent = '删除';
      deleteBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        deleteHistoryItem(item.id);
      });

      actions.appendChild(restoreBtn);
      actions.appendChild(deleteBtn);
      li.appendChild(main);
      li.appendChild(actions);
      els.historyList.appendChild(li);
    });
  }

  function restoreHistory(item) {
    if (!item || typeof item.text !== 'string') return;
    var current = state.text;
    if (C.countChars(current) > 0 && current !== item.text) {
      var ok = window.confirm('用这条历史记录替换当前编辑内容？');
      if (!ok) return;
    }

    state.text = item.text;
    els.scriptInput.value = item.text;
    els.scriptInput.selectionStart = item.text.length;
    els.scriptInput.selectionEnd = item.text.length;
    updateDocStats();
    saveTextNow();
    addHistory(item.text);
    showToast('已载入历史文稿');
  }

  function deleteHistoryItem(id) {
    var before = state.history.length;
    state.history = state.history.filter(function (it) { return it.id !== id; });
    if (state.history.length === before) return;
    saveHistory();
    renderHistory();
    showToast('已删除这条历史记录');
  }

  function clearHistory() {
    if (!state.history.length) {
      showToast('历史记录已经是空的');
      return;
    }
    if (!window.confirm('确定清空全部历史记录吗？此操作无法撤销。')) return;
    state.history = [];
    saveHistory();
    renderHistory();
    showToast('已清空历史记录');
  }

  function handleSaveCurrentToHistory() {
    if (state.demo) {
      showToast('演示模式不会写入历史记录');
      return;
    }
    state.text = els.scriptInput.value;
    if (C.countChars(state.text) === 0) {
      showToast('当前没有可保存的文稿');
      return;
    }
    var existed = state.history.some(function (it) { return it.text === state.text; });
    if (!addHistory(state.text)) {
      showToast('保存失败');
      return;
    }
    showToast(existed ? '已更新这条历史记录' : '已保存到历史记录');
  }

  /* ==================== 舞台：布局与剩余时间 ==================== */

  function setStatusBadge(text) {
    els.statusBadge.textContent = text;
    els.statusBadge.hidden = false;
  }

  function updateTransform() {
    els.mover.style.transform = 'translate3d(0, ' + (-state.offset) + 'px, 0)';
  }

  function updateProgressBar() {
    var T = state.metrics.textHeight;
    var pct = T > 0 ? (state.offset / T) * 100 : 0;
    els.progressFill.style.width = clamp(pct, 0, 100) + '%';
  }

  function updateRemaining(force) {
    var now = window.performance && performance.now ? performance.now() : Date.now();
    if (!force && now - state.lastRemainingUpdate < 200) return;
    state.lastRemainingUpdate = now;
    var secs = C.remainingSeconds(state.metrics.textHeight, state.offset, state.metrics.pxPerSec);
    var text = C.formatDuration(secs);
    if (els.remainingTime.textContent !== text) {
      els.remainingTime.textContent = text;
    }
  }

  function seekToRatio(ratio) {
    if (state.view !== 'stage') return;
    var T = state.metrics.textHeight;
    if (!(T > 0)) return;
    var value = Number(ratio);
    if (!isFinite(value)) return;
    if (state.playing) pause();
    state.completed = false;
    state.offset = clamp(value, 0, 1) * T;
    updateTransform();
    updateProgressBar();
    updateRemaining(true);
    saveProgress();
  }

  function measureLayout() {
    if (state.view !== 'stage') return;

    var H = els.stageView.clientHeight || window.innerHeight;
    els.stageView.style.setProperty('--stage-top-pad-min', (H * 0.16) + 'px');
    els.stageView.style.setProperty('--stage-font-size', state.settings.fontSize + 'px');

    var oldT = state.metrics.textHeight || 0;
    var ratio = oldT > 0 ? state.offset / oldT : 0;

    var T = els.scriptText.getBoundingClientRect().height;
    if (!(T > 0)) T = 0;

    var n = C.countChars(state.text);
    state.metrics.textHeight = T;
    state.metrics.charCount = n;
    state.metrics.pxPerSec = C.pxPerSec(T, n, state.settings.cpm);

    if (oldT > 0 && T > 0) {
      state.offset = clamp(ratio * T, 0, T);
    } else {
      state.offset = clamp(state.offset, 0, T);
    }

    updateTransform();
    updateEyeLine();
    schedulePreviewLines();
  }

  function extractPreviewLines() {
    if (state.view !== 'stage' || !els.scriptText.firstChild) return [];
    var node = els.scriptText.firstChild;
    if (node.nodeType !== 3) return [];
    var text = node.textContent || '';
    if (!text) return [];
    var range = document.createRange();
    var lines = [];
    var current = null;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\n') {
        lines.push(current ? current.text : '');
        current = null;
        continue;
      }
      if (ch === '\r') continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      var rect = range.getBoundingClientRect();
      if (!current || Math.abs(rect.top - current.top) > 1) {
        if (current) lines.push(current.text);
        current = { top: rect.top, text: '' };
      }
      current.text += ch;
    }
    if (current) lines.push(current.text);
    return lines;
  }

  function schedulePreviewLines() {
    if (state.view !== 'stage') return;
    if (previewLinesTimer) clearTimeout(previewLinesTimer);
    previewLinesTimer = setTimeout(function () {
      previewLinesTimer = null;
      var bridge = window.TeleprompterRemoteNative;
      if (!bridge || typeof bridge.setPreviewLines !== 'function') return;
      var lines = extractPreviewLines();
      if (!lines.length) return;
      try {
        bridge.setPreviewLines(JSON.stringify({ v: 1, lines: lines }));
        state.previewLinesVersion += 1;
        publishRemoteState();
      } catch (e) {}
    }, 60);
  }

  function syncLandscapeHistoryHeight() {
    var mobile = window.matchMedia('(max-width: 950px) and (max-height: 500px)').matches;
    var history = document.querySelector('.history-pane');
    var column = document.querySelector('.editor-column');
    if (!history) return;
    if (!mobile || !column) {
      history.style.height = '';
      return;
    }
    var height = Math.round(column.getBoundingClientRect().height);
    if (height > 0) history.style.height = height + 'px';
  }

  function scheduleLandscapeHistoryHeight() {
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () {
        requestAnimationFrame(syncLandscapeHistoryHeight);
      });
    } else {
      syncLandscapeHistoryHeight();
    }
  }

  function syncBottomOffset() {
    if (state.view !== 'stage') {
      els.stageView.style.setProperty('--bottom-offset', '0px');
      return;
    }
    var offset;
    if (state.controlsHidden) {
      offset = getSafeBottom();
    } else {
      offset = els.controls.offsetHeight || 0;
    }
    els.stageView.style.setProperty('--bottom-offset', offset + 'px');
  }

  /* ==================== 舞台：滚动引擎 ==================== */

  function tick(ts) {
    if (!state.playing) return;

    if (!lastFrameTs) lastFrameTs = ts;
    var dt = (ts - lastFrameTs) / 1000;
    lastFrameTs = ts;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.1) dt = 0.1;

    var T = state.metrics.textHeight;
    var speed = state.metrics.pxPerSec;
    if (!(T > 0) || !(speed > 0)) {
      pause();
      return;
    }

    state.offset = Math.min(T, state.offset + speed * dt);
    updateTransform();
    updateProgressBar();
    updateRemaining(false);

    if (state.offset >= T - 0.01) {
      finish();
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  function play() {
    if (state.view !== 'stage') return;
    if (state.completed) {
      restart();
    }
    var T = state.metrics.textHeight;
    if (!(T > 0) || !(state.metrics.pxPerSec > 0)) return;
    if (state.offset >= T) return;

    addHistory(state.text);
    closeColorPanel();
    state.playing = true;
    state.pausedByUser = false;
    lastFrameTs = 0;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
    updatePlayUI();
  }

  function pause() {
    var wasPlaying = state.playing;
    state.playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTs = 0;
    if (wasPlaying) {
      state.pausedByUser = true;
      updatePlayUI();
    }
    saveProgress();
  }

  function finish() {
    state.playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTs = 0;
    state.completed = true;
    state.offset = state.metrics.textHeight;
    updateTransform();
    updateProgressBar();
    updateRemaining(true);
    updatePlayUI();
    showControls();
    saveProgress();
    showToast('播放完成，点「重来」或播放键重新开始', 3200);
  }

  function restart() {
    state.playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTs = 0;
    state.completed = false;
    state.pausedByUser = false;
    state.offset = 0;
    updateTransform();
    updateProgressBar();
    updateRemaining(true);
    updatePlayUI();
    saveProgress();
    showToast('已回到开头');
  }

  function updatePlayUI() {
    var icon;
    if (state.playing) icon = '❚❚';
    else if (state.completed) icon = '↻';
    else icon = '▶';

    els.playBtn.textContent = icon;
    els.playBtn.setAttribute('aria-label',
      state.playing ? '暂停' : (state.completed ? '重新播放' : '播放'));

    if (state.completed) {
      setStatusBadge('已完成 · 点「重来」或播放键重播');
    } else if (state.playing) {
      els.statusBadge.hidden = true;
    } else if (state.pausedByUser) {
      setStatusBadge('已暂停');
    } else {
      setStatusBadge('点击屏幕开始');
    }
  }

  function togglePlayFromStage() {
    if (state.completed) return;
    if (state.playing) pause();
    else play();
  }

  function togglePlayFromButton() {
    if (state.completed) {
      restart();
      play();
      return;
    }
    if (state.playing) pause();
    else play();
  }

  /* ==================== 舞台：进入 / 退出 ==================== */

  function requestFullscreenSafe() {
    var el = document.documentElement;
    var fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (typeof fn !== 'function') return;
    try {
      var p = fn.call(el);
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  function exitFullscreenSafe() {
    if (!document.fullscreenElement) return;
    var fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (typeof fn !== 'function') return;
    try { fn.call(document); } catch (e) {}
  }

  function requestWakeLock() {
    if (!window.isSecureContext) return;
    if (!('wakeLock' in navigator)) return;
    try {
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLock = lock;
        lock.addEventListener('release', function () {
          if (wakeLock === lock) wakeLock = null;
        });
      }).catch(function () {});
    } catch (e) {}
  }

  function releaseWakeLock() {
    if (!wakeLock) return;
    var lock = wakeLock;
    wakeLock = null;
    try { lock.release().catch(function () {}); } catch (e) {}
  }

  function restoreProgress() {
    if (state.demo) return;
    var p = readProgress();
    if (!p) return;
    if (p.textHash !== hashText(state.text)) return;
    if (p.completed) return;
    var ratio = Number(p.ratio);
    if (!(ratio > 0.01 && ratio < 0.99)) return;
    var T = state.metrics.textHeight;
    if (!(T > 0)) return;

    state.offset = clamp(ratio * T, 0, T);
    updateTransform();
    updateProgressBar();
    updateRemaining(true);
    showToast('已从上次位置继续，点「重来」可回到开头', 3200);
  }

  function enterStage(options) {
    options = options || {};
    if (state.view === 'stage') return;

    state.text = els.scriptInput.value;
    if (C.countChars(state.text) === 0) {
      showToast('请先输入或粘贴提词稿');
      return;
    }

    els.scriptInput.blur();
    clearToast();

    state.view = 'stage';
    state.playing = false;
    state.completed = false;
    state.pausedByUser = false;
    state.offset = 0;
    state.controlsHidden = true;
    remoteAutoHidden = false;
    state.colorPanelOpen = false;

    saveTextNow();
    addHistory(state.text);

    els.scriptText.textContent = state.text;
    if (window.TeleprompterRemoteNative &&
        typeof window.TeleprompterRemoteNative.setScript === 'function') {
      try { window.TeleprompterRemoteNative.setScript(state.text); } catch (e) {}
    }
    els.editView.hidden = true;
    els.stageView.hidden = false;
    els.stageView.classList.add('is-controls-hidden');
    els.stageView.classList.remove('is-remote-hidden');
    els.showControlsBtn.hidden = false;
    els.quickControls.hidden = false;

    closeColorPanel();
    applySettings();
    updateSaveState();
    updatePlayUI();
    updateProgressBar();

    requestFullscreenSafe();
    requestWakeLock();
    if (window.TeleprompterOrientation &&
        typeof window.TeleprompterOrientation.setStageOrientation === 'function') {
      try { window.TeleprompterOrientation.setStageOrientation(true); } catch (e) {}
    }
    if (window.TeleprompterOrientation &&
        typeof window.TeleprompterOrientation.setStageMode === 'function') {
      try { window.TeleprompterOrientation.setStageMode(true); } catch (e) {}
    }

    requestAnimationFrame(function () {
      if (state.view !== 'stage') return;
      measureLayout();
      if (!options.skipRestore) restoreProgress();
      updateRemaining(true);
      updateProgressBar();
      updatePlayUI();
      syncBottomOffset();
      syncRemoteControls();
      if (options.autoPlay && state.view === 'stage' && !state.playing) {
        play();
      }
    });
  }

  function exitStage() {
    if (state.view !== 'stage') return;

    saveProgress();
    state.playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastFrameTs = 0;
    state.controlsHidden = false;
    remoteAutoHidden = false;

    exitFullscreenSafe();
    releaseWakeLock();
    if (window.TeleprompterOrientation &&
        typeof window.TeleprompterOrientation.setStageOrientation === 'function') {
      try { window.TeleprompterOrientation.setStageOrientation(false); } catch (e) {}
    }
    if (window.TeleprompterOrientation &&
        typeof window.TeleprompterOrientation.setStageMode === 'function') {
      try { window.TeleprompterOrientation.setStageMode(false); } catch (e) {}
    }
    closeColorPanel();

    els.stageView.hidden = true;
    els.stageView.classList.remove('is-controls-hidden');
    els.stageView.classList.remove('is-remote-hidden');
    els.showControlsBtn.hidden = true;
    els.quickControls.hidden = true;
    els.editView.hidden = false;
    state.view = 'edit';

    els.scriptInput.value = state.text;
    updateDocStats();
    updateSaveState();
    saveTextNow();
    renderHistory();
    requestAnimationFrame(function () {
      els.scriptInput.blur();
    });
  }

  /* ==================== 舞台：控件 ==================== */

  function setFontSize(value) {
    var next = clamp(Math.round(Number(value) || state.settings.fontSize),
      C.LIMITS.fontSize.min, C.LIMITS.fontSize.max);
    if (next === state.settings.fontSize) return;
    state.settings.fontSize = next;
    applyThemeVars();
    syncSettingsUI();

    if (state.view === 'stage') {
      measureLayout();
      updateRemaining(true);
      updateProgressBar();
    }
    scheduleSaveSettings();
  }

  function setCpm(value) {
    var raw = Number(value);
    if (!isFinite(raw)) return;
    var next = clamp(Math.round(raw / C.LIMITS.cpm.step) * C.LIMITS.cpm.step,
      C.LIMITS.cpm.min, C.LIMITS.cpm.max);
    if (next === state.settings.cpm) return;
    state.settings.cpm = next;
    syncSettingsUI();

    if (state.view === 'stage') {
      state.metrics.pxPerSec = C.pxPerSec(
        state.metrics.textHeight, state.metrics.charCount, next);
      updateRemaining(true);
    }
    updateDocStats();
    scheduleSaveSettings();
  }

  function setLineHeight(value) {
    var raw = Number(value);
    if (!isFinite(raw)) return;
    var next = clamp(Math.round(raw * 10) / 10,
      C.LIMITS.lineHeight.min, C.LIMITS.lineHeight.max);
    if (next === state.settings.lineHeight) return;
    state.settings.lineHeight = next;
    applyThemeVars();
    syncSettingsUI();

    if (state.view === 'stage') {
      measureLayout();
      updateRemaining(true);
      updateProgressBar();
    }
    scheduleSaveSettings();
  }

  function setSideMargin(value) {
    var raw = Number(value);
    if (!isFinite(raw)) return;
    var next = clamp(Math.round(raw),
      C.LIMITS.sideMargin.min, C.LIMITS.sideMargin.max);
    if (next === state.settings.sideMargin) return;
    state.settings.sideMargin = next;
    applyThemeVars();
    syncSettingsUI();

    if (state.view === 'stage') {
      measureLayout();
      updateRemaining(true);
      updateProgressBar();
    }
    scheduleSaveSettings();
  }

  function toggleMirror() {
    state.settings.mirror = !state.settings.mirror;
    applyThemeVars();
    scheduleSaveSettings();
    showToast(state.settings.mirror ? '镜像已开启（左右翻转）' : '镜像已关闭', 1600);
  }

  /* ==================== 手机遥控 ==================== */

  function showRemotePanel() {
    var bridge = window.TeleprompterRemoteNative;
    if (!bridge || typeof bridge.showPanel !== 'function') {
      showToast('手机遥控仅在 Android APK 中可用');
      return;
    }
    try {
      bridge.showPanel();
    } catch (e) {
      showToast('无法打开手机遥控');
    }
  }

  function remoteSnapshot() {
    var T = state.metrics.textHeight;
    var progress = T > 0 ? clamp(state.offset / T, 0, 1) : 0;
    var remaining = C.remainingSeconds(T, state.offset, state.metrics.pxPerSec);
    if (!isFinite(remaining)) remaining = 0;
    return {
      v: 1,
      view: state.view,
      playing: !!state.playing,
      completed: !!state.completed,
      cpm: state.settings.cpm,
      fontSize: state.settings.fontSize,
      lineHeight: state.settings.lineHeight,
      sideMargin: state.settings.sideMargin,
      mirror: !!state.settings.mirror,
      eyeLine: !!state.settings.eyeLine,
      eyeLineY: Number(state.settings.eyeLineY) || 0.42,
      bg: state.settings.bg,
      fg: state.settings.fg,
      progress: progress,
      offset: state.offset,
      textHeight: T,
      viewportWidth: els.stageView.clientWidth || window.innerWidth,
      viewportHeight: els.stageView.clientHeight || window.innerHeight,
      remainingSeconds: remaining,
      remainingText: C.formatDuration(remaining),
      charCount: C.countChars(state.view === 'stage'
        ? state.text : (els.scriptInput.value || '')),
      linesVersion: state.previewLinesVersion,
      controlsHidden: !!state.controlsHidden,
      ts: Date.now()
    };
  }

  function publishRemoteState() {
    var bridge = window.TeleprompterRemoteNative;
    if (!bridge || typeof bridge.publishState !== 'function') return;
    try {
      bridge.publishState(JSON.stringify(remoteSnapshot()));
    } catch (e) {}
  }

  function applyRemoteCommand(raw) {
    var cmd = raw;
    if (typeof raw === 'string') {
      try { cmd = JSON.parse(raw); } catch (e) { return false; }
    }
    var normalized = C.normalizeRemoteCommand(cmd);
    if (!normalized) return false;

    if (state.view !== 'stage') {
      if (normalized.action !== 'startStage') return false;
      var remoteText = els.scriptInput.value || '';
      if (C.countChars(remoteText) === 0) {
        showToast('被控端还未载入内容');
        return false;
      }
      state.text = remoteText;
      // 遥控端点“立即开始”只负责把当前文稿载入舞台：
      // 回到开头、保持暂停，等用户在遥控端点播放后再滚动。
      enterStage({ skipRestore: true });
      return true;
    }

    switch (normalized.action) {
      case 'togglePlay':
        togglePlayFromButton();
        break;
      case 'restart':
        restart();
        break;
      case 'setCpm':
        setCpm(normalized.value);
        break;
      case 'setFontSize':
        setFontSize(normalized.value);
        break;
      case 'setLineHeight':
        setLineHeight(normalized.value);
        break;
      case 'setSideMargin':
        setSideMargin(normalized.value);
        break;
      case 'setMirror':
        if (state.settings.mirror !== normalized.value) toggleMirror();
        break;
      case 'setEyeLine':
        if (state.settings.eyeLine !== normalized.value) {
          state.settings.eyeLine = normalized.value;
          updateEyeLine();
          scheduleSaveSettings();
        }
        break;
      case 'setEyeLineY':
        setEyeLineY(normalized.value);
        break;
      case 'seekRatio':
        seekToRatio(normalized.value);
        break;
      case 'startStage':
        if (!state.playing) play();
        break;
      default:
        return false;
    }

    publishRemoteState();
    return true;
  }

  function applyTheme(bg, fg) {
    var nextBg = C.isValidColor(bg) ? bg.toLowerCase() : state.settings.bg;
    var nextFg = C.isValidColor(fg) ? fg.toLowerCase() : state.settings.fg;
    if (nextBg === state.settings.bg && nextFg === state.settings.fg) return;

    state.settings.bg = nextBg;
    state.settings.fg = nextFg;
    applyThemeVars();
    syncSettingsUI();
    scheduleSaveSettings();
  }

  function resetTheme() {
    applyTheme(C.DEFAULTS.bg, C.DEFAULTS.fg);
    showToast('已恢复默认配色', 1600);
  }

  function renderSwatches() {
    els.bgSwatches.innerHTML = '';
    els.fgSwatches.innerHTML = '';

    C.COLOR_PRESETS.forEach(function (preset) {
      var bgBtn = document.createElement('button');
      bgBtn.type = 'button';
      bgBtn.className = 'swatch swatch-bg' +
        (state.settings.bg === preset.bg ? ' is-active' : '');
      bgBtn.style.background = preset.bg;
      bgBtn.title = preset.name + '（背景）';
      bgBtn.setAttribute('aria-label', preset.name + '背景');
      bgBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        applyTheme(preset.bg, state.settings.fg);
      });
      els.bgSwatches.appendChild(bgBtn);
    });

    C.TEXT_COLORS.forEach(function (color) {
      var fgBtn = document.createElement('button');
      fgBtn.type = 'button';
      fgBtn.className = 'swatch swatch-fg' +
        (state.settings.fg === color.value ? ' is-active' : '');
      fgBtn.style.background = '#6e6e73';
      fgBtn.style.color = color.value;
      fgBtn.textContent = 'Aa';
      fgBtn.title = color.name + '（文字）';
      fgBtn.setAttribute('aria-label', color.name + '文字颜色');
      fgBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        applyTheme(state.settings.bg, color.value);
      });
      els.fgSwatches.appendChild(fgBtn);
    });
  }

  function openColorPanel() {
    state.colorPanelOpen = true;
    renderSwatches();
    els.colorPanel.hidden = false;
    els.colorBtn.setAttribute('aria-expanded', 'true');
    syncBottomOffset();
  }

  function closeColorPanel() {
    state.colorPanelOpen = false;
    els.colorPanel.hidden = true;
    els.colorBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleColorPanel() {
    if (state.colorPanelOpen) closeColorPanel();
    else openColorPanel();
  }

  function hideControls() {
    state.controlsHidden = true;
    els.stageView.classList.add('is-controls-hidden');
    closeColorPanel();
    els.showControlsBtn.hidden = false;
    els.quickControls.hidden = false;
    syncBottomOffset();
  }

  function showControls() {
    state.controlsHidden = false;
    if (els.controls) {
      els.controls.style.transition = '';
      els.controls.style.transform = '';
    }
    els.stageView.classList.remove('is-controls-hidden');
    els.stageView.classList.remove('is-remote-hidden');
    els.showControlsBtn.hidden = true;
    els.quickControls.hidden = true;
    syncBottomOffset();
    requestAnimationFrame(syncBottomOffset);
  }

  function hideControlsForRemote() {
    state.controlsHidden = true;
    els.stageView.classList.add('is-controls-hidden');
    els.stageView.classList.add('is-remote-hidden');
    closeColorPanel();
    // 遥控在线时只隐藏底部大控件，保留“显示控件”和左右两侧的
    // 速度 / 字号快捷按钮，方便直接拿平板调整。
    els.showControlsBtn.hidden = false;
    els.quickControls.hidden = false;
    syncBottomOffset();
  }

  function syncRemoteControls() {
    if (state.view !== 'stage') {
      remoteAutoHidden = false;
      return;
    }
    var bridge = window.TeleprompterRemoteNative;
    if (!bridge || typeof bridge.isClientActive !== 'function') return;

    var active = false;
    try { active = !!bridge.isClientActive(); } catch (e) {}

    if (active) {
      if (!remoteAutoHidden) {
        remoteAutoHidden = true;
        if (!state.controlsHidden) hideControlsForRemote();
      }
    } else if (remoteAutoHidden) {
      remoteAutoHidden = false;
      showControls();
    }
  }

  /* ==================== 手势 ==================== */

  function isUiTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return !!(target.closest('.controls') ||
      target.closest('.color-panel') ||
      target.closest('.quick-controls') ||
      target.closest('.show-controls'));
  }

  function onStagePointerDown(e) {
    if (state.view !== 'stage') return;
    if (isUiTarget(e.target)) return;

    if (state.colorPanelOpen) {
      closeColorPanel();
      return;
    }

    if (e.button !== undefined && e.button !== 0) return;

    gesture = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset: state.offset,
      moved: false,
      startTime: Date.now()
    };
    try { els.stageView.setPointerCapture(e.pointerId); } catch (err) {}
  }

  function onStagePointerMove(e) {
    if (!gesture || e.pointerId !== gesture.id) return;

    var dy = e.clientY - gesture.startY;
    var dx = e.clientX - gesture.startX;

    if (!gesture.moved) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.5) {
        gesture.moved = true;
        return;
      }
      gesture.moved = true;
      if (state.playing) pause();
    }

    if (e.cancelable) e.preventDefault();

    var T = state.metrics.textHeight;
    state.offset = clamp(gesture.startOffset - dy, 0, T);
    if (state.completed && state.offset < T) {
      state.completed = false;
      updatePlayUI();
    }
    updateTransform();
    updateProgressBar();
    updateRemaining(true);
  }

  function endGesture(e) {
    if (!gesture) return;
    var g = gesture;
    gesture = null;

    try { els.stageView.releasePointerCapture(g.id); } catch (err) {}

    if (!g.moved) {
      var elapsed = Date.now() - g.startTime;
      if (elapsed < 600 && e && !isUiTarget(e.target)) {
        togglePlayFromStage();
      }
    }
    saveProgress();
  }

  function onStagePointerCancel() {
    if (!gesture) return;
    gesture = null;
  }

  /* ==================== 全局事件 ==================== */

  function handleResize() {
    if (state.view !== 'stage') return;
    invalidateSafeInsets();
    measureLayout();
    updateRemaining(true);
    updateProgressBar();
    syncBottomOffset();

    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (state.view !== 'stage') return;
      syncBottomOffset();
      measureLayout();
      updateRemaining(true);
    }, 220);
  }

  function bindEvents() {
    /* ---- 编辑页 ---- */
    els.scriptInput.addEventListener('input', function () {
      state.text = els.scriptInput.value;
      updateDocStats();
      scheduleSaveText();
    });

    els.pasteBtn.addEventListener('click', handlePasteClick);
    els.clearBtn.addEventListener('click', handleClear);

    els.saveCurrentBtn.addEventListener('click', handleSaveCurrentToHistory);
    els.clearHistoryBtn.addEventListener('click', clearHistory);

    if (els.importBtn && els.importFile) {
      els.importBtn.addEventListener('click', function (e) {
        e.preventDefault();
        if (window.TeleprompterDocumentPicker &&
            typeof window.TeleprompterDocumentPicker.pickDocument === 'function') {
          window.TeleprompterDocumentPicker.pickDocument();
          return;
        }
        els.importFile.click();
      });
      els.importFile.addEventListener('change', function () {
        var file = els.importFile.files && els.importFile.files[0];
        els.importFile.value = '';
        if (!file) return;
        readScriptFile(file).then(function (text) {
          if (applyImportedText(text)) showToast('文档已导入');
        }).catch(function (err) {
          showToast(err && err.message ? err.message : '文档解析失败');
        });
      });
    }

    els.startBtn.addEventListener('click', function () {
      state.text = els.scriptInput.value;
      if (C.countChars(state.text) === 0) {
        showToast('请先输入或粘贴提词稿');
        return;
      }
      saveTextNow();
      enterStage();
    });

    /* ---- 舞台控制 ---- */
    els.playBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      togglePlayFromButton();
    });

    els.fontRange.addEventListener('input', function () {
      setFontSize(Number(els.fontRange.value));
    });

    els.fontDown.addEventListener('click', function (e) {
      e.stopPropagation();
      setFontSize(state.settings.fontSize - C.LIMITS.fontSize.buttonStep);
    });

    els.fontUp.addEventListener('click', function (e) {
      e.stopPropagation();
      setFontSize(state.settings.fontSize + C.LIMITS.fontSize.buttonStep);
    });

    els.speedRange.addEventListener('input', function () {
      setCpm(Number(els.speedRange.value));
    });

    els.speedDown.addEventListener('click', function (e) {
      e.stopPropagation();
      setCpm(state.settings.cpm - C.LIMITS.cpm.step);
    });

    els.speedUp.addEventListener('click', function (e) {
      e.stopPropagation();
      setCpm(state.settings.cpm + C.LIMITS.cpm.step);
    });

    els.lineHeightRange.addEventListener('input', function () {
      setLineHeight(Number(els.lineHeightRange.value));
    });

    els.sideMarginRange.addEventListener('input', function () {
      setSideMargin(Number(els.sideMarginRange.value));
    });

    els.mirrorBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleMirror();
    });
    els.eyeLineBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setEyeLine(!state.settings.eyeLine);
      publishRemoteState();
    });
    var eyeDrag = { active: false, pointerId: null };
    els.eyeLineHandle.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0) return;
      eyeDrag.active = true;
      eyeDrag.pointerId = e.pointerId;
      try { els.eyeLineHandle.setPointerCapture(e.pointerId); } catch (err) {}
      e.stopPropagation();
      e.preventDefault();
    });
    els.eyeLineHandle.addEventListener('pointermove', function (e) {
      if (!eyeDrag.active || e.pointerId !== eyeDrag.pointerId) return;
      var rect = els.stageView.getBoundingClientRect();
      if (!(rect.height > 0)) return;
      setEyeLineY((e.clientY - rect.top) / rect.height);
      publishRemoteState();
      e.stopPropagation();
      e.preventDefault();
    });
    function endEyeDrag(e) {
      if (!eyeDrag.active) return;
      eyeDrag.active = false;
      try { els.eyeLineHandle.releasePointerCapture(e.pointerId); } catch (err) {}
      scheduleSaveSettings();
      publishRemoteState();
      e.stopPropagation();
    }
    els.eyeLineHandle.addEventListener('pointerup', endEyeDrag);
    els.eyeLineHandle.addEventListener('pointercancel', endEyeDrag);

    els.restartBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      restart();
    });

    els.backBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      exitStage();
    });

    if (els.remoteBtn) {
      els.remoteBtn.addEventListener('click', showRemotePanel);
    }
    if (els.scanRemoteBtn) {
      if (window.TeleprompterScanner) {
        els.scanRemoteBtn.hidden = false;
      }
      els.scanRemoteBtn.addEventListener('click', function () {
        var remoteActive = false;
        try {
          remoteActive = !!(window.TeleprompterRemoteNative &&
            typeof window.TeleprompterRemoteNative.isClientActive === 'function' &&
            window.TeleprompterRemoteNative.isClientActive());
        } catch (e) {}
        if (remoteActive) {
          showRemotePanel();
          return;
        }
        try {
          window.TeleprompterScanner.scanRemote();
        } catch (e) {
          showToast('无法打开扫码界面');
        }
      });
    }
    if (els.remoteStageBtn) {
      els.remoteStageBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        showRemotePanel();
      });
    }

    if (els.controlsGrip) {
      var gripStartY = null;
      var gripDy = 0;
      els.controlsGrip.addEventListener('pointerdown', function (e) {
        gripStartY = e.clientY;
        gripDy = 0;
        els.controls.style.transition = 'none';
        try { els.controlsGrip.setPointerCapture(e.pointerId); } catch (err) {}
        e.stopPropagation();
        e.preventDefault();
      });
      els.controlsGrip.addEventListener('pointermove', function (e) {
        if (gripStartY === null) return;
        gripDy = Math.max(0, e.clientY - gripStartY);
        els.controls.style.transform = 'translateY(' + gripDy + 'px)';
        e.stopPropagation();
        e.preventDefault();
      });
      function finishGrip() {
        if (gripStartY === null) return;
        gripStartY = null;
        els.controls.style.transition = 'transform 0.18s ease';
        if (gripDy > 56) {
          els.controls.style.transform = 'translateY(120%)';
          setTimeout(function () {
            hideControls();
            els.controls.style.transition = '';
            els.controls.style.transform = '';
          }, 170);
        } else {
          els.controls.style.transform = '';
          setTimeout(function () { els.controls.style.transition = ''; }, 190);
        }
      }
      els.controlsGrip.addEventListener('pointerup', function (e) {
        finishGrip();
        e.stopPropagation();
      });
      els.controlsGrip.addEventListener('pointercancel', function () {
        finishGrip();
      });
    }

    els.hideControlsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      hideControls();
    });

    els.showControlsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      showControls();
    });

    els.quickSpeedUp.addEventListener('click', function (e) {
      e.stopPropagation();
      setCpm(state.settings.cpm + C.LIMITS.cpm.step);
    });

    els.quickSpeedDown.addEventListener('click', function (e) {
      e.stopPropagation();
      setCpm(state.settings.cpm - C.LIMITS.cpm.step);
    });

    els.quickFontUp.addEventListener('click', function (e) {
      e.stopPropagation();
      setFontSize(state.settings.fontSize + C.LIMITS.fontSize.buttonStep);
    });

    els.quickFontDown.addEventListener('click', function (e) {
      e.stopPropagation();
      setFontSize(state.settings.fontSize - C.LIMITS.fontSize.buttonStep);
    });

    els.colorBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleColorPanel();
    });

    els.closeColorBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeColorPanel();
    });

    els.resetThemeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      resetTheme();
    });

    els.bgPicker.addEventListener('input', function () {
      applyTheme(els.bgPicker.value, state.settings.fg);
    });

    els.fgPicker.addEventListener('input', function () {
      applyTheme(state.settings.bg, els.fgPicker.value);
    });

    /* ---- 舞台手势 ---- */
    els.stageView.addEventListener('pointerdown', onStagePointerDown);
    els.stageView.addEventListener('pointermove', onStagePointerMove, { passive: false });
    els.stageView.addEventListener('pointerup', endGesture);
    els.stageView.addEventListener('pointercancel', onStagePointerCancel);
    els.stageView.addEventListener('contextmenu', function (e) {
      if (state.view === 'stage') e.preventDefault();
    });

    /* ---- 窗口 / 系统 ---- */
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', function () {
      setTimeout(handleResize, 350);
    });

    document.addEventListener('fullscreenchange', function () {
      if (state.view === 'stage') setTimeout(handleResize, 120);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (state.view === 'stage' && state.playing) pause();
        if (state.view === 'edit') saveTextNow();
      } else if (state.view === 'stage') {
        requestWakeLock();
      }
    });

    window.addEventListener('pagehide', function () {
      saveTextNow();
      if (state.view === 'stage') saveProgress();
    });

    document.addEventListener('keydown', function (e) {
      if (state.view !== 'stage') return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      switch (e.key) {
        case ' ':
        case 'Spacebar':
          e.preventDefault();
          togglePlayFromStage();
          break;
        case 'ArrowUp':
          e.preventDefault();
          setCpm(state.settings.cpm + C.LIMITS.cpm.step);
          break;
        case 'ArrowDown':
          e.preventDefault();
          setCpm(state.settings.cpm - C.LIMITS.cpm.step);
          break;
        case 'r':
        case 'R':
          restart();
          break;
        case 'Escape':
          exitStage();
          break;
      }
    });

    if (typeof ResizeObserver === 'function') {
      var ro = new ResizeObserver(function () {
        if (state.view === 'stage') syncBottomOffset();
      });
      ro.observe(els.controls);
    }
  }

  function syncStatsPlacement() {
    var stats = document.querySelector('.doc-stats');
    if (!stats || !els.headerStatsSlot || !els.footerStatsSlot) return;
    var mobile = window.matchMedia('(max-width: 700px)').matches;
    var target = mobile ? els.footerStatsSlot : els.headerStatsSlot;
    if (stats.parentElement !== target) target.appendChild(stats);
    positionFooterStats();
    requestAnimationFrame(positionFooterStats);
    setTimeout(positionFooterStats, 120);
  }

  function positionFooterStats() {
    var slot = els.footerStatsSlot;
    if (!slot || !window.matchMedia('(max-width: 700px)').matches) {
      if (slot) slot.style.bottom = '';
      return;
    }
    var start = els.startBtn.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var h = slot.getBoundingClientRect().height || 34;
    var gap = Math.max(0, vh - start.bottom);
    var top = start.bottom + (gap - h) / 2;
    // 空间不足时至少留 10px，避免统计胶囊与开始按钮贴在一起。
    top = Math.max(top, start.bottom + 10);
    if (top + h > vh - 6) top = Math.max(start.bottom + 8, vh - h - 6);
    slot.style.bottom = Math.max(6, vh - top - h) + 'px';
  }

  /* ==================== 演示 / 调试模式 ==================== */

  function setupDemoMode() {
    var params = new URLSearchParams(window.location.search);
    if (params.get('demo') !== '1') return;

    state.demo = true;
    state.text = DEMO_TEXT;
    els.scriptInput.value = state.text;

    if (params.get('mirror') === '1') state.settings.mirror = true;
    if (params.get('bg')) {
      var bg = '#' + params.get('bg').replace('#', '');
      if (C.isValidColor(bg)) state.settings.bg = bg;
    }
    if (params.get('fg')) {
      var fg = '#' + params.get('fg').replace('#', '');
      if (C.isValidColor(fg)) state.settings.fg = fg;
    }

    applySettings();
    updateDocStats();
    updateSaveState();
    enterStage({ skipRestore: true });

    if (params.get('seek') === '1') {
      setTimeout(function () {
        if (state.view !== 'stage') return;
        var T = state.metrics.textHeight;
        if (!(T > 0)) return;
        state.offset = T * 0.5;
        updateTransform();
        updateProgressBar();
        updateRemaining(true);
      }, 350);
    }

    if (params.get('playing') === '1') {
      setTimeout(function () {
        if (state.view === 'stage') play();
      }, 450);
    }
  }

  /* ==================== 初始化 ==================== */

  function init() {
    state.storageAvailable = detectStorage();
    loadInitialState();

    els.scriptInput.value = state.text;
    els.scriptInput.selectionStart = state.text.length;
    els.scriptInput.selectionEnd = state.text.length;

    applySettings();
    updateSaveState();
    updateDocStats();
    renderSwatches();
    renderHistory();
    bindEvents();

    if (!window.TeleprompterRemoteNative) {
      if (els.remoteBtn) els.remoteBtn.hidden = true;
      if (els.remoteStageBtn) els.remoteStageBtn.hidden = true;
    }


    window.TeleprompterDocumentReceiver = {
      receive: receiveNativeDocument
    };
    window.TeleprompterApp = {
      mergeNativeHistory: mergeNativeHistory
    };
    mergeNativeHistory();
    syncStatsPlacement();
    scheduleLandscapeHistoryHeight();
    if (window.matchMedia) {
      var statsMq = window.matchMedia('(max-width: 700px)');
      var onStatsMq = function () { syncStatsPlacement(); };
      if (statsMq.addEventListener) statsMq.addEventListener('change', onStatsMq);
      else if (statsMq.addListener) statsMq.addListener(onStatsMq);
      window.addEventListener('resize', function () {
        syncStatsPlacement();
        scheduleLandscapeHistoryHeight();
      });
      window.addEventListener('scroll', function () {
        if (window.requestAnimationFrame) requestAnimationFrame(positionFooterStats);
        else positionFooterStats();
      }, { passive: true });
      window.addEventListener('load', function () {
        positionFooterStats();
        scheduleLandscapeHistoryHeight();
      });
      setTimeout(positionFooterStats, 250);
    }
    if (window.TeleprompterAndroid) {
      document.documentElement.classList.add('is-native-app');
    }
    window.TeleprompterRemote = {
      applyCommand: applyRemoteCommand,
      importText: function (text) {
        if (!applyImportedText(text, false)) return false;
        if (state.view !== 'stage') enterStage();
        return true;
      },
      getSnapshot: remoteSnapshot
    };
    publishRemoteState();
    var remoteTick = 0;
    setInterval(function () {
      remoteTick += 1;
      var active = false;
      var bridge = window.TeleprompterRemoteNative;
      if (bridge && typeof bridge.isClientActive === 'function') {
        try { active = !!bridge.isClientActive(); } catch (e) {}
      }
      // 有遥控客户端且正在播放时 60Hz 发布真实 offset；否则退回约 4Hz。
      var fast = active && state.view === 'stage' && state.playing;
      if (fast || remoteTick % 16 === 0) publishRemoteState();
    }, 16);
    setInterval(syncRemoteControls, 250);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (state.view === 'stage') {
          measureLayout();
          updateRemaining(true);
          updateProgressBar();
        }
      }).catch(function () {});
    }

    setupDemoMode();
  }

  init();
})();
