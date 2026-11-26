const XLSX = require('xlsx');
const ExcelJS = require('exceljs');
const { cleanText, cleanMobileRaw, parseFlexibleTimestampToIso, isTruthyClaimStatus } = require('./utils');

const FIELD_PATTERNS = {
  bibId: [
    'bib id',
    'bib_id',
    'bib no',
    'bib number',
    'bib #',
    'bib',
    'chest no',
    'chest number',
    'runner id',
    'bibno',
    'bibid',
  ],
  name: [
    'full name',
    'participant name',
    'runner name',
    'athlete name',
    'student name',
    'name',
    'first name',
  ],
  lastName: ['last name', 'surname'],
  mobile: [
    'mobile number',
    'mobile no',
    'mobile',
    'phone number',
    'phone no',
    'phone',
    'contact number',
    'contact no',
    'contact',
    'whatsapp',
    'whatsapp number',
    'tel',
  ],
  jerseySize: [
    'jersey size',
    't-shirt size',
    't shirt size',
    'tshirt size',
    'shirt size',
    'apparel size',
    'kit size',
    'jersey',
    'size',
  ],
  category: ['race category', 'category', 'distance', 'event', 'run category', 'race', 'km', 'slab'],
  mealType: ['meal type', 'meal preference', 'meal', 'food preference', 'food', 'diet', 'refreshment'],
  email: ['email id', 'email address', 'e-mail', 'email', 'mail'],
  gender: ['gender', 'sex'],
};

function normalizeHeader(h) {
  return cleanText(h)
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9# ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreHeaderMatch(headerNorm, patterns) {
  for (let i = 0; i < patterns.length; i += 1) {
    const p = patterns[i];
    if (headerNorm === p) return 100 - i;
    if (headerNorm.includes(p)) return 60 - i;
  }
  return 0;
}

const REPORT_CLAIM_HEADER_KEYS = {
  jerseyStatus: 'jersey status',
  jerseyClaimedAt: 'jersey claimed at',
  jerseyCounter: 'jersey counter',
  jerseyOperator: 'jersey operator',
  mealStatus: 'meal status',
  mealClaimedAt: 'meal claimed at',
  mealCounter: 'meal counter',
  mealOperator: 'meal operator',
};

const REPORT_CLAIM_HEADER_SET = new Set(Object.values(REPORT_CLAIM_HEADER_KEYS));

function detectHeaderRowIndex(matrix) {
  let bestIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(matrix.length, 40);

  for (let r = 0; r < maxScan; r += 1) {
    const row = matrix[r] || [];
    const nonEmpty = row.map(cleanText).filter(Boolean);
    if (nonEmpty.length < 2) continue;

    let keywordHits = 0;
    for (const cell of nonEmpty) {
      const h = normalizeHeader(cell);
      for (const patterns of Object.values(FIELD_PATTERNS)) {
        if (scoreHeaderMatch(h, patterns) >= 50) {
          keywordHits += 1;
          break;
        }
      }
    }
    const totalScore = keywordHits * 10 + nonEmpty.length;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      bestIdx = r;
    }
  }
  return bestIdx;
}

function parseSheetMatrix(workbook, requestedSheet) {
  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('The uploaded workbook contains no sheets.');
  }

  const defaultSheet = sheetNames.includes('Distribution List') ? 'Distribution List' : sheetNames[0];
  const sheetName = requestedSheet && sheetNames.includes(requestedSheet) ? requestedSheet : defaultSheet;
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  // Trim completely empty rows
  const nonEmptyRows = matrix.filter((row) => Array.isArray(row) && row.some((c) => cleanText(c) !== ''));
  if (nonEmptyRows.length < 2) {
    throw new Error(`Sheet "${sheetName}" needs a header row and at least one participant row.`);
  }

  const headerIdx = detectHeaderRowIndex(nonEmptyRows);
  const rawHeaders = nonEmptyRows[headerIdx];

  // Deduplicate header names cleanly
  const seenHeaders = new Map();
  const headers = rawHeaders.map((cell, idx) => {
    const base = cleanText(cell) || `Column_${idx + 1}`;
    const count = seenHeaders.get(base) || 0;
    seenHeaders.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });

  const dataRows = [];
  for (let i = headerIdx + 1; i < nonEmptyRows.length; i += 1) {
    const rowArr = nonEmptyRows[i];
    const obj = {};
    let hasValue = false;
    headers.forEach((h, colIdx) => {
      const val = rowArr[colIdx] !== undefined ? cleanText(rowArr[colIdx]) : '';
      if (val !== '') hasValue = true;
      obj[h] = val;
    });
    if (hasValue) dataRows.push(obj);
  }

  return { sheetNames, sheetName, headers, rows: dataRows };
}

