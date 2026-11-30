(function () {
  'use strict';

  var POLL_MS = 250;
  var PREVIEW_MS = 250;
  var PIN_KEY = 'tp.remote.pin';

  var els = {
    app: document.querySelector('.app'),
    connDot: document.getElementById('connDot'),
    connText: document.getElementById('connText'),
    previewImg: document.getElementById('previewImg'),
    previewEmpty: document.getElementById('previewEmpty'),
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
    remainingText: '--:--',
    lastStateAt: 0,
    failures: 0,
    stateTimer: null,
    previewTimer: null,
    previewBusy: false,
    previewTimerId: null,
    sendTimers: {},
    dragging: {},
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
    state.toastTimer = setTimeout(function () { els.toast.hidden = true; }, 2200);
  }

  function query(path) {
    return path + (path.indexOf('?') === -1 ? '?' : '&') + 'pin=' + encodeURIComponent(state.pin);
  }

  function setConnected(ok) {
    state.connected = !!ok;
    els.connDot.classList.toggle('is-online', state.connected);
    els.connDot.classList.toggle('is-offline', !state.connected && state.failures > 1);
    els.connText.textContent = state.connected ? '已连接' : (state.failures > 1 ? '已断开，重连中…' : '连接中…');
    els.app.classList.toggle('is-offline', !state.connected && state.failures > 1);
    renderControls();
  }

  function requirePin(message) {
    state.connected = false;
    state.pin = '';
    try { sessionStorage.removeItem(PIN_KEY); } catch (e) {}
    stopPolling();
    els.pinOverlay.hidden = false;
    els.pinError.textContent = message || '';
    setTimeout(function () { els.pinInput.focus(); }, 60);
    setConnected(false);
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
      state.lastStateAt = Date.now();
      applyState(data);
      setConnected(true);
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      state.failures += 1;
      setConnected(false);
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
    state.progress = clamp(Number(data.progress) || 0, 0, 1);
    state.remainingText = data.remainingText || '--:--';
    render();
  }

  function render() {
    els.stageGate.hidden = state.stage;
    els.progressFill.style.width = (state.progress * 100).toFixed(1) + '%';
    els.progressText.textContent = Math.round(state.progress * 100) + '%';
    els.remainingTime.textContent = state.remainingText;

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

    if (!state.stage) {
      els.playBtn.textContent = '▶ 开始';
    } else if (state.completed) {
      els.playBtn.textContent = '↻ 重播';
    } else if (state.playing) {
      els.playBtn.textContent = '❚❚ 暂停';
    } else {
      els.playBtn.textContent = '▶ 继续';
    }

    if (state.stage) {
      els.previewEmpty.hidden = true;
      els.previewImg.hidden = false;
    } else {
      els.previewEmpty.hidden = false;
      els.previewImg.hidden = true;
      els.previewImg.removeAttribute('src');
    }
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
    if (!enabled) {
      els.connText.textContent = state.connected ? '等待提词开始' : (state.failures > 1 ? '已断开，重连中…' : '连接中…');
    } else {
      els.connText.textContent = '已连接';
    }
  }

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

  function connectWithPin(pin) {
    state.pin = pin;
    state.stopped = false;
    state.failures = 0;
    els.pinOverlay.hidden = true;
    els.pinError.textContent = '';
    try { sessionStorage.setItem(PIN_KEY, pin); } catch (e) {}
    setConnected(false);
    requestState();
  }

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
      sendCommand('setMirror', !state.mirror);
    });

    els.cpmRange.addEventListener('pointerdown', function () { state.dragging.cpm = true; });
    els.cpmRange.addEventListener('input', function () {
      var value = clamp(roundStep(Number(els.cpmRange.value), 10), 80, 600);
      els.cpmValue.textContent = value + ' 字/分';
      debounceSend('cpm', 'setCpm', value, 90);
    });
    els.cpmRange.addEventListener('change', function () {
      state.dragging.cpm = false;
      var value = clamp(roundStep(Number(els.cpmRange.value), 10), 80, 600);
      sendCommand('setCpm', value);
    });
    els.cpmDown.addEventListener('click', function () { sendCommand('setCpm', clamp(state.cpm - 10, 80, 600)); });
    els.cpmUp.addEventListener('click', function () { sendCommand('setCpm', clamp(state.cpm + 10, 80, 600)); });

    els.fontRange.addEventListener('pointerdown', function () { state.dragging.font = true; });
    els.fontRange.addEventListener('input', function () {
      var value = clamp(Math.round(Number(els.fontRange.value)), 100, 300);
      els.fontValue.textContent = value + ' px';
      debounceSend('font', 'setFontSize', value, 90);
    });
    els.fontRange.addEventListener('change', function () {
      state.dragging.font = false;
      sendCommand('setFontSize', clamp(Math.round(Number(els.fontRange.value)), 100, 300));
    });
    els.fontDown.addEventListener('click', function () { sendCommand('setFontSize', clamp(state.fontSize - 4, 100, 300)); });
    els.fontUp.addEventListener('click', function () { sendCommand('setFontSize', clamp(state.fontSize + 4, 100, 300)); });

    els.lineHeightRange.addEventListener('pointerdown', function () { state.dragging.line = true; });
    els.lineHeightRange.addEventListener('input', function () {
      var value = Math.round(Number(els.lineHeightRange.value) * 10) / 10;
      els.lineHeightValue.textContent = value.toFixed(1);
      debounceSend('line', 'setLineHeight', value, 90);
    });
    els.lineHeightRange.addEventListener('change', function () {
      state.dragging.line = false;
      sendCommand('setLineHeight', Math.round(Number(els.lineHeightRange.value) * 10) / 10);
    });

    els.marginRange.addEventListener('pointerdown', function () { state.dragging.margin = true; });
    els.marginRange.addEventListener('input', function () {
      var value = Math.round(Number(els.marginRange.value));
      els.marginValue.textContent = value + '%';
      debounceSend('margin', 'setSideMargin', value, 90);
    });
    els.marginRange.addEventListener('change', function () {
      state.dragging.margin = false;
      sendCommand('setSideMargin', Math.round(Number(els.marginRange.value)));
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopPolling();
        clearTimeout(state.previewTimer);
        clearTimeout(state.previewTimerId);
      } else if (state.pin) {
        state.stopped = false;
        scheduleState(0);
        clearTimeout(state.previewTimer);
        state.previewTimer = setTimeout(previewLoop, 0);
      }
    });
  }

  function previewLoop() {
    if (state.stopped || document.hidden || !state.pin || !state.stage) {
      state.previewTimer = setTimeout(previewLoop, 800);
      return;
    }
    if (state.previewBusy) {
      state.previewTimer = setTimeout(previewLoop, 150);
      return;
    }

    state.previewBusy = true;
    clearTimeout(state.previewTimerId);
    state.previewTimerId = setTimeout(function () {
      state.previewBusy = false;
      state.previewTimer = setTimeout(previewLoop, PREVIEW_MS);
    }, 1800);

    function finish(ok) {
      state.previewBusy = false;
      clearTimeout(state.previewTimerId);
      if (ok) {
        els.previewEmpty.hidden = true;
        els.previewImg.hidden = false;
      } else {
        els.previewEmpty.hidden = false;
        els.previewImg.hidden = true;
      }
      state.previewTimer = setTimeout(previewLoop, PREVIEW_MS);
    }

    els.previewImg.onload = function () { finish(true); };
    els.previewImg.onerror = function () { finish(false); };
    els.previewImg.src = query('/preview.jpg') + '&t=' + Date.now();
  }

  function startPreview() {
    clearTimeout(state.previewTimer);
    state.previewTimer = null;
    previewLoop();
  }

  function init() {
    var params = new URLSearchParams(location.search);
    var pin = params.get('pin') || '';
    if (!isPin(pin)) {
      try { pin = sessionStorage.getItem(PIN_KEY) || ''; } catch (e) { pin = ''; }
    }
    bind();
    setConnected(false);
    render();
    if (isPin(pin)) {
      connectWithPin(pin);
    } else {
      requirePin('');
    }
    startPreview();
  }

  init();
})();
