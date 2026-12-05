/**
 * modules/store.js — localStorage 封装（版本化 key）
 *
 * - 所有 key 带版本前缀，升级时不会读到旧结构。
 * - 隐私模式 / 存储禁用时自动降级为内存实现，不抛错。
 * - 只有本机可读；API Key 只存这里，绝不进 URL、不进日志（design D7）。
 */

export const VERSION = 'v1';
export const PREFIX = `lawagent.${VERSION}.`;

export const KEYS = {
  settings: `${PREFIX}settings`,
  redactTokens: `${PREFIX}redactTokens`,
  redactAudit: `${PREFIX}redactAudit`,
  draftValues: `${PREFIX}draftValues`,
  draftOptIn: `${PREFIX}draftOptIn`
};

const memory = new Map();

function hasLocalStorage() {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return false;
    const probe = `${PREFIX}__probe__`;
    localStorage.setItem(probe, '1');
    localStorage.removeItem(probe);
    return true;
  } catch (_err) {
    return false;
  }
}

const available = hasLocalStorage();

/** 存储是否可用（不可用时 UI 会提示「本机存储不可用」）。 */
export function storageAvailable() {
  return available;
}

/** 读取 JSON，失败或缺失返回 fallback。 */
export function readJSON(key, fallback) {
  try {
    const raw = available ? localStorage.getItem(key) : memory.has(key) ? memory.get(key) : null;
    if (raw === null || raw === undefined) return fallback;
    return JSON.parse(raw);
  } catch (_err) {
    return fallback;
  }
}

/** 写入 JSON，返回是否成功。 */
export function writeJSON(key, value) {
  const raw = JSON.stringify(value);
  try {
    if (available) {
      localStorage.setItem(key, raw);
    } else {
      memory.set(key, raw);
    }
    return true;
  } catch (_err) {
    // 配额满等：退化为内存，保证当前会话可用
    memory.set(key, raw);
    return false;
  }
}

/** 删除一个 key。 */
export function removeKey(key) {
  memory.delete(key);
  try {
    if (available) localStorage.removeItem(key);
  } catch (_err) {
    /* 忽略 */
  }
}

/** 清空本应用的键（保留其他站点/应用的数据）。 */
export function clearAll() {
  const keys = Object.keys(KEYS).map((k) => KEYS[k]);
  keys.forEach(removeKey);
  return keys;
}

/* ============================ 草稿落盘门控（D4）============================ */

/**
 * 设置「在本机保存草稿」opt-in 开关。
 * 关闭时一并删除已存草稿（隐私优先：关闭即清除明文）。
 */
export function setDraftOptIn(enabled) {
  if (enabled) {
    writeJSON(KEYS.draftOptIn, true);
  } else {
    removeKey(KEYS.draftOptIn);
    removeKey(KEYS.draftValues);
  }
  return Boolean(enabled);
}

/** 是否已开启「在本机保存草稿」。 */
export function isDraftOptIn() {
  return readJSON(KEYS.draftOptIn, false) === true;
}

/**
 * 保存草稿：未开启 opt-in 时删除已有草稿并返回 false；开启时写入并返回写入结果。
 * @returns {boolean}
 */
export function saveDraft(values) {
  if (!isDraftOptIn()) {
    removeKey(KEYS.draftValues);
    return false;
  }
  return writeJSON(KEYS.draftValues, values);
}

/** 读取草稿：未开启 opt-in 时返回 null。 */
export function loadDraft() {
  return isDraftOptIn() ? readJSON(KEYS.draftValues, null) : null;
}

/** 清除已保存草稿（不动 opt-in 标记）。 */
export function clearDraft() {
  removeKey(KEYS.draftValues);
}
