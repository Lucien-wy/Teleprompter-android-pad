(function () {
  'use strict';

  var POLL_MS = 250;
  var POLL_PREVIEW_MS = 100;
  var PIN_KEY = 'tp.remote.pin';

  var els = {
    app: document.querySelector('.app'),
    connDot: document.getElementById('connDot'),
    connText: document.getElementById('connText'),
    previewWrap: document.getElementById('previewWrap'),
    previewImg: document.getElementById('previewImg'),
    previewEmpty: document.getElementById('previewEmpty'),
    previewHint: document.getElementById('previewHint'),
    stateLabel: document.getElementById('stateLabel'),
    progressText: document.getElementById('progressText'),
    progressFill: document.getElementById('progressFill'),
    remainingTime: document.getElementById('remainingTime'),
    stageGate: document.getElementById('stageGate'),
    controls: document.getElementById('controls'),
    playBtn: document.getElementById('playBtn'),
    restartBtn: document.getElementById('restartBtn'),
    mirrorBtn: document.getElementById('mirrorBtn'),
    cpmValue: document.getElementById('cpmValue'),
    cpmRange: document.getElementById('cpmRange'),
    cpmDown: document.getElementById('cpmDown'),
    cpmUp: document.getElementById('cpmUp'),
    fontValue: document.getElementById('fontValue'),
    fontRange: document.getElementById('fontRange'),
    fontDown: document.getElementById('fontDown'),
    fontUp: document.getElementById('fontUp'),
    lineHeightRange: document.getElementById('lineHeightRange'),
    lineHeightValue: document.getElementById('lineHeightValue'),
    marginRange: document.getElementById('marginRange'),
    marginValue: document.getElementById('marginValue'),
    pinOverlay: document.getElementById('pinOverlay'),
    pinForm: document.getElementById('pinForm'),
    pinInput: document.getElementById('pinInput'),
    pinError: document.getElementById('pinError'),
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
    progress: 0,
    textHeight: 0,
    viewportWidth: 0,
    viewportHeight: 0,
    remainingText: '--:--',
    lastStateAt: 0,
    failures: 0,
    stateTimer: null,
    previewMode: 'off',
    previewTimer: null,
    previewBusy: false,
    previewTimeout: null,
    sendTimers: {},
    dragging: {},
    seeking: false,
    seekPointer: null,
    seekStartY: 0,
    seekStartProgress: 0,
    seekTimer: null,
    toastTimer: null,
    stopped: false
  };

  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function roundStep(n, step) { return Math.round(n / step) * step; }
  function isPin(pin) { return /^\d{6}$/.test(pin); }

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
    stopPreview();
    els.pinOverlay.hidden = false;
    els.pinError.textContent = message || '';
    updateConnUI();
    renderControls();
    setTimeout(function () { els.pinInput.focus(); }, 60);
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
      if (!data) return;
      state.failures = 0;
      state.connected = true;
      state.lastStateAt = Date.now();
      applyState(data);
      updateConnUI();
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      state.failures += 1;
      state.connected = false;
      stopPreview();
      updateConnUI();
      renderControls();
      if (state.failures === 1) showToast('连接中断，正在重连…');
    }).finally(function () {
      if (timer) clearTimeout(timer);
      scheduleState(state.connected ? POLL_MS : 1000);
    });
  }

  function scheduleState(delay) {
    clearTimeout(state.stateTimer);
    if (state.stopped) return;
    state.stateTimer = setTimeout(requestState, delay);
  }

  function stopPolling() {
    clearTimeout(state.stateTimer);
    state.stateTimer = null;
  }

  function applyState(data) {
    if (!data || data.v !== 1) return;
    state.stage = data.view === 'stage';
    state.playing = !!data.playing;
    state.completed = !!data.completed;
    state.cpm = clamp(Number(data.cpm) || 280, 80, 600);
    state.fontSize = clamp(Number(data.fontSize) || 100, 100, 300);
    state.lineHeight = clamp(Number(data.lineHeight) || 1.6, 1, 2);
    state.sideMargin = clamp(Number(data.sideMargin) || 0, 0, 20);
    state.mirror = !!data.mirror;
    state.textHeight = Number(data.textHeight) || 0;
    state.viewportWidth = Number(data.viewportWidth) || 0;
    state.viewportHeight = Number(data.viewportHeight) || 0;
    if (!state.seeking) {
      state.progress = clamp(Number(data.progress) || 0, 0, 1);
      state.remainingText = data.remainingText || '--:--';
    }
    render();
  }

  function renderProgress() {
    els.progressFill.style.width = (state.progress * 100).toFixed(1) + '%';
    els.progressText.textContent = Math.round(state.progress * 100) + '%';
    els.remainingTime.textContent = state.remainingText;
  }

  function render() {
    els.stageGate.hidden = state.stage;
    els.previewHint.hidden = !state.stage;
    renderProgress();

    var label;
    if (!state.connected) label = state.failures > 1 ? '已断开' : '连接中…';
    else if (!state.stage) label = '平板在编辑页';
    else if (state.completed) label = '播放完成';
    else if (state.playing) label = '正在滚动';
    else label = '已暂停';
    els.stateLabel.textContent = label;

    if (!state.dragging.cpm) {
      els.cpmRange.value = String(state.cpm);
      els.cpmValue.textContent = state.cpm + ' 字/分';
    }
    if (!state.dragging.font) {
      els.fontRange.value = String(state.fontSize);
      els.fontValue.textContent = state.fontSize + ' px';
    }
    if (!state.dragging.line) {
      els.lineHeightRange.value = String(state.lineHeight);
      els.lineHeightValue.textContent = state.lineHeight.toFixed(1);
    }
    if (!state.dragging.margin) {
      els.marginRange.value = String(state.sideMargin);
      els.marginValue.textContent = state.sideMargin + '%';
    }
    els.mirrorBtn.setAttribute('aria-pressed', state.mirror ? 'true' : 'false');
    els.previewWrap.classList.toggle('is-mirrored', !!state.mirror);

    if (!state.stage) {
      els.playBtn.textContent = '▶ 开始';
    } else if (state.completed) {
      els.playBtn.textContent = '↻ 重播';
    } else if (state.playing) {
      els.playBtn.textContent = '❚❚ 暂停';
    } else {
      els.playBtn.textContent = '▶ 继续';
    }

    ensurePreview();
    renderControls();
  }

  function renderControls() {
    var enabled = state.connected && state.stage;
    els.controls.setAttribute('aria-disabled', enabled ? 'false' : 'true');
    [els.playBtn, els.restartBtn, els.mirrorBtn, els.cpmDown, els.cpmUp,
      els.fontDown, els.fontUp].forEach(function (btn) {
      if (btn) btn.disabled = !enabled;
    });
    [els.cpmRange, els.fontRange, els.lineHeightRange, els.marginRange].forEach(function (input) {
      if (input) input.disabled = !enabled;
    });
    if (!state.connected) {
      updateConnUI();
    } else if (!state.stage) {
      els.connText.textContent = '等待提词开始';
    } else {
      els.connText.textContent = '已连接';
    }
  }

  /* ==================== 预览：MJPEG 优先，轮询兜底 ==================== */

  function ensurePreview() {
    if (state.stage && state.connected && state.pin) {
      if (state.previewMode === 'off') startStream();
      return;
    }
    stopPreview();
    els.previewImg.hidden = true;
    els.previewEmpty.hidden = false;
  }

  function startStream() {
    if (state.previewMode !== 'off' || !state.stage || !state.connected || !state.pin) return;
    state.previewMode = 'stream';
    state.previewBusy = false;
    clearTimeout(state.previewTimer);
    clearTimeout(state.previewTimeout);
    els.previewEmpty.hidden = false;
    els.previewImg.hidden = true;
    els.previewImg.style.opacity = '1';

    els.previewImg.onload = function () {
      if (state.previewMode !== 'stream') return;
      clearTimeout(state.previewTimeout);
      els.previewEmpty.hidden = true;
      els.previewImg.hidden = false;
    };
    els.previewImg.onerror = function () {
      if (state.previewMode !== 'stream' || !state.stage || !state.connected) return;
      switchToPolling('实时流不可用，已切换为兼容预览');
    };

    state.previewTimeout = setTimeout(function () {
      if (state.previewMode === 'stream' && els.previewImg.hidden) {
        switchToPolling('实时流超时，已切换为兼容预览');
      }
    }, 5000);

    els.previewImg.src = query('/preview.mjpg') + '&t=' + Date.now();
  }

  function switchToPolling(message) {
    if (state.previewMode === 'stream') showToast(message);
    state.previewMode = 'poll';
    clearTimeout(state.previewTimeout);
    els.previewImg.onload = null;
    els.previewImg.onerror = null;
    els.previewImg.removeAttribute('src');
    els.previewImg.hidden = true;
    els.previewEmpty.hidden = false;
    startPollingLoop();
  }

  function startPollingLoop() {
    clearTimeout(state.previewTimer);
    state.previewBusy = false;
    previewLoop();
  }

  function previewLoop() {
    if (state.previewMode !== 'poll') return;
    if (state.stopped || document.hidden || !state.pin || !state.stage || !state.connected) {
      state.previewTimer = setTimeout(previewLoop, 800);
      return;
    }
    if (state.previewBusy) {
      state.previewTimer = setTimeout(previewLoop, 100);
      return;
    }

    state.previewBusy = true;
    clearTimeout(state.previewTimeout);
    state.previewTimeout = setTimeout(function () {
      state.previewBusy = false;
      state.previewTimer = setTimeout(previewLoop, POLL_PREVIEW_MS);
    }, 1800);

    function finish(ok) {
      state.previewBusy = false;
      clearTimeout(state.previewTimeout);
      if (ok) {
        els.previewEmpty.hidden = true;
        els.previewImg.hidden = false;
      } else {
        els.previewEmpty.hidden = false;
        els.previewImg.hidden = true;
      }
      if (state.previewMode === 'poll') {
        state.previewTimer = setTimeout(previewLoop, POLL_PREVIEW_MS);
      }
    }

    els.previewImg.onload = function () { finish(true); };
    els.previewImg.onerror = function () { finish(false); };
    els.previewImg.src = query('/preview.jpg') + '&t=' + Date.now();
  }

  function stopPreview() {
    state.previewMode = 'off';
    state.previewBusy = false;
    clearTimeout(state.previewTimer);
    clearTimeout(state.previewTimeout);
    els.previewImg.onload = null;
    els.previewImg.onerror = null;
    els.previewImg.removeAttribute('src');
    els.previewImg.hidden = true;
    els.previewEmpty.hidden = false;
  }

  /* ==================== 命令 ==================== */

  function sendCommand(action, value) {
    if (!state.connected || !state.stage) return;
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
    els.cpmRange.value = String(state.cpm);
    els.cpmValue.textContent = state.cpm + ' 字/分';
  }

  function setLocalFont(value) {
    state.fontSize = clamp(Math.round(Number(value)), 100, 300);
    els.fontRange.value = String(state.fontSize);
    els.fontValue.textContent = state.fontSize + ' px';
  }

  function setLocalLine(value) {
    state.lineHeight = clamp(Math.round(Number(value) * 10) / 10, 1, 2);
    els.lineHeightRange.value = String(state.lineHeight);
    els.lineHeightValue.textContent = state.lineHeight.toFixed(1);
  }

  function setLocalMargin(value) {
    state.sideMargin = clamp(Math.round(Number(value)), 0, 20);
    els.marginRange.value = String(state.sideMargin);
    els.marginValue.textContent = state.sideMargin + '%';
  }

  function connectWithPin(pin) {
    state.pin = pin;
    state.stopped = false;
    state.failures = 0;
    state.connected = false;
    els.pinOverlay.hidden = true;
    els.pinError.textContent = '';
    try { sessionStorage.setItem(PIN_KEY, pin); } catch (e) {}
    updateConnUI();
    requestState();
  }

  /* ==================== 进度拖动 ==================== */

  function seekRatioFromPointer(clientY) {
    var dy = clientY - state.seekStartY;
    var img = els.previewImg;
    var nw = img.naturalWidth;
    var nh = img.naturalHeight;
    var cw = img.clientWidth;
    var ch = img.clientHeight;

    // 手机预览只是平板画面的一张小图：把手指 CSS 像素换算成平板像素，
    // 再除以整篇文字高度，才能和 Pad 上直接拖动 1:1 跟手。
    if (nw > 0 && nh > 0 && cw > 0 && ch > 0
        && state.textHeight > 0 && state.viewportWidth > 0) {
      var scale = Math.min(cw / nw, ch / nh);
      var displayedWidth = nw * scale;
      if (displayedWidth > 0) {
        var tabletPxPerCss = state.viewportWidth / displayedWidth;
        var tabletDy = dy * tabletPxPerCss;
        return clamp(state.seekStartProgress - tabletDy / state.textHeight, 0, 1);
      }
    }

    // 状态字段缺失时的保守兜底。
    var rect = els.previewWrap.getBoundingClientRect();
    return clamp(state.seekStartProgress - dy / Math.max(1, rect.height), 0, 1);
  }

  function beginSeek(event) {
    if (!state.stage || !state.connected || !state.pin) return;
    if (state.seeking) return;
    state.seeking = true;
    state.seekPointer = event.pointerId;
    state.seekStartY = event.clientY;
    state.seekStartProgress = state.progress;
    els.previewWrap.classList.add('is-seeking');
    try { els.previewWrap.setPointerCapture(event.pointerId); } catch (e) {}
    if (event.cancelable) event.preventDefault();
  }

  function moveSeek(event) {
    if (!state.seeking || event.pointerId !== state.seekPointer) return;
    if (event.cancelable) event.preventDefault();
    state.progress = seekRatioFromPointer(event.clientY);
    renderProgress();
    clearTimeout(state.seekTimer);
    state.seekTimer = setTimeout(function () {
      sendCommand('seekRatio', state.progress);
    }, 80);
  }

  function endSeek(event, send) {
    if (!state.seeking || (event && event.pointerId !== state.seekPointer)) return;
    var ratio = event ? seekRatioFromPointer(event.clientY) : state.progress;
    state.progress = clamp(ratio, 0, 1);
    state.seeking = false;
    state.seekPointer = null;
    clearTimeout(state.seekTimer);
    els.previewWrap.classList.remove('is-seeking');
    try { els.previewWrap.releasePointerCapture(event ? event.pointerId : 0); } catch (e) {}
    if (send !== false) sendCommand('seekRatio', state.progress);
    scheduleState(100);
  }

  /* ==================== 绑定 ==================== */

  function bind() {
    els.pinForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var pin = els.pinInput.value.replace(/\D/g, '').slice(0, 6);
      els.pinInput.value = pin;
      if (!isPin(pin)) {
        els.pinError.textContent = '请输入 6 位数字 PIN。';
        return;
      }
      connectWithPin(pin);
    });

    els.playBtn.addEventListener('click', function () { sendCommand('togglePlay'); });
    els.restartBtn.addEventListener('click', function () { sendCommand('restart'); });
    els.mirrorBtn.addEventListener('click', function () {
      if (!state.stage) return;
      state.mirror = !state.mirror;
      els.mirrorBtn.setAttribute('aria-pressed', state.mirror ? 'true' : 'false');
      els.previewWrap.classList.toggle('is-mirrored', state.mirror);
      sendCommand('setMirror', state.mirror);
    });

    els.cpmRange.addEventListener('pointerdown', function () { state.dragging.cpm = true; });
    els.cpmRange.addEventListener('input', function () {
      var value = clamp(roundStep(Number(els.cpmRange.value), 10), 80, 600);
      setLocalCpm(value);
      debounceSend('cpm', 'setCpm', value, 90);
    });
    els.cpmRange.addEventListener('change', function () {
      state.dragging.cpm = false;
      var value = clamp(roundStep(Number(els.cpmRange.value), 10), 80, 600);
      setLocalCpm(value);
      sendCommand('setCpm', value);
    });
    els.cpmDown.addEventListener('click', function () {
      state.dragging.cpm = false;
      var value = clamp(state.cpm - 10, 80, 600);
      setLocalCpm(value);
      sendCommand('setCpm', value);
    });
    els.cpmUp.addEventListener('click', function () {
      state.dragging.cpm = false;
      var value = clamp(state.cpm + 10, 80, 600);
      setLocalCpm(value);
      sendCommand('setCpm', value);
    });

    els.fontRange.addEventListener('pointerdown', function () { state.dragging.font = true; });
    els.fontRange.addEventListener('input', function () {
      var value = clamp(Math.round(Number(els.fontRange.value)), 100, 300);
      setLocalFont(value);
      debounceSend('font', 'setFontSize', value, 90);
    });
    els.fontRange.addEventListener('change', function () {
      state.dragging.font = false;
      var value = clamp(Math.round(Number(els.fontRange.value)), 100, 300);
      setLocalFont(value);
      sendCommand('setFontSize', value);
    });
    els.fontDown.addEventListener('click', function () {
      state.dragging.font = false;
      var value = clamp(state.fontSize - 4, 100, 300);
      setLocalFont(value);
      sendCommand('setFontSize', value);
    });
    els.fontUp.addEventListener('click', function () {
      state.dragging.font = false;
      var value = clamp(state.fontSize + 4, 100, 300);
      setLocalFont(value);
      sendCommand('setFontSize', value);
    });

    els.lineHeightRange.addEventListener('pointerdown', function () { state.dragging.line = true; });
    els.lineHeightRange.addEventListener('input', function () {
      var value = Math.round(Number(els.lineHeightRange.value) * 10) / 10;
      setLocalLine(value);
      debounceSend('line', 'setLineHeight', value, 90);
    });
    els.lineHeightRange.addEventListener('change', function () {
      state.dragging.line = false;
      var value = Math.round(Number(els.lineHeightRange.value) * 10) / 10;
      setLocalLine(value);
      sendCommand('setLineHeight', value);
    });

    els.marginRange.addEventListener('pointerdown', function () { state.dragging.margin = true; });
    els.marginRange.addEventListener('input', function () {
      var value = Math.round(Number(els.marginRange.value));
      setLocalMargin(value);
      debounceSend('margin', 'setSideMargin', value, 90);
    });
    els.marginRange.addEventListener('change', function () {
      state.dragging.margin = false;
      var value = Math.round(Number(els.marginRange.value));
      setLocalMargin(value);
      sendCommand('setSideMargin', value);
    });

    window.addEventListener('pointerup', function () {
      state.dragging = {};
    });
    window.addEventListener('pointercancel', function () {
      state.dragging = {};
    });

    els.previewWrap.addEventListener('pointerdown', beginSeek);
    els.previewWrap.addEventListener('pointermove', moveSeek);
    els.previewWrap.addEventListener('pointerup', function (e) { endSeek(e, true); });
    els.previewWrap.addEventListener('pointercancel', function (e) { endSeek(e, false); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopPolling();
        stopPreview();
      } else if (state.pin) {
        state.stopped = false;
        scheduleState(0);
        if (state.stage) ensurePreview();
      }
    });
  }

  function init() {
    var params = new URLSearchParams(location.search);
    var pin = params.get('pin') || '';
    if (!isPin(pin)) {
      try { pin = sessionStorage.getItem(PIN_KEY) || ''; } catch (e) { pin = ''; }
    }
    bind();
    updateConnUI();
    render();
    if (isPin(pin)) {
      connectWithPin(pin);
    } else {
      requirePin('');
    }
  }

  init();
})();
