/**
 * CSV Routine Export & Import Helper
 * Supports 3-level nested sections, interval properties, and attached images.
 */

const uuid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'item_' + Math.random().toString(36).slice(2, 11);

function escapeCSV(val) {
  if (val == null || val === undefined) return '""';
  const str = String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

function parseCSVLine(text) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += char;
    }
  }
  result.push(cur);
  return result;
}

/**
 * Exports a routine to a CSV string
 * @param {Object} routine 
 * @returns {string}
 */
export function exportRoutineToCSV(routine) {
  const headers = [
    'RoutineName',
    'RoutineDescription',
    'Activity',
    'SectionL1',
    'SectionL2',
    'SectionL3',
    'IntervalType',
    'Duration',
    'Unit',
    'IntervalDescription',
    'Images'
  ];

  const rows = [];
  rows.push(headers.join(','));

  const routineName = routine.name || 'Untitled Routine';
  const routineDesc = routine.description || '';
  const activity = routine.activity || '';

  function processItems(items, l1 = '', l2 = '', l3 = '', depth = 1) {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (item.itemType === 'section') {
        const nextL1 = depth === 1 ? (item.name || 'Section') : l1;
        const nextL2 = depth === 2 ? (item.name || 'Sub-section') : l2;
        const nextL3 = depth === 3 ? (item.name || 'Sub-section L3') : l3;
        
        const childItems = Array.isArray(item.items)
          ? item.items
          : (Array.isArray(item.intervals) ? item.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

        if (childItems.length === 0) {
          // Empty section placeholder row
          rows.push([
            escapeCSV(routineName),
            escapeCSV(routineDesc),
            escapeCSV(activity),
            escapeCSV(nextL1),
            escapeCSV(nextL2),
            escapeCSV(nextL3),
            escapeCSV(''),
            escapeCSV('0'),
            escapeCSV('seconds'),
            escapeCSV(item.description || ''),
            escapeCSV('[]')
          ].join(','));
        } else {
          processItems(childItems, nextL1, nextL2, nextL3, depth + 1);
        }
      } else {
        // Interval
        const imagesJson = JSON.stringify((item.images || []).map(img => typeof img === 'string' ? { dataUrl: img } : img));
        rows.push([
          escapeCSV(routineName),
          escapeCSV(routineDesc),
          escapeCSV(activity),
          escapeCSV(l1),
          escapeCSV(l2),
          escapeCSV(l3),
          escapeCSV(item.type || 'work'),
          escapeCSV(item.duration || 30),
          escapeCSV(item.unit || 'seconds'),
          escapeCSV(item.description || ''),
          escapeCSV(imagesJson)
        ].join(','));
      }
    }
  }

  const rootItems = Array.isArray(routine.items)
    ? routine.items
    : (Array.isArray(routine.intervals) ? routine.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

  processItems(rootItems);

  return rows.join('\n');
}

/**
 * Parses a CSV string into a structured Routine object with 3-level sections
 * @param {string} csvText 
 * @returns {Object} Routine object
 */
export function parseRoutineFromCSV(csvText) {
  const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV file is empty or has only a header line.');
  }

  // Header line
  const headerCols = parseCSVLine(lines[0]).map(h => h.trim());
  const routineNameIdx = headerCols.indexOf('RoutineName');
  const routineDescIdx = headerCols.indexOf('RoutineDescription');
  const activityIdx = headerCols.indexOf('Activity');
  const l1Idx = headerCols.indexOf('SectionL1');
  const l2Idx = headerCols.indexOf('SectionL2');
  const l3Idx = headerCols.indexOf('SectionL3');
  const typeIdx = headerCols.indexOf('IntervalType');
  const durationIdx = headerCols.indexOf('Duration');
  const unitIdx = headerCols.indexOf('Unit');
  const descIdx = headerCols.indexOf('IntervalDescription');
  const imagesIdx = headerCols.indexOf('Images');

  let routineName = '';
  let routineDescription = '';
  let activity = '';

  const items = [];
  const l1Map = new Map(); // l1Name -> sectionItem
  const l2Map = new Map(); // `${l1Name}::${l2Name}` -> sectionItem
  const l3Map = new Map(); // `${l1Name}::${l2Name}::${l3Name}` -> sectionItem

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    if (!cols || cols.length === 0) continue;

    if (!routineName && routineNameIdx >= 0 && cols[routineNameIdx]) {
      routineName = cols[routineNameIdx].trim();
    }
    if (!routineDescription && routineDescIdx >= 0 && cols[routineDescIdx]) {
      routineDescription = cols[routineDescIdx].trim();
    }
    if (!activity && activityIdx >= 0 && cols[activityIdx]) {
      activity = cols[activityIdx].trim();
    }

    const sL1 = l1Idx >= 0 ? (cols[l1Idx] || '').trim() : '';
    const sL2 = l2Idx >= 0 ? (cols[l2Idx] || '').trim() : '';
    const sL3 = l3Idx >= 0 ? (cols[l3Idx] || '').trim() : '';
    const ivType = typeIdx >= 0 ? (cols[typeIdx] || '').trim() : 'work';
    const dur = durationIdx >= 0 ? (Number(cols[durationIdx]) || 30) : 30;
    const unit = unitIdx >= 0 && ['seconds', 'minutes'].includes(cols[unitIdx]?.trim()) ? cols[unitIdx].trim() : 'seconds';
    const ivDesc = descIdx >= 0 ? (cols[descIdx] || '').trim() : '';
    
    let images = [];
    if (imagesIdx >= 0 && cols[imagesIdx]) {
      try {
        const raw = JSON.parse(cols[imagesIdx]);
        if (Array.isArray(raw)) {
          images = raw.map(img => ({
            id: img.id || uuid(),
            dataUrl: img.dataUrl || (typeof img === 'string' ? img : ''),
            name: img.name || 'image',
            sizeBytes: img.sizeBytes || 0
          })).filter(img => Boolean(img.dataUrl)).slice(0, 5);
        }
      } catch {
        images = [];
      }
    }

    // If it's a blank placeholder row with no interval type and 0 duration, only create section hierarchy
    const isPlaceholderOnly = !ivType && dur === 0;

    const intervalItem = isPlaceholderOnly ? null : {
      id: uuid(),
      itemType: 'interval',
      duration: dur,
      unit,
      type: ivType || 'work',
      description: ivDesc,
      images
    };

    if (!sL1) {
      // Standalone interval at root
      if (intervalItem) items.push(intervalItem);
    } else {
      // Inside Level 1 Section
      let secL1 = l1Map.get(sL1);
      if (!secL1) {
        secL1 = {
          id: uuid(),
          itemType: 'section',
          name: sL1,
          description: '',
          items: []
        };
        l1Map.set(sL1, secL1);
        items.push(secL1);
      }

      if (!sL2) {
        // Direct child of Level 1
        if (intervalItem) secL1.items.push(intervalItem);
      } else {
        // Inside Level 2 Sub-section
        const keyL2 = `${sL1}::${sL2}`;
        let secL2 = l2Map.get(keyL2);
        if (!secL2) {
          secL2 = {
            id: uuid(),
            itemType: 'section',
            name: sL2,
            description: '',
            items: []
          };
          l2Map.set(keyL2, secL2);
          secL1.items.push(secL2);
        }

        if (!sL3) {
          // Direct child of Level 2
          if (intervalItem) secL2.items.push(intervalItem);
        } else {
          // Inside Level 3 Sub-section
          const keyL3 = `${sL1}::${sL2}::${sL3}`;
          let secL3 = l3Map.get(keyL3);
          if (!secL3) {
            secL3 = {
              id: uuid(),
              itemType: 'section',
              name: sL3,
              description: '',
              items: []
            };
            l3Map.set(keyL3, secL3);
            secL2.items.push(secL3);
          }
          if (intervalItem) secL3.items.push(intervalItem);
        }
      }
    }
  }

  return {
    id: uuid(),
    name: routineName || 'Imported Routine',
    description: routineDescription || '',
    activity: activity || null,
    items,
    schedule: null
  };
}
