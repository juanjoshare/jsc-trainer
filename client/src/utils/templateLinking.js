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

export function findTemplatesUsingTemplate(templates = [], templateId, excludeTemplateId = null) {
  if (!templateId) return [];
  return (Array.isArray(templates) ? templates : []).filter(
    (t) =>
      t &&
      !t.deletedAt &&
      t.id !== templateId &&
      t.id !== excludeTemplateId &&
      collectLinkedSections(t.items || t.intervals || []).some((entry) => entry.templateId === templateId)
  );
}

export function findAffectedTemplateIds(templates = [], rootTemplateId) {
  const affected = new Set();
  if (!rootTemplateId) return affected;
  affected.add(rootTemplateId);

  const activeTemplates = (Array.isArray(templates) ? templates : []).filter((t) => t && !t.deletedAt && t.id);
  const queue = [rootTemplateId];

  while (queue.length > 0) {
    const curId = queue.shift();
    for (const tpl of activeTemplates) {
      if (affected.has(tpl.id)) continue;
      const usesCur = collectLinkedSections(tpl.items || tpl.intervals || []).some(
        (entry) => entry.templateId === curId
      );
      if (usesCur) {
        affected.add(tpl.id);
        queue.push(tpl.id);
      }
    }
  }

  return affected;
}

export function findRoutinesAffectedByTemplate(routines = [], templates = [], templateId, excludeRoutineId = null) {
  if (!templateId) return [];
  const affectedIds = findAffectedTemplateIds(templates, templateId);
  return (Array.isArray(routines) ? routines : []).filter((r) => {
    if (!r || r.deletedAt || r.id === excludeRoutineId) return false;
    const linked = collectLinkedSections(r.items || []);
    return linked.some((entry) => affectedIds.has(entry.templateId));
  });
}

export function linkSectionAtPath(items = [], path = [], template) {
  if (!Array.isArray(path) || path.length === 0 || !template || !template.id) return items;
  const copy = JSON.parse(JSON.stringify(Array.isArray(items) ? items : []));
  let cur = copy;
  for (let i = 0; i < path.length - 1; i++) {
    cur = cur[path[i]]?.items;
    if (!Array.isArray(cur)) return items;
  }
  const idx = path[path.length - 1];
  const target = cur[idx];
  if (target && target.itemType === 'section') {
    cur[idx] = {
      ...target,
      name: template.name || target.name || 'Section',
      description: template.description ?? '',
      repetitions: Math.max(1, parseInt(template.repetitions, 10) || 1),
      restBetweenRepsSec: Math.max(0, parseInt(template.restBetweenRepsSec, 10) || 0),
      restAfterSectionSec: Math.max(0, parseInt(template.restAfterSectionSec, 10) || 0),
      sourceTemplateId: template.id,
      sourceTemplateVersion: Number(template.version) || 1,
      items: cloneItemsFreshIds(template.items || [])
    };
  }
  return copy;
}

export function remapTemplateIdsInTree(items = [], idMap) {
  if (!idMap) return Array.isArray(items) ? items : [];
  const lookup = (oldId) => {
    if (!oldId) return null;
    if (idMap instanceof Map) return idMap.get(oldId) || null;
    return Object.prototype.hasOwnProperty.call(idMap, oldId) ? idMap[oldId] : null;
  };

  return (Array.isArray(items) ? items : []).map((item) => {
    if (item.itemType !== 'section') return item;
    const remappedChildren = remapTemplateIdsInTree(item.items || [], idMap);
    const mappedId = item.sourceTemplateId ? lookup(item.sourceTemplateId) : null;
    return {
      ...item,
      ...(mappedId ? { sourceTemplateId: mappedId } : {}),
      items: remappedChildren
    };
  });
}

const defaultStampEntity = (entity, prev, nowIso) => ({
  ...entity,
  version: Math.max(1, (Number(prev?.version) || 1) + 1),
  ...(nowIso ? { updatedAt: nowIso } : {})
});

export function propagateTemplateCascade({
  templates = [],
  routines = [],
  updatedTemplate,
  excludeRoutineId = null,
  stampFn = defaultStampEntity,
  nowIso = undefined
} = {}) {
  if (!updatedTemplate || !updatedTemplate.id) {
    return {
      nextTemplates: Array.isArray(templates) ? templates : [],
      nextRoutines: Array.isArray(routines) ? routines : [],
      updatedTemplateIds: [],
      updatedRoutineIds: []
    };
  }

  const originalTemplatesById = new Map();
  const nextTemplates = (Array.isArray(templates) ? templates : []).map((t) => {
    if (t && t.id) originalTemplatesById.set(t.id, t);
    if (t && t.id === updatedTemplate.id) return updatedTemplate;
    return t;
  });

  const descendantsOf = new Map();
  descendantsOf.set(updatedTemplate.id, new Set([updatedTemplate.id]));

  const updatedTemplateIdSet = new Set();
  const updatedTemplateOrder = [];
  const queue = [updatedTemplate];

  while (queue.length > 0) {
    const sourceTpl = queue.shift();
    const sourceDesc = descendantsOf.get(sourceTpl.id) || new Set([sourceTpl.id]);

    for (let i = 0; i < nextTemplates.length; i++) {
      const candidate = nextTemplates[i];
      if (!candidate || candidate.deletedAt || !candidate.id) continue;
      if (candidate.id === updatedTemplate.id || candidate.id === sourceTpl.id) continue;
      // Guard against cyclic template references
      if (sourceDesc.has(candidate.id)) continue;

      const res = applyTemplateToRoutineTree(candidate.items || [], sourceTpl);
      if (res.changedCount > 0) {
        const orig = originalTemplatesById.get(candidate.id) || candidate;
        const stamped = stampFn({ ...candidate, items: res.items }, orig, nowIso);
        nextTemplates[i] = stamped;

        if (!updatedTemplateIdSet.has(candidate.id)) {
          updatedTemplateIdSet.add(candidate.id);
          updatedTemplateOrder.push(candidate.id);
        }

        const targetDesc = descendantsOf.get(candidate.id) || new Set([candidate.id]);
        sourceDesc.forEach((d) => targetDesc.add(d));
        descendantsOf.set(candidate.id, targetDesc);

        queue.push(stamped);
      }
    }
  }

  const latestTemplateById = new Map();
  nextTemplates.forEach((t) => {
    if (t && t.id) latestTemplateById.set(t.id, t);
  });

  const templatesToApply = [
    updatedTemplate,
    ...updatedTemplateOrder.map((tid) => latestTemplateById.get(tid)).filter(Boolean)
  ];

  const updatedRoutineIds = [];
  const nextRoutines = (Array.isArray(routines) ? routines : []).map((r) => {
    if (!r || r.deletedAt || r.id === excludeRoutineId) return r;
    let curItems = Array.isArray(r.items) ? r.items : [];
    let totalChanged = 0;

    for (const tpl of templatesToApply) {
      const res = applyTemplateToRoutineTree(curItems, tpl);
      if (res.changedCount > 0) {
        curItems = res.items;
        totalChanged += res.changedCount;
      }
    }

    if (totalChanged > 0) {
      updatedRoutineIds.push(r.id);
      return stampFn({ ...r, items: curItems }, r, nowIso);
    }
    return r;
  });

  return {
    nextTemplates,
    nextRoutines,
    updatedTemplateIds: updatedTemplateOrder,
    updatedRoutineIds
  };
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
      completionMode: ['manual', 'confirm'].includes(it.completionMode) ? it.completionMode : 'timed',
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
