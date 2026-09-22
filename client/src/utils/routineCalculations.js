/**
 * Routine & 3-Level Nested Section Calculations, Stats & Flattening Utilities
 */

export function intervalToSeconds(iv) {
  if (!iv) return 0;
  const dur = Number(iv.duration) || 0;
  return iv.unit === 'minutes' ? dur * 60 : dur;
}

/**
 * Recursively calculates the total duration in seconds of a section and all its nested sub-sections
 */
export function calculateSectionDuration(section) {
  if (!section) return 0;
  const childItems = Array.isArray(section.items)
    ? section.items
    : (Array.isArray(section.intervals) ? section.intervals : []);

  return childItems.reduce((sum, item) => {
    if (item.itemType === 'section') {
      return sum + calculateSectionDuration(item);
    }
    return sum + intervalToSeconds(item);
  }, 0);
}

/**
 * Recursively normalizes routine or section items, ensuring standard schema and backward compatibility
 */
export function normalizeItems(routineOrItems) {
  if (!routineOrItems) return [];
  let rawList = [];

  if (Array.isArray(routineOrItems)) {
    rawList = routineOrItems;
  } else if (Array.isArray(routineOrItems.items)) {
    rawList = routineOrItems.items;
  } else if (Array.isArray(routineOrItems.intervals)) {
    rawList = routineOrItems.intervals.map(iv => ({ ...iv, itemType: 'interval' }));
  } else {
    return [];
  }

  return rawList.map(item => {
    if (item.itemType === 'section') {
      const childRaw = Array.isArray(item.items)
        ? item.items
        : (Array.isArray(item.intervals) ? item.intervals : []);

      return {
        id: item.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)),
        itemType: 'section',
        name: item.name || 'Section',
        description: item.description || '',
        items: normalizeItems(childRaw)
      };
    }

    return {
      id: item.id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)),
      itemType: 'interval',
      duration: Number(item.duration) || 30,
      unit: item.unit || 'seconds',
      type: item.type || 'work',
      description: item.description || '',
      images: Array.isArray(item.images) ? item.images : []
    };
  });
}

/**
 * Recursively calculates the grand total duration of a routine in seconds
 */
export function calculateRoutineDuration(routineOrItems) {
  const items = normalizeItems(routineOrItems);
  return items.reduce((total, item) => {
    if (item.itemType === 'section') {
      return total + calculateSectionDuration(item);
    }
    return total + intervalToSeconds(item);
  }, 0);
}

/**
 * Computes the maximum nested section depth of any section or item list.
 * Pure interval list = 0.
 * Section of intervals = 1.
 * Section with sub-section = 2.
 * Section with sub-section of sub-section = 3.
 */
export function calculateSubtreeDepth(sectionOrItems) {
  if (!sectionOrItems) return 0;

  if (sectionOrItems.itemType === 'section') {
    const childList = Array.isArray(sectionOrItems.items)
      ? sectionOrItems.items
      : (Array.isArray(sectionOrItems.intervals) ? sectionOrItems.intervals : []);
    return 1 + calculateSubtreeDepth(childList);
  }

  const items = Array.isArray(sectionOrItems)
    ? sectionOrItems
    : (Array.isArray(sectionOrItems.items) ? sectionOrItems.items : (Array.isArray(sectionOrItems.intervals) ? sectionOrItems.intervals : []));

  let maxChildDepth = 0;
  for (const it of items) {
    if (it.itemType === 'section') {
      const depth = 1 + calculateSubtreeDepth(it.items || it.intervals || []);
      if (depth > maxChildDepth) {
        maxChildDepth = depth;
      }
    }
  }

  return maxChildDepth;
}

export function formatDuration(totalSec) {
  const sec = Math.max(0, Math.round(totalSec || 0));
  if (sec === 0) return '0s';
  if (sec < 60) return `${sec}s`;
  
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;

  if (hours > 0) {
    let res = `${hours}h`;
    if (minutes > 0) res += ` ${minutes}m`;
    if (seconds > 0) res += ` ${seconds}s`;
    return res;
  }

  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

export function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  const remS = String(s % 60).padStart(2, '0');
  return `${m}:${remS}`;
}

/**
 * Returns recursive statistics for the routine (total sections at all depths, total intervals, total duration)
 */
export function getRoutineStats(routineOrItems) {
  const items = normalizeItems(routineOrItems);
  let sectionCount = 0;
  let intervalCount = 0;
  let totalSeconds = 0;

  function traverse(list) {
    for (const item of list) {
      if (item.itemType === 'section') {
        sectionCount += 1;
        traverse(item.items || []);
      } else {
        intervalCount += 1;
        totalSeconds += intervalToSeconds(item);
      }
    }
  }

  traverse(items);

  return {
    totalSeconds,
    formattedDuration: formatDuration(totalSeconds),
    sectionCount,
    intervalCount
  };
}

/**
 * Flattens recursive routine items into a linear execution queue for Playback.
 * Preserves multi-level hierarchy breadcrumbs and attached images.
 */
export function flattenRoutineItems(routineOrItems) {
  const items = normalizeItems(routineOrItems);
  const flat = [];

  function traverse(list, ancestors = []) {
    // Count direct intervals in innermost section if any
    const directIntervals = list.filter(it => it.itemType !== 'section');

    let currentIntervalIdx = 0;
    for (const item of list) {
      if (item.itemType === 'section') {
        const nextAncestors = [
          ...ancestors,
          {
            id: item.id,
            name: item.name || 'Section',
            depth: ancestors.length + 1,
            description: item.description || '',
            totalSec: calculateSectionDuration(item)
          }
        ];
        traverse(item.items || [], nextAncestors);
      } else {
        const inSection = ancestors.length > 0;
        const innermost = inSection ? ancestors[ancestors.length - 1] : null;

        flat.push({
          ...item,
          images: Array.isArray(item.images) ? item.images : [],
          inSection,
          sectionBreadcrumbs: ancestors.map(a => ({ id: a.id, name: a.name, depth: a.depth })),
          sectionBreadcrumbText: ancestors.map(a => a.name).join(' ❯ '),
          sectionId: innermost ? innermost.id : null,
          sectionName: innermost ? innermost.name : null,
          sectionDescription: innermost ? innermost.description : '',
          sectionIntervalIndex: inSection ? currentIntervalIdx : null,
          sectionIntervalTotal: inSection ? directIntervals.length : null,
          sectionDurationSec: innermost ? innermost.totalSec : null
        });

        currentIntervalIdx += 1;
      }
    }
  }

  traverse(items);
  return flat;
}