function autoDetectMapping(headers) {
  const mapping = {
    bibId: '',
    name: '',
    lastName: '',
    mobile: '',
    jerseySize: '',
    category: '',
    mealType: '',
    email: '',
    gender: '',
  };

  const usedHeaders = new Set();
  const fieldOrder = ['bibId', 'mobile', 'jerseySize', 'name', 'lastName', 'category', 'mealType', 'email', 'gender'];

  for (const field of fieldOrder) {
    let bestHeader = '';
    let bestScore = 0;
    for (const h of headers) {
      if (usedHeaders.has(h)) continue;
      const norm = normalizeHeader(h);
      const score = scoreHeaderMatch(norm, FIELD_PATTERNS[field]);
      if (score > bestScore) {
        bestScore = score;
        bestHeader = h;
      }
    }
    if (bestHeader && bestScore >= 40) {
      mapping[field] = bestHeader;
      usedHeaders.add(bestHeader);
    }
  }

  return mapping;
}

function previewSpreadsheet(buffer, requestedSheet) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const { sheetNames, sheetName, headers, rows } = parseSheetMatrix(workbook, requestedSheet);
  const detectedMapping = autoDetectMapping(headers);

  return {
    sheetNames,
    sheetName,
    headers,
    detectedMapping,
    totalRows: rows.length,
    sampleRows: rows.slice(0, 8),
  };
}

function extractClaimStateFromRow(row, headerByNorm, kind) {
  const statusCol = headerByNorm.get(REPORT_CLAIM_HEADER_KEYS[`${kind}Status`]);
  const atCol = headerByNorm.get(REPORT_CLAIM_HEADER_KEYS[`${kind}ClaimedAt`]);
  const counterCol = headerByNorm.get(REPORT_CLAIM_HEADER_KEYS[`${kind}Counter`]);
  const operatorCol = headerByNorm.get(REPORT_CLAIM_HEADER_KEYS[`${kind}Operator`]);

  const claimed = statusCol ? isTruthyClaimStatus(row[statusCol]) : false;
  if (!claimed) {
    return {
      [`${kind}Claimed`]: false,
      [`${kind}ClaimedAt`]: null,
      [`${kind}CounterName`]: null,
      [`${kind}Operator`]: '',
    };
  }

  return {
    [`${kind}Claimed`]: true,
    [`${kind}ClaimedAt`]: atCol ? parseFlexibleTimestampToIso(row[atCol]) : null,
    [`${kind}CounterName`]: counterCol ? cleanText(row[counterCol]) : '',
    [`${kind}Operator`]: operatorCol ? cleanText(row[operatorCol]) : '',
  };
}

function extractAuditLogsFromWorkbook(workbook) {
  const logSheet = workbook.Sheets['Audit & Warnings Log'];
  if (!logSheet) return [];
  const rawLogs = XLSX.utils.sheet_to_json(logSheet, { defval: '', raw: false });
  return rawLogs
    .map((l) => {
      const bibId = cleanText(l['Bib ID']);
      const distType = cleanText(l['Distribution Type']).toLowerCase();
      const action = cleanText(l['Action']).toLowerCase();
      if (!bibId || !action) return null;
      return {
        bib_id: bibId,
        participant_name: cleanText(l['Participant Name']),
        mobile: cleanMobileRaw(l['Mobile']),
        distribution_type: distType === 'meal' ? 'meal' : 'jersey',
        action,
        counter_name: cleanText(l['Counter']) || 'Counter 1',
        operator_name: cleanText(l['Operator']),
        details: cleanText(l['Details']),
        created_at: parseFlexibleTimestampToIso(l['Timestamp']) || new Date().toISOString(),
      };
    })
    .filter(Boolean);
}

