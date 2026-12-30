/* Standalone Runtime Shim (egzersiz-planlayici) — zero-backend, zero-login, localStorage-only via VibeRuntime */
window.__VIBE_STANDALONE__ = true;
window.__VIBE_APP_ID__ = "egzersiz-planlayici";
if (typeof window.isLoggedIn !== 'function') window.isLoggedIn = function () { return false; };
if (typeof window.getCurrentUser !== 'function') window.getCurrentUser = function () { return null; };
if (typeof window.syncAppUserData !== 'function') window.syncAppUserData = async function () { return null; };
if (typeof window.saveAppUserData !== 'function') window.saveAppUserData = async function (aid, k, v) {
  return window.VibeRuntime ? window.VibeRuntime.storage.set(aid, k, v) : false;
};

/**
 * Egzersiz Planlayıcı — İstemci Uygulaması (Sıfır Bağımlılık)
 * - Standalone: https://cihataykas.github.io/talktofit-3d-exercises (raw.githubusercontent fallback) + localStorage
 * - Monorepo: /api/egzersiz/3d (yerel statik, sıfır dış istek) + DB (/api/user-data/egzersiz-planlayici) + Ölçümlerim
 */
(function () {
  'use strict';

  const APP_ID = 'egzersiz-planlayici';
  const MAX_DB_KEY_BYTES = 16 * 1024;
  const STANDALONE_DATA_URLS = [
    'https://cihataykas.github.io/talktofit-3d-exercises',
    'https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/main/data'
  ];
  const MONOREPO_DATA_URL = '/api/egzersiz/3d';
  const PAGE_SIZE = 24;
  const DEFAULT_SETS = 2;
  const DEFAULT_REPS = 12;
  const DEFAULT_REST = 60;
  const KEY_PROGRAMS = 'programs_v1';
  const KEY_MEASUREMENTS = 'measurements_v1';
  const KEY_MEAS_CONSENT = 'measurements_consent_v1';
  const CONSENT_POLICY_VERSION = '2026.12-v1';
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  // 22 Kas Grubu — TR / EN Sözlük
  const MUSCLE_DICT = [
    { id: 'chest', en: 'Chest', tr: 'Göğüs' },
    { id: 'lats', en: 'Lats', tr: 'Kanat' },
    { id: 'upper-back', en: 'Upper Back', tr: 'Üst Sırt' },
    { id: 'traps', en: 'Traps', tr: 'Trapez' },
    { id: 'lower-back', en: 'Lower Back', tr: 'Bel' },
    { id: 'front-delts', en: 'Front Delts', tr: 'Ön Omuz' },
    { id: 'side-delts', en: 'Side Delts', tr: 'Yan Omuz' },
    { id: 'rear-delts', en: 'Rear Delts', tr: 'Arka Omuz' },
    { id: 'biceps', en: 'Biceps', tr: 'Pazı' },
    { id: 'triceps', en: 'Triceps', tr: 'Arka Kol' },
    { id: 'forearms', en: 'Forearms', tr: 'Ön Kol' },
    { id: 'core', en: 'Core', tr: 'Karın' },
    { id: 'obliques', en: 'Obliques', tr: 'Yan Karın' },
    { id: 'glutes', en: 'Glutes', tr: 'Kalça' },
    { id: 'quads', en: 'Quads', tr: 'Ön Bacak' },
    { id: 'hamstrings', en: 'Hamstrings', tr: 'Arka Bacak' },
    { id: 'adductors', en: 'Adductors', tr: 'İç Bacak' },
    { id: 'abductors', en: 'Abductors', tr: 'Dış Kalça' },
    { id: 'hip-flexors', en: 'Hip Flexors', tr: 'Kalça Fleksör' },
    { id: 'calves', en: 'Calves', tr: 'Kalf' },
    { id: 'tibialis', en: 'Tibialis', tr: 'Ön Kaval' },
    { id: 'neck', en: 'Neck', tr: 'Boyun' }
  ];

  const MUSCLE_BY_ID = Object.create(null);
  const MUSCLE_BY_EN_NORM = Object.create(null);
  MUSCLE_DICT.forEach(m => {
    MUSCLE_BY_ID[m.id] = m;
    MUSCLE_BY_EN_NORM[m.en.toLowerCase()] = m;
  });

  const EQUIPMENT_CATS = [
    { id: 'all', label: 'Tümü' },
    { id: 'bodyweight', label: 'Aletsiz (Vücut Ağırlığı)' },
    { id: 'dumbbell', label: 'Dambıl' },
    { id: 'barbell', label: 'Halter' },
    { id: 'cable', label: 'Kablo / Makara' },
    { id: 'machine', label: 'Makine' },
    { id: 'kettlebell', label: 'Kettlebell' },
    { id: 'band', label: 'Direnç Bandı' },
    { id: 'bar', label: 'Barfiks / Bar' },
    { id: 'bench-ball', label: 'Sehpa / Top' }
  ];
  const EQUIP_LABEL_BY_ID = Object.create(null);
  EQUIPMENT_CATS.forEach(e => { EQUIP_LABEL_BY_ID[e.id] = e.label; });

  const MEAS_FIELDS = [
    { key: 'weight', label: 'Ağırlık', unit: 'kg', anchor: 'weight', min: 20, max: 350 },
    { key: 'neck', label: 'Boyun', unit: 'cm', anchor: 'neck', min: 15, max: 80 },
    { key: 'shoulders', label: 'Omuz', unit: 'cm', anchor: 'shoulders', min: 60, max: 200 },
    { key: 'chest', label: 'Göğüs', unit: 'cm', anchor: 'chest', min: 50, max: 200 },
    { key: 'waist', label: 'Bel', unit: 'cm', anchor: 'waist', min: 40, max: 200 },
    { key: 'hips', label: 'Kalça', unit: 'cm', anchor: 'hips', min: 50, max: 220 },
    { key: 'armL', label: 'Sol Kol', unit: 'cm', anchor: 'armL', min: 15, max: 80 },
    { key: 'armR', label: 'Sağ Kol', unit: 'cm', anchor: 'armR', min: 15, max: 80 },
    { key: 'forearm', label: 'Ön Kol', unit: 'cm', anchor: 'forearm', min: 15, max: 60 },
    { key: 'thighL', label: 'Sol Bacak', unit: 'cm', anchor: 'thighL', min: 30, max: 120 },
    { key: 'thighR', label: 'Sağ Bacak', unit: 'cm', anchor: 'thighR', min: 30, max: 120 },
    { key: 'calf', label: 'Kalf', unit: 'cm', anchor: 'calf', min: 20, max: 80 }
  ];

  // Durum
  let activeDataBaseUrl = MONOREPO_DATA_URL;
  let equipmentMap = Object.create(null);
  let catalog = [];
  let catalogById = Object.create(null);
  let filteredExercises = [];
  let renderedCount = PAGE_SIZE;

  let muscleLang = 'tr'; // 'tr' | 'en'
  let currentMuscle = 'all';
  let currentEquipment = 'all';
  let currentSearch = '';
  let currentSex = 'male';

  let activeExercise = null;
  let formModeWrong = false;
  let activeMistake = null;
  let activeMuscleIsolation = 0;

  let player = null;
  let measPlayer = null;
  let measSex = 'male';
  let measPinMode = 'latest'; // 'latest' | 'diff'

  let programsState = createDefaultProgramsState();
  let saveProgramsTimer = null;
  let pendingSharedProgram = null;

  let measurements = [];
  let measConsent = null;
  let cmpAId = null;
  let cmpBId = null;

  // Yardımcılar
  function isStandalone() {
    if (window.__VIBE_STANDALONE__ === true) return true;
    if (window.VibeRuntime && window.VibeRuntime.isStandalone === true) return true;
    try {
      const h = (window.location && window.location.hostname) || '';
      const p = (window.location && window.location.protocol) || '';
      return p === 'file:' || h.endsWith('.github.io');
    } catch (_) {
      return false;
    }
  }

  function getAuthToken() {
    if (isStandalone()) return '';
    try {
      return window.localStorage.getItem('vibe_token') || '';
    } catch (_) {
      return '';
    }
  }

  function isLoggedInMonorepo() {
    return !isStandalone() && Boolean(getAuthToken());
  }

  function muscleLabel(m) {
    return muscleLang === 'en' ? m.en : m.tr;
  }

  function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function safeSetHtml(el, html) {
    if (!el) return;
    if (typeof window.vibeSetHTML === 'function') {
      window.vibeSetHTML(el, html);
      return;
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const frag = document.createDocumentFragment();
    while (doc.body.firstChild) frag.appendChild(doc.body.firstChild);
    el.replaceChildren(frag);
  }

  function notify(msg, type) {
    if (typeof window.showToast === 'function') window.showToast(msg, type || 'info');
  }

  async function confirmDialog(msg, opts) {
    if (window.VibeRuntime && typeof window.VibeRuntime.confirm === 'function') {
      return await window.VibeRuntime.confirm(msg, opts || {});
    }
    return window.confirm(msg);
  }

  function normTr(str) {
    return String(str || '')
      .toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i')
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c')
      .trim();
  }

  function utf8Bytes(str) {
    return new TextEncoder().encode(str).length;
  }

  function uid(prefix) {
    const arr = new Uint8Array(6);
    crypto.getRandomValues(arr);
    let hex = '';
    for (let i = 0; i < arr.length; i++) hex += arr[i].toString(16).padStart(2, '0');
    return (prefix || 'id') + '_' + hex;
  }

  function safeJsonParse(str) {
    try { return JSON.parse(str); } catch (_) { return null; }
  }

  function createDefaultProgramsState() {
    const id = 'prog_default';
    return { activeId: id, programs: [{ id, name: 'Ana Programım', items: [] }] };
  }

  function getActiveProgram() {
    let found = programsState.programs.find(p => p.id === programsState.activeId);
    if (!found) {
      if (!programsState.programs.length) programsState = createDefaultProgramsState();
      programsState.activeId = programsState.programs[0].id;
      found = programsState.programs[0];
    }
    return found;
  }

  function classifyEquipment(ex) {
    const txt = (String(ex.id || '') + ' ' + String(ex.name || '')).toLowerCase();
    if (/\b(kettlebell|kb)\b/.test(txt)) return 'kettlebell';
    if (/\b(dumbbell|db)\b/.test(txt)) return 'dumbbell';
    if (/\b(barbell|ez-bar|ez bar|trap-bar|trap bar|smith|olympic|front squat|back squat|zercher|clean|snatch|deadlift)\b/.test(txt) && !/\b(bodyweight|single-leg|rdl|band|dumbbell|kettlebell|cable|machine)\b/.test(txt)) {
      if (/\b(smith|machine)\b/.test(txt)) return 'machine';
      return 'barbell';
    }
    if (/\b(barbell|ez-bar|ez bar|trap bar)\b/.test(txt)) return 'barbell';
    if (/\b(cable|pulley|rope|face-pull|face pull|crossover|lat-pulldown|lat pulldown)\b/.test(txt)) return 'cable';
    if (/\b(band|resistance|banded|mini-band)\b/.test(txt)) return 'band';
    if (/\b(machine|leg-press|leg press|hack-squat|hack squat|pec-deck|pec deck|leg-curl|leg curl|leg-extension|leg extension|chest-press|chest press|shoulder-press-machine|lat-pull|seated-row|assisted|smith|treadmill|elliptical|rowing-machine|bike|bicycle-machine|stairmaster|sled|ab-coaster)\b/.test(txt)) return 'machine';
    if (/\b(pull-up|pull up|chin-up|chin up|muscle-up|hanging|dip|ring|bar-hang|dead-hang)\b/.test(txt)) return 'bar';
    if (/\b(swiss-ball|stability-ball|exercise-ball|medicine-ball|med-ball|bosu|foam-roller|bench-dip|step-up|box-jump|incline-push|decline-push)\b/.test(txt)) return 'bench-ball';
    return 'bodyweight';
  }

  function sanitizeObjectKeys(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      if (FORBIDDEN_KEYS.has(keys[i])) return false;
    }
    return true;
  }

  function sanitizeRoutineItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !sanitizeObjectKeys(raw)) return null;
    const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
    if (!/^[a-z0-9-]+$/.test(id)) return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 100) : id;
    const sets = Math.max(1, Math.min(20, parseInt(raw.sets, 10) || DEFAULT_SETS));
    const reps = Math.max(1, Math.min(200, parseInt(raw.reps, 10) || DEFAULT_REPS));
    const weight = Math.max(0, Math.min(500, Math.round((Number(raw.weight) || 0) * 10) / 10));
    const rest = Math.max(10, Math.min(600, parseInt(raw.rest, 10) || DEFAULT_REST));
    return { id, name, sets, reps, weight, rest };
  }

  function sanitizeProgramsPayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !sanitizeObjectKeys(raw)) return null;
    if (!Array.isArray(raw.programs) || !raw.programs.length) return null;
    const programs = [];
    for (let i = 0; i < Math.min(raw.programs.length, 20); i++) {
      const p = raw.programs[i];
      if (!p || typeof p !== 'object' || !sanitizeObjectKeys(p)) continue;
      const pid = typeof p.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(p.id) ? p.id : uid('prog');
      const pname = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 48) : ('Program ' + (i + 1));
      const items = Array.isArray(p.items) ? p.items.slice(0, 60).map(sanitizeRoutineItem).filter(Boolean) : [];
      programs.push({ id: pid, name: pname, items });
    }
    if (!programs.length) return null;
    const activeId = typeof raw.activeId === 'string' && programs.some(p => p.id === raw.activeId) ? raw.activeId : programs[0].id;
    return { activeId, programs };
  }

  function sanitizeMeasurement(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !sanitizeObjectKeys(raw)) return null;
    const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : '';
    if (!date) return null;
    const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(raw.id) ? raw.id : uid('m');
    const out = { id, date };
    let hasAnyValue = false;
    MEAS_FIELDS.forEach(f => {
      if (Object.hasOwn(raw, f.key) && raw[f.key] !== '' && raw[f.key] !== null && raw[f.key] !== undefined) {
        const num = Number(raw[f.key]);
        if (Number.isFinite(num) && num >= f.min && num <= f.max) {
          out[f.key] = Math.round(num * 10) / 10;
          hasAnyValue = true;
        }
      }
    });
    if (typeof raw.note === 'string' && raw.note.trim()) out.note = raw.note.trim().slice(0, 80);
    return hasAnyValue ? out : null;
  }

  // -----------------------------------------------------------
  // Çift Katmanlı Kalıcılık: Monorepo DB vs Standalone localStorage
  // -----------------------------------------------------------

  async function apiGetUserData() {
    const token = getAuthToken();
    if (!token) return null;
    const res = await fetch('/api/user-data/' + encodeURIComponent(APP_ID), {
      headers: { Authorization: 'Bearer ' + token }
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json && json.success ? (json.data || {}) : null;
  }

  async function apiSaveKey(key, value) {
    const token = getAuthToken();
    if (!token) return false;
    if (utf8Bytes(JSON.stringify(value)) > MAX_DB_KEY_BYTES) {
      notify('Kayıt 16 KB veritabanı sınırını aşıyor. Eski kayıtları silip tekrar deneyin.', 'warning');
      return false;
    }
    const res = await fetch('/api/user-data/' + encodeURIComponent(APP_ID), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ key, value })
    });
    if (!res.ok) {
      notify('Veritabanına kaydedilemedi.', 'error');
      return false;
    }
    return true;
  }

  async function apiDeleteKey(key) {
    const token = getAuthToken();
    if (!token) return false;
    const res = await fetch('/api/user-data/' + encodeURIComponent(APP_ID) + '/' + encodeURIComponent(key), {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token }
    });
    return res.ok;
  }

  function applyLoadedUserData(data) {
    if (!data || typeof data !== 'object') return;
    if (Object.hasOwn(data, KEY_PROGRAMS) && data[KEY_PROGRAMS]) {
      const parsed = typeof data[KEY_PROGRAMS] === 'string' ? safeJsonParse(data[KEY_PROGRAMS]) : data[KEY_PROGRAMS];
      const clean = sanitizeProgramsPayload(parsed);
      if (clean) programsState = clean;
    }
    if (!isStandalone()) {
      if (Object.hasOwn(data, KEY_MEAS_CONSENT) && data[KEY_MEAS_CONSENT]) {
        const c = typeof data[KEY_MEAS_CONSENT] === 'string' ? safeJsonParse(data[KEY_MEAS_CONSENT]) : data[KEY_MEAS_CONSENT];
        if (c && c.granted === true) measConsent = c;
      }
      if (Object.hasOwn(data, KEY_MEASUREMENTS) && Array.isArray(data[KEY_MEASUREMENTS])) {
        measurements = data[KEY_MEASUREMENTS].map(sanitizeMeasurement).filter(Boolean);
        sortMeasurements();
        initCompareDefaults();
      }
    }
    renderAllProgramUI();
    renderMeasurementsUI();
  }

  function persistPrograms() {
    if (isStandalone()) {
      if (window.VibeRuntime && window.VibeRuntime.storage) {
        window.VibeRuntime.storage.set(APP_ID, KEY_PROGRAMS, programsState);
      } else {
        try { window.localStorage.setItem('ep_' + KEY_PROGRAMS, JSON.stringify(programsState)); } catch (_) {}
      }
      return;
    }
    if (!isLoggedInMonorepo()) return;
    clearTimeout(saveProgramsTimer);
    saveProgramsTimer = setTimeout(() => { apiSaveKey(KEY_PROGRAMS, programsState); }, 450);
  }

  async function loadInitialPersistence() {
    const authGate = document.getElementById('monorepo-auth-gate');
    const measAuth = document.getElementById('meas-auth-gate');
    const measWork = document.getElementById('meas-workspace');
    const tabsGrid = document.getElementById('ep-tabs-grid');

    if (isStandalone()) {
      try { window.localStorage.removeItem('vibe_workout_routine'); } catch (_) {}
      document.querySelectorAll('[data-monorepo-only="true"]').forEach(el => el.classList.add('hidden'));
      if (tabsGrid) tabsGrid.classList.remove('grid-cols-2');
      let saved = null;
      if (window.VibeRuntime && window.VibeRuntime.storage) {
        saved = window.VibeRuntime.storage.get(APP_ID, KEY_PROGRAMS, null);
      } else {
        try { saved = safeJsonParse(window.localStorage.getItem('ep_' + KEY_PROGRAMS)); } catch (_) {}
      }
      const clean = sanitizeProgramsPayload(saved);
      if (clean) programsState = clean;
      renderAllProgramUI();
      return;
    }

    if (isLoggedInMonorepo()) {
      if (authGate) authGate.classList.add('hidden');
      if (measAuth) measAuth.classList.add('hidden');
      if (measWork) measWork.classList.remove('hidden');
      const data = await apiGetUserData();
      if (data) applyLoadedUserData(data);
    } else {
      if (authGate) authGate.classList.remove('hidden');
      if (measAuth) measAuth.classList.remove('hidden');
      if (measWork) measWork.classList.add('hidden');
      renderAllProgramUI();
    }
  }

  // -----------------------------------------------------------
  // Katalog Yükleme (Standalone fallback destekli)
  // -----------------------------------------------------------

  function enrichExercise(raw) {
    const muscles = (raw.muscles || []).map(m => {
      const info = MUSCLE_BY_EN_NORM[String(m.name || '').toLowerCase()] || {
        id: normTr(m.name).replace(/\s+/g, '-'),
        en: m.name,
        tr: m.name
      };
      return { id: info.id, en: info.en, tr: info.tr, share: Number(m.share) || 0 };
    });
    const equipId = (Object.hasOwn(equipmentMap, raw.id) && EQUIP_LABEL_BY_ID[equipmentMap[raw.id]])
      ? equipmentMap[raw.id]
      : classifyEquipment(raw);
    const searchBlob = normTr([
      raw.name,
      raw.id,
      EQUIP_LABEL_BY_ID[equipId] || '',
      equipId,
      ...muscles.map(m => m.tr + ' ' + m.en)
    ].join(' '));
    return {
      id: raw.id,
      name: raw.name,
      muscles,
      mistakes: Array.isArray(raw.mistakes) ? raw.mistakes : [],
      frames: raw.frames || 0,
      fps: raw.fps || 30,
      equipId,
      equipLabel: EQUIP_LABEL_BY_ID[equipId] || 'Diğer',
      searchBlob
    };
  }

  async function loadEquipmentMap() {
    const mapUrl = isStandalone() ? 'equipment-map.json' : '/static/apps/egzersiz/equipment-map.json';
    try {
      const res = await fetch(mapUrl);
      if (!res.ok) return;
      const raw = await res.json();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
      const next = Object.create(null);
      const keys = Object.keys(raw);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (FORBIDDEN_KEYS.has(k)) continue;
        const v = raw[k];
        if (typeof v === 'string' && EQUIP_LABEL_BY_ID[v]) next[k] = v;
      }
      equipmentMap = next;
    } catch (_) {
      // Fallback: classifyEquipment()
    }
  }

  async function loadCatalog() {
    const equipPromise = loadEquipmentMap();
    const candidates = isStandalone() ? STANDALONE_DATA_URLS : [MONOREPO_DATA_URL];
    let lastErr = null;
    for (let i = 0; i < candidates.length; i++) {
      const base = candidates[i];
      try {
        const res = await fetch(base + '/catalog.json');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const list = await res.json();
        if (!Array.isArray(list)) throw new Error('Geçersiz katalog formatı.');
        await equipPromise;
        activeDataBaseUrl = base;
        catalog = list.map(enrichExercise);
        catalogById = Object.create(null);
        catalog.forEach(ex => { catalogById[ex.id] = ex; });
        renderEquipmentFilters();
        renderMuscleChips();
        applyFilters();
        return;
      } catch (err) {
        lastErr = err;
      }
    }
    const grid = document.getElementById('exercises-grid');
    if (grid) safeSetHtml(grid, '<div class="col-span-full p-8 text-center text-sm text-rose-700 bg-rose-50 rounded-2xl border border-rose-200">Egzersiz kataloğu yüklenemedi: ' + escapeHtml(lastErr ? lastErr.message : '') + '</div>');
  }

  // -----------------------------------------------------------
  // Filtreler & Dil Geçişi (TR / EN)
  // -----------------------------------------------------------

  function renderEquipmentFilters() {
    const bar = document.getElementById('equipment-filter-bar');
    if (!bar) return;
    bar.replaceChildren();
    EQUIPMENT_CATS.forEach(cat => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ep-equip-btn px-2.5 py-1 rounded-lg border border-mistral-hairline bg-white hover:bg-stone-100 text-[11px] font-semibold text-mistral-slate cursor-pointer transition' + (cat.id === currentEquipment ? ' active' : '');
      btn.textContent = cat.label;
      btn.dataset.equip = cat.id;
      btn.addEventListener('click', () => {
        currentEquipment = cat.id;
        bar.querySelectorAll('.ep-equip-btn').forEach(b => b.classList.toggle('active', b.dataset.equip === currentEquipment));
        renderedCount = PAGE_SIZE;
        applyFilters();
      });
      bar.appendChild(btn);
    });
  }

  function renderMuscleChips() {
    const container = document.getElementById('muscle-chips-container');
    if (!container) return;
    container.replaceChildren();

    const counts = Object.create(null);
    catalog.forEach(ex => ex.muscles.forEach(m => { counts[m.id] = (counts[m.id] || 0) + 1; }));

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'muscle-chip-btn px-2.5 py-1 rounded-lg border border-mistral-hairline bg-white text-[11px] font-semibold cursor-pointer' + (currentMuscle === 'all' ? ' active' : '');
    allBtn.textContent = (muscleLang === 'en' ? 'All' : 'Tümü') + ' (' + catalog.length + ')';
    allBtn.addEventListener('click', () => selectMuscleFilter('all'));
    container.appendChild(allBtn);

    MUSCLE_DICT.forEach(m => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'muscle-chip-btn px-2.5 py-1 rounded-lg border border-mistral-hairline bg-white hover:bg-mistral-cream text-[11px] font-medium text-mistral-ink cursor-pointer' + (currentMuscle === m.id ? ' active' : '');
      btn.textContent = muscleLabel(m) + ' (' + (counts[m.id] || 0) + ')';
      btn.addEventListener('click', () => selectMuscleFilter(m.id));
      container.appendChild(btn);
    });
  }

  function selectMuscleFilter(muscleId) {
    currentMuscle = muscleId || 'all';
    renderedCount = PAGE_SIZE;
    renderMuscleChips();
    applyFilters();
  }

  function setMuscleLang(lang) {
    muscleLang = lang === 'en' ? 'en' : 'tr';
    const bTr = document.getElementById('btn-lang-tr');
    const bEn = document.getElementById('btn-lang-en');
    if (bTr) bTr.classList.toggle('active', muscleLang === 'tr');
    if (bEn) bEn.classList.toggle('active', muscleLang === 'en');
    renderMuscleChips();
    renderCatalogGrid();
    renderPlayerMusclePills();
    renderAllProgramUI();
  }

  function applyFilters() {
    const q = normTr(currentSearch);
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    filteredExercises = catalog.filter(ex => {
      if (currentMuscle !== 'all' && !ex.muscles.some(m => m.id === currentMuscle)) return false;
      if (currentEquipment !== 'all' && ex.equipId !== currentEquipment) return false;
      if (terms.length && !terms.every(t => ex.searchBlob.includes(t))) return false;
      return true;
    });
    const label = document.getElementById('exercise-count-label');
    if (label) label.textContent = filteredExercises.length + ' Egzersiz';
    renderCatalogGrid();
  }

  // -----------------------------------------------------------
  // Satır İçi 3D Oynatıcı (Seçilen Hareketin Hemen Altında)
  // -----------------------------------------------------------

  function stashInlinePlayer() {
    const shell = document.getElementById('inline-player-shell');
    const home = document.getElementById('inline-player-home');
    if (shell && home && shell.parentElement !== home) {
      home.appendChild(shell);
    }
  }

  function getGridColumnsCount() {
    const grid = document.getElementById('exercises-grid');
    if (!grid) return 1;
    const w = window.innerWidth || 1200;
    if (w >= 1024) return 3;
    if (w >= 768) return 2;
    return 1;
  }

  function placeInlinePlayerAfterCard(exId) {
    const grid = document.getElementById('exercises-grid');
    const shell = document.getElementById('inline-player-shell');
    if (!grid || !shell) return;
    const cards = Array.from(grid.querySelectorAll('.exercise-card'));
    const idx = cards.findIndex(c => c.dataset.exId === exId);
    if (idx < 0) {
      stashInlinePlayer();
      shell.classList.add('hidden');
      return;
    }
    const cols = getGridColumnsCount();
    const rowEndIdx = Math.min(cards.length - 1, Math.floor(idx / cols) * cols + cols - 1);
    const anchorCard = cards[rowEndIdx];
    shell.classList.remove('hidden');
    if (anchorCard.nextSibling) {
      grid.insertBefore(shell, anchorCard.nextSibling);
    } else {
      grid.appendChild(shell);
    }
  }

  function closeInlinePlayer() {
    activeExercise = null;
    activeMistake = null;
    formModeWrong = false;
    activeMuscleIsolation = 0;
    if (player) player.pause();
    const shell = document.getElementById('inline-player-shell');
    if (shell) shell.classList.add('hidden');
    stashInlinePlayer();
    document.querySelectorAll('.exercise-card').forEach(c => {
      c.classList.remove('is-playing');
      const b = c.querySelector('.ep-card-toggle-btn');
      if (b) b.textContent = 'İncele';
    });
  }

  function renderCatalogGrid() {
    const grid = document.getElementById('exercises-grid');
    const moreWrap = document.getElementById('catalog-load-more-wrap');
    const moreBtn = document.getElementById('btn-load-more');
    if (!grid) return;

    // WebGL2 canvas'ı kaybetmemek için önce güvenli yuvaya al
    stashInlinePlayer();

    if (!filteredExercises.length) {
      safeSetHtml(grid, '<div class="col-span-full p-10 text-center rounded-2xl bg-white border border-dashed border-stone-300 text-xs text-mistral-stone">Seçilen filtrelere uygun egzersiz bulunamadı.</div>');
      if (moreWrap) moreWrap.classList.add('hidden');
      return;
    }

    const activeProg = getActiveProgram();
    const inProgramSet = new Set(activeProg.items.map(i => i.id));
    const slice = filteredExercises.slice(0, renderedCount);

    grid.replaceChildren();
    slice.forEach(ex => {
      const isSelected = Boolean(activeExercise && activeExercise.id === ex.id);
      const card = document.createElement('div');
      card.dataset.exId = ex.id;
      card.className = 'exercise-card p-4 rounded-2xl bg-white border border-mistral-hairline shadow-2xs flex flex-col justify-between gap-3' + (isSelected ? ' is-playing' : '');

      const top = document.createElement('div');
      top.className = 'space-y-2';

      // Başlık + rozetler aynı satırda yanında
      const titleRow = document.createElement('div');
      titleRow.className = 'flex items-start justify-between gap-2';
      const title = document.createElement('h3');
      title.className = 'font-bold text-sm sm:text-base text-mistral-ink leading-snug cursor-pointer hover:text-mistral-orange transition';
      title.textContent = ex.name;
      title.addEventListener('click', () => toggleExercisePreview(ex.id));

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap justify-end gap-1 shrink-0 pt-0.5';
      const eqBadge = document.createElement('span');
      eqBadge.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ' + (ex.equipId === 'bodyweight' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-mistral-cream text-mistral-ink border border-mistral-beige-deep');
      eqBadge.textContent = ex.equipId === 'bodyweight' ? 'Aletsiz' : ex.equipLabel;
      badges.appendChild(eqBadge);
      if (ex.mistakes.length) {
        const msBadge = document.createElement('span');
        msBadge.className = 'px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold whitespace-nowrap';
        msBadge.textContent = ex.mistakes.length + ' hata';
        badges.appendChild(msBadge);
      }
      titleRow.appendChild(title);
      titleRow.appendChild(badges);
      top.appendChild(titleRow);

      // Kas çipleri — yalnızca seçili dilde (TR veya EN)
      const musclesWrap = document.createElement('div');
      musclesWrap.className = 'flex flex-wrap gap-1';
      ex.muscles.slice(0, 4).forEach((m, idx) => {
        const chip = document.createElement('span');
        chip.className = 'px-2 py-0.5 rounded text-[10px] ' + (idx === 0 ? 'bg-orange-50 text-mistral-orange border border-orange-200 font-bold' : 'bg-stone-100 text-mistral-slate');
        chip.textContent = muscleLabel(m);
        musclesWrap.appendChild(chip);
      });
      top.appendChild(musclesWrap);
      card.appendChild(top);

      const actions = document.createElement('div');
      actions.className = 'flex items-center gap-2 pt-2 border-t border-mistral-hairline';

      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'ep-card-toggle-btn flex-1 py-1.5 px-3 rounded-xl bg-mistral-cream hover:bg-mistral-orange hover:text-white border border-mistral-beige-deep text-mistral-ink text-xs font-bold cursor-pointer transition';
      playBtn.textContent = isSelected ? 'Kapat' : 'İncele';
      playBtn.addEventListener('click', () => toggleExercisePreview(ex.id));

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      const inProg = inProgramSet.has(ex.id);
      addBtn.className = 'flex-1 py-1.5 px-3 rounded-xl text-white text-xs font-bold cursor-pointer transition ' + (inProg ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-stone-900 hover:bg-stone-800');
      addBtn.textContent = inProg ? 'Ekli (+1 Set)' : '+ Programa Ekle';
      addBtn.addEventListener('click', () => addExerciseToProgram(ex.id));

      actions.appendChild(playBtn);
      actions.appendChild(addBtn);
      card.appendChild(actions);
      grid.appendChild(card);
    });

    if (activeExercise && slice.some(e => e.id === activeExercise.id)) {
      placeInlinePlayerAfterCard(activeExercise.id);
    }

    if (moreWrap && moreBtn) {
      const remaining = filteredExercises.length - slice.length;
      moreWrap.classList.toggle('hidden', remaining <= 0);
      moreBtn.textContent = 'Daha Fazla Göster (' + remaining + ' kaldı)';
    }
  }

  function showPlayerLoading(show) {
    const el = document.getElementById('player-loading');
    if (el) el.classList.toggle('hidden', !show);
  }

  function showPlayerError(msg) {
    const el = document.getElementById('player-error');
    const txt = document.getElementById('player-error-msg');
    if (txt) txt.textContent = msg || 'Bilinmeyen hata';
    if (el) { el.classList.remove('hidden'); el.classList.add('flex'); }
    showPlayerLoading(false);
  }

  function hidePlayerError() {
    const el = document.getElementById('player-error');
    if (el) { el.classList.add('hidden'); el.classList.remove('flex'); }
  }

  function ensurePlayer() {
    if (player) return player;
    const canvas = document.getElementById('ttf-canvas');
    if (!canvas || !window.TalktoFitPlayer3D) return null;
    try {
      player = new window.TalktoFitPlayer3D.ExercisePlayer3D(canvas, {
        data: activeDataBaseUrl,
        accent: '#fa520f',
        onFrame: (frame) => {
          const scrub = document.getElementById('player-scrubber');
          const lbl = document.getElementById('player-frame-label');
          const total = player ? player.frames : 0;
          if (scrub) {
            scrub.max = String(Math.max(0, total - 1));
            scrub.value = String(frame);
          }
          if (lbl) lbl.textContent = (frame + 1) + '/' + total;
        },
        onMuscle: (groupIndex) => {
          activeMuscleIsolation = groupIndex === activeMuscleIsolation ? 0 : groupIndex;
          player.selectMuscle(activeMuscleIsolation);
          renderPlayerMusclePills();
        }
      });
      return player;
    } catch (err) {
      showPlayerError('Tarayıcınız WebGL2 desteklemiyor veya başlatılamadı: ' + err.message);
      return null;
    }
  }

  function toggleExercisePreview(exId) {
    if (activeExercise && activeExercise.id === exId) {
      closeInlinePlayer();
      return;
    }
    loadExerciseIntoPlayer(exId);
  }

  async function loadExerciseIntoPlayer(exId) {
    const ex = catalogById[exId];
    if (!ex) return;
    // Eğer egzersiz mevcut sayfalama diliminde değilse görünür hale getir
    const filteredIdx = filteredExercises.findIndex(e => e.id === ex.id);
    if (filteredIdx >= renderedCount) {
      renderedCount = Math.ceil((filteredIdx + 1) / PAGE_SIZE) * PAGE_SIZE;
    }
    activeExercise = ex;
    formModeWrong = false;
    activeMistake = null;
    activeMuscleIsolation = 0;

    renderCatalogGrid();
    placeInlinePlayerAfterCard(ex.id);

    const titleEl = document.getElementById('player-exercise-title');
    const eqEl = document.getElementById('player-equip-badge');
    if (titleEl) titleEl.textContent = ex.name;
    if (eqEl) eqEl.textContent = ex.equipLabel;

    renderPlayerMusclePills();
    renderFormSwitchAndMistakes();

    const p = ensurePlayer();
    if (!p) return;
    p.library.base = activeDataBaseUrl;
    p.play();
    const ppBtn = document.getElementById('btn-play-pause');
    if (ppBtn) ppBtn.textContent = 'Duraklat';

    hidePlayerError();
    showPlayerLoading(true);
    setTimeout(() => p.resize(), 30);

    try {
      const shares = ex.muscles.map(m => m.share);
      const ok = await p.load(ex.id, currentSex, shares);
      if (ok) {
        showPlayerLoading(false);
        const shell = document.getElementById('inline-player-shell');
        if (shell) shell.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch (err) {
      showPlayerError('Hareket dosyası yüklenemedi: ' + err.message);
    }
  }

  function renderPlayerMusclePills() {
    const bar = document.getElementById('player-muscles-bar');
    if (!bar || !activeExercise) return;
    bar.replaceChildren();
    activeExercise.muscles.forEach((m, i) => {
      const groupIdx = i + 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ep-muscle-pill px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition' + (activeMuscleIsolation === groupIdx ? ' active' : '');
      btn.textContent = muscleLabel(m) + ' (%' + Math.round(m.share * 100) + ')';
      btn.addEventListener('click', () => {
        activeMuscleIsolation = activeMuscleIsolation === groupIdx ? 0 : groupIdx;
        formModeWrong = false;
        activeMistake = null;
        if (player) {
          player.compare(null);
          player.selectMuscle(activeMuscleIsolation);
        }
        renderPlayerMusclePills();
        renderFormSwitchAndMistakes();
      });
      bar.appendChild(btn);
    });
  }

  function renderFormSwitchAndMistakes() {
    const sw = document.getElementById('btn-form-switch');
    const swLabel = document.getElementById('form-switch-label');
    const bar = document.getElementById('player-mistakes-bar');
    if (!sw || !swLabel || !bar || !activeExercise) return;
    bar.replaceChildren();

    const hasMistakes = activeExercise.mistakes.length > 0;
    sw.disabled = !hasMistakes;
    sw.setAttribute('aria-checked', formModeWrong ? 'true' : 'false');
    sw.classList.toggle('is-wrong', formModeWrong);
    sw.classList.toggle('is-good', !formModeWrong);
    swLabel.textContent = formModeWrong ? 'Hatalı Hareket' : 'Doğru Hareket';

    if (!hasMistakes) {
      const note = document.createElement('span');
      note.className = 'text-[11px] text-mistral-stone';
      note.textContent = 'Bu hareket için kayıtlı hata örneği yok.';
      bar.appendChild(note);
      return;
    }

    if (!formModeWrong) {
      const note = document.createElement('span');
      note.className = 'text-[11px] text-emerald-700';
      note.textContent = 'Yaygın hataları görmek için anahtarı değiştirin.';
      bar.appendChild(note);
      return;
    }

    activeExercise.mistakes.forEach(mk => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSel = activeMistake && activeMistake.id === mk.id;
      btn.className = 'ep-mistake-pill px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition' + (isSel ? ' active-bad' : '');
      btn.textContent = mk.label || mk.id;
      btn.addEventListener('click', () => {
        activeMistake = mk;
        if (player) player.compare({ id: mk.id, region: mk.region }, true);
        renderFormSwitchAndMistakes();
      });
      bar.appendChild(btn);
    });
  }

  // -----------------------------------------------------------
  // Kişisel Antrenman Programı (2 x 12 • 10 • 60 varsayılan)
  // -----------------------------------------------------------

  function canMutatePrograms() {
    if (isStandalone()) return true;
    if (isLoggedInMonorepo()) return true;
    notify('Monorepo sürümünde program kaydetmek için giriş yapmalısınız.', 'warning');
    return false;
  }

  function addExerciseToProgram(exId) {
    if (!canMutatePrograms()) return;
    const ex = catalogById[exId];
    if (!ex) return;
    const prog = getActiveProgram();
    const existing = prog.items.find(i => i.id === ex.id);
    if (existing) {
      existing.sets = Math.min(20, existing.sets + 1);
      notify('"' + ex.name + '" set sayısı: ' + existing.sets, 'info');
    } else {
      prog.items.push({
        id: ex.id,
        name: ex.name,
        sets: DEFAULT_SETS,
        reps: DEFAULT_REPS,
        weight: ex.equipId === 'bodyweight' ? 0 : 10,
        rest: DEFAULT_REST
      });
      notify('"' + ex.name + '" programa eklendi (' + DEFAULT_SETS + '×' + DEFAULT_REPS + ').', 'success');
    }
    persistPrograms();
    renderAllProgramUI();
    renderCatalogGrid();
  }

  function renderAllProgramUI() {
    const sel = document.getElementById('program-selector');
    if (sel) {
      sel.replaceChildren();
      programsState.programs.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name + ' (' + p.items.length + ')';
        if (p.id === programsState.activeId) opt.selected = true;
        sel.appendChild(opt);
      });
    }

    const prog = getActiveProgram();
    const badge = document.getElementById('routine-count-badge');
    const jumpCount = document.getElementById('jump-program-count');
    const container = document.getElementById('routine-items-container');
    const summaryBar = document.getElementById('routine-summary-bar');
    if (badge) badge.textContent = String(prog.items.length);
    if (jumpCount) jumpCount.textContent = String(prog.items.length);
    if (!container) return;

    if (!prog.items.length) {
      safeSetHtml(container, '<div class="p-6 text-center rounded-xl bg-stone-50 border border-dashed border-stone-200 text-xs text-mistral-stone">Programınız boş. Yukarıdaki katalogdan <strong>"+ Programa Ekle"</strong> ile hareket ekleyebilirsiniz.</div>');
      if (summaryBar) summaryBar.classList.add('hidden');
      return;
    }

    if (summaryBar) summaryBar.classList.remove('hidden');
    const totalSets = prog.items.reduce((s, i) => s + i.sets, 0);
    const totalSec = prog.items.reduce((s, i) => s + i.sets * (i.rest + 40), 0);
    const muscleSet = new Set();
    prog.items.forEach(item => {
      const ex = catalogById[item.id];
      if (ex && ex.muscles.length) muscleSet.add(muscleLabel(ex.muscles[0]));
    });
    const elEx = document.getElementById('stat-routine-exercises');
    const elSets = document.getElementById('stat-routine-sets');
    const elTime = document.getElementById('stat-routine-time');
    const elMus = document.getElementById('stat-routine-muscles');
    if (elEx) elEx.textContent = String(prog.items.length);
    if (elSets) elSets.textContent = String(totalSets);
    if (elTime) elTime.textContent = '~' + Math.max(5, Math.round(totalSec / 60)) + ' dk';
    if (elMus) elMus.textContent = Array.from(muscleSet).join(', ') || '-';

    container.replaceChildren();
    const listWrap = document.createElement('div');
    listWrap.className = 'space-y-2.5';

    prog.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'p-3.5 rounded-xl bg-stone-50 border border-mistral-hairline space-y-2.5';

      // Üst satır: Solda sıra no + isim, Sağ köşede ↑ ↓ ×
      const topRow = document.createElement('div');
      topRow.className = 'flex items-center justify-between gap-2';

      const left = document.createElement('div');
      left.className = 'flex items-center gap-2.5 min-w-0';
      const num = document.createElement('span');
      num.className = 'w-6 h-6 rounded-full bg-mistral-cream text-mistral-orange border border-mistral-beige-deep text-[11px] font-bold flex items-center justify-center shrink-0';
      num.textContent = String(idx + 1);
      const title = document.createElement('button');
      title.type = 'button';
      title.className = 'font-bold text-sm text-mistral-ink hover:text-mistral-orange text-left truncate cursor-pointer';
      title.textContent = item.name;
      title.addEventListener('click', () => loadExerciseIntoPlayer(item.id));
      left.appendChild(num);
      left.appendChild(title);

      const controls = document.createElement('div');
      controls.className = 'flex items-center gap-1 shrink-0';
      const mkBtn = (txt, titleText, disabled, cls, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        b.title = titleText;
        b.disabled = disabled;
        b.className = cls + (disabled ? ' opacity-30 cursor-not-allowed' : ' cursor-pointer');
        b.addEventListener('click', fn);
        return b;
      };
      controls.appendChild(mkBtn('↑', 'Yukarı', idx === 0, 'w-7 h-7 rounded-lg hover:bg-stone-200 text-xs font-bold', () => {
        const tmp = prog.items[idx - 1]; prog.items[idx - 1] = prog.items[idx]; prog.items[idx] = tmp;
        persistPrograms(); renderAllProgramUI();
      }));
      controls.appendChild(mkBtn('↓', 'Aşağı', idx === prog.items.length - 1, 'w-7 h-7 rounded-lg hover:bg-stone-200 text-xs font-bold', () => {
        const tmp = prog.items[idx + 1]; prog.items[idx + 1] = prog.items[idx]; prog.items[idx] = tmp;
        persistPrograms(); renderAllProgramUI();
      }));
      controls.appendChild(mkBtn('×', 'Çıkar', false, 'w-7 h-7 rounded-lg hover:bg-rose-100 text-rose-700 font-bold text-sm', () => {
        prog.items.splice(idx, 1);
        persistPrograms(); renderAllProgramUI(); renderCatalogGrid();
      }));

      topRow.appendChild(left);
      topRow.appendChild(controls);
      row.appendChild(topRow);

      // Alt satır: 2 × 12 • 10 • 60 (etiketler rakamların altında minimal)
      const metrics = document.createElement('div');
      metrics.className = 'ep-prog-metrics pl-8';

      const mkCell = (field, subLabel, min, max, step) => {
        const cell = document.createElement('div');
        cell.className = 'ep-metric-cell';
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.min = String(min);
        inp.max = String(max);
        inp.step = String(step);
        inp.value = String(item[field]);
        inp.className = 'ep-metric-input';
        inp.setAttribute('aria-label', item.name + ' ' + subLabel);
        inp.addEventListener('change', () => {
          item[field] = Math.max(min, Math.min(max, Number(inp.value) || min));
          persistPrograms();
          renderAllProgramUI();
        });
        const sub = document.createElement('span');
        sub.className = 'ep-metric-sub';
        sub.textContent = subLabel;
        cell.appendChild(inp);
        cell.appendChild(sub);
        return cell;
      };
      const mkSep = (ch) => {
        const s = document.createElement('span');
        s.className = 'ep-metric-sep';
        s.textContent = ch;
        return s;
      };

      metrics.appendChild(mkCell('sets', 'Set', 1, 20, 1));
      metrics.appendChild(mkSep('×'));
      metrics.appendChild(mkCell('reps', 'Tekrar', 1, 200, 1));
      metrics.appendChild(mkSep('•'));
      metrics.appendChild(mkCell('weight', 'kg', 0, 500, 2.5));
      metrics.appendChild(mkSep('•'));
      metrics.appendChild(mkCell('rest', 'sn', 10, 600, 15));

      row.appendChild(metrics);
      listWrap.appendChild(row);
    });

    container.appendChild(listWrap);
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function encodeShareProgram(prog) {
    const payload = {
      v: 1,
      n: prog.name.slice(0, 48),
      i: prog.items.map(it => [it.id, it.sets, it.reps, it.weight, it.rest])
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function decodeShareProgram(token) {
    if (!token || token.length > 20000 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
    try {
      const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const raw = JSON.parse(new TextDecoder().decode(bytes));
      if (!raw || typeof raw !== 'object' || !sanitizeObjectKeys(raw) || raw.v !== 1 || !Array.isArray(raw.i)) return null;
      const items = [];
      for (let i = 0; i < Math.min(raw.i.length, 60); i++) {
        const t = raw.i[i];
        if (!Array.isArray(t) || t.length < 5) continue;
        const exId = String(t[0] || '');
        const clean = sanitizeRoutineItem({
          id: exId,
          name: (catalogById[exId] && catalogById[exId].name) || exId,
          sets: t[1], reps: t[2], weight: t[3], rest: t[4]
        });
        if (clean) items.push(clean);
      }
      if (!items.length) return null;
      return { name: (typeof raw.n === 'string' && raw.n.trim() ? raw.n.trim().slice(0, 48) : 'Paylaşılan Program'), items };
    } catch (_) {
      return null;
    }
  }

  function copyShareLink() {
    const prog = getActiveProgram();
    if (!prog.items.length) { notify('Paylaşmak için önce programa egzersiz ekleyin.', 'warning'); return; }
    const url = window.location.origin + window.location.pathname + '#program=' + encodeShareProgram(prog);
    if (typeof window.safeCopyToClipboard === 'function') {
      window.safeCopyToClipboard(url, 'Paylaşım bağlantısı kopyalandı!');
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => notify('Paylaşım bağlantısı kopyalandı!', 'success'));
    }
  }

  function checkSharedProgramInHash() {
    const h = window.location.hash || '';
    if (!h.startsWith('#program=')) return;
    const parsed = decodeShareProgram(h.slice('#program='.length));
    if (!parsed) return;
    pendingSharedProgram = parsed;
    const banner = document.getElementById('shared-program-banner');
    const title = document.getElementById('shared-program-title');
    const meta = document.getElementById('shared-program-meta');
    if (title) title.textContent = 'Paylaşılan Program: ' + parsed.name;
    if (meta) meta.textContent = parsed.items.length + ' egzersiz içeriyor.';
    if (banner) banner.classList.remove('hidden');
  }

  function exportProgram(format) {
    const prog = getActiveProgram();
    if (!prog.items.length) { notify('Dışa aktarmak için önce programa egzersiz ekleyin.', 'warning'); return; }
    const dateStr = new Date().toLocaleDateString('tr-TR');
    const safeSlug = normTr(prog.name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'program';

    if (format === 'markdown') {
      let md = '# ' + prog.name + ' (' + dateStr + ')\n\n';
      prog.items.forEach((it, idx) => {
        md += (idx + 1) + '. **' + it.name + '** — ' + it.sets + ' × ' + it.reps + ' • ' + it.weight + ' kg • ' + it.rest + ' sn\n';
      });
      if (typeof window.safeCopyToClipboard === 'function') {
        window.safeCopyToClipboard(md, 'Program Markdown olarak kopyalandı!');
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(md).then(() => notify('Program Markdown olarak kopyalandı!', 'success'));
      }
      return;
    }
    if (format === 'csv') {
      let csv = 'Sıra,Egzersiz ID,Egzersiz Adı,Set,Tekrar,Ağırlık (kg),Dinlenme (sn)\n';
      prog.items.forEach((it, idx) => {
        csv += '"' + (idx + 1) + '","' + it.id + '","' + String(it.name).replace(/"/g, '""') + '","' + it.sets + '","' + it.reps + '","' + it.weight + '","' + it.rest + '"\n';
      });
      downloadFile('\uFEFF' + csv, safeSlug + '-' + dateStr.replace(/\./g, '-') + '.csv', 'text/csv;charset=utf-8;');
      notify('CSV indirildi.', 'success');
      return;
    }
    if (format === 'json') {
      downloadFile(JSON.stringify({ app: APP_ID, exportedAt: new Date().toISOString(), program: prog }, null, 2), safeSlug + '.json', 'application/json');
      notify('JSON indirildi.', 'success');
      return;
    }
    if (format === 'print') {
      const printCssHref = isStandalone()
        ? new URL('print.css', window.location.href).href
        : (window.location.origin + '/static/apps/egzersiz/print.css');
      const printHtml = '<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>' + escapeHtml(prog.name) + '</title><link rel="stylesheet" href="' + escapeHtml(printCssHref) + '"></head><body>' +
        '<div class="print-header"><h1>' + escapeHtml(prog.name) + '</h1><button type="button" id="ep-print-btn" class="print-btn">Yazdır / PDF</button></div>' +
        '<div class="meta"><strong>Tarih:</strong> ' + escapeHtml(dateStr) + ' &bull; <strong>Hareket:</strong> ' + prog.items.length + '</div>' +
        prog.items.map((it, idx) =>
          '<div class="item"><div class="item-title">' + (idx + 1) + '. ' + escapeHtml(it.name) + '</div>' +
          '<div class="item-sub">' + it.sets + ' × ' + it.reps + ' • ' + it.weight + ' kg • ' + it.rest + ' sn</div>' +
          '<div class="set-boxes">' + Array.from({ length: it.sets }).map((_, s) => '<div class="set-box"><strong>Set ' + (s + 1) + '</strong> [ &nbsp; ]<br><span class="set-note">__ kg × __ tk</span></div>').join('') + '</div></div>'
        ).join('') + '</body></html>';
      const blobUrl = URL.createObjectURL(new Blob([printHtml], { type: 'text/html;charset=utf-8' }));
      const popup = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      if (popup) {
        popup.addEventListener('load', () => {
          const btn = popup.document && popup.document.getElementById('ep-print-btn');
          if (btn) btn.addEventListener('click', () => popup.print());
        });
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    }
  }

  function handleImportJson(file) {
    if (!canMutatePrograms() || !file) return;
    if (file.size > 64 * 1024) { notify('Dosya çok büyük (max 64 KB).', 'error'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = safeJsonParse(String(reader.result || ''));
      if (!parsed || typeof parsed !== 'object' || !sanitizeObjectKeys(parsed)) {
        notify('Geçersiz JSON dosyası.', 'error'); return;
      }
      const candidate = parsed.program || (Array.isArray(parsed.programs) ? parsed.programs[0] : null);
      if (!candidate || !Array.isArray(candidate.items)) { notify('Program bulunamadı.', 'error'); return; }
      const items = candidate.items.map(sanitizeRoutineItem).filter(Boolean);
      if (!items.length) { notify('Geçerli egzersiz bulunamadı.', 'warning'); return; }
      const newId = uid('prog');
      const name = typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim().slice(0, 48) : 'İçe Aktarılan Program';
      programsState.programs.push({ id: newId, name, items });
      programsState.activeId = newId;
      persistPrograms();
      renderAllProgramUI();
      renderCatalogGrid();
      notify('"' + name + '" içe aktarıldı.', 'success');
    };
    reader.readAsText(file);
  }

  function closeShareMenu() {
    const menu = document.getElementById('program-export-menu');
    const btn = document.getElementById('btn-program-share-menu');
    if (menu) menu.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  // -----------------------------------------------------------
  // Ölçümlerim Modülü + Özel 3D Vücut Modeli (Monorepo)
  // -----------------------------------------------------------

  function sortMeasurements() {
    measurements.sort((a, b) => a.date.localeCompare(b.date));
  }

  function initCompareDefaults() {
    if (!measurements.length) { cmpAId = null; cmpBId = null; return; }
    if (!cmpBId || !measurements.some(m => m.id === cmpBId)) cmpBId = measurements[measurements.length - 1].id;
    if (!cmpAId || !measurements.some(m => m.id === cmpAId)) cmpAId = measurements[0].id;
  }

  async function ensureMeasPlayer() {
    if (isStandalone() || !isLoggedInMonorepo()) return;
    const canvas = document.getElementById('meas-3d-canvas');
    const loading = document.getElementById('meas-3d-loading');
    if (!canvas || !window.TalktoFitPlayer3D) return;
    if (!measPlayer) {
      try {
        measPlayer = new window.TalktoFitPlayer3D.ExercisePlayer3D(canvas, {
          data: activeDataBaseUrl,
          accent: '#fa520f',
          onCameraFrame: () => updateMeas3dPins()
        });
      } catch (_) {
        if (loading) loading.textContent = 'WebGL2 desteklenmiyor.';
        return;
      }
    }
    try {
      if (loading) loading.classList.remove('hidden');
      measPlayer.library.base = activeDataBaseUrl;
      await measPlayer.load('bodyweight-squat', measSex, []);
      measPlayer.pause();
      measPlayer.autoRotate = false;
      measPlayer.seek(0);
      if (loading) loading.classList.add('hidden');
      setTimeout(() => measPlayer.resize(), 40);
      updateMeas3dPins();
    } catch (_) {
      if (loading) loading.textContent = 'Model yüklenemedi.';
    }
  }

  function updateMeas3dPins() {
    const overlay = document.getElementById('meas-3d-overlay');
    if (!overlay || !measPlayer || isStandalone()) return;
    const anchors = measPlayer.getAnatomicalAnchors();
    if (!anchors) return;
    const latest = measurements.length ? measurements[measurements.length - 1] : null;
    const recA = measurements.find(m => m.id === cmpAId) || null;
    const recB = measurements.find(m => m.id === cmpBId) || latest;
    const targetRec = measPinMode === 'diff' ? recB : latest;
    if (!targetRec) { overlay.replaceChildren(); return; }

    const existing = new Map();
    overlay.querySelectorAll('.ep-meas-pin').forEach(el => existing.set(el.dataset.key, el));
    MEAS_FIELDS.forEach(f => {
      const val = targetRec[f.key];
      const pos3d = anchors[f.anchor];
      if (val === undefined || !pos3d) {
        if (existing.has(f.key)) existing.get(f.key).remove();
        return;
      }
      const proj = measPlayer.projectWorldPoint(pos3d[0], pos3d[1], pos3d[2]);
      let pin = existing.get(f.key);
      if (!pin) {
        pin = document.createElement('div');
        pin.className = 'ep-meas-pin';
        pin.dataset.key = f.key;
        overlay.appendChild(pin);
      }
      if (!proj.visible) { pin.classList.add('hidden'); return; }
      pin.classList.remove('hidden');
      let deltaHtml = '';
      if (measPinMode === 'diff' && recA && recB && recA.id !== recB.id && recA[f.key] !== undefined && recB[f.key] !== undefined) {
        const d = Math.round((recB[f.key] - recA[f.key]) * 10) / 10;
        if (d !== 0) {
          deltaHtml = ' <span class="' + (d > 0 ? 'ep-meas-pin-delta-pos' : 'ep-meas-pin-delta-neg') + '">' + (d > 0 ? '+' : '') + d + '</span>';
        }
      }
      safeSetHtml(pin, escapeHtml(f.label) + ': ' + escapeHtml(val) + escapeHtml(f.unit) + deltaHtml);
      pin.style.transform = 'translate(' + Math.round(proj.x) + 'px,' + Math.round(proj.y) + 'px) translate(-50%,-50%)';
    });
  }

  function renderMeasurementsUI() {
    if (isStandalone() || !isLoggedInMonorepo()) return;
    const chk = document.getElementById('chk-meas-consent');
    if (chk) chk.checked = Boolean(measConsent && measConsent.granted);

    const quota = document.getElementById('meas-quota-info');
    if (quota) {
      quota.textContent = 'Veri boyutu: ' + (utf8Bytes(JSON.stringify(measurements)) / 1024).toFixed(1) + ' / 16.0 KB (' + measurements.length + ' kayıt)';
    }

    initCompareDefaults();
    [document.getElementById('cmp-select-a'), document.getElementById('cmp-select-b')].forEach((sel, idx) => {
      if (!sel) return;
      sel.replaceChildren();
      const targetId = idx === 0 ? cmpAId : cmpBId;
      measurements.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.date + (m.weight !== undefined ? ' (' + m.weight + ' kg)' : '') + (m.note ? ' — ' + m.note : '');
        if (m.id === targetId) opt.selected = true;
        sel.appendChild(opt);
      });
    });

    const metricSel = document.getElementById('chart-metric-select');
    if (metricSel && !metricSel.options.length) {
      MEAS_FIELDS.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.key;
        opt.textContent = f.label + ' (' + f.unit + ')';
        metricSel.appendChild(opt);
      });
    }

    renderCompareTable();
    renderMeasurementChart(metricSel ? metricSel.value : 'weight');
    renderMeasurementHistory();
    updateMeas3dPins();
  }

  function renderCompareTable() {
    const wrap = document.getElementById('meas-compare-table');
    if (!wrap) return;
    const recA = measurements.find(m => m.id === cmpAId);
    const recB = measurements.find(m => m.id === cmpBId);
    if (!recA || !recB) {
      safeSetHtml(wrap, '<div class="p-4 text-xs text-mistral-stone bg-stone-50 rounded-xl border border-dashed border-stone-200 text-center">Karşılaştırma için ölçüm ekleyin.</div>');
      return;
    }
    const rows = MEAS_FIELDS.map(f => {
      const a = recA[f.key], b = recB[f.key];
      if (a === undefined && b === undefined) return '';
      let diffHtml = '<span class="ep-delta-zero">-</span>';
      if (a !== undefined && b !== undefined) {
        const d = Math.round((b - a) * 10) / 10;
        const pct = a > 0 ? Math.round((d / a) * 1000) / 10 : 0;
        diffHtml = '<span class="' + (d > 0 ? 'ep-delta-pos' : (d < 0 ? 'ep-delta-neg' : 'ep-delta-zero')) + '">' + (d > 0 ? '+' : '') + d + ' ' + escapeHtml(f.unit) + ' (' + (pct > 0 ? '+' : '') + pct + '%)</span>';
      }
      return '<tr class="border-b border-mistral-hairline"><td class="py-2 pr-3 font-semibold text-mistral-ink">' + escapeHtml(f.label) + '</td><td class="py-2 px-3 font-mono text-mistral-slate">' + (a !== undefined ? escapeHtml(a + ' ' + f.unit) : '-') + '</td><td class="py-2 px-3 font-mono font-bold text-mistral-ink">' + (b !== undefined ? escapeHtml(b + ' ' + f.unit) : '-') + '</td><td class="py-2 pl-3 font-mono">' + diffHtml + '</td></tr>';
    }).filter(Boolean).join('');
    safeSetHtml(wrap, '<table class="w-full text-xs text-left"><thead><tr class="border-b-2 border-mistral-hairline text-mistral-stone uppercase text-[10px]"><th class="py-2 pr-3">Bölge</th><th class="py-2 px-3">A: ' + escapeHtml(recA.date) + '</th><th class="py-2 px-3">B: ' + escapeHtml(recB.date) + '</th><th class="py-2 pl-3">Fark (Δ)</th></tr></thead><tbody>' + rows + '</tbody></table>');
  }

  function renderMeasurementChart(metricKey) {
    const wrap = document.getElementById('meas-chart-wrap');
    const stats = document.getElementById('meas-chart-stats');
    if (!wrap || !stats) return;
    const field = MEAS_FIELDS.find(f => f.key === metricKey) || MEAS_FIELDS[0];
    const pts = measurements.filter(m => m[field.key] !== undefined).map(m => ({ date: m.date, val: m[field.key] }));
    if (!pts.length) {
      safeSetHtml(stats, '');
      safeSetHtml(wrap, '<div class="p-8 text-center text-xs text-mistral-stone">' + escapeHtml(field.label) + ' için henüz ölçüm yok.</div>');
      return;
    }
    const first = pts[0].val, last = pts[pts.length - 1].val;
    const diff = Math.round((last - first) * 10) / 10;
    safeSetHtml(stats,
      '<div class="p-2.5 rounded-lg bg-stone-50 border border-mistral-hairline"><span class="text-[10px] text-mistral-stone block">İlk</span><strong class="font-mono text-sm text-mistral-ink">' + escapeHtml(first + ' ' + field.unit) + '</strong></div>' +
      '<div class="p-2.5 rounded-lg bg-stone-50 border border-mistral-hairline"><span class="text-[10px] text-mistral-stone block">Son</span><strong class="font-mono text-sm text-mistral-ink">' + escapeHtml(last + ' ' + field.unit) + '</strong></div>' +
      '<div class="p-2.5 rounded-lg bg-stone-50 border border-mistral-hairline"><span class="text-[10px] text-mistral-stone block">Değişim</span><strong class="font-mono text-sm ' + (diff > 0 ? 'text-emerald-700' : (diff < 0 ? 'text-mistral-orange' : 'text-mistral-ink')) + '">' + (diff > 0 ? '+' : '') + escapeHtml(diff + ' ' + field.unit) + '</strong></div>'
    );
    const W = 680, H = 220, PL = 46, PR = 20, PT = 20, PB = 34;
    const vals = pts.map(p => p.val);
    let minV = Math.min.apply(null, vals), maxV = Math.max.apply(null, vals);
    if (minV === maxV) { minV -= 1; maxV += 1; }
    const pad = (maxV - minV) * 0.12;
    minV -= pad; maxV += pad;
    const xOf = (i) => pts.length === 1 ? (PL + (W - PL - PR) / 2) : (PL + (i / (pts.length - 1)) * (W - PL - PR));
    const yOf = (v) => PT + (1 - (v - minV) / (maxV - minV)) * (H - PT - PB);
    const parts = ['<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + escapeHtml(field.label) + ' değişim grafiği">'];
    for (let g = 0; g <= 4; g++) {
      const y = PT + (g / 4) * (H - PT - PB);
      parts.push('<line x1="' + PL + '" y1="' + y.toFixed(1) + '" x2="' + (W - PR) + '" y2="' + y.toFixed(1) + '" stroke="#e5e2d9" stroke-dasharray="3,3" />');
      parts.push('<text x="' + (PL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="10" fill="#78716c">' + (maxV - (g / 4) * (maxV - minV)).toFixed(1) + '</text>');
    }
    if (pts.length > 1) {
      parts.push('<polyline fill="none" stroke="#fa520f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + pts.map((p, i) => xOf(i).toFixed(1) + ',' + yOf(p.val).toFixed(1)).join(' ') + '" />');
    }
    pts.forEach((p, i) => {
      const cx = xOf(i).toFixed(1), cy = yOf(p.val).toFixed(1);
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#1f1f1f" stroke="#ffffff" stroke-width="1.5"><title>' + escapeHtml(p.date + ': ' + p.val + ' ' + field.unit) + '</title></circle>');
      if (i === 0 || i === pts.length - 1 || pts.length <= 6) {
        parts.push('<text x="' + cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="9" fill="#57534e">' + escapeHtml(p.date.slice(5)) + '</text>');
      }
    });
    parts.push('</svg>');
    safeSetHtml(wrap, parts.join(''));
  }

  function renderMeasurementHistory() {
    const wrap = document.getElementById('meas-history-list');
    if (!wrap) return;
    if (!measurements.length) {
      safeSetHtml(wrap, '<div class="p-4 text-xs text-mistral-stone text-center">Henüz ölçüm kaydınız bulunmuyor.</div>');
      return;
    }
    const table = document.createElement('table');
    table.className = 'w-full text-xs text-left';
    safeSetHtml(table, '<thead><tr class="border-b-2 border-mistral-hairline text-mistral-stone uppercase text-[10px]"><th class="py-2 pr-2">Tarih</th><th class="py-2 px-2">Kilo</th><th class="py-2 px-2">Göğüs</th><th class="py-2 px-2">Bel</th><th class="py-2 px-2">Kol</th><th class="py-2 px-2">Bacak</th><th class="py-2 px-2">Not</th><th class="py-2 pl-2 text-right">Sil</th></tr></thead>');
    const tbody = document.createElement('tbody');
    measurements.slice().reverse().forEach(m => {
      const tr = document.createElement('tr');
      tr.className = 'border-b border-mistral-hairline';
      [m.date, m.weight !== undefined ? m.weight + ' kg' : '-', m.chest !== undefined ? m.chest + ' cm' : '-', m.waist !== undefined ? m.waist + ' cm' : '-', m.armR !== undefined ? m.armR + ' cm' : (m.armL !== undefined ? m.armL + ' cm' : '-'), m.thighR !== undefined ? m.thighR + ' cm' : (m.thighL !== undefined ? m.thighL + ' cm' : '-'), m.note || '-'].forEach(val => {
        const td = document.createElement('td'); td.className = 'py-2 px-2 font-mono whitespace-nowrap'; td.textContent = val; tr.appendChild(td);
      });
      const tdAct = document.createElement('td'); tdAct.className = 'py-2 pl-2 text-right';
      const del = document.createElement('button'); del.type = 'button'; del.className = 'px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer'; del.textContent = 'Sil';
      del.addEventListener('click', async () => {
        measurements = measurements.filter(x => x.id !== m.id);
        await apiSaveKey(KEY_MEASUREMENTS, measurements);
        renderMeasurementsUI();
      });
      tdAct.appendChild(del); tr.appendChild(tdAct); tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.replaceChildren(table);
  }

  // -----------------------------------------------------------
  // Sekme Geçişi & Olaylar
  // -----------------------------------------------------------

  function switchTab(tabName) {
    const isMeas = tabName === 'measurements' && !isStandalone();
    document.getElementById('panel-planner').classList.toggle('hidden', isMeas);
    document.getElementById('panel-measurements').classList.toggle('hidden', !isMeas);
    document.getElementById('tab-btn-planner').classList.toggle('active', !isMeas);
    document.getElementById('tab-btn-measurements').classList.toggle('active', isMeas);
    if (isMeas) {
      renderMeasurementsUI();
      ensureMeasPlayer();
    } else if (player && activeExercise) {
      setTimeout(() => player.resize(), 40);
    }
  }

  function bindEvents() {
    document.getElementById('tab-btn-planner').addEventListener('click', () => switchTab('planner'));
    const bMeas = document.getElementById('tab-btn-measurements');
    if (bMeas) bMeas.addEventListener('click', () => switchTab('measurements'));

    // Lisans modal
    const mLic = document.getElementById('license-modal');
    const closeLic = () => mLic && mLic.classList.add('hidden');
    const bLic = document.getElementById('btn-footer-license');
    const bLicC = document.getElementById('btn-close-license');
    if (bLic) bLic.addEventListener('click', () => mLic.classList.remove('hidden'));
    if (bLicC) bLicC.addEventListener('click', closeLic);
    if (mLic) mLic.addEventListener('click', (e) => { if (e.target === mLic) closeLic(); });

    // TR / EN kas dili seçici
    document.getElementById('btn-lang-tr').addEventListener('click', () => setMuscleLang('tr'));
    document.getElementById('btn-lang-en').addEventListener('click', () => setMuscleLang('en'));

    // Arama & Sıfırla & Daha Fazla
    document.getElementById('exercise-search-input').addEventListener('input', (e) => {
      currentSearch = e.target.value || '';
      renderedCount = PAGE_SIZE;
      applyFilters();
    });
    document.getElementById('btn-clear-filters').addEventListener('click', () => {
      currentSearch = '';
      currentEquipment = 'all';
      currentMuscle = 'all';
      document.getElementById('exercise-search-input').value = '';
      renderedCount = PAGE_SIZE;
      renderEquipmentFilters();
      renderMuscleChips();
      applyFilters();
    });
    document.getElementById('btn-load-more').addEventListener('click', () => {
      renderedCount += PAGE_SIZE;
      renderCatalogGrid();
    });

    // Satır içi 3D oynatıcı kontrolleri
    const setSex = (sex) => {
      currentSex = sex;
      document.getElementById('btn-sex-male').classList.toggle('active', sex === 'male');
      document.getElementById('btn-sex-female').classList.toggle('active', sex === 'female');
      if (activeExercise) loadExerciseIntoPlayer(activeExercise.id);
    };
    document.getElementById('btn-sex-male').addEventListener('click', () => setSex('male'));
    document.getElementById('btn-sex-female').addEventListener('click', () => setSex('female'));
    document.getElementById('btn-player-add-routine').addEventListener('click', () => {
      if (activeExercise) addExerciseToProgram(activeExercise.id);
    });
    document.getElementById('btn-player-close').addEventListener('click', closeInlinePlayer);
    document.getElementById('btn-camera-reset').addEventListener('click', () => {
      if (player) player.resetCamera();
    });
    const ppBtn = document.getElementById('btn-play-pause');
    ppBtn.addEventListener('click', () => {
      if (!player) return;
      if (player.playing) { player.pause(); ppBtn.textContent = 'Oynat'; }
      else { player.play(); ppBtn.textContent = 'Duraklat'; }
    });
    document.getElementById('player-scrubber').addEventListener('input', (e) => {
      if (!player) return;
      player.pause();
      ppBtn.textContent = 'Oynat';
      player.seek(Number(e.target.value));
    });
    document.getElementById('player-speed').addEventListener('change', (e) => {
      if (player) player.speed = Number(e.target.value) || 1;
    });
    document.getElementById('btn-muscle-all-active').addEventListener('click', () => {
      activeMuscleIsolation = 0;
      if (player) player.selectMuscle(0);
      renderPlayerMusclePills();
    });

    // Doğru / Hatalı Hareket Switch Button
    document.getElementById('btn-form-switch').addEventListener('click', () => {
      if (!activeExercise || !activeExercise.mistakes.length || !player) return;
      formModeWrong = !formModeWrong;
      if (formModeWrong) {
        activeMistake = activeExercise.mistakes[0];
        player.compare({ id: activeMistake.id, region: activeMistake.region }, true);
      } else {
        activeMistake = null;
        player.compare(null);
      }
      renderFormSwitchAndMistakes();
    });

    // Program yönetimi
    document.getElementById('program-selector').addEventListener('change', (e) => {
      programsState.activeId = e.target.value;
      persistPrograms(); renderAllProgramUI(); renderCatalogGrid();
    });
    document.getElementById('btn-program-new').addEventListener('click', () => {
      if (!canMutatePrograms()) return;
      const name = window.prompt('Yeni program adı:', 'Program ' + (programsState.programs.length + 1));
      if (!name || !name.trim()) return;
      const id = uid('prog');
      programsState.programs.push({ id, name: name.trim().slice(0, 48), items: [] });
      programsState.activeId = id;
      persistPrograms(); renderAllProgramUI(); renderCatalogGrid();
    });
    document.getElementById('btn-program-rename').addEventListener('click', () => {
      if (!canMutatePrograms()) return;
      const prog = getActiveProgram();
      const name = window.prompt('Program adını düzenleyin:', prog.name);
      if (!name || !name.trim()) return;
      prog.name = name.trim().slice(0, 48);
      persistPrograms(); renderAllProgramUI();
    });
    document.getElementById('btn-program-delete').addEventListener('click', async () => {
      if (!canMutatePrograms()) return;
      if (programsState.programs.length <= 1) { notify('En az bir program bulunmalıdır.', 'info'); return; }
      const prog = getActiveProgram();
      if (!(await confirmDialog('"' + prog.name + '" silinsin mi?', { title: 'Programı Sil', confirmLabel: 'Sil' }))) return;
      programsState.programs = programsState.programs.filter(p => p.id !== prog.id);
      programsState.activeId = programsState.programs[0].id;
      persistPrograms(); renderAllProgramUI(); renderCatalogGrid();
    });

    // Tek Paylaş / Dışa Aktar açılır menüsü
    const shareBtn = document.getElementById('btn-program-share-menu');
    const shareMenu = document.getElementById('program-export-menu');
    const shareWrap = document.getElementById('program-share-wrap');
    shareBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = shareMenu.classList.contains('hidden');
      shareMenu.classList.toggle('hidden', !opening);
      shareBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (shareWrap && !shareWrap.contains(e.target)) closeShareMenu();
    });

    document.getElementById('btn-share-link').addEventListener('click', () => { closeShareMenu(); copyShareLink(); });
    document.getElementById('btn-export-print').addEventListener('click', () => { closeShareMenu(); exportProgram('print'); });
    document.getElementById('btn-export-md').addEventListener('click', () => { closeShareMenu(); exportProgram('markdown'); });
    document.getElementById('btn-export-csv').addEventListener('click', () => { closeShareMenu(); exportProgram('csv'); });
    document.getElementById('btn-export-json').addEventListener('click', () => { closeShareMenu(); exportProgram('json'); });
    document.getElementById('input-import-json').addEventListener('change', (e) => {
      closeShareMenu();
      const f = e.target.files && e.target.files[0];
      if (f) handleImportJson(f);
      e.target.value = '';
    });
    document.getElementById('btn-clear-routine').addEventListener('click', async () => {
      closeShareMenu();
      if (!canMutatePrograms()) return;
      const prog = getActiveProgram();
      if (!prog.items.length) return;
      if (!(await confirmDialog('"' + prog.name + '" içindeki tüm egzersizler silinsin mi?', { title: 'Listeyi Temizle', confirmLabel: 'Temizle' }))) return;
      prog.items = [];
      persistPrograms(); renderAllProgramUI(); renderCatalogGrid();
    });

    // Paylaşılan program şeridi
    document.getElementById('btn-import-shared').addEventListener('click', () => {
      if (!pendingSharedProgram || !canMutatePrograms()) return;
      const id = uid('prog');
      programsState.programs.push({ id, name: pendingSharedProgram.name, items: pendingSharedProgram.items });
      programsState.activeId = id;
      persistPrograms(); renderAllProgramUI(); renderCatalogGrid();
      document.getElementById('shared-program-banner').classList.add('hidden');
      history.replaceState(null, '', window.location.pathname + window.location.search);
      notify('"' + pendingSharedProgram.name + '" kaydedildi!', 'success');
      pendingSharedProgram = null;
    });
    document.getElementById('btn-dismiss-shared').addEventListener('click', () => {
      document.getElementById('shared-program-banner').classList.add('hidden');
      history.replaceState(null, '', window.location.pathname + window.location.search);
    });

    // Ölçümlerim 3D model kontrolleri
    const bmMale = document.getElementById('btn-meas-sex-male');
    const bmFemale = document.getElementById('btn-meas-sex-female');
    if (bmMale && bmFemale) {
      bmMale.addEventListener('click', () => { measSex = 'male'; bmMale.classList.add('active'); bmFemale.classList.remove('active'); ensureMeasPlayer(); });
      bmFemale.addEventListener('click', () => { measSex = 'female'; bmFemale.classList.add('active'); bmMale.classList.remove('active'); ensureMeasPlayer(); });
    }
    const bpLatest = document.getElementById('btn-meas-pin-latest');
    const bpDiff = document.getElementById('btn-meas-pin-diff');
    if (bpLatest && bpDiff) {
      bpLatest.addEventListener('click', () => { measPinMode = 'latest'; bpLatest.classList.add('active'); bpDiff.classList.remove('active'); updateMeas3dPins(); });
      bpDiff.addEventListener('click', () => { measPinMode = 'diff'; bpDiff.classList.add('active'); bpLatest.classList.remove('active'); updateMeas3dPins(); });
    }

    // Ölçümlerim form & KVKK
    const chkConsent = document.getElementById('chk-meas-consent');
    if (chkConsent) {
      chkConsent.addEventListener('change', async () => {
        if (!isLoggedInMonorepo()) return;
        const payload = { granted: chkConsent.checked, policyVersion: CONSENT_POLICY_VERSION, updatedAt: new Date().toISOString() };
        if (await apiSaveKey(KEY_MEAS_CONSENT, payload)) {
          measConsent = payload;
          notify(chkConsent.checked ? 'Açık rızanız kaydedildi.' : 'Rızanız geri alındı.', 'info');
        }
      });
    }
    const measForm = document.getElementById('meas-form');
    if (measForm) {
      const dInp = document.getElementById('mf-date');
      if (dInp) dInp.value = new Date().toISOString().slice(0, 10);
      measForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!isLoggedInMonorepo()) return;
        if (!measConsent || !measConsent.granted) { notify('Ölçüm kaydetmek için önce KVKK açık rıza kutusunu onaylayın.', 'warning'); return; }
        const raw = { id: uid('m'), date: (document.getElementById('mf-date').value || '').trim() };
        MEAS_FIELDS.forEach(f => { const el = document.getElementById('mf-' + f.key); if (el && el.value !== '') raw[f.key] = el.value; });
        const noteEl = document.getElementById('mf-note');
        if (noteEl && noteEl.value.trim()) raw.note = noteEl.value.trim();
        const clean = sanitizeMeasurement(raw);
        if (!clean) { notify('En az bir geçerli ölçüm değeri girin.', 'warning'); return; }
        measurements.push(clean); sortMeasurements(); cmpBId = clean.id;
        if (await apiSaveKey(KEY_MEASUREMENTS, measurements)) {
          MEAS_FIELDS.forEach(f => { const el = document.getElementById('mf-' + f.key); if (el) el.value = ''; });
          if (noteEl) noteEl.value = '';
          renderMeasurementsUI();
          notify('Ölçüm kaydedildi.', 'success');
        } else {
          measurements = measurements.filter(m => m.id !== clean.id);
        }
      });
    }
    const cmpA = document.getElementById('cmp-select-a');
    const cmpB = document.getElementById('cmp-select-b');
    if (cmpA) cmpA.addEventListener('change', (e) => { cmpAId = e.target.value; renderCompareTable(); updateMeas3dPins(); });
    if (cmpB) cmpB.addEventListener('change', (e) => { cmpBId = e.target.value; renderCompareTable(); updateMeas3dPins(); });
    const chartSel = document.getElementById('chart-metric-select');
    if (chartSel) chartSel.addEventListener('change', (e) => renderMeasurementChart(e.target.value));

    const bCsv = document.getElementById('btn-meas-export-csv');
    if (bCsv) bCsv.addEventListener('click', () => {
      if (!measurements.length) { notify('İndirilecek ölçüm yok.', 'warning'); return; }
      const hdr = ['Tarih', ...MEAS_FIELDS.map(f => f.label + ' (' + f.unit + ')'), 'Not'].join(',');
      const lines = measurements.map(m => [m.date, ...MEAS_FIELDS.map(f => m[f.key] ?? ''), '"' + String(m.note || '').replace(/"/g, '""') + '"'].join(','));
      downloadFile('\uFEFF' + hdr + '\n' + lines.join('\n'), 'vucut-olcumlerim.csv', 'text/csv;charset=utf-8;');
    });
    const bJson = document.getElementById('btn-meas-export-json');
    if (bJson) bJson.addEventListener('click', () => {
      if (!measurements.length) { notify('İndirilecek ölçüm yok.', 'warning'); return; }
      downloadFile(JSON.stringify({ app: APP_ID, exportedAt: new Date().toISOString(), measurements }, null, 2), 'vucut-olcumlerim.json', 'application/json');
    });
    const bDelAll = document.getElementById('btn-meas-delete-all');
    if (bDelAll) bDelAll.addEventListener('click', async () => {
      if (!(await confirmDialog('Tüm ölçümleriniz ve rıza kaydınız kalıcı olarak silinecek. Onaylıyor musunuz?', { title: 'Tüm Ölçümleri Sil', confirmLabel: 'Kalıcı Sil' }))) return;
      await apiDeleteKey(KEY_MEASUREMENTS);
      await apiDeleteKey(KEY_MEAS_CONSENT);
      measurements = []; measConsent = null;
      renderMeasurementsUI();
      notify('Tüm ölçümleriniz silindi.', 'success');
    });

    window.addEventListener('vibe_user_data_synced', (e) => {
      if (!isStandalone() && e.detail && e.detail.appId === APP_ID && e.detail.data) applyLoadedUserData(e.detail.data);
    });
    window.addEventListener('resize', () => {
      if (activeExercise) placeInlinePlayerAfterCard(activeExercise.id);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeLic(); closeShareMenu(); }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    await loadInitialPersistence();
    await loadCatalog();
    checkSharedProgramInHash();
  });
})();
