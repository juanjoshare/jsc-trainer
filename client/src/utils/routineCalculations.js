/**
 * Routine & 3-Level Nested Section Calculations, Repetitions, Rests, Validation & Flattening Utilities
 */
import { normalizeIntervalTools } from './intervalTools.js';
import { normalizeIntervalLinks, normalizeIntervalAttachments } from './intervalMedia.js';

const createFallbackId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'item_' + Math.random().toString(36).slice(2, 11);

export function intervalToSeconds(iv) {
  if (!iv) return 0;
  const dur = Math.max(0, Number(iv.duration) || 0);
  return iv.unit === 'minutes' ? dur * 60 : dur;
}

/**
 * Recursively calculates the total duration in seconds of a section,
 * accounting for repetitions, rest between rounds, and rest after section.
 */
export function calculateSectionDuration(section) {
  if (!section) return 0;
  const childItems = Array.isArray(section.items)
    ? section.items
    : Array.isArray(section.intervals)
    ? section.intervals
    : [];

  const singleRoundSec = childItems.reduce((sum, item) => {
    if (item.itemType === 'section') {
      return sum + calculateSectionDuration(item);
    }
    return sum + intervalToSeconds(item);
  }, 0);

  const reps = Math.max(1, parseInt(section.repetitions, 10) || 1);
  const restBetween = Math.max(0, parseInt(section.restBetweenRepsSec, 10) || 0);
  const restAfter = Math.max(0, parseInt(section.restAfterSectionSec, 10) || 0);

  if (childItems.length === 0) return restAfter;

  return singleRoundSec * reps + restBetween * Math.max(0, reps - 1) + restAfter;
}

/**
 * Recursively normalizes routine or section items, ensuring standard schema and backward compatibility.
 */
export function normalizeItems(routineOrItems) {
  if (!routineOrItems) return [];
  let rawList = [];

  if (Array.isArray(routineOrItems)) {
    rawList = routineOrItems;
  } else if (Array.isArray(routineOrItems.items)) {
    rawList = routineOrItems.items;
  } else if (Array.isArray(routineOrItems.intervals)) {
    rawList = routineOrItems.intervals.map((iv) => ({ ...iv, itemType: 'interval' }));
  } else {
    return [];
  }

  return rawList.map((item) => {
    if (item.itemType === 'section') {
      const childRaw = Array.isArray(item.items)
        ? item.items
        : Array.isArray(item.intervals)
        ? item.intervals
        : [];

      return {
        id: item.id || createFallbackId(),
        itemType: 'section',
        name: item.name || 'Section',
        description: item.description || '',
        repetitions: Math.max(1, parseInt(item.repetitions, 10) || 1),
        restBetweenRepsSec: Math.max(0, parseInt(item.restBetweenRepsSec, 10) || 0),
        restAfterSectionSec: Math.max(0, parseInt(item.restAfterSectionSec, 10) || 0),
        ...(item.sourceTemplateId ? { sourceTemplateId: item.sourceTemplateId } : {}),
        ...(item.sourceTemplateVersion ? { sourceTemplateVersion: Number(item.sourceTemplateVersion) || 1 } : {}),
        items: normalizeItems(childRaw)
      };
    }

    return {
      id: item.id || createFallbackId(),
      itemType: 'interval',
      duration: Math.max(1, Number(item.duration) || 30),
      unit: item.unit === 'minutes' ? 'minutes' : 'seconds',
      completionMode: ['manual', 'confirm'].includes(item.completionMode) ? item.completionMode : 'timed',
      type: item.type || 'work',
      customColor: item.customColor || null,
      description: item.description || '',
      notes: item.notes || '',
      sound: item.sound || null,
      countdownSec:
        item.countdownSec !== null && item.countdownSec !== undefined && item.countdownSec !== ''
          ? Math.max(0, parseInt(item.countdownSec, 10) || 0)
          : null,
      repeatTarget: item.repeatTarget || '',
      images: Array.isArray(item.images) ? item.images : [],
      links: normalizeIntervalLinks(item.links),
      attachments: normalizeIntervalAttachments(item.attachments),
      tools: normalizeIntervalTools(item.tools)
    };
  });
}

/**
 * Recursively calculates the grand total duration of a routine in seconds.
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
 */
