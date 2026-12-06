/* ============================================================
 * 提词器 · 语音识别跟随预留接口（V1.0.0 未启用）
 *
 * 设计目标：
 * - 不绑定具体 ASR 引擎（Android SpeechRecognizer / 本地模型 / Web Speech）；
 * - V1.0.0 不申请麦克风权限、不联网、不显示语音 UI；
 * - 未来由原生桥或本地 ASR 调用 feedTranscript，驱动提词滚动。
 *
 * 典型调用：
 *   TeleprompterVoice.setScript(text);
 *   TeleprompterVoice.enable();
 *   TeleprompterVoice.onAnchor(function (payload) { ... });
 *   TeleprompterVoice.feedTranscript('识别出的文本', { final: true });
 * ============================================================ */
(function (root) {
  'use strict';

  var C = root.TeleprompterCore;
  if (!C) {
    console.error('[提词器] core.js 未加载，语音跟随接口不可用');
    return;
  }

  var state = {
    script: '',
    normalized: '',
    map: [],
    anchor: 0,
    enabled: false,
    listeners: []
  };

  function emit(payload) {
    for (var i = 0; i < state.listeners.length; i++) {
      try {
        state.listeners[i](payload);
      } catch (err) {
        if (root.console && console.error) {
          console.error('[提词器] 语音跟随回调出错', err);
        }
      }
    }
  }

  var api = {
    version: '1.0.0',

    /** 接口已就绪；真实 ASR 引擎由后续版本接入。 */
    isAvailable: function () {
      return true;
    },

    isEnabled: function () {
      return state.enabled;
    },

    setScript: function (text) {
      state.script = text === null || text === undefined ? '' : String(text);
      var normalized = C.normalizeSpeech(state.script);
      state.normalized = normalized.text;
      state.map = normalized.map;
      state.anchor = 0;
    },

    enable: function () {
      state.enabled = true;
    },

    disable: function () {
      state.enabled = false;
    },

    reset: function () {
      state.anchor = 0;
    },

    getAnchor: function () {
      return state.anchor;
    },

    /**
     * 由 ASR 引擎推送识别文本。
     * 返回 { charIndex, normalizedAnchor, confidence, final }，未启用/无匹配时返回 null。
     */
    feedTranscript: function (transcript, meta) {
      if (!state.enabled) return null;

      var result = C.alignSpeech(state.normalized, transcript, state.anchor);
      if (!result || !(result.end > state.anchor)) return null;

      state.anchor = result.end;
      var lastNormalizedIndex = Math.max(0, state.anchor - 1);
      var originalIndex = state.map.length
        ? state.map[Math.min(lastNormalizedIndex, state.map.length - 1)]
        : 0;

      var payload = {
        charIndex: originalIndex,
        normalizedAnchor: state.anchor,
        confidence: result.confidence,
        final: !!(meta && meta.final)
      };
      emit(payload);
      return payload;
    },

    onAnchor: function (fn) {
      if (typeof fn === 'function') state.listeners.push(fn);
    },

    offAnchor: function (fn) {
      for (var i = state.listeners.length - 1; i >= 0; i--) {
        if (state.listeners[i] === fn) state.listeners.splice(i, 1);
      }
    }
  };

  root.TeleprompterVoice = api;
})(typeof window !== 'undefined' ? window : this);
