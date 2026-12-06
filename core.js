/* ============================================================
 * 提词器 · 核心纯逻辑（无 DOM 依赖，可单独测试）
 * 供 app.js 与 tests.html 共用，挂载到 window.TeleprompterCore
 * ============================================================ */
(function (root) {
  'use strict';

  /** 默认设置 */
  var DEFAULTS = {
    fontSize: 100,    // px
    cpm: 280,         // 字/分钟
    lineHeight: 1.6,  // 行距倍数
    sideMargin: 5,    // 两侧页边距（%）
    bg: '#000000',
    fg: '#ffffff',
    mirror: false,
    eyeLine: false,
    eyeLineY: 0.42
  };

  /** 取值范围 */
  var LIMITS = {
    fontSize: { min: 100, max: 300, buttonStep: 5 },
    cpm: { min: 80, max: 600, step: 10 },
    lineHeight: { min: 1.0, max: 2.0, step: 0.1 },
    sideMargin: { min: 0, max: 20, step: 1 }
  };

  /** 历史记录条数上限 */
  var HISTORY_LIMIT = 10;

  /** 预设配色（背景 / 文字） */
  var COLOR_PRESETS = [
    { name: '黑底白字', bg: '#000000', fg: '#ffffff' },
    { name: '深灰底白字', bg: '#1c1c1e', fg: '#f5f5f7' },
    { name: '白底黑字', bg: '#ffffff', fg: '#111111' },
    { name: '米色底棕字', bg: '#f3ead7', fg: '#3a2e1f' },
    { name: '绿幕', bg: '#00b140', fg: '#05130a' },
    { name: '深蓝底黄字', bg: '#0b1a33', fg: '#ffd60a' }
  ];

  /** 文字颜色默认色板 */
  var TEXT_COLORS = [
    { name: '白色', value: '#ffffff' },
    { name: '黑色', value: '#000000' },
    { name: '深蓝色', value: '#1e3a8a' },
    { name: '深棕色', value: '#5c3a21' },
    { name: '红色', value: '#d32f2f' },
    { name: '黄色', value: '#ffd60a' }
  ];

  /** 数值钳制，非法值返回兜底值 */
  function clamp(value, min, max) {
    var n = Number(value);
    if (!isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  /** 是否为合法的 16 进制颜色（#rgb / #rrggbb） */
  function isValidColor(value) {
    return typeof value === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value);
  }

  /**
   * 统计有效字符数：去除所有空白（空格、换行、制表符等）。
   * 中文、标点、英文、数字均按 1 个字符计。
   */
  function countChars(text) {
    if (text === null || text === undefined) return 0;
    return String(text).replace(/\s+/g, '').length;
  }

  /**
   * 秒数 → 时钟文本。
   * 0 → "00:00"；59 → "00:59"；60 → "01:00"；3661 → "1:01:01"。
   * 向上取整（剩余 0.2 秒显示 1 秒）；非法值显示 "--:--"。
   */
  function formatDuration(totalSeconds) {
    var n = Number(totalSeconds);
    if (!isFinite(n)) return '--:--';
    var total = Math.max(0, Math.ceil(n));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    var mm = String(m);
    var ss = String(s);
    if (mm.length < 2) mm = '0' + mm;
    if (ss.length < 2) ss = '0' + ss;
    return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }

  /**
   * 像素速度：按“字/分钟”折算出当前排版下每秒滚动多少像素。
   * pxPerSec = (文本高度 / 有效字符数) × (字/分钟 / 60)
   * 任一因子非正时返回 0（由调用方做保护）。
   */
  function pxPerSec(textHeight, charCount, cpm) {
    var h = Number(textHeight);
    var n = Number(charCount);
    var c = Number(cpm);
    if (!(h > 0) || !(n > 0) || !(c > 0)) return 0;
    return (h / n) * (c / 60);
  }

  /**
   * 剩余时间（秒）：剩余可滚动像素 / 像素速度。
   * 非法或非正速度返回 0；剩余距离为负时钳制为 0。
   */
  function remainingSeconds(totalHeight, offset, pxPerSecValue) {
    var t = Number(totalHeight);
    var o = Number(offset);
    var p = Number(pxPerSecValue);
    if (!(t > 0) || !(p > 0) || !isFinite(o)) return 0;
    return Math.max(0, t - o) / p;
  }

  /** 按字数估算朗读时长（秒） */
  function estimateReadingSeconds(charCount, cpm) {
    var n = Number(charCount);
    var c = Number(cpm);
    if (!(n > 0) || !(c > 0)) return 0;
    return (n / c) * 60;
  }

  /**
   * 校验并补全设置对象。非法字段回退到 fallback（或默认值）。
   */
  function sanitizeSettings(raw, fallback) {
    var base = fallback || DEFAULTS;
    var src = raw && typeof raw === 'object' ? raw : {};
    var rawFont = Number(src.fontSize);
    var rawCpm = Number(src.cpm);
    var rawLine = src.lineHeight === undefined || src.lineHeight === null || src.lineHeight === ''
      ? NaN
      : Number(src.lineHeight);
    var rawSide = src.sideMargin === undefined || src.sideMargin === null || src.sideMargin === ''
      ? NaN
      : Number(src.sideMargin);

    return {
      fontSize: isFinite(rawFont)
        ? clamp(Math.round(rawFont), LIMITS.fontSize.min, LIMITS.fontSize.max)
        : base.fontSize,
      cpm: isFinite(rawCpm)
        ? clamp(Math.round(rawCpm), LIMITS.cpm.min, LIMITS.cpm.max)
        : base.cpm,
      lineHeight: isFinite(rawLine)
        ? clamp(Math.round(rawLine * 10) / 10, LIMITS.lineHeight.min, LIMITS.lineHeight.max)
        : base.lineHeight,
      sideMargin: isFinite(rawSide)
        ? clamp(Math.round(rawSide), LIMITS.sideMargin.min, LIMITS.sideMargin.max)
        : base.sideMargin,
      bg: isValidColor(src.bg) ? src.bg.toLowerCase() : base.bg,
      fg: isValidColor(src.fg) ? src.fg.toLowerCase() : base.fg,
      mirror: typeof src.mirror === 'boolean' ? src.mirror : Boolean(base.mirror),
      eyeLine: typeof src.eyeLine === 'boolean' ? src.eyeLine : Boolean(base.eyeLine),
      eyeLineY: isFinite(Number(src.eyeLineY))
        ? clamp(Number(src.eyeLineY), 0.05, 0.95)
        : (isFinite(Number(base.eyeLineY)) ? Number(base.eyeLineY) : 0.42)
    };
  }

  /** 生成历史记录条目的唯一 id */
  function newHistoryId() {
    return 'h' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  /**
   * 校验历史记录数组：过滤非法 / 空文本 / 重复文本条目，补全字段并截断。
   */
  function sanitizeHistory(raw, max) {
    var limit = max || HISTORY_LIMIT;
    var out = [];
    var seen = {};
    if (!Array.isArray(raw)) return out;

    for (var i = 0; i < raw.length && out.length < limit; i++) {
      var item = raw[i];
      if (!item || typeof item.text !== 'string') continue;
      var text = item.text;
      if (countChars(text) === 0) continue;
      if (seen[text]) continue;
      seen[text] = true;

      var created = Number(item.createdAt);
      var updated = Number(item.updatedAt);
      out.push({
        id: typeof item.id === 'string' && item.id ? item.id : newHistoryId(),
        text: text,
        chars: countChars(text),
        createdAt: isFinite(created) && created > 0 ? created : Date.now(),
        updatedAt: isFinite(updated) && updated > 0 ? updated : Date.now()
      });
    }
    return out;
  }

  /**
   * 把一条文稿写入历史列表（最新在前）：
   * - 相同文本只保留一条，并移动到最前、更新 updatedAt；
   * - 空文本不写入；
   * - 超过上限时丢弃最旧的条目。
   * 返回新数组，不修改入参。
   */
  function pushHistory(list, entry, max) {
    var limit = max || HISTORY_LIMIT;
    var items = [];
    if (Array.isArray(list)) {
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it && typeof it.text === 'string' && countChars(it.text) > 0) {
          items.push(it);
        }
      }
    }

    var text = entry && typeof entry.text === 'string' ? entry.text : '';
    if (countChars(text) === 0) return items.slice(0, limit);

    var existing = null;
    var next = [];
    for (var j = 0; j < items.length; j++) {
      if (items[j].text === text) {
        existing = items[j];
      } else {
        next.push(items[j]);
      }
    }

    var created = existing ? Number(existing.createdAt) : NaN;
    next.unshift({
      id: existing && existing.id ? existing.id : newHistoryId(),
      text: text,
      chars: countChars(text),
      createdAt: isFinite(created) && created > 0 ? created : Date.now(),
      updatedAt: Date.now()
    });
    return next.slice(0, limit);
  }

  /* ==================== 语音识别跟随（V1.0.0 预留） ==================== */

  /**
   * 归一化语音识别文本：仅保留中文、英文字母、数字，去空白与标点。
   * 返回 { text, map }，map 为归一化字符到原文下标的映射。
   */
  function normalizeSpeech(text) {
    var source = text === null || text === undefined ? '' : String(text);
    var normalized = '';
    var map = [];
    for (var i = 0; i < source.length; i++) {
      var ch = source.charAt(i);
      if (/[0-9A-Za-z\u4e00-\u9fff]/.test(ch)) {
        normalized += ch.toLowerCase();
        map.push(i);
      }
    }
    return { text: normalized, map: map };
  }

  /**
   * 渐进式语音对齐：从 anchor 附近向后寻找识别文本的结尾片段。
   * - 支持部分结果与少量识别误差（逐步缩短后缀匹配）；
   * - 只向前推进，避免识别抖动导致向后跳；
   * - 返回 { start, end, matchedLength, confidence } 或 null。
   * 参数 normalizedScript 为已归一化的文稿（normalizeSpeech().text）。
   */
  function alignSpeech(normalizedScript, transcript, anchor) {
    var script = normalizedScript === null || normalizedScript === undefined
      ? ''
      : String(normalizedScript);
    var spoken = normalizeSpeech(transcript).text;
    if (!script || !spoken) return null;

    var start = Number(anchor);
    if (!isFinite(start) || start < 0) start = 0;
    start = Math.min(start, script.length);

    var windowStart = Math.max(0, start - 4);
    var maxLen = Math.min(spoken.length, 12);

    for (var len = maxLen; len >= 1; len--) {
      var probe = spoken.slice(spoken.length - len);
      var index = script.indexOf(probe, windowStart);
      while (index !== -1) {
        if (index + len > start) {
          return {
            start: index,
            end: index + len,
            matchedLength: len,
            confidence: Math.round((len / maxLen) * 100) / 100
          };
        }
        index = script.indexOf(probe, index + 1);
      }
    }
    return null;
  }

  /**
   * 手机遥控命令归一化。
   * 只接受白名单动作，数值按既有 LIMITS 取整、钳制；非法命令返回 null。
   */
  function normalizeRemoteCommand(command) {
    var src = command && typeof command === 'object' ? command : null;
    if (!src) return null;

    var action = src.action;
    var value;

    switch (action) {
      case 'togglePlay':
      case 'restart':
      case 'startStage':
        return { action: action };

      case 'setCpm':
        value = Number(src.value);
        if (!isFinite(value)) return null;
        return {
          action: action,
          value: clamp(Math.round(value / LIMITS.cpm.step) * LIMITS.cpm.step,
            LIMITS.cpm.min, LIMITS.cpm.max)
        };

      case 'setFontSize':
        value = Number(src.value);
        if (!isFinite(value)) return null;
        return {
          action: action,
          value: clamp(Math.round(value), LIMITS.fontSize.min, LIMITS.fontSize.max)
        };

      case 'setLineHeight':
        value = Number(src.value);
        if (!isFinite(value)) return null;
        return {
          action: action,
          value: clamp(Math.round(value * 10) / 10,
            LIMITS.lineHeight.min, LIMITS.lineHeight.max)
        };

      case 'setSideMargin':
        value = Number(src.value);
        if (!isFinite(value)) return null;
        return {
          action: action,
          value: clamp(Math.round(value), LIMITS.sideMargin.min, LIMITS.sideMargin.max)
        };

      case 'setMirror':
        if (typeof src.value !== 'boolean') return null;
        return { action: action, value: src.value };

      case 'setEyeLine':
        if (typeof src.value !== 'boolean') return null;
        return { action: action, value: src.value };

      case 'setEyeLineY':
        value = Number(src.value);
        if (!isFinite(value)) return null;
        return { action: action, value: clamp(value, 0.05, 0.95) };

      case 'seekRatio':
        value = Number(src.value);
        if (!isFinite(value)) return null;
        return { action: action, value: clamp(value, 0, 1) };

      default:
        return null;
    }
  }

  root.TeleprompterCore = {
    DEFAULTS: DEFAULTS,
    LIMITS: LIMITS,
    COLOR_PRESETS: COLOR_PRESETS,
    TEXT_COLORS: TEXT_COLORS,
    HISTORY_LIMIT: HISTORY_LIMIT,
    clamp: clamp,
    isValidColor: isValidColor,
    countChars: countChars,
    formatDuration: formatDuration,
    pxPerSec: pxPerSec,
    remainingSeconds: remainingSeconds,
    estimateReadingSeconds: estimateReadingSeconds,
    sanitizeSettings: sanitizeSettings,
    sanitizeHistory: sanitizeHistory,
    pushHistory: pushHistory,
    normalizeSpeech: normalizeSpeech,
    alignSpeech: alignSpeech,
    normalizeRemoteCommand: normalizeRemoteCommand
  };
})(typeof window !== 'undefined' ? window : this);
