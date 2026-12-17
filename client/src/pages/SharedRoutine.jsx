import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import { createRoutine, getRoutines } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { getRoutineStats, flattenRoutineItems, normalizeItems } from '../utils/routineCalculations';
import { resolveUniqueRoutineName } from '../utils/routineTransfer';

function decodeOfflineShare(encoded) {
  let pad = encoded.replace(/-/g, '+').replace(/_/g, '/');
  while (pad.length % 4) pad += '=';
  const bin = atob(pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}

export default function SharedRoutine({ showToast }) {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useConfig();

  const [routine, setRoutine] = useState(null);
  const [customName, setCustomName] = useState('');
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    let active = true;
    const loadShared = async () => {
      setLoading(true);
      setError('');
      try {
        let loaded = null;
        const inlineData = searchParams.get('d');
        if (inlineData) {
          loaded = decodeOfflineShare(inlineData);
        } else if (code) {
          let res = await fetch(`/api/share/${encodeURIComponent(code)}`);
          if (res.status === 404) {
            res = await fetch(`/api/share.ashx?code=${encodeURIComponent(code)}`);
          }
          if (!res.ok) throw new Error('Shared routine link not found or expired.');
          const json = await res.json();
          loaded = json?.share?.snapshot || null;
        }

        if (!loaded || !loaded.name) {
          throw new Error('Invalid shared routine data.');
        }

        const normalized = {
          ...loaded,
          items: normalizeItems(loaded.items || loaded.intervals || [])
        };

        const existing = await getRoutines().catch(() => []);
        const resolved = resolveUniqueRoutineName(normalized.name, existing);

        if (active) {
          setRoutine(normalized);
          setCustomName(resolved.name);
          setIsDuplicate(resolved.isDuplicate);
        }
      } catch (err) {
        if (active) setError(err.message || 'Failed to load shared routine.');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadShared();
    return () => {
      active = false;
    };
  }, [code, searchParams]);

  const handleImport = async () => {
    if (!routine) return;
    setImporting(true);
    try {
      const existing = await getRoutines();
      const unique = resolveUniqueRoutineName(customName || routine.name, existing);
      const created = await createRoutine({
        ...routine,
        name: unique.name,
        imported: true,
        visibility: 'private'
      });
      if (showToast) showToast(t('Share.ImportedSuccess') || 'Routine imported to your account!', 'success');
      navigate(`/edit/${created.id}`);
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-container">
        <p style={{ color: 'var(--text-2)', textAlign: 'center', padding: 60 }}>Loading shared routine...</p>
      </div>
    );
  }

  if (error || !routine) {
    return (
      <div className="page-container">
        <div className="empty-state">
          <div className="empty-icon">🔗</div>
          <p>{error || 'Shared routine not found.'}</p>
          <Link to="/library" className="btn btn-primary">{t('Nav.Library') || 'Browse Library'}</Link>
        </div>
      </div>
    );
  }

  const stats = getRoutineStats(routine);
  const flat = flattenRoutineItems(routine);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">🔗 {routine.name}</h1>
          <p className="page-subtitle">
            {routine.description || (t('Share.SharedSubtitle') || 'Shared interval routine ready to import')}
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="routine-live-summary" style={{ marginBottom: 16 }}>
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.TotalDuration')}:</span>
            <span className="summary-value duration-val">⏱ {stats.formattedDuration}</span>
          </div>
          <div className="routine-live-summary-divider" />
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.SummarySections')}:</span>
            <span className="summary-value">{stats.sectionCount}</span>
          </div>
          <div className="routine-live-summary-divider" />
          <div className="routine-live-summary-item">
            <span className="summary-label">{t('CreateEdit.SummaryIntervals')}:</span>
            <span className="summary-value">{stats.intervalCount}</span>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="shared-import-name">
            {t('Import.RenameLabel') || 'Routine Name'}
          </label>
          <input
            id="shared-import-name"
            className="form-input"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
          />
          {isDuplicate && (
            <span style={{ fontSize: '.78rem', color: '#f59e0b', marginTop: 4, display: 'block' }}>
              ⚠️ {t('Import.DuplicateDetected') || 'A routine with this name already exists — renamed to avoid overwriting.'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={handleImport} disabled={importing}>
            {importing ? t('CreateEdit.Saving') : `📥 ${t('Share.ImportBtn') || 'Import to My Routines'}`}
          </button>
          <Link to="/manage" className="btn btn-ghost">{t('Nav.Routines')}</Link>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginBottom: 12 }}>{t('CreateEdit.Intervals')}</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {flat.map((iv, i) => (
            <div key={iv.id + i} className="routine-row" style={{ padding: '8px 12px' }}>
              <span style={{ fontSize: '.88rem', fontWeight: 600 }}>
                {i + 1}. {iv.description || iv.type}
              </span>
              <span style={{ fontSize: '.85rem', color: 'var(--primary-text)', fontWeight: 700 }}>
                {iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

