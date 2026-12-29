import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { useAuth } from '../contexts/AuthContext';
import {
  getMySocialProfile,
  getCreatorProfileByHandle,
  updateMySocialProfile,
  unpublishRoutineFromCommunity
} from '../services/socialApi';
import { validateSocialHandle } from '../utils/socialCommunity';
import { formatDuration } from '../utils/routineCalculations';
import {
  PlayIcon,
  SaveIcon,
  ShieldIcon,
  ClockIcon,
  TrashIcon,
  ArrowLeftIcon,
  CheckIcon
} from '../components/Icons';

export default function Profile({ showToast }) {
  const { handle: routeHandle } = useParams();
  const { t } = useConfig();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isMe, setIsMe] = useState(!routeHandle);
  const [profile, setProfile] = useState(null);
  const [publishedRoutines, setPublishedRoutines] = useState([]);
  const [stats, setStats] = useState(null);

  // Edit form state (when viewing own profile)
  const [handleInput, setHandleInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [focusInput, setFocusInput] = useState('all');
  const [publicStats, setPublicStats] = useState(false);
  const [allowFriendRequests, setAllowFriendRequests] = useState(true);
  const [showStatsToFriends, setShowStatsToFriends] = useState(true);
  const [handleError, setHandleError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (!routeHandle) {
        const data = await getMySocialProfile();
        const p = data.profile;
        setProfile(p);
        setIsMe(true);
        setPublishedRoutines(Array.isArray(data.publishedRoutines) ? data.publishedRoutines : []);
        setStats(null);
        setHandleInput(p?.handle || '');
        setBioInput(p?.bio || '');
        setFocusInput(p?.focusProfile || 'all');
        setPublicStats(Boolean(p?.privacy?.publicStats));
        setAllowFriendRequests(p?.privacy?.allowFriendRequests !== false);
        setShowStatsToFriends(p?.privacy?.showStatsToFriends !== false);
      } else {
        const data = await getCreatorProfileByHandle(routeHandle);
        const p = data.profile;
        setProfile(p);
        setIsMe(Boolean(data.isMe));
        setPublishedRoutines(Array.isArray(data.routines) ? data.routines : []);
        setStats(data.stats || null);
        if (data.isMe && p) {
          setHandleInput(p.handle || '');
          setBioInput(p.bio || '');
          setFocusInput(p.focusProfile || 'all');
          setPublicStats(Boolean(p.privacy?.publicStats));
          setAllowFriendRequests(p.privacy?.allowFriendRequests !== false);
          setShowStatsToFriends(p.privacy?.showStatsToFriends !== false);
        }
      }
    } catch (err) {
      setError(err.message || (t('Profile.NotFound') || 'Creator profile not found.'));
    } finally {
      setLoading(false);
    }
  }, [routeHandle, t]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const check = validateSocialHandle(handleInput);
    if (!check.valid) {
      setHandleError(
        check.error === 'reserved'
          ? (t('Profile.HandleReserved') || 'This @handle is reserved.')
          : (t('Profile.HandleFormatError') || 'Use 3-24 lowercase letters, numbers, or underscores.')
      );
      return;
    }
    setHandleError('');
    setSaving(true);
    try {
      const updated = await updateMySocialProfile({
        handle: check.handle,
        bio: bioInput.trim().slice(0, 160),
        focusProfile: focusInput,
        privacy: {
          publicStats,
          allowFriendRequests,
          showStatsToFriends
        }
      });
      setProfile(updated);
      setHandleInput(updated.handle);
      if (showToast) showToast(t('Profile.SavedSuccess') || 'Profile updated!', 'success');
      if (routeHandle && routeHandle.toLowerCase() !== updated.handle.toLowerCase()) {
        navigate(`/profile/${encodeURIComponent(updated.handle)}`, { replace: true });
      }
    } catch (err) {
      setHandleError(err.message || 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnpublish = async (comId) => {
    try {
      await unpublishRoutineFromCommunity({ id: comId });
      setPublishedRoutines((prev) => prev.filter((r) => r.id !== comId));
      if (showToast) showToast(t('Community.UnpublishedSuccess') || 'Routine removed from Community.', 'success');
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="page-container" style={{ maxWidth: 820 }}>
        <div className="skeleton skeleton-card" style={{ height: 150, marginBottom: 16 }} />
        <div className="skeleton skeleton-card" style={{ height: 220 }} />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="page-container" style={{ maxWidth: 720 }}>
        <div className="empty-state">
          <div className="empty-icon">👤</div>
          <p>{error || (t('Profile.NotFound') || 'Creator profile not found.')}</p>
          <Link to="/library?tab=community" className="btn btn-primary btn-sm">
            {t('Lib.TabCommunity') || 'Community'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container" style={{ maxWidth: 860 }}>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <img
            src={profile.pictureUrl || user?.picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${profile.handle}`}
            alt=""
            style={{ width: 60, height: 60, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--primary)' }}
          />
          <div>
            <h1 className="page-title" style={{ marginBottom: 2 }}>{profile.displayName || 'Athlete'}</h1>
            <div style={{ color: 'var(--primary-text)', fontWeight: 700, fontSize: '.94rem' }}>
              @{profile.handle}
            </div>
            {profile.bio && !isMe && (
              <p style={{ margin: '6px 0 0', fontSize: '.88rem', color: 'var(--text-2)' }}>{profile.bio}</p>
            )}
          </div>
        </div>

        <Link to="/library?tab=community" className="btn btn-ghost btn-sm">
          <ArrowLeftIcon size={15} />
          <span>{t('Lib.TabCommunity') || 'Community'}</span>
        </Link>
      </div>

      {/* Public Stats (only when creator opted-in or viewing own public profile) */}
      {stats && (
        <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)', marginBottom: 18 }}>
          <div className="stat-card" style={{ padding: 14 }}>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>{stats.totalSessions}</div>
            <div className="stat-label">{t('Tracking.TotalSessions')}</div>
          </div>
          <div className="stat-card" style={{ padding: 14 }}>
            <div className="stat-value" style={{ fontSize: '1.4rem' }}>{stats.totalMinutes}m</div>
            <div className="stat-label">{t('Tracking.TotalTime')}</div>
          </div>
        </div>
      )}

      {/* Own Profile & Privacy Editor */}
      {isMe && (
        <form className="card" onSubmit={handleSaveProfile} style={{ marginBottom: 20 }}>
          <h2 style={{ fontSize: '1.08rem', marginBottom: 12 }}>
            {t('Profile.EditTitle') || 'Your Creator Profile & Social Privacy'}
          </h2>

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="prof-handle">
                {t('Profile.HandleLabel') || 'Public @handle'}
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontWeight: 700, color: 'var(--primary-text)', fontSize: '1rem' }}>@</span>
                <input
                  id="prof-handle"
                  type="text"
                  className={`form-input${handleError ? ' error' : ''}`}
                  value={handleInput}
                  maxLength={24}
                  onChange={(e) => {
                    setHandleInput(e.target.value.replace(/^@+/, ''));
                    setHandleError('');
                  }}
                />
              </div>
              {handleError && <span className="form-error">{handleError}</span>}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="prof-focus">{t('Focus.ActiveLabel') || 'Focus'}</label>
              <select
                id="prof-focus"
                className="form-select"
                value={focusInput}
                onChange={(e) => setFocusInput(e.target.value)}
              >
                <option value="all">{t('Focus.All') || 'All'}</option>
                <option value="fitness">⚡ {t('Focus.Fitness') || 'Fitness & HIIT'}</option>
                <option value="music">🎸 {t('Focus.Music') || 'Music & Guitar'}</option>
                <option value="focus">🌬️ {t('Focus.MobilityFocus') || 'Mobility & Focus'}</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="prof-bio">{t('Profile.BioLabel') || 'Short Bio (Optional)'}</label>
            <input
              id="prof-bio"
              type="text"
              className="form-input"
              maxLength={160}
              value={bioInput}
              placeholder={t('Profile.BioPlaceholder') || 'e.g. Guitarist & HIIT enthusiast'}
              onChange={(e) => setBioInput(e.target.value)}
            />
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14, marginTop: 8, marginBottom: 14 }}>
            <div style={{ fontWeight: 700, fontSize: '.9rem', marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <ShieldIcon size={16} style={{ color: 'var(--primary-text)' }} />
              <span>{t('Profile.PrivacyHeading') || 'Social Privacy (Private by Default)'}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '.86rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={publicStats}
                  onChange={(e) => setPublicStats(e.target.checked)}
                />
                <span>{t('Profile.PrivacyPublicStats') || 'Show my session totals publicly on my creator profile'}</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={allowFriendRequests}
                  onChange={(e) => setAllowFriendRequests(e.target.checked)}
                />
                <span>{t('Profile.PrivacyAllowFriends') || 'Allow friend requests by @handle (ready for Friends & Rankings)'}</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showStatsToFriends}
                  onChange={(e) => setShowStatsToFriends(e.target.checked)}
                />
                <span>{t('Profile.PrivacyStatsFriends') || 'Share my streaks and activity stats with accepted friends'}</span>
              </label>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? <CheckIcon size={15} /> : <SaveIcon size={15} />}
            <span>{saving ? t('Config.Saving') : (t('Profile.SaveBtn') || 'Save Profile')}</span>
          </button>
        </form>
      )}

      {/* Published Community Routines */}
      <div className="card">
        <h2 style={{ fontSize: '1.06rem', marginBottom: 12 }}>
          🌍 {t('Profile.PublishedRoutines') || 'Published Community Routines'} ({publishedRoutines.length})
        </h2>

        {publishedRoutines.length === 0 ? (
          <p style={{ fontSize: '.86rem', color: 'var(--text-3)', margin: 0 }}>
            {isMe
              ? (t('Profile.NoPublishedOwn') || 'You have not published any routines yet. Open Share on any routine in My Routines to publish.')
              : (t('Profile.NoPublishedOther') || 'This creator has not published any routines yet.')}
          </p>
        ) : (
          <div className="play-grid">
            {publishedRoutines.map((r) => (
              <div key={r.id} className="play-card" style={{ padding: 14 }}>
                <div className="play-card-name" style={{ fontSize: '.98rem' }}>{r.title}</div>
                {r.description && (
                  <p style={{ fontSize: '.82rem', color: 'var(--text-2)', margin: '4px 0 8px' }}>{r.description}</p>
                )}
                <div className="play-card-meta">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <ClockIcon size={13} /> {formatDuration(r.durationSec)}
                  </span>
                  <span>❤️ {r.likesCount || 0}</span>
                  <span>📥 {r.clonesCount || 0}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 10 }}>
                  <Link to={`/playback/com:${r.id}`} className="btn btn-glow btn-sm">
                    <PlayIcon size={14} />
                    <span>{t('PlayToday.Start')}</span>
                  </Link>
                  {isMe && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleUnpublish(r.id)}
                      title={t('Community.UnpublishBtn') || 'Unpublish'}
                    >
                      <TrashIcon size={14} />
                      <span>{t('Community.UnpublishBtn') || 'Unpublish'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