function extractMappedRecords(buffer, { sheetName, mapping } = {}) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const parsed = parseSheetMatrix(workbook, sheetName);
  const resolvedMapping = mapping || autoDetectMapping(parsed.headers);

  const mappedColumns = new Set(Object.values(resolvedMapping).filter(Boolean));
  const headerByNorm = new Map();
  const excludedExtraHeaders = new Set(mappedColumns);

  for (const h of parsed.headers) {
    const norm = normalizeHeader(h);
    if (!headerByNorm.has(norm)) headerByNorm.set(norm, h);
    if (REPORT_CLAIM_HEADER_SET.has(norm)) {
      excludedExtraHeaders.add(h);
    }
  }

  const records = [];
  for (const row of parsed.rows) {
    const bibCell = resolvedMapping.bibId ? cleanText(row[resolvedMapping.bibId]) : '';
    const nameCell = resolvedMapping.name ? cleanText(row[resolvedMapping.name]) : '';
    const mobileCell = resolvedMapping.mobile ? cleanText(row[resolvedMapping.mobile]) : '';
    // Stop if a combined CSV stacked the Audit & Warnings Log section below Distribution List
    if (bibCell === 'Timestamp' && nameCell === 'Action' && mobileCell === 'Distribution Type') {
      break;
    }

    const first = nameCell;
    const last = resolvedMapping.lastName ? cleanText(row[resolvedMapping.lastName]) : '';
    const fullName = last && first && !first.toLowerCase().endsWith(last.toLowerCase()) ? `${first} ${last}` : first;

    const extra = {};
    for (const h of parsed.headers) {
      if (!excludedExtraHeaders.has(h) && cleanText(row[h]) !== '') {
        extra[h] = cleanText(row[h]);
      }
    }

    records.push({
      bibId: bibCell,
      name: fullName,
      mobile: resolvedMapping.mobile ? cleanMobileRaw(row[resolvedMapping.mobile]) : '',
      jerseySize: resolvedMapping.jerseySize ? cleanText(row[resolvedMapping.jerseySize]) : '',
      category: resolvedMapping.category ? cleanText(row[resolvedMapping.category]) : '',
      mealType: resolvedMapping.mealType ? cleanText(row[resolvedMapping.mealType]) : '',
      email: resolvedMapping.email ? cleanText(row[resolvedMapping.email]) : '',
      gender: resolvedMapping.gender ? cleanText(row[resolvedMapping.gender]) : '',
      extra,
      ...extractClaimStateFromRow(row, headerByNorm, 'jersey'),
      ...extractClaimStateFromRow(row, headerByNorm, 'meal'),
    });
  }

  const auditLogs = extractAuditLogsFromWorkbook(workbook);

  return {
    sheetName: parsed.sheetName,
    totalRows: records.length,
    records,
    auditLogs,
  };
}

