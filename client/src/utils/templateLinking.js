/**
 * Pure Linked Section Template Utilities
 * Handles structural comparison, propagation from templates to routines,
 * and permanent unlinking while preserving routine intervals and metadata.
 */

import { canonicalizeIntervalTools, cloneIntervalToolsFreshIds } from './intervalTools.js';
import {
  canonicalizeIntervalLinks,
  canonicalizeIntervalAttachments,
  cloneIntervalLinksFreshIds,
  cloneIntervalAttachmentsFreshIds
} from './intervalMedia.js';

const createId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'item_' + Math.random().toString(36).slice(2, 11);

export function cloneItemsFreshIds(items = []) {
  return (Array.isArray(items) ? items : []).map((item) => {
    if (item.itemType === 'section') {
      return {
        ...item,
        id: createId(),
        items: cloneItemsFreshIds(item.items || item.intervals || [])
      };
    }
    return {
      ...item,
      id: createId(),
      images: Array.isArray(item.images) ? item.images.map((img) => ({ ...img, id: createId() })) : [],
      links: cloneIntervalLinksFreshIds(item.links || []),
      attachments: cloneIntervalAttachmentsFreshIds(item.attachments || []),
      tools: cloneIntervalToolsFreshIds(item.tools || [])
    };
  });
}

export function collectLinkedSections(items = [], basePath = []) {
  const found = [];
  (Array.isArray(items) ? items : []).forEach((item, idx) => {
    const curPath = [...basePath, idx];
    if (item.itemType === 'section') {
      if (item.sourceTemplateId) {
        found.push({
          section: item,
          path: curPath,
          templateId: item.sourceTemplateId
        });
      }
      found.push(...collectLinkedSections(item.items || [], curPath));
    }
  });
  return found;
}

export function routineUsesTemplate(routine, templateId) {
  if (!routine || routine.deletedAt || !templateId) return false;
  const linked = collectLinkedSections(routine.items || []);
  return linked.some((entry) => entry.templateId === templateId);
}

export function findRoutinesUsingTemplate(routines = [], templateId, excludeRoutineId = null) {
  return (Array.isArray(routines) ? routines : []).filter(
    (r) => r.id !== excludeRoutineId && routineUsesTemplate(r, templateId)
  );
}

function canonicalizeItems(items = []) {
  return (Array.isArray(items) ? items : []).map((it) => {
    if (it.itemType === 'section') {
      return {
        itemType: 'section',
        name: (it.name || 'Section').trim(),
        description: (it.description || '').trim(),
        repetitions: Math.max(1, parseInt(it.repetitions, 10) || 1),
        restBetweenRepsSec: Math.max(0, parseInt(it.restBetweenRepsSec, 10) || 0),
        restAfterSectionSec: Math.max(0, parseInt(it.restAfterSectionSec, 10) || 0),
        items: canonicalizeItems(it.items || it.intervals || [])
      };
    }
    return {
      itemType: 'interval',
      duration: Math.max(1, Number(it.duration) || 30),
      unit: it.unit === 'minutes' ? 'minutes' : 'seconds',
      type: it.type || 'work',
      customColor: it.customColor || null,
      description: (it.description || '').trim(),
      notes: (it.notes || '').trim(),
      sound: it.sound || null,
      countdownSec:
        it.countdownSec !== null && it.countdownSec !== undefined && it.countdownSec !== ''
          ? Math.max(0, parseInt(it.countdownSec, 10) || 0)
          : null,
      repeatTarget: (it.repeatTarget || '').trim(),
      images: (Array.isArray(it.images) ? it.images : []).map((img) => img.dataUrl || ''),
      links: canonicalizeIntervalLinks(it.links || []),
      attachments: canonicalizeIntervalAttachments(it.attachments || []),
      tools: canonicalizeIntervalTools(it.tools || [])
    };
  });
}

