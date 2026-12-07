import React, { useState, useRef } from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { createRoutine, saveSectionAsTemplate, createSession, updateConfig } from '../api';
import { getRoutineStats } from '../utils/routineCalculations';
import { parseImportPayload, resolveUniqueRoutineName } from '../utils/routineTransfer';

export default function ImportRoutineModal({ existingRoutines = [], onImported, onClose, showToast }) {
  const { t } = useConfig();
  const fileRef = useRef(null);
  const [parsed, setParsed] = useState(null);
  const [customNames, setCustomNames] = useState({});
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const result = parseImportPayload(evt.target.result, file.name);
        const initialNames = {};
        result.routines.forEach((r, idx) => {
          const resolved = resolveUniqueRoutineName(r.name, existingRoutines);
          initialNames[idx] = resolved.name;
        });
        setCustomNames(initialNames);
        setParsed(result);
      } catch (err) {
        setParsed(null);
        setError(err.message || 'Invalid import file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!parsed) return;
    setImporting(true);
    setError('');
    try {
      let importedCount = 0;
      const workingList = [...existingRoutines];

      for (let i = 0; i < parsed.routines.length; i++) {
        const r = parsed.routines[i];
        const desiredName = (customNames[i] || r.name || 'Imported Routine').trim();
        const unique = resolveUniqueRoutineName(desiredName, workingList);
        const created = await createRoutine({
          ...r,
          name: unique.name,
          imported: true
        });
        workingList.push(created);
        importedCount++;
      }

      for (const tpl of parsed.sectionTemplates || []) {
        await saveSectionAsTemplate({
          name: tpl.name,
          description: tpl.description || '',
          category: tpl.category || 'general',
          repetitions: tpl.repetitions || 1,
          restBetweenRepsSec: tpl.restBetweenRepsSec || 0,
          restAfterSectionSec: tpl.restAfterSectionSec || 0,
          items: tpl.items || []
        });
      }

      if (parsed.kind === 'full_backup') {
        for (const s of parsed.sessions || []) {
          await createSession(s);
        }
        if (parsed.config && Object.keys(parsed.config).length > 0) {
          await updateConfig(parsed.config);
        }
      }

      if (showToast) {
        showToast(
          t('Import.SuccessCount', { count: importedCount || parsed.sectionTemplates?.length || 1 }) ||
            `Imported ${importedCount} routine(s) safely!`,
          'success'
        );
      }
      if (onImported) onImported();
      onClose();
    } catch (err) {
      setError(err.message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-md" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3 className="modal-title">📥 {t('Import.Title') || 'Import Routines or Backup'}</h3>
            <p style={{ fontSize: '.84rem', color: 'var(--text-3)', marginTop: 2 }}>
              {t('Import.Subtitle') || 'Supports v1/v2 JSON, CSV routines, templates, and full backups'}
            </p>
          </div>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: '100%', borderStyle: 'dashed', padding: '18px', justifyContent: 'center' }}
            onClick={() => fileRef.current?.click()}
          >
            📂 {t('Import.SelectFile') || 'Choose JSON or CSV File'}
          </button>

          {error && <p className="form-error" style={{ marginTop: 12 }}>{error}</p>}

          {parsed && (
            <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="template-preview-banner" style={{ justifyContent: 'space-between' }}>
                <span>Schema v{parsed.detectedVersion} · {parsed.kind}</span>
                <span>
                  {parsed.routines.length} {t('Manage.TabRoutines') || 'Routines'}
                  {parsed.sectionTemplates.length > 0 ? ` · ${parsed.sectionTemplates.length} templates` : ''}
                  {parsed.sessions.length > 0 ? ` · ${parsed.sessions.length} sessions` : ''}
                </span>
              </div>

              {parsed.routines.map((r, idx) => {
                const stats = getRoutineStats(r);
                const isDup = existingRoutines.some((ex) => ex.name.toLowerCase() === r.name.toLowerCase());
                return (
                  <div key={idx} className="card" style={{ padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: '.82rem', color: 'var(--text-2)' }}>
                        ⏱ {stats.formattedDuration} · {stats.intervalCount} {t('Manage.IntervalCount')}
                      </span>
                      {isDup && (
                        <span style={{ fontSize: '.75rem', color: '#f59e0b', fontWeight: 600 }}>
                          ⚠️ {t('Import.DuplicateDetected') || 'Duplicate name — auto-renamed'}
                        </span>
                      )}
                    </div>
                    <label className="form-label" style={{ fontSize: '.78rem' }}>{t('Import.RenameLabel') || 'Routine Name'}</label>
                    <input
                      type="text"
                      className="form-input"
                      value={customNames[idx] || ''}
                      onChange={(e) => setCustomNames((prev) => ({ ...prev, [idx]: e.target.value }))}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('CreateEdit.Cancel')}</button>
          <button type="button" className="btn btn-primary" disabled={!parsed || importing} onClick={handleConfirmImport}>
            {importing ? t('CreateEdit.Saving') : (t('Import.ConfirmBtn') || 'Import Safely')}
          </button>
        </div>
      </div>
    </div>
  );
}

