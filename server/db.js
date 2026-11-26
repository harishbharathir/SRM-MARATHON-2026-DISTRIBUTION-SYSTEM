const fs = require('node:fs');
const path = require('node:path');
const {
  cleanText,
  normalizeBib,
  formatBibDisplay,
  cleanMobileRaw,
  normalizeMobile,
  normalizeSize,
  compareSizes,
  parseFlexibleTimestampToIso,
  isTruthyClaimStatus,
} = require('./utils');

const STATIC_PARTICIPANTS_PATH =
  process.env.SRM_STATIC_PARTICIPANTS_PATH || path.join(__dirname, 'data', 'participants.json');
const STATIC_LOGS_PATH =
  process.env.SRM_STATIC_LOGS_PATH || path.join(__dirname, 'data', 'claim_logs.json');
const STATE_FILE_PATH =
  process.env.SRM_STATE_PATH || path.join(__dirname, '..', 'data', 'distribution-state.json');

const DEFAULT_SETTINGS = {
  activeMode: 'jersey',
  eventName: 'SRM RUN 6.0',
  eventSubtitle: 'Official Marathon Kit & Refreshment Hub',
  adminPin: '123456',
  pinEnabled: true,
  soundEnabled: true,
};

const DEFAULT_COUNTER_SEEDS = [
  { name: 'Counter 1', label: 'Main Entrance', modeOverride: 'global' },
  { name: 'Counter 2', label: 'Student Desk', modeOverride: 'global' },
  { name: 'Counter 3', label: 'Express Lane', modeOverride: 'global' },
];

let store = null;

function createEmptyStore() {
  const now = new Date().toISOString();
  const counters = DEFAULT_COUNTER_SEEDS.map((c, idx) => ({
    id: idx + 1,
    name: c.name,
    label: c.label,
    mode_override: c.modeOverride,
    is_active: 1,
    created_at: now,
  }));

  return {
    initialized: true,
    explicitlyCleared: false,
    settings: { ...DEFAULT_SETTINGS },
    counters,
    nextCounterId: counters.length + 1,
    participants: [],
    participantById: new Map(),
    participantByBibNorm: new Map(),
    nextParticipantId: 1,
    claimLogs: [],
    nextLogId: 1,
    staticSeedCount: 0,
  };
}

function serializeStoreForDisk(s) {
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    explicitlyCleared: Boolean(s.explicitlyCleared),
    settings: s.settings,
    counters: s.counters,
    nextCounterId: s.nextCounterId,
    participants: s.participants,
    nextParticipantId: s.nextParticipantId,
    claimLogs: s.claimLogs,
    nextLogId: s.nextLogId,
    staticSeedCount: s.staticSeedCount,
  };
}

