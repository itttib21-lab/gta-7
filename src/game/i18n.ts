import { GameLanguage } from './types';
import { EN_CORE } from './locales/enCore';
import { EN_STORY } from './locales/enStory';
import { EN_UI } from './locales/enUi';
import { EN_PATTERNS } from './locales/enPatterns';

const LANG_STORAGE_KEY = 'vera_noir_lang_v1';
const CYRILLIC_RE = /[А-Яа-яЁё]/;

// Unified exact-match dictionary (O(1) lookup)
const EN_EXACT = new Map<string, string>();
for (const dict of [EN_CORE, EN_STORY, EN_UI]) {
  for (const [ru, en] of Object.entries(dict)) {
    EN_EXACT.set(ru, en);
  }
}

let currentLang: GameLanguage = detectInitialLanguage();
let hasManualLangChoice = false;
const listeners = new Set<(lang: GameLanguage) => void>();

function detectInitialLanguage(): GameLanguage {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_STORAGE_KEY) : null;
    if (saved === 'ru' || saved === 'en') {
      hasManualLangChoice = true;
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    const nav = navigator.language.toLowerCase();
    if (nav.startsWith('en')) return 'en';
  }
  return 'ru';
}

export function getLanguage(): GameLanguage {
  return currentLang;
}

export function applyEnvironmentDefaultLanguage(envLang: string | undefined): void {
  if (hasManualLangChoice || !envLang) return;
  const code = envLang.toLowerCase().slice(0, 2);
  const next: GameLanguage = code === 'ru' || code === 'be' || code === 'kk' || code === 'uk' ? 'ru' : 'en';
  if (next !== currentLang) {
    currentLang = next;
    applyDocumentLanguageState();
    for (const cb of listeners) cb(currentLang);
  }
}

export function setLanguage(lang: GameLanguage, persist = true): void {
  hasManualLangChoice = true;
  if (persist) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore storage errors
    }
  }
  if (currentLang === lang) {
    applyDocumentLanguageState();
    return;
  }
  currentLang = lang;
  applyDocumentLanguageState();
  for (const cb of listeners) cb(currentLang);
}