export function canonicalizeSectionOrTemplate(obj) {
  if (!obj) return null;
  return {
    name: (obj.name || 'Section').trim(),
    description: (obj.description || '').trim(),
    repetitions: Math.max(1, parseInt(obj.repetitions, 10) || 1),
    restBetweenRepsSec: Math.max(0, parseInt(obj.restBetweenRepsSec, 10) || 0),
    restAfterSectionSec: Math.max(0, parseInt(obj.restAfterSectionSec, 10) || 0),
    items: canonicalizeItems(obj.items || obj.intervals || [])
  };
}

export function areSectionStructuresEqual(section, template) {
  if (!section || !template) return false;
  return JSON.stringify(canonicalizeSectionOrTemplate(section)) === JSON.stringify(canonicalizeSectionOrTemplate(template));
}

export function applyTemplateToRoutineTree(items = [], template) {
  if (!template || !template.id) return { items, changedCount: 0 };
  let changedCount = 0;

  const updated = (Array.isArray(items) ? items : []).map((item) => {
    if (item.itemType !== 'section') return item;

    if (item.sourceTemplateId === template.id) {
      changedCount += 1;
      return {
        ...item,
        name: template.name || item.name,
        description: template.description ?? '',
        repetitions: Math.max(1, parseInt(template.repetitions, 10) || 1),
        restBetweenRepsSec: Math.max(0, parseInt(template.restBetweenRepsSec, 10) || 0),
        restAfterSectionSec: Math.max(0, parseInt(template.restAfterSectionSec, 10) || 0),
        sourceTemplateId: template.id,
        sourceTemplateVersion: Number(template.version) || 1,
        items: cloneItemsFreshIds(template.items || [])
      };
    }

    const childRes = applyTemplateToRoutineTree(item.items || [], template);
    if (childRes.changedCount > 0) {
      changedCount += childRes.changedCount;
      return { ...item, items: childRes.items };
    }
    return item;
  });

  return { items: updated, changedCount };
}

export function unlinkTemplateIdInTree(items = [], templateIds) {
  const idSet =
    templateIds instanceof Set
      ? templateIds
      : new Set(Array.isArray(templateIds) ? templateIds : [templateIds]);
  let unlinkedCount = 0;

  const updated = (Array.isArray(items) ? items : []).map((item) => {
    if (item.itemType !== 'section') return item;

    const childRes = unlinkTemplateIdInTree(item.items || [], idSet);
    if (childRes.unlinkedCount > 0) unlinkedCount += childRes.unlinkedCount;

    if (item.sourceTemplateId && idSet.has(item.sourceTemplateId)) {
      unlinkedCount += 1;
      const copy = { ...item, items: childRes.items };
      delete copy.sourceTemplateId;
      delete copy.sourceTemplateVersion;
      return copy;
    }

    return childRes.unlinkedCount > 0 ? { ...item, items: childRes.items } : item;
  });

  return { items: updated, unlinkedCount };
}

export function unlinkSectionAtPath(items = [], path = []) {
  if (!Array.isArray(path) || path.length === 0) return items;
  const copy = JSON.parse(JSON.stringify(items));
  let cur = copy;
  for (let i = 0; i < path.length - 1; i++) {
    cur = cur[path[i]]?.items;
    if (!Array.isArray(cur)) return items;
  }
  const target = cur[path[path.length - 1]];
  if (target && target.itemType === 'section') {
    delete target.sourceTemplateId;
    delete target.sourceTemplateVersion;
  }
  return copy;
}

export function buildTemplatePayloadFromSection(section, existingTemplate = null) {
  return {
    name: (section.name || existingTemplate?.name || 'Section').trim(),
    description: section.description ?? existingTemplate?.description ?? '',
    category: existingTemplate?.category || 'general',
    repetitions: Math.max(1, parseInt(section.repetitions, 10) || 1),
    restBetweenRepsSec: Math.max(0, parseInt(section.restBetweenRepsSec, 10) || 0),
    restAfterSectionSec: Math.max(0, parseInt(section.restAfterSectionSec, 10) || 0),
    items: cloneItemsFreshIds(section.items || [])
  };
}
