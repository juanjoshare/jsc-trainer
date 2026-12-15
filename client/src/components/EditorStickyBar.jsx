import React from 'react';
import { useConfig } from '../contexts/ConfigContext';
import { FolderIcon, LayersIcon, PlusIcon, ClockIcon } from './Icons';

export default function EditorStickyBar({
  visible = false,
  stats = { formattedDuration: '00:00', sectionCount: 0, intervalCount: 0 },
  onAddInterval,
  onAddBlankSection,
  onOpenTemplatePicker
}) {
  const { t } = useConfig();

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      className={`editor-sticky-bar ${visible ? 'is-visible' : ''}`}
      aria-hidden={!visible}
    >
      <div className="editor-sticky-bar-inner">
        {/* Left: Live Duration & Stats */}
        <div className="editor-sticky-stats">
          <div className="editor-sticky-pill duration-pill">
            <span className="editor-sticky-pill-icon"><ClockIcon size={15} /></span>
            <span className="editor-sticky-pill-label">{t('CreateEdit.TotalDuration') || 'Total'}:</span>
            <span className="editor-sticky-pill-value duration-highlight">
              {stats.formattedDuration}
            </span>
          </div>
          <div className="editor-sticky-substats">
            <span className="editor-sticky-substat">
              {stats.sectionCount} {t('CreateEdit.SummarySections') || 'sections'}
            </span>
            <span className="editor-sticky-dot">·</span>
            <span className="editor-sticky-substat">
              {stats.intervalCount} {t('CreateEdit.SummaryIntervals') || 'intervals'}
            </span>
          </div>
        </div>

        {/* Right: Quick Action Buttons */}
        <div className="editor-sticky-actions">
          {onAddBlankSection && (
            <button
              type="button"
              className="btn btn-ghost btn-sm sticky-btn"
              onClick={onAddBlankSection}
              title={t('CreateEdit.AddBlankSection') || 'Add Blank Section'}
            >
              <FolderIcon size={15} />
              <span>+ {t('CreateEdit.AddBlankSection') || 'Section'}</span>
            </button>
          )}

          {onOpenTemplatePicker && (
            <button
              type="button"
              className="btn btn-ghost btn-sm sticky-btn"
              onClick={onOpenTemplatePicker}
              title={t('CreateEdit.FromTemplate') || 'From Template...'}
            >
              <LayersIcon size={15} />
              <span>{t('CreateEdit.FromTemplate') || 'Template...'}</span>
            </button>
          )}

          {onAddInterval && (
            <button
              type="button"
              className="btn btn-primary btn-sm sticky-btn primary-action"
              onClick={onAddInterval}
              title={t('CreateEdit.AddInterval') || 'Add Interval'}
            >
              <PlusIcon size={15} />
              <span>{t('CreateEdit.AddInterval') || 'Add Interval'}</span>
            </button>
          )}

          <button
            type="button"
            className="icon-btn sticky-scroll-top"
            onClick={handleScrollTop}
            title="Scroll to top"
            aria-label="Scroll to top"
          >
            ↑
          </button>
        </div>
      </div>
    </div>
  );
}