export function onLanguageChange(cb: (lang: GameLanguage) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function applyDocumentLanguageState(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLang;
  document.title =
    currentLang === 'en'
      ? 'VERA NOIR — Santa Vera (3D Open-World Action)'
      : 'VERA NOIR — Санта-Вера (3D Open-World Action)';
  if (observedRoot) {
    syncDomTree(observedRoot);
  }
}

/**
 * Pure Russian -> English translator used when language === 'en'.
 */
export function translateToEnglish(raw: string): string {
  if (!raw || !CYRILLIC_RE.test(raw)) return raw;

  // Preserve leading/trailing whitespace so inline HTML nodes stay nicely spaced
  const leadMatch = raw.match(/^\s*/);
  const trailMatch = raw.match(/\s*$/);
  const lead = leadMatch ? leadMatch[0] : '';
  const trail = trailMatch ? trailMatch[0] : '';
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  // Normalize internal line breaks / multiple spaces for HTML template text nodes
  const normalized = trimmed.replace(/\s+/g, ' ');

  const direct = EN_EXACT.get(trimmed) ?? EN_EXACT.get(normalized);
  if (direct !== undefined) return lead + direct + trail;

  // Try regex pattern rules (with recursive sub-translation)
  for (const [re, builder] of EN_PATTERNS) {
    const m = normalized.match(re);
    if (m) {
      const built = builder(m, translateToEnglish);
      return lead + built + trail;
    }
  }

  // Check if string has leading emoji / symbol prefix + known phrase or pattern (e.g. "🍔 Фастфуд «Вера-Бургер» 24/7")
  const iconPrefix = normalized.match(/^([^\p{L}\p{N}]+)\s+(.+)$/u);
  if (iconPrefix) {
    const restOut = translateToEnglish(iconPrefix[2]);
    if (restOut !== iconPrefix[2]) return lead + iconPrefix[1] + ' ' + restOut + trail;
  }

  // Split compound strings joined by " • " if parts are individually known
  if (normalized.includes(' • ')) {
    const parts = normalized.split(' • ');
    const mapped = parts.map((p) => translateToEnglish(p));
    if (mapped.some((p, i) => p !== parts[i])) {
      return lead + mapped.join(' • ') + trail;
    }
  }

  // Fallback for mixed fragments with known Russian phrases embedded
  let out = normalized;
  if (CYRILLIC_RE.test(out)) {
    out = out
      .replace(/Санта-Веры/g, 'Santa Vera')
      .replace(/Санта-Вера/g, 'Santa Vera')
      .replace(/Сол-Бич/g, 'Sol-Beach')
      .replace(/Морро-Сол/g, 'Morro-Sol')
      .replace(/Неон-Драйв/g, 'Neon Drive')
      .replace(/Чайнатаун/g, 'Chinatown')
      .replace(/Пальма-Кис/g, 'Palma Keys')
      .replace(/Серра-Альта/g, 'Serra Alta')
      .replace(/Виста-Хайтс/g, 'Vista Heights')
      .replace(/Форт-Вера/g, 'Fort Vera')
      .replace(/Сталь-Сити/g, 'Steel City')
      .replace(/Остров Звёзд/g, 'Starfish Island')
      .replace(/Маленькая Гавана/g, 'Little Havana')
      .replace(/Каньон-Спидвей/g, 'Canyon Speedway')
      .replace(/Бэйсайд-Марина/g, 'Bayside Marina')
      .replace(/Валлор-Айленд/g, 'Vallor Island')
      .replace(/Аэропорт SVX/g, 'SVX Airport')
      .replace(/Гараж Димы/g, "Dima's Garage")
      .replace(/«Эклипс»/g, '"Eclipse"')
      .replace(/«Эгиды»/g, 'Aegis')
      .replace(/«Эгида»/g, 'Aegis')
      .replace(/Матео/g, 'Mateo')
      .replace(/Вики/g, 'Viki')
      .replace(/Дэнни/g, 'Danny')
      .replace(/Дима/g, 'Dima')
      .replace(/Елена/g, 'Elena')
      .replace(/Красса/g, 'Krass')
      .replace(/Красс/g, 'Krass')
      .replace(/Громов/g, 'Gromov')
      .replace(/Нажми \[([A-Za-z0-9]+)\]/g, 'Press [$1]')
      .replace(/\bсек\b/g, 's')
      .replace(/\bкм\/ч\b/gi, 'km/h')
      .replace(/\bмс\b/g, 'ms')
      .replace(/\bпатр\./g, 'ammo')
      .replace(/\bшт\./g, 'pcs');
  }

  return lead + out + trail;
}

/**
 * Translate string according to currently selected language.
 */
export function tr(text: string): string {
  if (currentLang === 'ru') return text;
  return translateToEnglish(text);
}

// ==========================================
// LIVE DOM TRANSLATOR (ZERO-RELOAD RU <-> EN)
// ==========================================
const originalTextMap = new WeakMap<Text, string>();
const originalAttrMap = new WeakMap<Element, Record<string, string>>();
const TRANSLATABLE_ATTRS = ['title', 'placeholder', 'aria-label'] as const;

let observedRoot: HTMLElement | null = null;
let domObserver: MutationObserver | null = null;
let isApplyingDomTranslation = false;

function isInsideNoTranslate(node: Node | null): boolean {
  let cur: Node | null = node;
  while (cur) {
    if (cur instanceof Element) {
      if (cur.hasAttribute('data-no-translate')) return true;
      const tag = cur.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

function syncTextNode(node: Text): void {
  if (isInsideNoTranslate(node)) return;
  const currentVal = node.nodeValue ?? '';

  if (currentLang === 'en') {
    if (CYRILLIC_RE.test(currentVal)) {
      originalTextMap.set(node, currentVal);
      const translated = translateToEnglish(currentVal);
      if (translated !== currentVal) {
        node.nodeValue = translated;
      }
    } else if (originalTextMap.has(node)) {
      const orig = originalTextMap.get(node)!;
      const translated = translateToEnglish(orig);
      if (translated !== currentVal) {
        node.nodeValue = translated;
      }
    }
  } else {
    // Switching back to Russian: restore exact original text
    const orig = originalTextMap.get(node);
    if (orig !== undefined && currentVal !== orig) {
      node.nodeValue = orig;
    }
  }
}

function syncElementAttrs(el: Element): void {
  if (el.hasAttribute('data-no-translate')) return;
  let stored = originalAttrMap.get(el);

  for (const attr of TRANSLATABLE_ATTRS) {
    const val = el.getAttribute(attr);
    if (val === null) continue;
    if (currentLang === 'en') {
      if (CYRILLIC_RE.test(val)) {
        if (!stored) {
          stored = {};
          originalAttrMap.set(el, stored);
        }
        stored[attr] = val;
        const translated = translateToEnglish(val);
        if (translated !== val) el.setAttribute(attr, translated);
      } else if (stored && stored[attr]) {
        const translated = translateToEnglish(stored[attr]);
        if (translated !== val) el.setAttribute(attr, translated);
      }
    } else if (stored && stored[attr] !== undefined && val !== stored[attr]) {
      el.setAttribute(attr, stored[attr]);
    }
  }
}

export function syncDomTree(root: Node): void {
  if (typeof document === 'undefined') return;
  isApplyingDomTranslation = true;
  try {
    if (root instanceof Text) {
      syncTextNode(root);
      return;
    }
    if (root instanceof Element) {
      if (root.hasAttribute('data-no-translate')) return;
      syncElementAttrs(root);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node: Node | null = walker.nextNode();
    while (node) {
      if (node.nodeType === Node.TEXT_NODE) {
        syncTextNode(node as Text);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        syncElementAttrs(node as Element);
      }
      node = walker.nextNode();
    }
  } finally {
    isApplyingDomTranslation = false;
  }
}

export function installDomTranslator(rootEl: HTMLElement): void {
  observedRoot = rootEl;
  if (domObserver) domObserver.disconnect();

  domObserver = new MutationObserver((mutations) => {
    if (isApplyingDomTranslation || currentLang === 'ru') return;
    isApplyingDomTranslation = true;
    try {
      for (const m of mutations) {
        if (m.type === 'characterData' && m.target instanceof Text) {
          syncTextNode(m.target);
        } else if (m.type === 'attributes' && m.target instanceof Element) {
          syncElementAttrs(m.target);
        } else if (m.type === 'childList') {
          m.addedNodes.forEach((n) => {
            if (n instanceof Text) {
              syncTextNode(n);
            } else if (n instanceof Element) {
              syncDomTree(n);
            }
          });
        }
      }
    } finally {
      isApplyingDomTranslation = false;
    }
  });

  domObserver.observe(rootEl, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['title', 'placeholder', 'aria-label'],
  });

  applyDocumentLanguageState();
}