function persistStore(s) {
  if (!s) return;
  const dir = path.dirname(STATE_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${STATE_FILE_PATH}.tmp`;
  const bakPath = `${STATE_FILE_PATH}.bak`;
  const json = JSON.stringify(serializeStoreForDisk(s));

  fs.writeFileSync(tmpPath, json, 'utf8');
  if (fs.existsSync(STATE_FILE_PATH)) {
    try {
      fs.copyFileSync(STATE_FILE_PATH, bakPath);
    } catch {
      // Best-effort backup before atomic replace
    }
  }
  try {
    fs.renameSync(tmpPath, STATE_FILE_PATH);
  } catch (err) {
    // Windows fallback when antivirus/indexer briefly holds the target file
    fs.copyFileSync(tmpPath, STATE_FILE_PATH);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore temp cleanup failure
    }
  }
}

function normalizeLoadedParticipant(raw, fallbackId) {
  const bibDisplay = formatBibDisplay(raw.bib_id ?? raw.bibId);
  const bibNorm = raw.bib_norm || normalizeBib(bibDisplay);
  const name = cleanText(raw.name) || (bibDisplay ? `Runner ${bibDisplay}` : '');
  const email = cleanText(raw.email);
  return {
    id: Number(raw.id) || fallbackId,
    bib_id: bibDisplay,
    bib_norm: bibNorm,
    alt_bibs_norm: Array.isArray(raw.alt_bibs_norm)
      ? raw.alt_bibs_norm
      : extractAltBibsNorm(raw, bibNorm),
    name,
    name_lower: raw.name_lower || name.toLowerCase(),
    mobile: cleanMobileRaw(raw.mobile),
    mobile_norm: raw.mobile_norm || normalizeMobile(raw.mobile),
    email,
    email_lower: raw.email_lower || email.toLowerCase(),
    gender: cleanText(raw.gender),
    category: cleanText(raw.category) || 'General',
    jersey_size: raw.jersey_size || normalizeSize(raw.jerseySize),
    meal_type: cleanText(raw.meal_type ?? raw.mealType) || 'Standard',
    extra: raw.extra && typeof raw.extra === 'object' ? { ...raw.extra } : {},
    jersey_claimed: raw.jersey_claimed ? 1 : 0,
    jersey_claimed_at: raw.jersey_claimed ? raw.jersey_claimed_at || null : null,
    jersey_counter_id:
      raw.jersey_claimed && raw.jersey_counter_id != null ? Number(raw.jersey_counter_id) : null,
    jersey_counter_name: raw.jersey_claimed ? raw.jersey_counter_name || null : null,
    jersey_operator: raw.jersey_claimed ? cleanText(raw.jersey_operator) : '',
    meal_claimed: raw.meal_claimed ? 1 : 0,
    meal_claimed_at: raw.meal_claimed ? raw.meal_claimed_at || null : null,
    meal_counter_id:
      raw.meal_claimed && raw.meal_counter_id != null ? Number(raw.meal_counter_id) : null,
    meal_counter_name: raw.meal_claimed ? raw.meal_counter_name || null : null,
    meal_operator: raw.meal_claimed ? cleanText(raw.meal_operator) : '',
    created_at: raw.created_at || new Date().toISOString(),
  };
}

function tryReadJsonState(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.participants)) return null;
    // Guard against accidentally initialized empty state when not explicitly cleared
    if (parsed.participants.length === 0 && !parsed.explicitlyCleared) return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadStoreFromDisk() {
  const parsed =
    tryReadJsonState(STATE_FILE_PATH) || tryReadJsonState(`${STATE_FILE_PATH}.bak`);
  if (!parsed) return null;

  const base = createEmptyStore();
  base.explicitlyCleared = Boolean(parsed.explicitlyCleared);
  base.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };

  if (Array.isArray(parsed.counters) && parsed.counters.length > 0) {
    base.counters = parsed.counters.map((c, idx) => ({
      id: Number(c.id) || idx + 1,
      name: cleanText(c.name) || `Counter ${idx + 1}`,
      label: cleanText(c.label),
      mode_override: ['global', 'jersey', 'meal'].includes(c.mode_override)
        ? c.mode_override
        : 'global',
      is_active: c.is_active === 0 ? 0 : 1,
      created_at: c.created_at || new Date().toISOString(),
    }));
  }
  const maxCounterId = base.counters.reduce((m, c) => Math.max(m, c.id), 0);
  base.nextCounterId = Math.max(Number(parsed.nextCounterId) || 1, maxCounterId + 1);

  base.participants = parsed.participants.map((p, idx) =>
    normalizeLoadedParticipant(p, idx + 1)
  );
  const maxParticipantId = base.participants.reduce((m, p) => Math.max(m, p.id), 0);
  base.nextParticipantId = Math.max(
    Number(parsed.nextParticipantId) || 1,
    maxParticipantId + 1
  );

  base.claimLogs = Array.isArray(parsed.claimLogs)
    ? parsed.claimLogs.map((l, idx) => ({
        id: Number(l.id) || idx + 1,
        participant_id: l.participant_id != null ? Number(l.participant_id) : null,
        bib_id: cleanText(l.bib_id),
        participant_name: cleanText(l.participant_name),
        mobile: cleanMobileRaw(l.mobile),
        distribution_type: l.distribution_type === 'meal' ? 'meal' : 'jersey',
        action: cleanText(l.action).toLowerCase() || 'claimed',
        counter_id: l.counter_id != null ? Number(l.counter_id) : null,
        counter_name: cleanText(l.counter_name),
        operator_name: cleanText(l.operator_name),
        details: cleanText(l.details),
        created_at: l.created_at || new Date().toISOString(),
      }))
    : [];
  const maxLogId = base.claimLogs.reduce((m, l) => Math.max(m, l.id), 0);
  base.nextLogId = Math.max(Number(parsed.nextLogId) || 1, maxLogId + 1);
  base.staticSeedCount = Number(parsed.staticSeedCount) || 0;

  rebuildParticipantIndexes(base);
  return base;
}

function extractAltBibsNorm(rec, primaryBibNorm) {
  const candidates = [];
  if (rec.masterBibId) candidates.push(rec.masterBibId);
  if (Array.isArray(rec.altBibs)) candidates.push(...rec.altBibs);
  if (rec.extra && typeof rec.extra === 'object') {
    for (const [k, v] of Object.entries(rec.extra)) {
      const keyNorm = String(k).trim().toLowerCase();
      if (
        keyNorm === 'master bib id' ||
        keyNorm === 'master bib no' ||
        keyNorm === 'alt bib id' ||
        keyNorm === 'alternate bib id' ||
        keyNorm === 'old bib id'
      ) {
        candidates.push(v);
      }
    }
  }
  const seen = new Set();
  const out = [];
  for (const val of candidates) {
    const norm = normalizeBib(val);
    if (norm && norm !== primaryBibNorm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

function rebuildParticipantIndexes(s) {
  s.participantById = new Map();
  s.participantByBibNorm = new Map();
  for (const p of s.participants) {
    s.participantById.set(p.id, p);
    s.participantByBibNorm.set(p.bib_norm, p);
  }
}

function loadStaticParticipantsIntoStore(s) {
  if (!fs.existsSync(STATIC_PARTICIPANTS_PATH)) {
    return 0;
  }
  const raw = fs.readFileSync(STATIC_PARTICIPANTS_PATH, 'utf8');
  const records = JSON.parse(raw);
  if (!Array.isArray(records) || records.length === 0) {
    return 0;
  }
  const summary = importParticipantsIntoStore(s, records, { mode: 'replace', skipPersist: true });
  s.staticSeedCount = summary.inserted;
  return summary.inserted;
}

function loadStaticLogsIntoStore(s) {
  if (!fs.existsSync(STATIC_LOGS_PATH)) {
    return 0;
  }
  const raw = fs.readFileSync(STATIC_LOGS_PATH, 'utf8');
  const logs = JSON.parse(raw);
  if (!Array.isArray(logs) || logs.length === 0) {
    return 0;
  }
  return importAuditLogsIntoStore(s, logs, { mode: 'replace' });
}

function getDb() {
  if (store) return store;
  const fromDisk = loadStoreFromDisk();
  if (fromDisk) {
    store = fromDisk;
    return store;
  }
  store = createEmptyStore();
  loadStaticParticipantsIntoStore(store);
  loadStaticLogsIntoStore(store);
  persistStore(store);
  return store;
}

function getSettings() {
  const s = getDb();
  return { ...s.settings };
}

function updateSettings(patch = {}) {
  const s = getDb();
  const next = { ...s.settings };

  if (patch.activeMode !== undefined) {
    next.activeMode = patch.activeMode === 'meal' ? 'meal' : 'jersey';
  }
  if (patch.eventName !== undefined) {
    next.eventName = String(patch.eventName) || 'SRM RUN 6.0';
  }
  if (patch.eventSubtitle !== undefined) {
    next.eventSubtitle = String(patch.eventSubtitle) || 'Official Marathon Kit & Refreshment Hub';
  }
  if (patch.adminPin !== undefined) {
    next.adminPin = String(patch.adminPin) || '123456';
  }
  if (patch.pinEnabled !== undefined) {
    next.pinEnabled = typeof patch.pinEnabled === 'boolean' ? patch.pinEnabled : patch.pinEnabled === 'true';
  }
  if (patch.soundEnabled !== undefined) {
    next.soundEnabled =
      typeof patch.soundEnabled === 'boolean' ? patch.soundEnabled : patch.soundEnabled !== 'false';
  }

  s.settings = next;
  persistStore(s);
  return getSettings();
}

function cloneCounter(c) {
  return c ? { ...c } : null;
}

function getCounters() {
  const s = getDb();
  return [...s.counters].sort((a, b) => a.id - b.id).map(cloneCounter);
}

function getCounterById(id) {
  const s = getDb();
  const numId = Number(id);
  return cloneCounter(s.counters.find((c) => c.id === numId));
}

function createCounter({ name, label = '', modeOverride = 'global' }) {
  const s = getDb();
  const cleanName = cleanText(name);
  if (!cleanName) {
    throw new Error('Counter name is required');
  }
  const safeMode = ['global', 'jersey', 'meal'].includes(modeOverride) ? modeOverride : 'global';
  const counter = {
    id: s.nextCounterId++,
    name: cleanName,
    label: cleanText(label),
    mode_override: safeMode,
    is_active: 1,
    created_at: new Date().toISOString(),
  };
  s.counters.push(counter);
  persistStore(s);
  return cloneCounter(counter);
}

function updateCounter(id, patch = {}) {
  const s = getDb();
  const numId = Number(id);
  const existing = s.counters.find((c) => c.id === numId);
  if (!existing) return null;

  if (patch.name !== undefined) {
    existing.name = cleanText(patch.name) || existing.name;
  }
  if (patch.label !== undefined) {
    existing.label = cleanText(patch.label);
  }
  if (patch.modeOverride !== undefined && ['global', 'jersey', 'meal'].includes(patch.modeOverride)) {
    existing.mode_override = patch.modeOverride;
  }
  if (patch.isActive !== undefined) {
    existing.is_active = patch.isActive ? 1 : 0;
  }

  persistStore(s);
  return cloneCounter(existing);
}

function deleteCounter(id) {
  const s = getDb();
  if (s.counters.length <= 1) {
    throw new Error('At least one distribution counter must remain configured.');
  }
  const numId = Number(id);
  const idx = s.counters.findIndex((c) => c.id === numId);
  if (idx === -1) return false;
  s.counters.splice(idx, 1);
  persistStore(s);
  return true;
}

function serializeParticipant(row) {
  if (!row) return null;
  return {
    id: row.id,
    bibId: row.bib_id,
    bibNorm: row.bib_norm,
    name: row.name,
    mobile: row.mobile,
    mobileNorm: row.mobile_norm,
    email: row.email,
    gender: row.gender,
    category: row.category,
    jerseySize: row.jersey_size,
    mealType: row.meal_type,
    extra: row.extra ? { ...row.extra } : {},
    jerseyClaimed: Boolean(row.jersey_claimed),
    jerseyClaimedAt: row.jersey_claimed_at,
    jerseyCounterId: row.jersey_counter_id,
    jerseyCounterName: row.jersey_counter_name,
    jerseyOperator: row.jersey_operator,
    mealClaimed: Boolean(row.meal_claimed),
    mealClaimedAt: row.meal_claimed_at,
    mealCounterId: row.meal_counter_id,
    mealCounterName: row.meal_counter_name,
    mealOperator: row.meal_operator,
    createdAt: row.created_at,
  };
}

function matchesAnyBibExact(row, bibNorm) {
  if (row.bib_norm === bibNorm) return true;
  return Array.isArray(row.alt_bibs_norm) && row.alt_bibs_norm.includes(bibNorm);
}

function matchesNumericStrippedBib(row, stripped) {
  if (/^\d+$/.test(row.bib_norm)) {
    if ((row.bib_norm.replace(/^0+/, '') || '0') === stripped) return true;
  }
  if (Array.isArray(row.alt_bibs_norm)) {
    return row.alt_bibs_norm.some(
      (b) => /^\d+$/.test(b) && (b.replace(/^0+/, '') || '0') === stripped
    );
  }
  return false;
}

function matchesAnyBibSubstring(row, bibNorm) {
  if (row.bib_norm.includes(bibNorm)) return true;
  return Array.isArray(row.alt_bibs_norm) && row.alt_bibs_norm.some((b) => b.includes(bibNorm));
}

function lookupParticipants(rawQuery) {
  const s = getDb();
  const raw = cleanText(rawQuery);
  if (!raw) {
    return { query: '', exactMatches: [], suggestions: [] };
  }

  const bibNorm = normalizeBib(raw);
  const hasLetters = /[a-zA-Z]/.test(raw);
  const mobileNorm = hasLetters ? '' : normalizeMobile(raw);
  const digitsOnly = hasLetters ? '' : raw.replace(/\D/g, '');
  const lowerRaw = raw.toLowerCase();

  const exactMap = new Map();

  if (bibNorm) {
    for (const r of s.participants) {
      if (matchesAnyBibExact(r, bibNorm)) {
        exactMap.set(r.id, r);
      }
    }

    // If purely numeric bib without exact match, allow zero-stripped match (e.g. 42 matches 0042)
    if (exactMap.size === 0 && /^\d+$/.test(bibNorm)) {
      const stripped = bibNorm.replace(/^0+/, '') || '0';
      for (const r of s.participants) {
        if (matchesNumericStrippedBib(r, stripped)) {
          exactMap.set(r.id, r);
        }
      }
    }
  }

  // Exact 10-digit mobile (or >= 7 digits exact mobile_norm)
  if (mobileNorm && mobileNorm.length >= 7) {
    const mobileMatches = s.participants
      .filter((r) => r.mobile_norm === mobileNorm)
      .sort((a, b) => a.bib_norm.localeCompare(b.bib_norm));
    for (const r of mobileMatches) {
      exactMap.set(r.id, r);
    }
  }

  const exactMatches = Array.from(exactMap.values()).map(serializeParticipant);

  // Suggestions for partial queries (prefix/substring bib, partial mobile, or name)
  const suggestions = [];
  for (const r of s.participants) {
    if (exactMap.has(r.id)) continue;
    let matched = false;
    if (digitsOnly.length >= 3) {
      matched =
        (Boolean(r.mobile_norm) && r.mobile_norm.includes(digitsOnly)) ||
        (Boolean(bibNorm) && matchesAnyBibSubstring(r, bibNorm));
    } else {
      matched =
        (Boolean(bibNorm) && matchesAnyBibSubstring(r, bibNorm)) ||
        r.name_lower.includes(lowerRaw);
    }
    if (matched) {
      suggestions.push(serializeParticipant(r));
      if (suggestions.length >= 15) break;
    }
  }

  return {
    query: raw,
    exactMatches,
    suggestions,
  };
}

function appendClaimLog(s, entry) {
  const logRow = {
    id: s.nextLogId++,
    participant_id: entry.participant_id,
    bib_id: entry.bib_id,
    participant_name: entry.participant_name,
    mobile: entry.mobile,
    distribution_type: entry.distribution_type,
    action: entry.action,
    counter_id: entry.counter_id,
    counter_name: entry.counter_name,
    operator_name: entry.operator_name,
    details: entry.details,
    created_at: entry.created_at,
  };
  s.claimLogs.push(logRow);
  return { ...logRow };
}

function claimDistribution({ participantId, distributionType, counterId, operatorName = '' }) {
  const s = getDb();
  if (distributionType !== 'jersey' && distributionType !== 'meal') {
    throw new Error('Invalid distributionType. Must be "jersey" or "meal".');
  }

  const row = s.participantById.get(Number(participantId));
  if (!row) {
    return { notFound: true };
  }

  const cleanOperator = cleanText(operatorName);
  const now = new Date().toISOString();
  const counter = counterId ? s.counters.find((c) => c.id === Number(counterId)) : null;
  const counterName = counter ? counter.name : 'Admin Console';
  const resolvedCounterId = counter ? counter.id : null;

  const isJersey = distributionType === 'jersey';
  const alreadyClaimed = isJersey ? Boolean(row.jersey_claimed) : Boolean(row.meal_claimed);

  if (alreadyClaimed) {
    const origAt = isJersey ? row.jersey_claimed_at : row.meal_claimed_at;
    const origCounter = (isJersey ? row.jersey_counter_name : row.meal_counter_name) || 'Unknown Counter';
    const origOperator = (isJersey ? row.jersey_operator : row.meal_operator) || '';
    const details = `Duplicate scan blocked. Already claimed at ${origCounter}${origOperator ? ` (${origOperator})` : ''} on ${origAt || 'earlier'}`;

    const logRow = appendClaimLog(s, {
      participant_id: row.id,
      bib_id: row.bib_id,
      participant_name: row.name,
      mobile: row.mobile,
      distribution_type: distributionType,
      action: 'duplicate_warning',
      counter_id: resolvedCounterId,
      counter_name: counterName,
      operator_name: cleanOperator,
      details,
      created_at: now,
    });

    persistStore(s);

    return {
      alreadyClaimed: true,
      distributionType,
      participant: serializeParticipant(row),
      previousClaim: {
        claimedAt: origAt,
        counterId: isJersey ? row.jersey_counter_id : row.meal_counter_id,
        counterName: origCounter,
        operatorName: origOperator,
      },
      log: logRow,
    };
  }

  if (isJersey) {
    row.jersey_claimed = 1;
    row.jersey_claimed_at = now;
    row.jersey_counter_id = resolvedCounterId;
    row.jersey_counter_name = counterName;
    row.jersey_operator = cleanOperator;
  } else {
    row.meal_claimed = 1;
    row.meal_claimed_at = now;
    row.meal_counter_id = resolvedCounterId;
    row.meal_counter_name = counterName;
    row.meal_operator = cleanOperator;
  }

  const itemDetail = isJersey
    ? `Jersey Size: ${row.jersey_size || 'Unspecified'}`
    : `Meal Type: ${row.meal_type || 'Standard'}`;

  const logRow = appendClaimLog(s, {
    participant_id: row.id,
    bib_id: row.bib_id,
    participant_name: row.name,
    mobile: row.mobile,
    distribution_type: distributionType,
    action: 'claimed',
    counter_id: resolvedCounterId,
    counter_name: counterName,
    operator_name: cleanOperator,
    details: itemDetail,
    created_at: now,
  });

  persistStore(s);

  return {
    alreadyClaimed: false,
    distributionType,
    participant: serializeParticipant(row),
    log: logRow,
  };
}

function revokeDistribution({ participantId, distributionType, counterId, operatorName = '', reason = '' }) {
  const s = getDb();
  if (distributionType !== 'jersey' && distributionType !== 'meal') {
    throw new Error('Invalid distributionType');
  }

  const row = s.participantById.get(Number(participantId));
  if (!row) {
    return { notFound: true };
  }

  const now = new Date().toISOString();
  const cleanOperator = cleanText(operatorName);
  const counter = counterId ? s.counters.find((c) => c.id === Number(counterId)) : null;
  const counterName = counter ? counter.name : 'Admin Console';
  const resolvedCounterId = counter ? counter.id : null;

  if (distributionType === 'jersey') {
    row.jersey_claimed = 0;
    row.jersey_claimed_at = null;
    row.jersey_counter_id = null;
    row.jersey_counter_name = null;
    row.jersey_operator = '';
  } else {
    row.meal_claimed = 0;
    row.meal_claimed_at = null;
    row.meal_counter_id = null;
    row.meal_counter_name = null;
    row.meal_operator = '';
  }

  const detailText = cleanText(reason) || `Claim revoked by ${cleanOperator || 'Admin'}`;
  const logRow = appendClaimLog(s, {
    participant_id: row.id,
    bib_id: row.bib_id,
    participant_name: row.name,
    mobile: row.mobile,
    distribution_type: distributionType,
    action: 'revoked',
    counter_id: resolvedCounterId,
    counter_name: counterName,
    operator_name: cleanOperator,
    details: detailText,
    created_at: now,
  });

  persistStore(s);

  return {
    participant: serializeParticipant(row),
    log: logRow,
  };
}

function getStats() {
  const s = getDb();

  const total = s.participants.length;
  let jerseyClaimed = 0;
  let mealClaimed = 0;

  const sizeMap = new Map();
  const categoryMap = new Map();
  const mealTypeMap = new Map();
  const jCounterMap = new Map();
  const mCounterMap = new Map();

  for (const p of s.participants) {
    const jDone = Boolean(p.jersey_claimed);
    const mDone = Boolean(p.meal_claimed);
    if (jDone) jerseyClaimed += 1;
    if (mDone) mealClaimed += 1;

    const sizeKey = p.jersey_size || 'Unspecified';
    let sEntry = sizeMap.get(sizeKey);
    if (!sEntry) {
      sEntry = { size: sizeKey, total: 0, claimed: 0 };
      sizeMap.set(sizeKey, sEntry);
    }
    sEntry.total += 1;
    if (jDone) sEntry.claimed += 1;

    const catKey = p.category || 'General';
    let cEntry = categoryMap.get(catKey);
    if (!cEntry) {
      cEntry = { category: catKey, total: 0, jerseyClaimed: 0, mealClaimed: 0 };
      categoryMap.set(catKey, cEntry);
    }
    cEntry.total += 1;
    if (jDone) cEntry.jerseyClaimed += 1;
    if (mDone) cEntry.mealClaimed += 1;

    const mealKey = p.meal_type || 'Standard';
    let mtEntry = mealTypeMap.get(mealKey);
    if (!mtEntry) {
      mtEntry = { mealType: mealKey, total: 0, claimed: 0 };
      mealTypeMap.set(mealKey, mtEntry);
    }
    mtEntry.total += 1;
    if (mDone) mtEntry.claimed += 1;

    if (jDone && p.jersey_counter_id != null) {
      let jc = jCounterMap.get(p.jersey_counter_id);
      if (!jc) {
        jc = { cnt: 0, lastAt: null };
        jCounterMap.set(p.jersey_counter_id, jc);
      }
      jc.cnt += 1;
      if (p.jersey_claimed_at && (!jc.lastAt || p.jersey_claimed_at > jc.lastAt)) {
        jc.lastAt = p.jersey_claimed_at;
      }
    }

    if (mDone && p.meal_counter_id != null) {
      let mc = mCounterMap.get(p.meal_counter_id);
      if (!mc) {
        mc = { cnt: 0, lastAt: null };
        mCounterMap.set(p.meal_counter_id, mc);
      }
      mc.cnt += 1;
      if (p.meal_claimed_at && (!mc.lastAt || p.meal_claimed_at > mc.lastAt)) {
        mc.lastAt = p.meal_claimed_at;
      }
    }
  }

  let warningCount = 0;
  const wCounterMap = new Map();
  const claimedLogs = [];
  for (const log of s.claimLogs) {
    if (log.action === 'duplicate_warning') {
      warningCount += 1;
      if (log.counter_id != null) {
        wCounterMap.set(log.counter_id, (wCounterMap.get(log.counter_id) || 0) + 1);
      }
    } else if (log.action === 'claimed') {
      claimedLogs.push(log);
    }
  }

  const bySize = Array.from(sizeMap.values())
    .map((r) => ({
      size: r.size,
      total: r.total,
      claimed: r.claimed,
      pending: r.total - r.claimed,
    }))
    .sort((a, b) => compareSizes(a.size, b.size));

  const byCategory = Array.from(categoryMap.values())
    .map((r) => ({
      category: r.category,
      total: r.total,
      jerseyClaimed: r.jerseyClaimed,
      jerseyPending: r.total - r.jerseyClaimed,
      mealClaimed: r.mealClaimed,
      mealPending: r.total - r.mealClaimed,
    }))
    .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category));

  const byMealType = Array.from(mealTypeMap.values())
    .map((r) => ({
      mealType: r.mealType,
      total: r.total,
      claimed: r.claimed,
      pending: r.total - r.claimed,
    }))
    .sort((a, b) => b.total - a.total);

  const byCounter = [...s.counters]
    .sort((a, b) => a.id - b.id)
    .map((c) => {
      const j = jCounterMap.get(c.id);
      const m = mCounterMap.get(c.id);
      const jCount = j ? j.cnt : 0;
      const mCount = m ? m.cnt : 0;
      const lastDates = [j?.lastAt, m?.lastAt].filter(Boolean).sort();
      return {
        id: c.id,
        name: c.name,
        label: c.label,
        modeOverride: c.mode_override,
        isActive: Boolean(c.is_active),
        jerseyCount: jCount,
        mealCount: mCount,
        totalCount: jCount + mCount,
        warningsCount: wCounterMap.get(c.id) || 0,
        lastActivity: lastDates.length ? lastDates[lastDates.length - 1] : null,
      };
    });

  // Recent 12 activity buckets (15-min intervals) for throughput visualization
  claimedLogs.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const recentClaimLogs = claimedLogs.slice(0, 500);

  const bucketMap = new Map();
  for (const log of recentClaimLogs) {
    const d = new Date(log.created_at);
    if (Number.isNaN(d.getTime())) continue;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(Math.floor(d.getMinutes() / 15) * 15).padStart(2, '0');
    const label = `${hh}:${mm}`;
    if (!bucketMap.has(label)) {
      bucketMap.set(label, { time: label, jersey: 0, meal: 0 });
    }
    const bucket = bucketMap.get(label);
    if (log.distribution_type === 'jersey') bucket.jersey += 1;
    else bucket.meal += 1;
  }
  const timeline = Array.from(bucketMap.values())
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(-12);

  return {
    totals: {
      totalParticipants: total,
      jerseyClaimed,
      jerseyPending: total - jerseyClaimed,
      jerseyRate: total > 0 ? Math.round((jerseyClaimed / total) * 1000) / 10 : 0,
      mealClaimed,
      mealPending: total - mealClaimed,
      mealRate: total > 0 ? Math.round((mealClaimed / total) * 1000) / 10 : 0,
      duplicateWarnings: warningCount,
    },
    bySize,
    byCategory,
    byMealType,
    byCounter,
    timeline,
  };
}

function getParticipants({
  search = '',
  mode = 'jersey',
  status = 'all',
  size = 'all',
  category = 'all',
  page = 1,
  limit = 50,
} = {}) {
  const s = getDb();
  const q = cleanText(search);
  const hasLetters = /[a-zA-Z]/.test(q);
  const bibNorm = q ? normalizeBib(q) : '';
  const digits = q && !hasLetters ? q.replace(/\D/g, '') : '';
  const qLower = q ? q.toLowerCase() : '';
  const isMeal = mode === 'meal';

  const filtered = s.participants.filter((p) => {
    if (q) {
      if (digits.length >= 3) {
        const hit =
          matchesAnyBibSubstring(p, bibNorm) ||
          (Boolean(p.mobile_norm) && p.mobile_norm.includes(digits)) ||
          p.name_lower.includes(qLower);
        if (!hit) return false;
      } else {
        const hit =
          matchesAnyBibSubstring(p, bibNorm) ||
          p.name_lower.includes(qLower) ||
          p.email_lower.includes(qLower);
        if (!hit) return false;
      }
    }

    const claimed = isMeal ? Boolean(p.meal_claimed) : Boolean(p.jersey_claimed);
    if (status === 'claimed' && !claimed) return false;
    if (status === 'pending' && claimed) return false;

    if (size && size !== 'all' && p.jersey_size !== size) return false;
    if (category && category !== 'all' && p.category !== category) return false;

    return true;
  });

  const total = filtered.length;
  const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 500));
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const pageRows = filtered.slice(offset, offset + safeLimit);

  return {
    total,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    items: pageRows.map(serializeParticipant),
  };
}

function getAllParticipantsForExport(scope = 'all') {
  const s = getDb();
  const filtered = s.participants.filter((p) => {
    if (scope === 'jersey_claimed') return Boolean(p.jersey_claimed);
    if (scope === 'jersey_pending') return !p.jersey_claimed;
    if (scope === 'meal_claimed') return Boolean(p.meal_claimed);
    if (scope === 'meal_pending') return !p.meal_claimed;
    return true;
  });
  return filtered.map(serializeParticipant);
}

function getLogs({ limit = 50, action = 'all', distributionType = 'all', counterId = null } = {}) {
  const s = getDb();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 1000));
  const numCounterId = counterId ? Number(counterId) : null;
  const out = [];

  for (let i = s.claimLogs.length - 1; i >= 0; i -= 1) {
    const log = s.claimLogs[i];
    if (action && action !== 'all' && log.action !== action) continue;
    if (distributionType && distributionType !== 'all' && log.distribution_type !== distributionType) continue;
    if (numCounterId && log.counter_id !== numCounterId) continue;
    out.push({ ...log });
    if (out.length >= safeLimit) break;
  }

  return out;
}

function resolveCounter(s, counterId, counterName) {
  if (counterId != null && counterId !== '') {
    const byId = s.counters.find((c) => c.id === Number(counterId));
    if (byId) return { id: byId.id, name: byId.name };
  }
  const cleanName = cleanText(counterName);
  if (cleanName) {
    const lower = cleanName.toLowerCase();
    const byName = s.counters.find((c) => c.name.toLowerCase() === lower);
    if (byName) return { id: byName.id, name: byName.name };
    return { id: counterId != null && counterId !== '' ? Number(counterId) : null, name: cleanName };
  }
  return { id: null, name: '' };
}

function applyClaimFieldsFromRecord(s, targetRow, rec, kind, now) {
  const claimed = isTruthyClaimStatus(rec[`${kind}Claimed`] ?? rec[`${kind}_claimed`]);
  if (!claimed || targetRow[`${kind}_claimed`]) return;

  const rawAt = rec[`${kind}ClaimedAt`] ?? rec[`${kind}_claimed_at`];
  const parsedAt = parseFlexibleTimestampToIso(rawAt) || now;
  const resolved = resolveCounter(
    s,
    rec[`${kind}CounterId`] ?? rec[`${kind}_counter_id`],
    rec[`${kind}CounterName`] ?? rec[`${kind}_counter_name`]
  );
  const operator = cleanText(rec[`${kind}Operator`] ?? rec[`${kind}_operator`]);

  targetRow[`${kind}_claimed`] = 1;
  targetRow[`${kind}_claimed_at`] = parsedAt;
  targetRow[`${kind}_counter_id`] = resolved.id;
  targetRow[`${kind}_counter_name`] = resolved.name || s.counters[0]?.name || 'Counter 1';
  targetRow[`${kind}_operator`] = operator;
}

function importAuditLogsIntoStore(s, auditLogs, { mode = 'replace' } = {}) {
  if (!Array.isArray(auditLogs) || auditLogs.length === 0) return 0;

  if (mode === 'replace') {
    s.claimLogs = [];
    s.nextLogId = 1;
  }

  // Only deduplicate against logs already in store prior to this import batch
  const preExistingSigs = new Set(
    s.claimLogs.map(
      (l) => `${l.created_at}|${l.action}|${l.distribution_type}|${normalizeBib(l.bib_id)}`
    )
  );

  const sortedLogs = [...auditLogs].sort((a, b) =>
    String(a.created_at || a.createdAt || '').localeCompare(String(b.created_at || b.createdAt || ''))
  );

  let added = 0;
  for (const entry of sortedLogs) {
    const bibDisplay = formatBibDisplay(entry.bib_id ?? entry.bibId);
    const bibNorm = normalizeBib(bibDisplay);
    const action = cleanText(entry.action).toLowerCase() || 'claimed';
    const distType =
      cleanText(entry.distribution_type ?? entry.distributionType).toLowerCase() === 'meal'
        ? 'meal'
        : 'jersey';
    const createdAt =
      parseFlexibleTimestampToIso(entry.created_at ?? entry.createdAt) || new Date().toISOString();
    const sig = `${createdAt}|${action}|${distType}|${bibNorm}`;
    if (preExistingSigs.has(sig)) continue;

    const participant = bibNorm ? s.participantByBibNorm.get(bibNorm) : null;
    const resolved = resolveCounter(
      s,
      entry.counter_id ?? entry.counterId,
      entry.counter_name ?? entry.counterName
    );

    appendClaimLog(s, {
      participant_id: participant ? participant.id : entry.participant_id ?? null,
      bib_id: participant ? participant.bib_id : bibDisplay,
      participant_name:
        cleanText(entry.participant_name ?? entry.participantName) || participant?.name || '',
      mobile: cleanMobileRaw(entry.mobile) || participant?.mobile || '',
      distribution_type: distType,
      action,
      counter_id: resolved.id,
      counter_name: resolved.name || 'Counter 1',
      operator_name: cleanText(entry.operator_name ?? entry.operatorName),
      details: cleanText(entry.details),
      created_at: createdAt,
    });
    added += 1;
  }
  return added;
}

function importParticipantsIntoStore(
  s,
  records,
  { mode = 'replace', auditLogs = [], skipPersist = false } = {}
) {
  const now = new Date().toISOString();
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  const errors = [];

  const prevParticipants = s.participants;
  const prevLogs = s.claimLogs;
  const prevNextParticipantId = s.nextParticipantId;
  const prevNextLogId = s.nextLogId;
  const prevExplicitlyCleared = s.explicitlyCleared;

  try {
    if (mode === 'replace') {
      s.participants = [];
      s.claimLogs = [];
      s.nextParticipantId = 1;
      s.nextLogId = 1;
      rebuildParticipantIndexes(s);
    }

    const seenInFile = new Set();

    records.forEach((rec, index) => {
      const bibDisplay = formatBibDisplay(rec.bibId);
      const bibNorm = normalizeBib(rec.bibId);
      const name = cleanText(rec.name) || (bibDisplay ? `Runner ${bibDisplay}` : '');

      if (!bibNorm) {
        skipped += 1;
        if (errors.length < 20) {
          errors.push(`Row ${index + 2}: Missing Bib ID`);
        }
        return;
      }

      if (seenInFile.has(bibNorm)) {
        skipped += 1;
        if (errors.length < 20) {
          errors.push(`Row ${index + 2}: Duplicate Bib ID "${bibDisplay}" inside uploaded file`);
        }
        return;
      }
      seenInFile.add(bibNorm);

      const mobileRaw = cleanMobileRaw(rec.mobile);
      const mobileNorm = normalizeMobile(rec.mobile);
      const email = cleanText(rec.email);
      const gender = cleanText(rec.gender);
      const category = cleanText(rec.category) || 'General';
      const jerseySize = normalizeSize(rec.jerseySize);
      const mealType = cleanText(rec.mealType) || 'Standard';
      const extra = rec.extra && typeof rec.extra === 'object' ? { ...rec.extra } : {};
      const altBibsNorm = extractAltBibsNorm(rec, bibNorm);

      const existing = mode === 'merge' ? s.participantByBibNorm.get(bibNorm) : null;
      if (existing) {
        existing.bib_id = bibDisplay;
        existing.alt_bibs_norm = altBibsNorm;
        existing.name = name;
        existing.name_lower = name.toLowerCase();
        existing.mobile = mobileRaw;
        existing.mobile_norm = mobileNorm;
        existing.email = email;
        existing.email_lower = email.toLowerCase();
        existing.gender = gender;
        existing.category = category;
        existing.jersey_size = jerseySize;
        existing.meal_type = mealType;
        existing.extra = extra;
        applyClaimFieldsFromRecord(s, existing, rec, 'jersey', now);
        applyClaimFieldsFromRecord(s, existing, rec, 'meal', now);
        updated += 1;
      } else {
        const newRow = {
          id: s.nextParticipantId++,
          bib_id: bibDisplay,
          bib_norm: bibNorm,
          alt_bibs_norm: altBibsNorm,
          name,
          name_lower: name.toLowerCase(),
          mobile: mobileRaw,
          mobile_norm: mobileNorm,
          email,
          email_lower: email.toLowerCase(),
          gender,
          category,
          jersey_size: jerseySize,
          meal_type: mealType,
          extra,
          jersey_claimed: 0,
          jersey_claimed_at: null,
          jersey_counter_id: null,
          jersey_counter_name: null,
          jersey_operator: '',
          meal_claimed: 0,
          meal_claimed_at: null,
          meal_counter_id: null,
          meal_counter_name: null,
          meal_operator: '',
          created_at: now,
        };
        applyClaimFieldsFromRecord(s, newRow, rec, 'jersey', now);
        applyClaimFieldsFromRecord(s, newRow, rec, 'meal', now);
        s.participants.push(newRow);
        s.participantById.set(newRow.id, newRow);
        s.participantByBibNorm.set(newRow.bib_norm, newRow);
        inserted += 1;
      }
    });

    if (Array.isArray(auditLogs) && auditLogs.length > 0) {
      importAuditLogsIntoStore(s, auditLogs, { mode });
    }

    if (s.participants.length > 0) {
      s.explicitlyCleared = false;
    }

    if (!skipPersist) {
      persistStore(s);
    }
  } catch (err) {
    s.participants = prevParticipants;
    s.claimLogs = prevLogs;
    s.nextParticipantId = prevNextParticipantId;
    s.nextLogId = prevNextLogId;
    s.explicitlyCleared = prevExplicitlyCleared;
    rebuildParticipantIndexes(s);
    throw err;
  }

  return { inserted, updated, skipped, errors };
}

function importParticipants(records, { mode = 'replace', auditLogs = [] } = {}) {
  const s = getDb();
  return importParticipantsIntoStore(s, records, { mode, auditLogs });
}

function resetData(scope = 'both') {
  const s = getDb();

  if (scope === 'jersey') {
    for (const p of s.participants) {
      p.jersey_claimed = 0;
      p.jersey_claimed_at = null;
      p.jersey_counter_id = null;
      p.jersey_counter_name = null;
      p.jersey_operator = '';
    }
    s.claimLogs = s.claimLogs.filter((l) => l.distribution_type !== 'jersey');
  } else if (scope === 'meal') {
    for (const p of s.participants) {
      p.meal_claimed = 0;
      p.meal_claimed_at = null;
      p.meal_counter_id = null;
      p.meal_counter_name = null;
      p.meal_operator = '';
    }
    s.claimLogs = s.claimLogs.filter((l) => l.distribution_type !== 'meal');
  } else if (scope === 'both') {
    for (const p of s.participants) {
      p.jersey_claimed = 0;
      p.jersey_claimed_at = null;
      p.jersey_counter_id = null;
      p.jersey_counter_name = null;
      p.jersey_operator = '';
      p.meal_claimed = 0;
      p.meal_claimed_at = null;
      p.meal_counter_id = null;
      p.meal_counter_name = null;
      p.meal_operator = '';
    }
    s.claimLogs = [];
  } else if (scope === 'all_data') {
    s.participants = [];
    s.claimLogs = [];
    s.nextParticipantId = 1;
    s.nextLogId = 1;
    s.explicitlyCleared = true;
    rebuildParticipantIndexes(s);
  } else {
    throw new Error('Invalid reset scope');
  }

  persistStore(s);
}

module.exports = {
  getDb,
  getStateFilePath: () => STATE_FILE_PATH,
  getSettings,
  updateSettings,
  getCounters,
  getCounterById,
  createCounter,
  updateCounter,
  deleteCounter,
  lookupParticipants,
  claimDistribution,
  revokeDistribution,
  getStats,
  getParticipants,
  getAllParticipantsForExport,
  getLogs,
  importParticipants,
  resetData,
};
