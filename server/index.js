const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { Server } = require('socket.io');

const db = require('./db');
const excel = require('./excel');
const { generateSampleParticipants } = require('./sampleData');

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  },
});

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Initialize persistent store (loads saved state or falls back to static seed)
const store = db.getDb();

// Track live socket presence per counter/view
const connectedClients = new Map();
// Hold temporary uploaded buffers in memory keyed by uploadToken for preview -> commit flow
const pendingUploads = new Map();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function cleanupExpiredUploads() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [token, entry] of pendingUploads.entries()) {
    if (entry.createdAt < cutoff) pendingUploads.delete(token);
  }
}

function getPresenceSnapshot() {
  const list = Array.from(connectedClients.values());
  const byCounter = {};
  for (const c of list) {
    if (c.counterId) {
      const key = String(c.counterId);
      if (!byCounter[key]) byCounter[key] = [];
      byCounter[key].push({
        socketId: c.socketId,
        operatorName: c.operatorName || 'Operator',
        view: c.view,
        connectedAt: c.connectedAt,
      });
    }
  }
  return {
    totalClients: list.length,
    clients: list,
    byCounter,
  };
}

function broadcastStats() {
  io.emit('stats:updated', db.getStats());
}

function broadcastPresence() {
  io.emit('presence:updated', getPresenceSnapshot());
}