function formatIsoReadable(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

async function buildExcelReport({ scope = 'all', stats, participants, logs, settings }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SRM RUN 6.0 Distribution System';
  workbook.created = new Date();

  // Sheet 1: Summary & Analytics
  const summarySheet = workbook.addWorksheet('Summary', {
    views: [{ showGridLines: true }],
  });

  summarySheet.mergeCells('A1:F1');
  const titleCell = summarySheet.getCell('A1');
  titleCell.value = `${settings.eventName || 'SRM RUN 6.0'} — Distribution Report`;
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  summarySheet.getRow(1).height = 34;

  summarySheet.getCell('A2').value = `Generated: ${formatIsoReadable(new Date().toISOString())}`;
  summarySheet.getCell('D2').value = `Report Scope: ${scope.toUpperCase()}`;
  summarySheet.getCell('A2').font = { italic: true, color: { argb: 'FF475569' } };
  summarySheet.getCell('D2').font = { bold: true, color: { argb: 'FF0F172A' } };

  summarySheet.addRow([]);
  const kpiHeader = summarySheet.addRow(['Metric', 'Count / Value', 'Rate / Notes']);
  kpiHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  });

  const t = stats.totals;
  const kpiRows = [
    ['Total Registered Participants', t.totalParticipants, '100%'],
    ['Jerseys Claimed', t.jerseyClaimed, `${t.jerseyRate}%`],
    ['Jerseys Pending', t.jerseyPending, `${t.totalParticipants ? (100 - t.jerseyRate).toFixed(1) : 0}%`],
    ['Meals Claimed', t.mealClaimed, `${t.mealRate}%`],
    ['Meals Pending', t.mealPending, `${t.totalParticipants ? (100 - t.mealRate).toFixed(1) : 0}%`],
    ['Duplicate Claim Warnings Blocked', t.duplicateWarnings, 'Prevented double claims'],
  ];
  for (const r of kpiRows) summarySheet.addRow(r);

  summarySheet.addRow([]);
  const sizeTitle = summarySheet.addRow(['Jersey Size Breakdown']);
  sizeTitle.font = { bold: true, size: 12 };
  const sizeHeader = summarySheet.addRow(['Size', 'Total Runners', 'Claimed', 'Pending']);
  sizeHeader.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEA580C' } };
  });
  for (const s of stats.bySize) {
    summarySheet.addRow([s.size, s.total, s.claimed, s.pending]);
  }

  summarySheet.addRow([]);
  const counterTitle = summarySheet.addRow(['Counter Performance']);
  counterTitle.font = { bold: true, size: 12 };
  const counterHeader = summarySheet.addRow(['Counter', 'Location/Label', 'Jerseys Issued', 'Meals Issued', 'Total Issued', 'Warnings Blocked']);
  counterHeader.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF059669' } };
  });
  for (const c of stats.byCounter) {
    summarySheet.addRow([c.name, c.label || '-', c.jerseyCount, c.mealCount, c.totalCount, c.warningsCount]);
  }

  summarySheet.columns = [
    { width: 32 },
    { width: 22 },
    { width: 24 },
    { width: 16 },
    { width: 16 },
    { width: 20 },
  ];

  // Sheet 2: Participants (unless scope is specifically warnings only)
  if (scope !== 'warnings') {
    const extraKeys = [];
    const seenExtra = new Set();
    for (const p of participants) {
      if (p.extra && typeof p.extra === 'object') {
        for (const k of Object.keys(p.extra)) {
          if (!seenExtra.has(k)) {
            seenExtra.add(k);
            extraKeys.push(k);
          }
        }
      }
    }

    const listSheet = workbook.addWorksheet('Distribution List', {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const baseHeaders = [
      'Bib ID',
      'Name',
      'Mobile',
      'Email',
      'Gender',
      'Category',
      'Jersey Size',
      'Meal Type',
      'Jersey Status',
      'Jersey Claimed At',
      'Jersey Counter',
      'Jersey Operator',
      'Meal Status',
      'Meal Claimed At',
      'Meal Counter',
      'Meal Operator',
    ];
    const allHeaders = [...baseHeaders, ...extraKeys];
    const headerRow = listSheet.addRow(allHeaders);
    headerRow.height = 24;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    for (const p of participants) {
      const rowValues = [
        p.bibId,
        p.name,
        p.mobile,
        p.email,
        p.gender,
        p.category,
        p.jerseySize,
        p.mealType,
        p.jerseyClaimed ? 'CLAIMED' : 'PENDING',
        formatIsoReadable(p.jerseyClaimedAt),
        p.jerseyCounterName || '',
        p.jerseyOperator || '',
        p.mealClaimed ? 'CLAIMED' : 'PENDING',
        formatIsoReadable(p.mealClaimedAt),
        p.mealCounterName || '',
        p.mealOperator || '',
        ...extraKeys.map((k) => (p.extra && p.extra[k] !== undefined ? p.extra[k] : '')),
      ];
      const addedRow = listSheet.addRow(rowValues);
      const jCell = addedRow.getCell(9);
      const mCell = addedRow.getCell(13);

      jCell.font = { bold: true, color: { argb: p.jerseyClaimed ? 'FF065F46' : 'FF92400E' } };
      jCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: p.jerseyClaimed ? 'FFD1FAE5' : 'FFFEF3C7' },
      };

      mCell.font = { bold: true, color: { argb: p.mealClaimed ? 'FF065F46' : 'FF92400E' } };
      mCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: p.mealClaimed ? 'FFD1FAE5' : 'FFFEF3C7' },
      };
    }

    listSheet.columns = allHeaders.map((h) => ({
      width: Math.max(14, Math.min(30, h.length + 6)),
    }));
    listSheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, participants.length + 1), column: allHeaders.length },
    };
  }

  // Sheet 3: Audit Logs
  const auditSheet = workbook.addWorksheet('Audit & Warnings Log', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const auditHeader = auditSheet.addRow([
    'Timestamp',
    'Action',
    'Distribution Type',
    'Bib ID',
    'Participant Name',
    'Mobile',
    'Counter',
    'Operator',
    'Details',
  ]);
  auditHeader.height = 24;
  auditHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  });

  const filteredLogs = scope === 'warnings' ? logs.filter((l) => l.action === 'duplicate_warning') : logs;
  for (const log of filteredLogs) {
    const r = auditSheet.addRow([
      formatIsoReadable(log.created_at),
      log.action.toUpperCase(),
      log.distribution_type.toUpperCase(),
      log.bib_id,
      log.participant_name,
      log.mobile,
      log.counter_name,
      log.operator_name || '',
      log.details || '',
    ]);
    if (log.action === 'duplicate_warning') {
      r.eachCell((cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        cell.font = { color: { argb: 'FF991B1B' }, bold: true };
      });
    }
  }
  auditSheet.columns = [
    { width: 22 },
    { width: 20 },
    { width: 18 },
    { width: 14 },
    { width: 24 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 45 },
  ];

  return workbook.xlsx.writeBuffer();
}