export function calculateSubtreeDepth(sectionOrItems) {
  if (!sectionOrItems) return 0;

  if (sectionOrItems.itemType === 'section') {
    const childList = Array.isArray(sectionOrItems.items)
      ? sectionOrItems.items
      : Array.isArray(sectionOrItems.intervals)
      ? sectionOrItems.intervals
      : [];
    return 1 + calculateSubtreeDepth(childList);
  }

  const items = Array.isArray(sectionOrItems)
    ? sectionOrItems
    : Array.isArray(sectionOrItems.items)
    ? sectionOrItems.items
    : Array.isArray(sectionOrItems.intervals)
    ? sectionOrItems.intervals
    : [];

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
 * Returns recursive statistics for the routine (total sections, executed intervals including repetitions/auto-rests, and total duration).
 */
export function getRoutineStats(routineOrItems) {
  const items = normalizeItems(routineOrItems);
  let sectionCount = 0;
  let uniqueIntervalCount = 0;
  let intervalCount = 0;

  function countStructural(list) {
    for (const item of list) {
      if (item.itemType === 'section') {
        sectionCount += 1;
        countStructural(item.items || []);
      } else {
        uniqueIntervalCount += 1;
      }
    }
  }
  countStructural(items);

  const flat = flattenRoutineItems(items);
  intervalCount = flat.length;
  const totalSeconds = calculateRoutineDuration(items);

  return {
    totalSeconds,
    formattedDuration: formatDuration(totalSeconds),
    sectionCount,
    intervalCount,
    uniqueIntervalCount
  };
}

/**
 * Validates routine structure, positive durations, non-negative rests, and max 3 nesting levels.
 */
export function validateRoutineStructure(routine) {
  const errors = [];
  if (!routine || typeof routine !== 'object') {
    return ['Routine object is required.'];
  }
  if (!routine.name || typeof routine.name !== 'string' || !routine.name.trim()) {
    errors.push('Routine name is required.');
  }

  const rawItems = Array.isArray(routine.items)
    ? routine.items
    : Array.isArray(routine.intervals)
    ? routine.intervals.map((iv) => ({ ...iv, itemType: 'interval' }))
    : [];

  function checkList(list, depth) {
    if (depth > 3) {
      errors.push('Maximum 3 levels of nested sections allowed.');
      return;
    }
    for (const item of list) {
      if (item.itemType === 'section') {
        const reps = Number(item.repetitions ?? 1);
        if (!Number.isInteger(reps) || reps < 1 || reps > 99) {
          errors.push(`Section "${item.name || 'Section'}": repetitions must be an integer between 1 and 99.`);
        }
        const restBetween = Number(item.restBetweenRepsSec ?? 0);
        const restAfter = Number(item.restAfterSectionSec ?? 0);
        if (restBetween < 0 || restAfter < 0) {
          errors.push(`Section "${item.name || 'Section'}": rest durations cannot be negative.`);
        }
        checkList(item.items || item.intervals || [], depth + 1);
      } else {
        const dur = Number(item.duration);
        if (!Number.isFinite(dur) || dur < 1) {
          errors.push('All intervals must have a positive duration (>= 1).');
        }
      }
    }
  }

  checkList(rawItems, 0);
  const flat = flattenRoutineItems(rawItems);
  if (flat.length === 0) {
    errors.push('At least one interval is required.');
  }

  return errors;
}

/**
 * Flattens recursive routine items into a linear execution queue for Playback.
 * Unrolls section repetitions and inserts automatic rest intervals between rounds and after sections.
 */
export function flattenRoutineItems(routineOrItems) {
  const items = normalizeItems(routineOrItems);
  const flat = [];

  function traverse(list, ancestors = []) {
    const directIntervals = list.filter((it) => it.itemType !== 'section');
    let currentIntervalIdx = 0;

    for (const item of list) {
      if (item.itemType === 'section') {
        const reps = Math.max(1, parseInt(item.repetitions, 10) || 1);
        const restBetween = Math.max(0, parseInt(item.restBetweenRepsSec, 10) || 0);
        const restAfter = Math.max(0, parseInt(item.restAfterSectionSec, 10) || 0);
        const sectionTotalSec = calculateSectionDuration(item);

        for (let round = 1; round <= reps; round++) {
          const roundInstanceId = reps > 1 ? `${item.id}__r${round}` : item.id;
          const nextAncestors = [
            ...ancestors,
            {
              id: roundInstanceId,
              baseSectionId: item.id,
              name: item.name || 'Section',
              depth: ancestors.length + 1,
              description: item.description || '',
              totalSec: sectionTotalSec,
              roundIndex: round,
              roundTotal: reps
            }
          ];

          traverse(item.items || [], nextAncestors);

          if (round < reps && restBetween > 0) {
            flat.push({
              id: `${item.id}__rest_between_${round}`,
              itemType: 'interval',
              duration: restBetween,
              unit: 'seconds',
              type: 'rest',
              customColor: null,
              description: `${item.name || 'Block'} · Rest (${round}/${reps})`,
              notes: '',
              sound: null,
              countdownSec: null,
              repeatTarget: '',
              images: [],
              links: [],
              attachments: [],
              tools: [],
              isAutoRest: true,
              inSection: true,
              sectionBreadcrumbs: nextAncestors.map((a) => ({
                id: a.id,
                name: a.name,
                depth: a.depth,
                roundIndex: a.roundIndex,
                roundTotal: a.roundTotal
              })),
              sectionBreadcrumbText: nextAncestors
                .map((a) => (a.roundTotal > 1 ? `${a.name} (${a.roundIndex}/${a.roundTotal})` : a.name))
                .join(' ❯ '),
              sectionId: roundInstanceId,
              baseSectionId: item.id,
              sectionName: item.name || 'Section',
              sectionDescription: item.description || '',
              roundIndex: round,
              roundTotal: reps,
              sectionIntervalIndex: null,
              sectionIntervalTotal: null,
              sectionDurationSec: sectionTotalSec
            });
          }
        }

        if (restAfter > 0) {
          const afterAncestors = [
            ...ancestors,
            {
              id: `${item.id}__after`,
              baseSectionId: item.id,
              name: item.name || 'Section',
              depth: ancestors.length + 1,
              description: item.description || '',
              totalSec: sectionTotalSec,
              roundIndex: reps,
              roundTotal: reps
            }
          ];
          flat.push({
            id: `${item.id}__rest_after`,
            itemType: 'interval',
            duration: restAfter,
            unit: 'seconds',
            type: 'recovery',
            customColor: null,
            description: `${item.name || 'Block'} · Recovery`,
            notes: '',
            sound: null,
            countdownSec: null,
            repeatTarget: '',
            images: [],
            links: [],
            attachments: [],
            tools: [],
            isAutoRest: true,
            inSection: true,
            sectionBreadcrumbs: afterAncestors.map((a) => ({
              id: a.id,
              name: a.name,
              depth: a.depth,
              roundIndex: a.roundIndex,
              roundTotal: a.roundTotal
            })),
            sectionBreadcrumbText: afterAncestors.map((a) => a.name).join(' ❯ '),
            sectionId: `${item.id}__after`,
            baseSectionId: item.id,
            sectionName: item.name || 'Section',
            sectionDescription: item.description || '',
            roundIndex: reps,
            roundTotal: reps,
            sectionIntervalIndex: null,
            sectionIntervalTotal: null,
            sectionDurationSec: sectionTotalSec
          });
        }
      } else {
        const inSection = ancestors.length > 0;
        const innermost = inSection ? ancestors[ancestors.length - 1] : null;

        flat.push({
          ...item,
          images: Array.isArray(item.images) ? item.images : [],
          links: normalizeIntervalLinks(item.links),
          attachments: normalizeIntervalAttachments(item.attachments),
          tools: normalizeIntervalTools(item.tools),
          inSection,
          sectionBreadcrumbs: ancestors.map((a) => ({
            id: a.id,
            name: a.name,
            depth: a.depth,
            roundIndex: a.roundIndex,
            roundTotal: a.roundTotal
          })),
          sectionBreadcrumbText: ancestors
            .map((a) => (a.roundTotal > 1 ? `${a.name} (${a.roundIndex}/${a.roundTotal})` : a.name))
            .join(' ❯ '),
          sectionId: innermost ? innermost.id : null,
          baseSectionId: innermost ? innermost.baseSectionId : null,
          sectionName: innermost ? innermost.name : null,
          sectionDescription: innermost ? innermost.description : '',
          roundIndex: innermost ? innermost.roundIndex : 1,
          roundTotal: innermost ? innermost.roundTotal : 1,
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