function getNetworkUrls(port) {
  const nets = os.networkInterfaces();
  const urls = [`http://localhost:${port}`];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

// Socket.IO events
io.on('connection', (socket) => {
  connectedClients.set(socket.id, {
    socketId: socket.id,
    counterId: null,
    counterName: '',
    operatorName: '',
    view: 'dashboard',
    connectedAt: new Date().toISOString(),
  });
  broadcastPresence();

  socket.on('client:identify', (payload = {}) => {
    const counter = payload.counterId ? db.getCounterById(payload.counterId) : null;
    connectedClients.set(socket.id, {
      socketId: socket.id,
      counterId: counter ? counter.id : null,
      counterName: counter ? counter.name : '',
      operatorName: String(payload.operatorName || '').trim(),
      view: payload.view || 'dashboard',
      connectedAt: connectedClients.get(socket.id)?.connectedAt || new Date().toISOString(),
    });
    broadcastPresence();
  });

  socket.on('disconnect', () => {
    connectedClients.delete(socket.id);
    broadcastPresence();
  });
});

// API Routes
app.get('/api/health', (_req, res) => {
  const totals = db.getStats().totals;
  res.json({
    ok: true,
    storage: 'persistent-file',
    stateFile: path.basename(db.getStateFilePath()),
    participants: totals.totalParticipants,
    jerseyClaimed: totals.jerseyClaimed,
    mealClaimed: totals.mealClaimed,
    time: new Date().toISOString(),
  });
});

app.get('/api/bootstrap', (_req, res) => {
  res.json({
    settings: db.getSettings(),
    counters: db.getCounters(),
    stats: db.getStats(),
    logs: db.getLogs({ limit: 40 }),
    presence: getPresenceSnapshot(),
    networkUrls: getNetworkUrls(PORT),
  });
});

app.get('/api/stats', (_req, res) => {
  res.json(db.getStats());
});

app.get('/api/settings', (_req, res) => {
  res.json(db.getSettings());
});

app.post('/api/settings', (req, res) => {
  try {
    const updated = db.updateSettings(req.body || {});
    io.emit('settings:updated', updated);
    if (req.body && req.body.activeMode) {
      io.emit('mode:changed', { activeMode: updated.activeMode, settings: updated });
    }
    broadcastStats();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/settings/mode', (req, res) => {
  try {
    const mode = req.body?.mode === 'meal' ? 'meal' : 'jersey';
    const updated = db.updateSettings({ activeMode: mode });
    io.emit('settings:updated', updated);
    io.emit('mode:changed', { activeMode: updated.activeMode, settings: updated });
    broadcastStats();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/verify-pin', (req, res) => {
  const settings = db.getSettings();
  if (!settings.pinEnabled) {
    return res.json({ valid: true });
  }
  const supplied = String(req.body?.pin || '');
  res.json({ valid: supplied === settings.adminPin });
});

// Counters
app.get('/api/counters', (_req, res) => {
  res.json(db.getCounters());
});

app.post('/api/counters', (req, res) => {
  try {
    const counter = db.createCounter(req.body || {});
    const counters = db.getCounters();
    io.emit('counters:updated', counters);
    broadcastStats();
    res.status(201).json(counter);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/counters/:id', (req, res) => {
  try {
    const updated = db.updateCounter(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ error: 'Counter not found' });
    io.emit('counters:updated', db.getCounters());
    broadcastStats();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/counters/:id', (req, res) => {
  try {
    const deleted = db.deleteCounter(req.params.id);
    if (!deleted) return res.status(404).json({ error: 'Counter not found' });
    io.emit('counters:updated', db.getCounters());
    broadcastStats();
    res.json({ deleted: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Lookup & Distribution
app.get('/api/lookup', (req, res) => {
  try {
    const q = String(req.query.q || '');
    const result = db.lookupParticipants(q);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/claim', (req, res) => {
  try {
    const { participantId, distributionType, counterId, operatorName } = req.body || {};
    if (!participantId) {
      return res.status(400).json({ error: 'participantId is required' });
    }
    const mode = distributionType === 'meal' ? 'meal' : 'jersey';
    const result = db.claimDistribution({
      participantId,
      distributionType: mode,
      counterId,
      operatorName,
    });

    if (result.notFound) {
      return res.status(404).json({ error: 'Participant not found' });
    }

    if (result.alreadyClaimed) {
      io.emit('claim:duplicate_warning', {
        distributionType: mode,
        participant: result.participant,
        previousClaim: result.previousClaim,
        log: result.log,
      });
      broadcastStats();
      return res.status(409).json({
        status: 'already_claimed',
        alreadyClaimed: true,
        distributionType: mode,
        participant: result.participant,
        previousClaim: result.previousClaim,
        log: result.log,
      });
    }

    io.emit('claim:processed', {
      distributionType: mode,
      participant: result.participant,
      log: result.log,
    });
    broadcastStats();
    res.json({
      status: 'claimed',
      alreadyClaimed: false,
      distributionType: mode,
      participant: result.participant,
      log: result.log,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/revoke', (req, res) => {
  try {
    const { participantId, distributionType, counterId, operatorName, reason } = req.body || {};
    if (!participantId) {
      return res.status(400).json({ error: 'participantId is required' });
    }
    const mode = distributionType === 'meal' ? 'meal' : 'jersey';
    const result = db.revokeDistribution({
      participantId,
      distributionType: mode,
      counterId,
      operatorName,
      reason,
    });
    if (result.notFound) {
      return res.status(404).json({ error: 'Participant not found' });
    }
    io.emit('claim:revoked', {
      distributionType: mode,
      participant: result.participant,
      log: result.log,
    });
    broadcastStats();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Participants Directory & Logs
app.get('/api/participants', (req, res) => {
  try {
    const data = db.getParticipants({
      search: req.query.search || '',
      mode: req.query.mode || 'jersey',
      status: req.query.status || 'all',
      size: req.query.size || 'all',
      category: req.query.category || 'all',
      page: req.query.page || 1,
      limit: req.query.limit || 50,
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/logs', (req, res) => {
  try {
    const logs = db.getLogs({
      limit: req.query.limit || 80,
      action: req.query.action || 'all',
      distributionType: req.query.distributionType || 'all',
      counterId: req.query.counterId || null,
    });
    res.json(logs);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Excel Upload Preview & Commit
app.post('/api/upload/preview', upload.single('file'), (req, res) => {
  try {
    cleanupExpiredUploads();
    let buffer;
    let fileName;
    let token = req.body?.uploadToken;

    if (req.file) {
      buffer = req.file.buffer;
      fileName = req.file.originalname;
      token = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      pendingUploads.set(token, { buffer, fileName, createdAt: Date.now() });
    } else if (token && pendingUploads.has(token)) {
      const entry = pendingUploads.get(token);
      buffer = entry.buffer;
      fileName = entry.fileName;
    } else {
      return res.status(400).json({ error: 'Please upload an .xlsx, .xls, or .csv file.' });
    }

    const preview = excel.previewSpreadsheet(buffer, req.body?.sheetName);
    res.json({
      uploadToken: token,
      fileName,
      ...preview,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/upload/commit', (req, res) => {
  try {
    const { uploadToken, sheetName, mapping, importMode = 'replace' } = req.body || {};
    if (!uploadToken || !pendingUploads.has(uploadToken)) {
      return res.status(400).json({ error: 'Upload session expired or missing. Please re-select the file.' });
    }
    if (!mapping?.bibId) {
      return res.status(400).json({ error: 'Please map the Bib ID column before importing.' });
    }

    const entry = pendingUploads.get(uploadToken);
    const extracted = excel.extractMappedRecords(entry.buffer, { sheetName, mapping });
    const summary = db.importParticipants(extracted.records, {
      mode: importMode === 'merge' ? 'merge' : 'replace',
      auditLogs: extracted.auditLogs,
    });

    pendingUploads.delete(uploadToken);
    const stats = db.getStats();
    io.emit('data:imported', { summary, stats });
    io.emit('stats:updated', stats);

    res.json({
      fileName: entry.fileName,
      sheetName: extracted.sheetName,
      totalRows: extracted.totalRows,
      ...summary,
      stats,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/seed-sample', (req, res) => {
  try {
    const mode = req.body?.importMode === 'merge' ? 'merge' : 'replace';
    const sample = generateSampleParticipants();
    const summary = db.importParticipants(sample, { mode });
    const stats = db.getStats();
    io.emit('data:imported', { summary, stats });
    io.emit('stats:updated', stats);
    res.json({ ...summary, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/sample-template', async (_req, res) => {
  try {
    const buffer = await excel.buildSampleTemplateBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="SRM_RUN_6_Sample_Template.xlsx"');
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Report Export & Data Management
app.get('/api/admin/report', async (req, res) => {
  try {
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    const scope = String(req.query.scope || 'all');
    const participants = db.getAllParticipantsForExport(scope);
    const logs = db.getLogs({ limit: 5000 });
    const stats = db.getStats();
    const settings = db.getSettings();

    const dateTag = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const fileBase = `SRM_RUN_6_${scope}_Report_${dateTag}`;

    if (format === 'csv') {
      const csv = excel.buildCsvReport({ scope, participants, logs });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.csv"`);
      return res.send(csv);
    }

    const buffer = await excel.buildExcelReport({
      scope,
      stats,
      participants,
      logs,
      settings,
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.xlsx"`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/admin/reset', (req, res) => {
  try {
    const scope = req.body?.scope || 'both';
    db.resetData(scope);
    const stats = db.getStats();
    io.emit('data:reset', { scope, stats });
    io.emit('stats:updated', stats);
    res.json({ ok: true, scope, stats });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Serve built React frontend in production (when dist exists)
const DIST_DIR = path.join(__dirname, '..', 'dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  const urls = getNetworkUrls(PORT);
  const bootStats = db.getStats().totals;
  console.log(
    `\n🏃 SRM RUN 6.0 Distribution Server running! (persistent storage: ${db.getStateFilePath()}, ${bootStats.totalParticipants} participants, ${bootStats.jerseyClaimed} jerseys & ${bootStats.mealClaimed} meals claimed)`
  );
  for (const url of urls) {
    console.log(`   ➜ ${url}`);
  }
});
