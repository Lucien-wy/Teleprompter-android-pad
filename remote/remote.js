(function () {
  'use strict';

  var POLL_MS = 250;
  var PIN_KEY = 'tp.remote.pin';
  var PREVIEW_BUFFER_MS = 90;

  var els = {
    app: document.querySelector('.app'),
    connDot: document.getElementById('connDot'),
    connText: document.getElementById('connText'),
    fullscreenBtn: document.getElementById('fullscreenBtn'),
    immersiveExit: document.getElementById('immersiveExit'),
    previewWrap: document.getElementById('previewWrap'),
    previewStage: document.getElementById('previewStage'),
    previewLines: document.getElementById('previewLines'),
    previewText: document.getElementById('previewText'),
    previewEmpty: document.getElementById('previewEmpty'),
    previewEyeLine: document.getElementById('previewEyeLine'),
    previewEyeHandle: document.getElementById('previewEyeHandle'),
    eyeLineBtn: document.getElementById('eyeLineBtn'),
    stateLabel: document.getElementById('stateLabel'),
    progressText: document.getElementById('progressText'),
    progressFill: document.getElementById('progressFill'),
    progressTrack: document.getElementById('progressTrack'),
    remainingTime: document.getElementById('remainingTime'),
    stageGate: document.getElementById('stageGate'),
    startStageBtn: document.getElementById('startStageBtn'),
    controls: document.getElementById('controls'),
    playBtn: document.getElementById('playBtn'),
    restartBtn: document.getElementById('restartBtn'),
    mirrorBtn: document.getElementById('mirrorBtn'),
    cpmValue: document.getElementById('cpmValue'),
    cpmDown: document.getElementById('cpmDown'),
    cpmUp: document.getElementById('cpmUp'),
    fontValue: document.getElementById('fontValue'),
    fontDown: document.getElementById('fontDown'),
    fontUp: document.getElementById('fontUp'),
    lineHeightValue: document.getElementById('lineHeightValue'),
    marginValue: document.getElementById('marginValue'),
    pinOverlay: document.getElementById('pinOverlay'),
    pinForm: document.getElementById('pinForm'),
    pinInput: document.getElementById('pinInput'),
    pinError: document.getElementById('pinError'),
    importBtn: document.getElementById('importBtn'),
    importFile: document.getElementById('importFile'),
    remoteScriptInput: document.getElementById('remoteScriptInput'),
    sendScriptBtn: document.getElementById('sendScriptBtn'),
    clearScriptBtn: document.getElementById('clearScriptBtn'),
    toast: document.getElementById('toast')
  };

  var state = {
    pin: '',
    connected: false,
    stage: false,
    playing: false,
    completed: false,
    cpm: 280,
    fontSize: 100,
    lineHeight: 1.6,
    sideMargin: 5,
    mirror: false,
    eyeLine: false,
    eyeLinePending: null,
    eyeLinePendingAt: 0,
    eyeLineY: 0.42,
    eyeYDragging: false,
    eyeYPending: 0,
    eyeYPendingAt: 0,
    progress: 0,
    offset: 0,
    renderOffset: 0,
    previewSamples: [],
    previewScaleValue: 0,
    previewLayoutKey: '',
    previewRatioKey: '',
    previewMetricsDirty: true,
    previewMetricsTimer: null,
    pendingSettings: {},
    lastSampleAt: 0,
    sampleGaps: [],
    bufferMs: PREVIEW_BUFFER_MS,
    sse: false,
    eventSource: null,
    sseWatch: null,
    lastSseAt: 0,
    textHeight: 0,
    viewportWidth: 0,
    viewportHeight: 0,
    charCount: 0,
    bg: '#000000',
    fg: '#ffffff',
    script: '',
    scriptLoaded: false,
    scriptLoading: false,
    scriptRendered: false,
    stagePrev: false,
    remainingText: '--:--',
    lastStateAt: 0,
    failures: 0,
    stateTimer: null,
    sendTimers: {},
    seeking: false,
    seekPointer: null,
    seekStartY: 0,
    seekStartProgress: 0,
    seekTimer: null,
    lastSeekSent: 0,
    progressSeeking: false,
    progressPointer: null,
    progressPending: 0,
    progressPendingAt: 0,
    toastTimer: null,
    stopped: false
  };

  var isNativeRemote = /[?&]app=1(?:&|$)/.test(location.search);
  var sliders = {};

  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function roundStep(n, step) { return Math.round(n / step) * step; }
  function isPin(pin) { return /^\d{6}$/.test(pin); }

  function markSettingPending(key, value) {
    state.pendingSettings[key] = { value: value, at: Date.now() };
  }

  function acceptSetting(key, serverValue, currentValue, tolerance) {
    var pending = state.pendingSettings[key];
    if (!pending) return serverValue;
    if (Math.abs(serverValue - pending.value) <= tolerance) {
      delete state.pendingSettings[key];
      return serverValue;
    }
    if (Date.now() - pending.at > 1500) {
      delete state.pendingSettings[key];
      return serverValue;
    }
    return currentValue;
  }

  var UA = navigator.userAgent || '';
  var FORCE_COMPAT = false;
  try {
    FORCE_COMPAT = new URLSearchParams(location.search).get('compat') === '1';
  } catch (e) {}
  // Android WebView（Via/Mark.via 等）的系统全屏会走视频播放器 UI：
  // 强制横屏、亮度/音量手势、锁定/旋转/小窗按钮。这类浏览器改用页面内沉浸。
  var COMPAT_FULLSCREEN = FORCE_COMPAT || /Android/i.test(UA);

  var wakeLock = null;
  var wakeWarned = false;
  var firstGestureDone = false;

  function isImmersive() {
    return document.documentElement.classList.contains('is-immersive');
  }

  function updateImmersiveExit() {
    if (els.immersiveExit) els.immersiveExit.hidden = !isImmersive();
  }

  function toggleImmersive() {
    var on = !isImmersive();
    document.documentElement.classList.toggle('is-immersive', on);
    updateImmersiveExit();
    updateFullscreenButton();
    invalidatePreviewMetrics();
  }

  function stripVideos() {
    var videos = document.querySelectorAll('video');
    for (var i = 0; i < videos.length; i++) {
      var v = videos[i];
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
        v.remove();
      } catch (e) {}
    }
  }

  function lockCurrentOrientation() {
    if (!fullscreenElement() || !screen.orientation || !screen.orientation.lock) return;
    var type = window.matchMedia('(orientation: landscape)').matches
      ? 'landscape' : 'portrait';
    try {
      var p = screen.orientation.lock(type);
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function unlockOrientation() {
    if (screen.orientation && screen.orientation.unlock) {
      try { screen.orientation.unlock(); } catch (e) {}
    }
  }

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function fullscreenRequest() {
    var el = document.documentElement;
    if (el.requestFullscreen) return el.requestFullscreen();
    if (el.webkitRequestFullscreen) return el.webkitRequestFullscreen();
    return null;
  }

  function fullscreenExit() {
    if (document.exitFullscreen) return document.exitFullscreen();
    if (document.webkitExitFullscreen) return document.webkitExitFullscreen();
    return null;
  }

  function updateFullscreenButton() {
    var supported = !isNativeRemote && (COMPAT_FULLSCREEN ||
      !!(document.documentElement.requestFullscreen ||
        document.documentElement.webkitRequestFullscreen));
    if (els.fullscreenBtn) {
      els.fullscreenBtn.hidden = !supported;
      if (supported) {
        var active = COMPAT_FULLSCREEN ? isImmersive() : !!fullscreenElement();
        els.fullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
        els.fullscreenBtn.textContent = active ? '⤡' : '⛶';
        els.fullscreenBtn.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
        els.fullscreenBtn.title = active ? '退出全屏' : '进入全屏';
      }
    }
    updateImmersiveExit();
  }

  function toggleFullscreen() {
    stripVideos();
    if (COMPAT_FULLSCREEN) {
      toggleImmersive();
      return;
    }
    var p;
    if (fullscreenElement()) {
      p = fullscreenExit();
      unlockOrientation();
    } else {
      p = fullscreenRequest();
      if (p && p.then) p.then(lockCurrentOrientation).catch(function () {});
    }
    if (p && p.catch) p.catch(function () {});
    ensureAwake();
  }

  function showWakeUnavailable() {
    // APK 遥控件由 Activity 保持常亮；浏览器静默尝试，不再提示。
  }

  function ensureAwake() {
    if (navigator.wakeLock && navigator.wakeLock.request && window.isSecureContext) {
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLock = lock;
        if (lock.addEventListener) {
          lock.addEventListener('release', function () { wakeLock = null; });
        }
      }).catch(function () {
        showWakeUnavailable();
      });
    } else {
      showWakeUnavailable();
    }
  }

  function releaseWake() {
    if (wakeLock) {
      try { wakeLock.release(); } catch (e) {}
      wakeLock = null;
    }
  }

  function onFirstUserGesture() {
    if (firstGestureDone) return;
    firstGestureDone = true;
    ensureAwake();
  }

  var SLIDER_PAD = 13;

  function createSlider(id, options) {
    var root = document.getElementById(id);
    if (!root) return null;
    var thumb = root.querySelector('.slider-thumb');
    var fill = root.querySelector('.slider-fill');
    if (!thumb || !fill) return null;

    var s = {
      min: options.min,
      max: options.max,
      step: options.step,
      value: options.value,
      dragging: false,
      disabled: false,
      startX: 0,
      startY: 0,
      startValue: options.value,
      pointerId: null,
      onInput: options.onInput,
      onChange: options.onChange
    };

    function normalize(value) {
      var n = Number(value);
      if (!isFinite(n)) n = s.value;
      n = Math.round(n / s.step) * s.step;
      return clamp(n, s.min, s.max);
    }

    function paint() {
      var width = root.clientWidth || 0;
      if (!(width > 0)) return;
      var usable = Math.max(1, width - SLIDER_PAD * 2);
      var ratio = (s.value - s.min) / (s.max - s.min);
      var left = SLIDER_PAD + ratio * usable;
      thumb.style.left = left + 'px';
      fill.style.width = Math.max(0, left - SLIDER_PAD) + 'px';
      root.setAttribute('aria-valuenow', String(s.value));
      if (options.format) root.setAttribute('aria-valuetext', options.format(s.value));
    }

    s.paint = paint;
    s.isDragging = function () { return s.dragging; };
    s.setValue = function (value) {
      if (s.dragging) return;
      var next = normalize(value);
      if (next === s.value) return;
      s.value = next;
      paint();
    };
    s.setDisabled = function (disabled) {
      s.disabled = !!disabled;
      root.setAttribute('aria-disabled', s.disabled ? 'true' : 'false');
      thumb.disabled = s.disabled;
      if (s.disabled) {
        s.dragging = false;
        s.pointerId = null;
        root.classList.remove('is-dragging');
      }
    };

    function valueFromX(clientX) {
      var width = root.clientWidth || 0;
      var usable = Math.max(1, width - SLIDER_PAD * 2);
      var dx = clientX - s.startX;
      return normalize(s.startValue + (dx / usable) * (s.max - s.min));
    }

    thumb.addEventListener('pointerdown', function (event) {
      if (s.disabled) return;
      event.stopPropagation();
      s.dragging = true;
      s.pointerId = event.pointerId;
      s.startX = event.clientX;
      s.startY = event.clientY;
      s.startValue = s.value;
      root.classList.add('is-dragging');
      try { thumb.setPointerCapture(event.pointerId); } catch (e) {}
    });

    thumb.addEventListener('pointermove', function (event) {
      if (!s.dragging || event.pointerId !== s.pointerId) return;
      var dx = event.clientX - s.startX;
      var dy = event.clientY - s.startY;
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        s.dragging = false;
        s.pointerId = null;
        root.classList.remove('is-dragging');
        try { thumb.releasePointerCapture(event.pointerId); } catch (e) {}
        return;
      }
      var next = valueFromX(event.clientX);
      if (next === s.value) return;
      s.value = next;
      paint();
      if (s.onInput) s.onInput(s.value);
    });

    function finish(event) {
      if (!s.dragging || (event && event.pointerId !== s.pointerId)) return;
      s.dragging = false;
      s.pointerId = null;
      root.classList.remove('is-dragging');
      try { thumb.releasePointerCapture(event ? event.pointerId : 0); } catch (e) {}
      if (s.onChange) s.onChange(s.value);
    }

    thumb.addEventListener('pointerup', finish);
    thumb.addEventListener('pointercancel', finish);

    root.addEventListener('keydown', function (event) {
      if (s.disabled) return;
      var next = s.value;
      if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next += s.step;
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next -= s.step;
      else if (event.key === 'Home') next = s.min;
      else if (event.key === 'End') next = s.max;
      else return;
      event.preventDefault();
      next = normalize(next);
      if (next === s.value) return;
      s.value = next;
      paint();
      if (s.onInput) s.onInput(s.value);
      if (s.onChange) s.onChange(s.value);
    });

    window.addEventListener('resize', paint);
    paint();
    return s;
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2400);
  }

  function query(path) {
    return path + (path.indexOf('?') === -1 ? '?' : '&') + 'pin=' + encodeURIComponent(state.pin);
  }

  function updateConnUI() {
    els.connDot.classList.toggle('is-online', state.connected);
    els.connDot.classList.toggle('is-offline', !state.connected && state.failures > 1);
    els.connText.textContent = state.connected
      ? '已连接'
      : (state.failures > 1 ? '已断开，重连中…' : '连接中…');
    els.app.classList.toggle('is-offline', !state.connected && state.failures > 1);
  }

  function requirePin(message) {
    state.connected = false;
    state.pin = '';
    try { sessionStorage.removeItem(PIN_KEY); } catch (e) {}
    stopPolling();
    stopSse();
    els.pinOverlay.hidden = false;
    els.pinError.textContent = message || '';
    updateConnUI();
    renderControls();
    setTimeout(function () { els.pinInput.focus(); }, 60);
  }

  function handleStateData(data) {
    if (!data) return;
    state.failures = 0;
    state.connected = true;
    state.lastStateAt = Date.now();
    applyState(data);
    updateConnUI();
  }

  function startSse() {
    if (!window.EventSource || !state.pin || state.stopped) return;
    stopSse();
    var source = new EventSource(query('/api/event'));
    state.eventSource = source;
    // 关键：在收到第一条 SSE 消息之前不要关闭轮询。
    // 否则 SSE 建连但没数据时，手机永远停在旧状态（例如“平板还未开始题词”）。
    state.sse = false;
    state.lastSseAt = 0;
    if (state.sseWatch) clearInterval(state.sseWatch);
    state.sseWatch = setInterval(function () {
      if (!state.sse) return;
      if (Date.now() - state.lastSseAt > 1500) {
        stopSse();
        startPolling();
      }
    }, 500);
    source.onopen = function () {
      if (state.eventSource !== source) return;
      state.connected = true;
      state.failures = 0;
      updateConnUI();
    };
    source.onmessage = function (event) {
      if (state.eventSource !== source) return;
      if (!state.sse) {
        state.sse = true;
        stopPolling();
      }
      state.lastSseAt = Date.now();
      try { handleStateData(JSON.parse(event.data)); } catch (e) {}
    };
    source.onerror = function () {
      if (state.eventSource !== source) return;
      stopSse();
      startPolling();
    };
  }

  function stopSse() {
    if (state.eventSource) {
      try { state.eventSource.close(); } catch (e) {}
    }
    if (state.sseWatch) {
      clearInterval(state.sseWatch);
      state.sseWatch = null;
    }
    state.eventSource = null;
    state.sse = false;
  }

  function startPolling() {
    if (state.sse || state.stopped || !state.pin) return;
    if (state.stateTimer) return;
    scheduleState(0);
  }

  function requestState() {
    if (state.stopped || document.hidden || !state.pin) return;
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 1400) : null;

    fetch(query('/api/state'), {
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (res.status === 401) {
        requirePin('PIN 不正确或已失效，请重新输入。');
        return null;
      }
      if (res.status === 429) {
        throw new Error('PIN 尝试过多，请稍后再试');
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      handleStateData(data);
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      state.failures += 1;
      state.connected = false;
      updateConnUI();
      renderControls();
      if (state.failures === 1) showToast('连接中断，正在重连…');
    }).finally(function () {
      if (timer) clearTimeout(timer);
      if (state.sse) return;
      var delay = state.connected ? (state.playing ? 16 : POLL_MS) : 1000;
      scheduleState(delay);
    });
  }

  function scheduleState(delay) {
    clearTimeout(state.stateTimer);
    if (state.stopped || state.sse) return;
    state.stateTimer = setTimeout(requestState, delay);
  }

  function stopPolling() {
    clearTimeout(state.stateTimer);
    state.stateTimer = null;
  }

  function applyState(data) {
    if (!data || data.v !== 1) return;
    var wasStage = state.stagePrev;
    state.stage = data.view === 'stage';
    state.stagePrev = state.stage;
    if (state.stage && !wasStage) {
      state.script = '';
      state.scriptLoaded = false;
      state.scriptRendered = false;
      state.previewSamples = [];
      state.sampleGaps = [];
      state.lastSampleAt = 0;
      state.bufferMs = PREVIEW_BUFFER_MS;
      state.previewMetricsDirty = true;
      state.previewLayoutKey = '';
      state.lineLayoutKey = '';
      state.lines = [];
      state.linesLoadedVersion = 0;
      state.linesFailed = false;
      state.pendingSettings = {};
      if (state.previewMetricsTimer) {
        clearTimeout(state.previewMetricsTimer);
        state.previewMetricsTimer = null;
      }
    }
    state.playing = !!data.playing;
    state.completed = !!data.completed;
    state.cpm = acceptSetting('cpm', clamp(Number(data.cpm) || 280, 80, 600), state.cpm, 5);
    state.fontSize = acceptSetting('font', clamp(Number(data.fontSize) || 100, 100, 300), state.fontSize, 0.5);
    state.lineHeight = acceptSetting('line', clamp(Number(data.lineHeight) || 1.6, 1, 2), state.lineHeight, 0.05);
    state.sideMargin = acceptSetting('margin', clamp(Number(data.sideMargin) || 0, 0, 20), state.sideMargin, 0.5);
    state.mirror = !!data.mirror;
    var incomingEye = !!data.eyeLine;
    if (state.eyeLinePending !== null &&
        Date.now() - state.eyeLinePendingAt < 1500 &&
        incomingEye !== state.eyeLinePending) {
      // 刚点击眼线开关，忽略命令确认前回传的旧状态，避免闪一下。
    } else {
      state.eyeLine = incomingEye;
      if (incomingEye === state.eyeLinePending) state.eyeLinePending = null;
    }
    var incomingEyeY = clamp(Number(data.eyeLineY) || 0.42, 0.05, 0.95);
    if (!state.eyeYDragging) {
      if (state.eyeYPending && Date.now() - state.eyeYPendingAt < 1200 &&
          Math.abs(incomingEyeY - state.eyeYPending) > 0.01) {
        // 拖动刚结束，等待平板回传最终值，避免旧状态把眼线拉回去闪一下
      } else {
        state.eyeLineY = incomingEyeY;
        state.eyeYPending = 0;
      }
    }
    state.textHeight = Number(data.textHeight) || 0;
    state.viewportWidth = Number(data.viewportWidth) || 0;
    state.viewportHeight = Number(data.viewportHeight) || 0;
    state.charCount = Number(data.charCount) || 0;
    state.linesVersion = Number(data.linesVersion) || 0;
    state.bg = data.bg || '#000000';
    state.fg = data.fg || '#ffffff';
    if (!state.seeking && !state.progressSeeking) {
      var incomingProgress = clamp(Number(data.progress) || 0, 0, 1);
      var keepPending = state.progressPending &&
        Date.now() - state.progressPendingAt < 1200 &&
        Math.abs(incomingProgress - state.progressPending) > 0.005;
      if (!keepPending) {
        state.progress = incomingProgress;
        state.progressPending = 0;
        var offset = Number(data.offset);
        state.offset = isFinite(offset) ? offset : state.progress * state.textHeight;
        if (state.playing) {
          var nowSample = performance.now();
          if (state.lastSampleAt > 0) {
            var gap = nowSample - state.lastSampleAt;
            if (gap > 8 && gap < 500) {
              state.sampleGaps.push(gap);
              if (state.sampleGaps.length > 20) state.sampleGaps.shift();
              var sorted = state.sampleGaps.slice().sort(function (a, b) { return a - b; });
              var p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
              state.bufferMs = clamp(p95 * 2 + 30, PREVIEW_BUFFER_MS, 150);
            }
          }
          state.lastSampleAt = nowSample;
          state.previewSamples.push({ t: nowSample, offset: state.offset });
          if (state.previewSamples.length > 40) state.previewSamples.shift();
          if (state.previewSamples.length === 1) state.renderOffset = state.offset;
        } else {
          state.previewSamples = [];
          state.sampleGaps = [];
          state.lastSampleAt = 0;
          state.bufferMs = PREVIEW_BUFFER_MS;
          state.renderOffset = state.offset;
        }
      }
      state.remainingText = data.remainingText || '--:--';
    }
    render();
    fetchScript();
    if (state.stage && state.linesVersion > 0 &&
        state.linesVersion !== state.linesLoadedVersion) {
      fetchLines();
    }
  }

  function renderProgress() {
    els.progressFill.style.width = (state.progress * 100).toFixed(1) + '%';
    els.progressText.textContent = Math.round(state.progress * 100) + '%';
    els.progressTrack.setAttribute('aria-valuenow', String(Math.round(state.progress * 100)));
    els.remainingTime.textContent = state.remainingText;
  }

  function render() {
    els.stageGate.hidden = state.stage;
    renderProgress();

    var label;
    if (!state.connected) label = state.failures > 1 ? '已断开' : '连接中…';
    else if (!state.stage) label = '平板在编辑页';
    else if (state.completed) label = '播放完成';
    else if (state.playing) label = '正在滚动';
    else label = '已暂停';
    els.stateLabel.textContent = label;

    if (sliders.cpm && !sliders.cpm.isDragging()) {
      sliders.cpm.setValue(state.cpm);
      els.cpmValue.textContent = state.cpm + ' 字/分';
    }
    if (sliders.font && !sliders.font.isDragging()) {
      sliders.font.setValue(state.fontSize);
      els.fontValue.textContent = state.fontSize + ' px';
    }
    if (sliders.line && !sliders.line.isDragging()) {
      sliders.line.setValue(state.lineHeight);
      els.lineHeightValue.textContent = state.lineHeight.toFixed(1);
    }
    if (sliders.margin && !sliders.margin.isDragging()) {
      sliders.margin.setValue(state.sideMargin);
      els.marginValue.textContent = state.sideMargin + '%';
    }
    els.mirrorBtn.setAttribute('aria-pressed', state.mirror ? 'true' : 'false');

    if (!state.stage) {
      els.playBtn.textContent = '▶ 开始';
    } else if (state.completed) {
      els.playBtn.textContent = '↻ 重播';
    } else if (state.playing) {
      els.playBtn.textContent = '❚❚ 暂停';
    } else {
      els.playBtn.textContent = '▶ 继续';
    }

    renderTextPreview();
    renderEyeLine();
    renderControls();
  }

  function renderControls() {
    var enabled = state.connected && state.stage;
    els.controls.setAttribute('aria-disabled', enabled ? 'false' : 'true');
    [els.playBtn, els.restartBtn, els.mirrorBtn, els.cpmDown, els.cpmUp,
      els.fontDown, els.fontUp].forEach(function (btn) {
      if (btn) btn.disabled = !enabled;
    });
    ['cpm', 'font', 'line', 'margin'].forEach(function (key) {
      if (sliders[key]) sliders[key].setDisabled(!enabled);
    });
    if (!state.connected) {
      updateConnUI();
    } else if (!state.stage) {
      els.connText.textContent = '等待提词开始';
    } else {
      els.connText.textContent = '已连接';
    }
  }

  /* ==================== 文本预览：不抓屏、60fps ==================== */

  function measurePreview() {
    var rect = els.previewWrap.getBoundingClientRect();
    if (!(rect.width > 0) || !(state.viewportWidth > 0)) return false;
    var scale = rect.width / state.viewportWidth;
    state.previewScaleValue = scale;
    els.previewText.style.fontSize = (state.fontSize * scale) + 'px';
    els.previewText.style.lineHeight = String(state.lineHeight);
    els.previewText.style.left = state.sideMargin + '%';
    els.previewText.style.right = state.sideMargin + '%';
    els.previewText.style.top = Math.max(84 * scale, rect.height * 0.16) + 'px';
    return true;
  }

  function invalidatePreviewMetrics() {
    state.previewMetricsDirty = true;
    state.previewLayoutKey = '';
    state.previewScaleValue = 0;
    ['cpm', 'font', 'line', 'margin'].forEach(function (key) {
      if (sliders[key]) sliders[key].paint();
    });
    if (state.stage && state.scriptLoaded) renderTextPreview();
  }

  function fetchScript() {
    if (!state.stage || !state.connected || !state.pin) return;
    if (state.scriptLoaded || state.scriptLoading) return;
    state.scriptLoading = true;
    fetch(query('/api/script'), { cache: 'no-store' }).then(function (res) {
      if (res.status === 401) {
        requirePin('PIN 已失效，请重新输入。');
        return null;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      if (text === null) return;
      state.script = text;
      state.scriptLoaded = true;
      state.scriptRendered = false;
      state.previewMetricsDirty = true;
      state.previewLayoutKey = '';
      render();
    }).catch(function () {
      // 下一次状态轮询会重试
    }).finally(function () {
      state.scriptLoading = false;
    });
  }

  function fetchLines() {
    if (!state.stage || !state.connected || !state.pin) return;
    if (state.linesLoading) return;
    var version = state.linesVersion;
    state.linesLoading = true;
    state.linesFailed = false;
    fetch(query('/api/lines'), { cache: 'no-store' }).then(function (res) {
      if (res.status === 401) {
        requirePin('PIN 已失效，请重新输入。');
        return null;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || !Array.isArray(data.lines)) return;
      state.lines = data.lines;
      state.linesLoadedVersion = version;
      state.lineLayoutKey = '';
      state.linesFailed = false;
      render();
    }).catch(function () {
      state.linesFailed = true;
      render();
    }).finally(function () {
      state.linesLoading = false;
    });
  }

  function renderEyeLine() {
    if (!els.previewEyeLine) return;
    var on = state.stage && state.eyeLine;
    els.previewEyeLine.hidden = !on;
    if (els.eyeLineBtn) {
      els.eyeLineBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (!on) return;
    var rect = els.previewWrap.getBoundingClientRect();
    els.previewEyeLine.style.top =
      (clamp(state.eyeLineY, 0.05, 0.95) * rect.height) + 'px';
  }

  function renderTextPreview() {
    var lineMode = state.stage && state.lines.length > 0;
    var waitingLines = state.stage && state.linesVersion > 0 &&
      !lineMode && !state.linesFailed;
    if (waitingLines) {
      els.previewStage.hidden = true;
      els.previewLines.hidden = true;
      els.previewText.hidden = false;
      els.previewEmpty.hidden = false;
      var emptyStrong = els.previewEmpty.querySelector('strong');
      var emptySpan = els.previewEmpty.querySelector('span');
      if (emptyStrong) emptyStrong.textContent = '预览准备中';
      if (emptySpan) emptySpan.textContent = '正在同步平板真实换行…';
      return;
    }
    var ready = state.stage && (lineMode || (state.scriptLoaded && !!state.script));
    els.previewStage.hidden = !ready;
    els.previewEmpty.hidden = ready;
    if (!ready) return;

    var ratioKey = state.viewportWidth + '/' + state.viewportHeight;
    if (ratioKey !== state.previewRatioKey && state.viewportWidth > 0 && state.viewportHeight > 0) {
      state.previewRatioKey = ratioKey;
      els.previewWrap.style.setProperty('--stage-aspect',
        state.viewportWidth + ' / ' + state.viewportHeight);
      els.previewWrap.style.setProperty('--stage-ratio',
        String(state.viewportWidth / state.viewportHeight));
    }
    if (state.previewBgKey !== state.bg + state.fg) {
      state.previewBgKey = state.bg + state.fg;
      els.previewStage.style.background = state.bg;
      els.previewStage.style.color = state.fg;
    }
    if (lineMode) {
      els.previewText.hidden = true;
      els.previewLines.hidden = false;
      renderLinePreview();
      return;
    }
    els.previewLines.hidden = true;
    els.previewText.hidden = false;
    if (!state.scriptRendered) {
      els.previewText.textContent = state.script;
      state.scriptRendered = true;
    }

    var layoutKey = [state.viewportWidth, state.viewportHeight, state.fontSize,
      state.lineHeight, state.sideMargin].join('|');
    if (state.previewMetricsDirty || !(state.previewScaleValue > 0)) {
      state.previewLayoutKey = layoutKey;
      state.previewMetricsDirty = false;
      if (!measurePreview()) return;
    } else if (layoutKey !== state.previewLayoutKey) {
      // 字号/行距/边距连续变化时，不每帧重排整篇预览；合并到 180ms 后一次。
      state.previewLayoutKey = layoutKey;
      if (!state.previewMetricsTimer) {
        state.previewMetricsTimer = setTimeout(function () {
          state.previewMetricsTimer = null;
          state.previewMetricsDirty = true;
          renderTextPreview();
        }, 180);
      }
      renderPreviewOffset();
      return;
    }
    renderPreviewOffset();
  }

  function renderLinePreview() {
    var rect = els.previewWrap.getBoundingClientRect();
    if (!(rect.width > 0) || !(state.viewportWidth > 0)) return;
    var scale = rect.width / state.viewportWidth;
    state.previewScaleValue = scale;
    var key = [state.linesLoadedVersion, state.viewportWidth, state.viewportHeight,
      scale, state.fontSize, state.lineHeight, state.sideMargin].join('|');
    if (key === state.lineLayoutKey) {
      renderPreviewOffset();
      return;
    }
    state.lineLayoutKey = key;
    var lead = Math.max(84, state.viewportHeight * 0.16) * scale;
    var lineHeight = state.fontSize * state.lineHeight * scale;
    var font = state.fontSize * scale;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < state.lines.length; i++) {
      var div = document.createElement('div');
      div.className = 'preview-line';
      div.style.top = (lead + i * lineHeight) + 'px';
      div.style.fontSize = font + 'px';
      div.style.lineHeight = String(state.lineHeight);
      div.style.left = state.sideMargin + '%';
      div.style.right = state.sideMargin + '%';
      div.textContent = state.lines[i];
      frag.appendChild(div);
    }
    els.previewLines.textContent = '';
    els.previewLines.appendChild(frag);
    renderPreviewOffset();
  }

  function renderPreviewOffset() {
    var scale = state.previewScaleValue;
    if (!(scale > 0)) return;
    if (state.stage && state.lines.length > 0 && !els.previewLines.hidden) {
      els.previewLines.style.transform =
        'translate3d(0,' + (-state.renderOffset * scale) + 'px,0)';
    } else {
      els.previewText.style.transform =
        'translate3d(0,' + (-state.renderOffset * scale) + 'px,0)';
    }
  }

  function animatePreview() {
    if (state.stage && (state.scriptLoaded || state.lines.length > 0) &&
        state.playing && !state.seeking && state.previewSamples.length > 0) {
      var target = performance.now() - state.bufferMs;
      while (state.previewSamples.length > 2 &&
             state.previewSamples[1].t <= target) {
        state.previewSamples.shift();
      }
      var a = state.previewSamples[0];
      var b = state.previewSamples.length > 1 ? state.previewSamples[1] : null;
      var offset = a.offset;
      if (b && b.t > a.t && target > a.t) {
        var f = clamp((target - a.t) / (b.t - a.t), 0, 1);
        offset = a.offset + (b.offset - a.offset) * f;
      }
      state.renderOffset = clamp(offset, 0, state.textHeight);
      renderPreviewOffset();
    }
    requestAnimationFrame(animatePreview);
  }

  /* ==================== 命令 ==================== */

  function sendCommand(action, value) {
    if (!state.connected) return;
    if (!state.stage && action !== 'startStage') return;
    var body = { action: action };
    if (value !== undefined) body.value = value;
    fetch(query('/api/command'), {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (res.status === 401) {
        requirePin('PIN 已失效，请重新输入。');
        return;
      }
      if (res.status === 409) {
        showToast('平板当前不在提词页');
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      scheduleState(80);
    }).catch(function () {
      showToast('操作没有送到平板，请检查连接');
    });
  }

  function debounceSend(key, action, value, delay) {
    clearTimeout(state.sendTimers[key]);
    state.sendTimers[key] = setTimeout(function () {
      delete state.sendTimers[key];
      sendCommand(action, value);
    }, delay || 90);
  }

  function setLocalCpm(value) {
    state.cpm = clamp(roundStep(Number(value), 10), 80, 600);
    markSettingPending('cpm', state.cpm);
    els.cpmValue.textContent = state.cpm + ' 字/分';
    if (sliders.cpm && !sliders.cpm.isDragging()) sliders.cpm.setValue(state.cpm);
  }

  function setLocalFont(value) {
    state.fontSize = clamp(Math.round(Number(value)), 100, 300);
    markSettingPending('font', state.fontSize);
    els.fontValue.textContent = state.fontSize + ' px';
    if (sliders.font && !sliders.font.isDragging()) sliders.font.setValue(state.fontSize);
  }

  function setLocalLine(value) {
    state.lineHeight = clamp(Math.round(Number(value) * 10) / 10, 1, 2);
    markSettingPending('line', state.lineHeight);
    els.lineHeightValue.textContent = state.lineHeight.toFixed(1);
    if (sliders.line && !sliders.line.isDragging()) sliders.line.setValue(state.lineHeight);
  }

  function setLocalMargin(value) {
    state.sideMargin = clamp(Math.round(Number(value)), 0, 20);
    markSettingPending('margin', state.sideMargin);
    els.marginValue.textContent = state.sideMargin + '%';
    if (sliders.margin && !sliders.margin.isDragging()) sliders.margin.setValue(state.sideMargin);
  }

  function connectWithPin(pin) {
    state.pin = pin;
    state.stopped = false;
    state.failures = 0;
    state.connected = false;
    els.pinOverlay.hidden = true;
    els.pinError.textContent = '';
    try { sessionStorage.setItem(PIN_KEY, pin); } catch (e) {}
    startSse();
    updateConnUI();
    requestState();
  }

  /* ==================== 进度拖动 ==================== */

  function seekRatioFromPointer(clientY) {
    var dy = clientY - state.seekStartY;
    var rect = els.previewWrap.getBoundingClientRect();

    // 预览与平板同比例：手指 1 CSS px 对应平板 viewportWidth/预览宽度 个像素。
    if (rect.width > 0 && state.viewportWidth > 0 && state.textHeight > 0) {
      var tabletPxPerCss = state.viewportWidth / rect.width;
      var tabletDy = dy * tabletPxPerCss;
      return clamp(state.seekStartProgress - tabletDy / state.textHeight, 0, 1);
    }

    return clamp(state.seekStartProgress - dy / Math.max(1, rect.height), 0, 1);
  }

  function beginSeek(event) {
    if (!state.stage || !state.connected || !state.pin) return;
    if (state.seeking) return;
    state.seeking = true;
    state.previewSamples = [];
    state.seekPointer = event.pointerId;
    state.seekStartY = event.clientY;
    state.seekStartX = event.clientX;
    state.seekStartedAt = Date.now();
    state.seekMoved = false;
    state.seekStartProgress = state.progress;
    els.previewWrap.classList.add('is-seeking');
    try { els.previewWrap.setPointerCapture(event.pointerId); } catch (e) {}
    if (event.cancelable) event.preventDefault();
  }

  function sendSeekThrottled() {
    var now = Date.now();
    var elapsed = now - state.lastSeekSent;
    if (elapsed >= 50) {
      state.lastSeekSent = now;
      clearTimeout(state.seekTimer);
      state.seekTimer = null;
      sendCommand('seekRatio', state.progress);
      return;
    }
    if (!state.seekTimer) {
      state.seekTimer = setTimeout(function () {
        state.seekTimer = null;
        state.lastSeekSent = Date.now();
        sendCommand('seekRatio', state.progress);
      }, 50 - elapsed);
    }
  }

  function moveSeek(event) {
    if (!state.seeking || event.pointerId !== state.seekPointer) return;
    if (event.cancelable) event.preventDefault();
    if (Math.abs(event.clientY - state.seekStartY) > 6 ||
        Math.abs(event.clientX - (state.seekStartX || event.clientX)) > 6) {
      state.seekMoved = true;
    }
    state.progress = seekRatioFromPointer(event.clientY);
    state.renderOffset = state.progress * state.textHeight;
    renderProgress();
    renderPreviewOffset();
    // 前导 + 尾随节流：连续拖动时每 50ms 至少发一次，而不是等手指停下。
    sendSeekThrottled();
  }

  function endSeek(event, send) {
    if (!state.seeking || (event && event.pointerId !== state.seekPointer)) return;
    var ratio = event ? seekRatioFromPointer(event.clientY) : state.progress;
    var wasTap = !state.seekMoved && (Date.now() - state.seekStartedAt) < 450;
    state.progress = clamp(ratio, 0, 1);
    state.renderOffset = state.progress * state.textHeight;
    state.seeking = false;
    state.seekPointer = null;
    clearTimeout(state.seekTimer);
    state.seekTimer = null;
    state.lastSeekSent = Date.now();
    els.previewWrap.classList.remove('is-seeking');
    try { els.previewWrap.releasePointerCapture(event ? event.pointerId : 0); } catch (e) {}
    renderPreviewOffset();
    if (send !== false) {
      if (wasTap) sendCommand('togglePlay');
      else sendCommand('seekRatio', state.progress);
    }
    scheduleState(100);
  }

  /* ==================== 进度条拖动 ==================== */

  function progressFromEvent(event) {
    var rect = els.progressTrack.getBoundingClientRect();
    if (!(rect.width > 0)) return state.progress;
    return clamp((event.clientX - rect.left) / rect.width, 0, 1);
  }

  function beginProgressSeek(event) {
    if (!state.stage || !state.connected || !state.pin) return;
    state.progressSeeking = true;
    state.progressPointer = event.pointerId;
    state.seeking = false;
    state.previewSamples = [];
    els.progressTrack.setPointerCapture(event.pointerId);
    state.progress = progressFromEvent(event);
    state.renderOffset = state.progress * state.textHeight;
    renderProgress();
    renderPreviewOffset();
    sendSeekThrottled();
    if (event.cancelable) event.preventDefault();
  }

  function moveProgressSeek(event) {
    if (!state.progressSeeking || event.pointerId !== state.progressPointer) return;
    state.progress = progressFromEvent(event);
    state.renderOffset = state.progress * state.textHeight;
    renderProgress();
    renderPreviewOffset();
    sendSeekThrottled();
    if (event.cancelable) event.preventDefault();
  }

  function endProgressSeek(event) {
    if (!state.progressSeeking || (event && event.pointerId !== state.progressPointer)) return;
    state.progress = progressFromEvent(event);
    state.renderOffset = state.progress * state.textHeight;
    state.progressSeeking = false;
    state.progressPointer = null;
    state.progressPending = state.progress;
    state.progressPendingAt = Date.now();
    clearTimeout(state.seekTimer);
    state.seekTimer = null;
    state.lastSeekSent = Date.now();
    renderProgress();
    renderPreviewOffset();
    sendCommand('seekRatio', state.progress);
    scheduleState(100);
    if (event && event.cancelable) event.preventDefault();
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

  function importScriptFile(file) {
    readScriptFile(file).then(function (text) {
      if (!text || !text.trim()) throw new Error('文档没有文字');
      els.remoteScriptInput.value = text;
      showToast('已导入到编辑框，确认后点“发送到平板”');
    }).catch(function (err) {
      showToast(err && err.message ? err.message : '文档解析失败');
    });
  }

  /* ==================== 绑定 ==================== */
  /* ==================== 绑定 ==================== */

  function bind() {
    els.sendScriptBtn.addEventListener('click', function () {
      var text = (els.remoteScriptInput.value || '').trim();
      if (!text) { showToast('请先输入或粘贴文稿'); return; }
      fetch(query('/api/import'), {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text })
      }).then(function (res) {
        if (res.status === 401) requirePin('PIN 已失效，请重新输入。');
        else if (!res.ok) throw new Error('发送失败');
        else showToast('文稿已发送到平板');
      }).catch(function (err) { showToast(err.message || '发送失败'); });
    });
    els.importBtn.addEventListener('click', function () {
      els.importFile.click();
    });
    els.importFile.addEventListener('change', function () {
      var file = els.importFile.files && els.importFile.files[0];
      els.importFile.value = '';
      if (file) importScriptFile(file);
    });
    els.pinForm.addEventListener('submit', function (event) {
      onFirstUserGesture();
      event.preventDefault();
      var pin = els.pinInput.value.replace(/\D/g, '').slice(0, 6);
      els.pinInput.value = pin;
      if (!isPin(pin)) {
        els.pinError.textContent = '请输入 6 位数字 PIN。';
        return;
      }
      connectWithPin(pin);
    });

    els.playBtn.addEventListener('click', function () {
      if (!state.playing) {
        var text = (els.remoteScriptInput.value || '').trim();
        if (text && window.TeleprompterRemoteHistory) {
          try { window.TeleprompterRemoteHistory.add(text); } catch (e) {}
        }
      }
      sendCommand('togglePlay');
    });
    if (els.startStageBtn) {
      els.startStageBtn.addEventListener('click', function () {
        if (!state.connected) { showToast('遥控端尚未连接'); return; }
        if (!state.stage && Number(state.charCount) <= 0) {
          showToast('被控端还未载入内容');
          return;
        }
        sendCommand('startStage');
      });
    }
    els.restartBtn.addEventListener('click', function () { sendCommand('restart'); });
    els.eyeLineBtn.addEventListener('click', function () {
      if (!state.stage) return;
      state.eyeLine = !state.eyeLine;
      state.eyeLinePending = state.eyeLine;
      state.eyeLinePendingAt = Date.now();
      renderEyeLine();
      sendCommand('setEyeLine', state.eyeLine);
    });
    if (els.clearScriptBtn) {
      els.clearScriptBtn.addEventListener('click', function () {
        els.remoteScriptInput.value = '';
        els.remoteScriptInput.focus();
        showToast('输入框已清空');
      });
    }
    var eyeDrag = { active: false, pointerId: null };
    els.previewEyeHandle.addEventListener('pointerdown', function (e) {
      if (!state.stage || !state.eyeLine) return;
      eyeDrag.active = true;
      eyeDrag.pointerId = e.pointerId;
      state.eyeYDragging = true;
      state.eyeYPending = 0;
      try { els.previewEyeHandle.setPointerCapture(e.pointerId); } catch (err) {}
      e.stopPropagation();
      e.preventDefault();
    });
    els.previewEyeHandle.addEventListener('pointermove', function (e) {
      if (!eyeDrag.active || e.pointerId !== eyeDrag.pointerId) return;
      var rect = els.previewWrap.getBoundingClientRect();
      if (!(rect.height > 0)) return;
      state.eyeLineY = clamp((e.clientY - rect.top) / rect.height, 0.05, 0.95);
      renderEyeLine();
      debounceSend('eyeY', 'setEyeLineY', state.eyeLineY, 80);
      e.stopPropagation();
      e.preventDefault();
    });
    function endEyeDrag(e) {
      if (!eyeDrag.active) return;
      eyeDrag.active = false;
      state.eyeYDragging = false;
      state.eyeYPending = state.eyeLineY;
      state.eyeYPendingAt = Date.now();
      try { els.previewEyeHandle.releasePointerCapture(e.pointerId); } catch (err) {}
      sendCommand('setEyeLineY', state.eyeLineY);
      e.stopPropagation();
    }
    els.previewEyeHandle.addEventListener('pointerup', endEyeDrag);
    els.previewEyeHandle.addEventListener('pointercancel', endEyeDrag);
    els.mirrorBtn.addEventListener('click', function () {
      if (!state.stage) return;
      state.mirror = !state.mirror;
      els.mirrorBtn.setAttribute('aria-pressed', state.mirror ? 'true' : 'false');
      sendCommand('setMirror', state.mirror);
    });

    els.cpmDown.addEventListener('click', function () {
      var value = clamp(state.cpm - 10, 80, 600);
      setLocalCpm(value);
      sendCommand('setCpm', value);
    });
    els.cpmUp.addEventListener('click', function () {
      var value = clamp(state.cpm + 10, 80, 600);
      setLocalCpm(value);
      sendCommand('setCpm', value);
    });

    els.fontDown.addEventListener('click', function () {
      var value = clamp(state.fontSize - 5, 100, 300);
      setLocalFont(value);
      sendCommand('setFontSize', value);
    });
    els.fontUp.addEventListener('click', function () {
      var value = clamp(state.fontSize + 5, 100, 300);
      setLocalFont(value);
      sendCommand('setFontSize', value);
    });

    els.previewWrap.addEventListener('pointerdown', beginSeek);
    els.previewWrap.addEventListener('pointermove', moveSeek);
    els.previewWrap.addEventListener('pointerup', function (e) { endSeek(e, true); });
    els.previewWrap.addEventListener('pointercancel', function (e) { endSeek(e, false); });
    els.progressTrack.addEventListener('pointerdown', beginProgressSeek);
    els.progressTrack.addEventListener('pointermove', moveProgressSeek);
    els.progressTrack.addEventListener('pointerup', endProgressSeek);
    els.progressTrack.addEventListener('pointercancel', endProgressSeek);

    if (els.fullscreenBtn) {
      els.fullscreenBtn.addEventListener('click', function () {
        onFirstUserGesture();
        toggleFullscreen();
      });
    }
    if (els.immersiveExit) {
      els.immersiveExit.addEventListener('click', function () {
        toggleImmersive();
      });
    }
    document.addEventListener('pointerdown', onFirstUserGesture,
      { capture: true, once: true });
    document.addEventListener('keydown', onFirstUserGesture, { once: true });
    document.addEventListener('fullscreenchange', function () {
      updateFullscreenButton();
      ensureAwake();
      invalidatePreviewMetrics();
      if (fullscreenElement()) lockCurrentOrientation(); else unlockOrientation();
    });
    document.addEventListener('webkitfullscreenchange', function () {
      updateFullscreenButton();
      ensureAwake();
      invalidatePreviewMetrics();
      if (fullscreenElement()) lockCurrentOrientation(); else unlockOrientation();
    });
    window.addEventListener('resize', function () {
      invalidatePreviewMetrics();
      renderEyeLine();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopPolling();
        stopSse();
        releaseWake();
      } else if (state.pin) {
        state.stopped = false;
        startSse();
        requestState();
        renderTextPreview();
        fetchScript();
        ensureAwake();
      }
    });
    window.addEventListener('pagehide', releaseWake);
  }

  function initSliders() {
    sliders.cpm = createSlider('cpmSlider', {
      min: 80, max: 600, step: 10, value: state.cpm,
      format: function (v) { return v + ' 字/分'; },
      onInput: function (v) { setLocalCpm(v); debounceSend('cpm', 'setCpm', v, 90); },
      onChange: function (v) { setLocalCpm(v); sendCommand('setCpm', v); }
    });
    sliders.font = createSlider('fontSlider', {
      min: 100, max: 300, step: 1, value: state.fontSize,
      format: function (v) { return v + ' px'; },
      onInput: function (v) { setLocalFont(v); debounceSend('font', 'setFontSize', v, 90); },
      onChange: function (v) { setLocalFont(v); sendCommand('setFontSize', v); }
    });
    sliders.line = createSlider('lineSlider', {
      min: 1, max: 2, step: 0.1, value: state.lineHeight,
      format: function (v) { return v.toFixed(1); },
      onInput: function (v) { setLocalLine(v); debounceSend('line', 'setLineHeight', v, 90); },
      onChange: function (v) { setLocalLine(v); sendCommand('setLineHeight', v); }
    });
    sliders.margin = createSlider('marginSlider', {
      min: 0, max: 20, step: 1, value: state.sideMargin,
      format: function (v) { return v + '%'; },
      onInput: function (v) { setLocalMargin(v); debounceSend('margin', 'setSideMargin', v, 90); },
      onChange: function (v) { setLocalMargin(v); sendCommand('setSideMargin', v); }
    });

  }

  function init() {
    if (isNativeRemote && els.fullscreenBtn) {
      els.fullscreenBtn.hidden = true;
    }
    var params = new URLSearchParams(location.search);
    var pin = params.get('pin') || '';
    if (!isPin(pin)) {
      try { pin = sessionStorage.getItem(PIN_KEY) || ''; } catch (e) { pin = ''; }
    }
    stripVideos();
    bind();
    initSliders();
    updateConnUI();
    updateFullscreenButton();
    updateImmersiveExit();
    render();
    if (isPin(pin)) {
      connectWithPin(pin);
    } else {
      requirePin('');
    }
    requestAnimationFrame(animatePreview);
    ensureAwake();
  }

  init();
})();
