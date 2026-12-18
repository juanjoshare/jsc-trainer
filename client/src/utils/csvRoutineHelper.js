/**
 * CSV Routine Export & Import Helper
 * Supports 3-level nested sections, interval properties, and attached images.
 */

import { normalizeIntervalTools } from './intervalTools.js';
import { normalizeIntervalLinks, normalizeIntervalAttachments } from './intervalMedia.js';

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
    'Difficulty',
    'Tags',
    'SectionL1',
    'SectionL2',
    'SectionL3',
    'SectionReps',
    'SectionRestBetweenSec',
    'SectionRestAfterSec',
    'IntervalType',
    'Duration',
    'Unit',
    'IntervalDescription',
    'Notes',
    'RepeatTarget',
    'Images',
    'Tools',
    'Links',
    'Attachments'
  ];

  const rows = [];
  rows.push(headers.join(','));

  const routineName = routine.name || 'Untitled Routine';
  const routineDesc = routine.description || '';
  const activity = routine.activity || '';
  const difficulty = routine.difficulty || 'intermediate';
  const tags = Array.isArray(routine.tags) ? routine.tags.join(';') : '';

  function processItems(items, l1 = '', l2 = '', l3 = '', depth = 1, secMeta = { reps: 1, restBetween: 0, restAfter: 0 }) {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (item.itemType === 'section') {
        const nextL1 = depth === 1 ? (item.name || 'Section') : l1;
        const nextL2 = depth === 2 ? (item.name || 'Sub-section') : l2;
        const nextL3 = depth === 3 ? (item.name || 'Sub-section L3') : l3;
        const nextMeta = {
          reps: Math.max(1, parseInt(item.repetitions, 10) || 1),
          restBetween: Math.max(0, parseInt(item.restBetweenRepsSec, 10) || 0),
          restAfter: Math.max(0, parseInt(item.restAfterSectionSec, 10) || 0)
        };

        const childItems = Array.isArray(item.items)
          ? item.items
          : (Array.isArray(item.intervals) ? item.intervals.map(iv => ({ ...iv, itemType: 'interval' })) : []);

        if (childItems.length === 0) {
          rows.push([
            escapeCSV(routineName),
            escapeCSV(routineDesc),
            escapeCSV(activity),
            escapeCSV(difficulty),
            escapeCSV(tags),
            escapeCSV(nextL1),
            escapeCSV(nextL2),
            escapeCSV(nextL3),
            escapeCSV(nextMeta.reps),
            escapeCSV(nextMeta.restBetween),
            escapeCSV(nextMeta.restAfter),
            escapeCSV(''),
            escapeCSV('0'),
            escapeCSV('seconds'),
            escapeCSV(item.description || ''),
            escapeCSV(''),
            escapeCSV(''),
            escapeCSV('[]')
          ].join(','));
        } else {
          processItems(childItems, nextL1, nextL2, nextL3, depth + 1, nextMeta);
        }
      } else {
        const imagesJson = JSON.stringify((item.images || []).map(img => typeof img === 'string' ? { dataUrl: img } : img));
        rows.push([
          escapeCSV(routineName),
          escapeCSV(routineDesc),
          escapeCSV(activity),
          escapeCSV(difficulty),
          escapeCSV(tags),
          escapeCSV(l1),
          escapeCSV(l2),
          escapeCSV(l3),
          escapeCSV(secMeta.reps),
          escapeCSV(secMeta.restBetween),
          escapeCSV(secMeta.restAfter),
          escapeCSV(item.type || 'work'),
          escapeCSV(item.duration || 30),
          escapeCSV(item.unit || 'seconds'),
          escapeCSV(item.description || ''),
          escapeCSV(item.notes || ''),
          escapeCSV(item.repeatTarget || ''),
          escapeCSV(imagesJson),
          escapeCSV(Array.isArray(item.tools) && item.tools.length > 0 ? JSON.stringify(normalizeIntervalTools(item.tools)) : ''),
          escapeCSV(Array.isArray(item.links) && item.links.length > 0 ? JSON.stringify(normalizeIntervalLinks(item.links)) : ''),
          escapeCSV(Array.isArray(item.attachments) && item.attachments.length > 0 ? JSON.stringify(normalizeIntervalAttachments(item.attachments)) : '')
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
  const difficultyIdx = headerCols.indexOf('Difficulty');
  const tagsIdx = headerCols.indexOf('Tags');
  const l1Idx = headerCols.indexOf('SectionL1');
  const l2Idx = headerCols.indexOf('SectionL2');
  const l3Idx = headerCols.indexOf('SectionL3');
  const secRepsIdx = headerCols.indexOf('SectionReps');
  const secRestBetIdx = headerCols.indexOf('SectionRestBetweenSec');
  const secRestAfterIdx = headerCols.indexOf('SectionRestAfterSec');
  const typeIdx = headerCols.indexOf('IntervalType');
  const durationIdx = headerCols.indexOf('Duration');
  const unitIdx = headerCols.indexOf('Unit');
  const descIdx = headerCols.indexOf('IntervalDescription');
  const notesIdx = headerCols.indexOf('Notes');
  const repeatTargetIdx = headerCols.indexOf('RepeatTarget');
  const imagesIdx = headerCols.indexOf('Images');
  const toolsIdx = headerCols.indexOf('Tools');
  const linksIdx = headerCols.indexOf('Links');
  const attachmentsIdx = headerCols.indexOf('Attachments');

  let routineName = '';
  let routineDescription = '';
  let activity = '';
  let difficulty = 'intermediate';
  let tags = [];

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
    if (difficultyIdx >= 0 && cols[difficultyIdx]) {
      difficulty = cols[difficultyIdx].trim() || 'intermediate';
    }
    if (tags.length === 0 && tagsIdx >= 0 && cols[tagsIdx]) {
      tags = cols[tagsIdx].split(';').map(s => s.trim()).filter(Boolean);
    }

    const sL1 = l1Idx >= 0 ? (cols[l1Idx] || '').trim() : '';
    const sL2 = l2Idx >= 0 ? (cols[l2Idx] || '').trim() : '';
    const sL3 = l3Idx >= 0 ? (cols[l3Idx] || '').trim() : '';
    const secReps = secRepsIdx >= 0 ? Math.max(1, parseInt(cols[secRepsIdx], 10) || 1) : 1;
    const secRestBetween = secRestBetIdx >= 0 ? Math.max(0, parseInt(cols[secRestBetIdx], 10) || 0) : 0;
    const secRestAfter = secRestAfterIdx >= 0 ? Math.max(0, parseInt(cols[secRestAfterIdx], 10) || 0) : 0;
    const ivType = typeIdx >= 0 ? (cols[typeIdx] || '').trim() : 'work';
    const dur = durationIdx >= 0 ? (Number(cols[durationIdx]) || 30) : 30;
    const unit = unitIdx >= 0 && ['seconds', 'minutes'].includes(cols[unitIdx]?.trim()) ? cols[unitIdx].trim() : 'seconds';
    const ivDesc = descIdx >= 0 ? (cols[descIdx] || '').trim() : '';
    const ivNotes = notesIdx >= 0 ? (cols[notesIdx] || '').trim() : '';
    const ivRepeatTarget = repeatTargetIdx >= 0 ? (cols[repeatTargetIdx] || '').trim() : '';
    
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

    let tools = [];
    if (toolsIdx >= 0 && cols[toolsIdx]) {
      try {
        tools = normalizeIntervalTools(JSON.parse(cols[toolsIdx]));
      } catch {
        tools = [];
      }
    }

    let links = [];
    if (linksIdx >= 0 && cols[linksIdx]) {
      try {
        links = normalizeIntervalLinks(JSON.parse(cols[linksIdx]));
      } catch {
        links = [];
      }
    }

    let attachments = [];
    if (attachmentsIdx >= 0 && cols[attachmentsIdx]) {
      try {
        attachments = normalizeIntervalAttachments(JSON.parse(cols[attachmentsIdx]));
      } catch {
        attachments = [];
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
      notes: ivNotes,
      repeatTarget: ivRepeatTarget,
      images,
      links,
      attachments,
      tools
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
          repetitions: !sL2 ? secReps : 1,
          restBetweenRepsSec: !sL2 ? secRestBetween : 0,
          restAfterSectionSec: !sL2 ? secRestAfter : 0,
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
    difficulty,
    tags,
    items,
    schedule: null
  };
}
