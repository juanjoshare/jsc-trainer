import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { useAuth } from '../contexts/AuthContext';
import {
  getMySocialProfile,
  getCreatorProfileByHandle,
  updateMySocialProfile,
  unpublishRoutineFromCommunity
} from '../services/socialApi';
import {
  sendFriendRequest,
  respondFriendRequest
} from '../services/friendsApi';
import { validateSocialHandle } from '../utils/socialCommunity';
import { computeAchievementBadges } from '../utils/socialFriends';
import { formatDuration } from '../utils/routineCalculations';
import {
  PlayIcon,
  SaveIcon,
  ShieldIcon,
  ClockIcon,
  TrashIcon,
  ArrowLeftIcon,
  CheckIcon,
  UsersIcon,
  GlobeIcon,
  AwardIcon
} from '../components/Icons';

export default function Profile({ showToast }) {
  const { handle: routeHandle } = useParams();
  const [searchParams] = useSearchParams();
  const isInviteLanding = searchParams.get('invite') === '1';
  const { t, config } = useConfig();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isMe, setIsMe] = useState(!routeHandle);
  const [profile, setProfile] = useState(null);
  const [publishedRoutines, setPublishedRoutines] = useState([]);
  const [stats, setStats] = useState(null);
  const [friendshipStatus, setFriendshipStatus] = useState('none');
  const [friendshipId, setFriendshipId] = useState('');
  const [friendBusy, setFriendBusy] = useState(false);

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
        setStats(data.stats || null);
        setFriendshipStatus('none');
        setFriendshipId('');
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
        setFriendshipStatus(data.friendshipStatus || 'none');
        setFriendshipId(data.friendshipId || '');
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

  const handleSendFriendReq = async () => {
    if (!profile?.handle) return;
    setFriendBusy(true);
    try {
      const res = await sendFriendRequest({ handle: profile.handle });
      setFriendshipStatus(res.status === 'accepted' ? 'accepted' : 'pending_sent');
      if (res.friendshipId) setFriendshipId(res.friendshipId);
      if (showToast) {
        showToast(
          res.status === 'accepted'
            ? (t('Social.RequestAccepted') || 'You are now friends!')
            : (t('Social.RequestSent') || 'Friend request sent!'),
          'success'
        );
      }
      if (res.status === 'accepted') loadProfile();
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleRespondFriendReq = async (decision) => {
    if (!friendshipId) return;
    setFriendBusy(true);
    try {
      await respondFriendRequest(friendshipId, decision);
      setFriendshipStatus(decision === 'accept' ? 'accepted' : 'none');
      if (showToast) {
        showToast(
          decision === 'accept'
            ? (t('Social.RequestAccepted') || 'Friend request accepted!')
            : (t('Social.RequestDeclined') || 'Request declined.'),
          'success'
        );
      }
      loadProfile();
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setFriendBusy(false);
    }
  };

  const badges = useMemo(
    () => computeAchievementBadges(stats, config?.language || 'en'),
    [stats, config?.language]
  );
  const locale = config?.language === 'es' ? 'es-ES' : 'en-US';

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

  const liveHandleCheck = useMemo(() => validateSocialHandle(handleInput), [handleInput]);

  return (
    <div className="page-container" style={{ maxWidth: 860 }}>
      <nav className="breadcrumb-bar" aria-label="Breadcrumb">
        <Link to="/">
          <ArrowLeftIcon size={14} />
          <span>{t('Nav.Home')}</span>
        </Link>
        <span aria-hidden="true">/</span>
        <Link to="/social">{t('Social.ShortNav') || 'Social'}</Link>
        <span aria-hidden="true">/</span>
        <span>@{profile.handle}</span>
      </nav>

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

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {!isMe && (
            <>
              {friendshipStatus === 'accepted' ? (
                <span className="section-level-badge" style={{ color: '#10b981', padding: '6px 12px', fontSize: '.82rem' }}>
                  ✓ {t('Social.FriendsBadge') || 'Friends'}
                </span>
              ) : friendshipStatus === 'pending_sent' ? (
                <span className="section-level-badge" style={{ padding: '6px 12px', fontSize: '.82rem' }}>
                  ⏳ {t('Social.PendingBadge') || 'Request Pending'}
                </span>
              ) : friendshipStatus === 'pending_received' ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={friendBusy}
                    onClick={() => handleRespondFriendReq('accept')}
                  >
                    ✓ {t('Social.AcceptBtn') || 'Accept'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={friendBusy}
                    onClick={() => handleRespondFriendReq('decline')}
                  >
                    {t('Social.DeclineBtn') || 'Decline'}
                  </button>
                </>
              ) : profile.privacy?.allowFriendRequests !== false ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={friendBusy}
                  onClick={handleSendFriendReq}
                >
                  + {t('Social.AddFriendBtn') || 'Add Friend'}
                </button>
              ) : null}
            </>
          )}
          <Link to="/social" className="btn btn-ghost btn-sm">
            <UsersIcon size={15} />
            <span>{t('Social.ShortNav') || 'Social'}</span>
          </Link>
          <Link to="/library?tab=community" className="btn btn-ghost btn-sm">
            <GlobeIcon size={15} />
            <span>{t('Lib.TabCommunity') || 'Community'}</span>
          </Link>
        </div>
      </div>

      {/* Invite Landing Banner (from WhatsApp / Email invite link ?invite=1) */}
      {isInviteLanding && !isMe && friendshipStatus === 'none' && profile.privacy?.allowFriendRequests !== false && (
        <div
          className="card"
          style={{
            marginBottom: 18,
            background: 'linear-gradient(135deg, var(--primary-dim), rgba(16, 185, 129, 0.08))',
            borderColor: 'var(--primary)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div>
            <strong style={{ fontSize: '.96rem', display: 'block', marginBottom: 2 }}>
              🎉 {t('Profile.InviteBannerTitle', { name: profile.displayName || `@${profile.handle}` }) || `${profile.displayName || `@${profile.handle}`} invited you to connect!`}
            </strong>
            <span style={{ fontSize: '.83rem', color: 'var(--text-2)' }}>
              {t('Profile.InviteBannerDesc') || 'Send a friend request to share routines, cheer sessions, and compete on weekly streaks.'}
            </span>
          </div>
          <button type="button" className="btn btn-glow btn-sm" disabled={friendBusy} onClick={handleSendFriendReq}>
            ✓ {t('Social.AddFriendBtn') || 'Add Friend'}
          </button>
        </div>
      )}

      {/* Detailed Stats, Achievement Badges & Recent Sessions */}
      {stats && (
        <>
          <div className="stats-grid" style={{ marginBottom: 18 }}>
            <div className="stat-card" style={{ padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '1.35rem' }}>🔥 {stats.currentStreak || 0}d</div>
              <div className="stat-label">{t('Tracking.Streak')}</div>
            </div>
            <div className="stat-card" style={{ padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '1.35rem' }}>{stats.weekMinutes || 0}m</div>
              <div className="stat-label">{t('Social.ThisWeekMinutes') || 'This Week'}</div>
            </div>
            <div className="stat-card" style={{ padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '1.35rem' }}>{stats.totalSessions || 0}</div>
              <div className="stat-label">{t('Tracking.TotalSessions')}</div>
            </div>
            <div className="stat-card" style={{ padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '1.35rem' }}>
                {stats.bestBpm > 0 ? `${stats.bestBpm} BPM` : `${stats.totalMinutes || 0}m`}
              </div>
              <div className="stat-label">
                {stats.bestBpm > 0 ? (t('Tracking.BestBpm') || 'Best BPM') : t('Tracking.TotalTime')}
              </div>
            </div>
          </div>

          {badges.length > 0 && (
            <div className="card" style={{ marginBottom: 18 }}>
              <h2 style={{ fontSize: '1.02rem', marginBottom: 12, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <AwardIcon size={18} style={{ color: 'var(--primary-text)' }} />
                <span>{t('Profile.AchievementsTitle') || 'Achievements'} ({badges.filter((b) => b.unlocked).length}/{badges.length})</span>
              </h2>
              <div className="achievement-badges-grid">
                {badges.map((b) => (
                  <div key={b.id} className={`achievement-badge-card${b.unlocked ? ' unlocked' : ' locked'}`}>
                    <span style={{ fontSize: '1.4rem' }} aria-hidden="true">{b.icon}</span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '.85rem', color: b.unlocked ? 'var(--text)' : 'var(--text-3)' }}>
                        {b.title}
                      </div>
                      <div style={{ fontSize: '.74rem', color: 'var(--text-3)' }}>{b.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(stats.recentSessions) && stats.recentSessions.length > 0 && !isMe && (
            <div className="card" style={{ marginBottom: 18 }}>
              <h2 style={{ fontSize: '1.02rem', marginBottom: 10 }}>
                ⚡ {t('Profile.RecentSessions') || 'Recent Activity'}
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {stats.recentSessions.map((s) => (
                  <div key={s.id} className="routine-row" style={{ padding: '9px 12px' }}>
                    <div className="routine-row-info">
                      <div style={{ fontWeight: 600, fontSize: '.88rem' }}>{s.routineName}</div>
                      <div style={{ fontSize: '.76rem', color: 'var(--text-3)' }}>
                        {new Date(s.completedAt).toLocaleDateString(locale, { month: 'short', day: 'numeric' })} · {formatDuration(s.totalDurationSec)}
                        {s.maxBpm > 0 ? ` · 🥁 ${s.maxBpm} BPM` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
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
              {handleError ? (
                <span className="form-error">{handleError}</span>
              ) : handleInput && !liveHandleCheck.valid ? (
                <span className="form-error">
                  {liveHandleCheck.error === 'reserved'
                    ? (t('Profile.HandleReserved') || 'This @handle is reserved.')
                    : (t('Profile.HandleFormatError') || 'Use 3-24 lowercase letters, numbers, or underscores.')}
                </span>
              ) : handleInput && liveHandleCheck.valid ? (
                <span style={{ fontSize: '.78rem', color: 'var(--success)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckIcon size={13} /> @{liveHandleCheck.handle} {t('Profile.HandleValid') || 'valid format'}
                </span>
              ) : null}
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
        <h2 style={{ fontSize: '1.06rem', marginBottom: 12, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <GlobeIcon size={18} style={{ color: 'var(--primary-text)' }} />
          <span>{t('Profile.PublishedRoutines') || 'Published Community Routines'} ({publishedRoutines.length})</span>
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