function escapeCsv(val) {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsvReport({ scope = 'all', participants, logs }) {
  if (scope === 'warnings') {
    const headers = [
      'Timestamp',
      'Action',
      'Distribution Type',
      'Bib ID',
      'Participant Name',
      'Mobile',
      'Counter',
      'Operator',
      'Details',
    ];
    const rows = logs
      .filter((l) => l.action === 'duplicate_warning')
      .map((l) => [
        l.created_at,
        l.action,
        l.distribution_type,
        l.bib_id,
        l.participant_name,
        l.mobile,
        l.counter_name,
        l.operator_name,
        l.details,
      ]);
    return [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\r\n');
  }

  const headers = [
    'Bib ID',
    'Name',
    'Mobile',
    'Email',
    'Gender',
    'Category',
    'Jersey Size',
    'Meal Type',
    'Jersey Status',
    'Jersey Claimed At',
    'Jersey Counter',
    'Jersey Operator',
    'Meal Status',
    'Meal Claimed At',
    'Meal Counter',
    'Meal Operator',
  ];
  const rows = participants.map((p) => [
    p.bibId,
    p.name,
    p.mobile,
    p.email,
    p.gender,
    p.category,
    p.jerseySize,
    p.mealType,
    p.jerseyClaimed ? 'CLAIMED' : 'PENDING',
    p.jerseyClaimedAt || '',
    p.jerseyCounterName || '',
    p.jerseyOperator || '',
    p.mealClaimed ? 'CLAIMED' : 'PENDING',
    p.mealClaimedAt || '',
    p.mealCounterName || '',
    p.mealOperator || '',
  ]);
  return [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\r\n');
}

async function buildSampleTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('SRM RUN 6.0 Participants');
  const headers = ['Bib ID', 'Name', 'Mobile', 'Email', 'Gender', 'Category', 'Jersey Size', 'Meal Type', 'Department'];
  const headerRow = sheet.addRow(headers);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });

  const sampleRows = [
    ['1001', 'Aarav Sharma', '9876543210', 'aarav@srmist.edu.in', 'Male', '10K', 'L', 'Veg', 'CSE'],
    ['1002', 'Priya Nair', '9845012345', 'priya@srmist.edu.in', 'Female', '5K', 'M', 'Non-Veg', 'ECE'],
    ['1003', 'Karthik Raja', '9789011223', 'karthik@srmist.edu.in', 'Male', '21.1K', 'XL', 'Veg', 'Mechanical'],
    ['1004', 'Sneha Iyer', '9940123456', 'sneha@srmist.edu.in', 'Female', '5K', 'S', 'Veg', 'Biotech'],
    ['1005', 'Vikramaditya R', '9884055667', 'vikram@srmist.edu.in', 'Male', '3K Fun Run', 'XXL', 'Non-Veg', 'Alumni'],
  ];
  for (const r of sampleRows) sheet.addRow(r);
  sheet.columns = headers.map((h) => ({ width: Math.max(15, h.length + 6) }));
  return workbook.xlsx.writeBuffer();
}

module.exports = {
  previewSpreadsheet,
  extractMappedRecords,
  buildExcelReport,
  buildCsvReport,
  buildSampleTemplateBuffer,
};
