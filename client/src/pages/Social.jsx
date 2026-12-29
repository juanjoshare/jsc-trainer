import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useConfig } from '../contexts/ConfigContext';
import { createRoutine, getRoutines } from '../api';
import { getMySocialProfile } from '../services/socialApi';
import {
  listFriends,
  searchSocialUsers,
  sendFriendRequest,
  respondFriendRequest,
  removeFriend,
  getFriendsFeed,
  toggleFeedKudos,
  getWeeklyLeaderboard,
  getDirectInbox,
  updateDirectInboxStatus
} from '../services/friendsApi';
import { sortLeaderboardRows, buildFriendInviteLinks } from '../utils/socialFriends';
import { formatDuration, flattenRoutineItems } from '../utils/routineCalculations';
import { resolveUniqueRoutineName } from '../utils/routineTransfer';
import AdBanner from '../components/AdBanner';
import Modal from '../components/Modal';
import {
  PlayIcon,
  CopyIcon,
  CheckIcon,
  TrashIcon,
  ClockIcon,
  FlameIcon,
  TrophyIcon,
  RefreshIcon,
  ExternalLinkIcon,
  UsersIcon,
  InboxIcon,
  SearchIcon,
  MailIcon,
  BellIcon,
  EyeIcon,
  ArrowLeftIcon,
  MessageCircleIcon
} from '../components/Icons';

export default function Social({ showToast }) {
  const { t, config } = useConfig();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const validTabs = ['feed', 'rankings', 'friends', 'inbox'];
  const rawTab = searchParams.get('tab');
  const activeTab = validTabs.includes(rawTab) ? rawTab : 'feed';
  const setActiveTab = (next) => {
    setSearchParams(next === 'feed' ? {} : { tab: next }, { replace: true });
  };

  const [myProfile, setMyProfile] = useState(null);
  const [feed, setFeed] = useState([]);
  const [leaderboardRaw, setLeaderboardRaw] = useState([]);
  const [rankMetric, setRankMetric] = useState('minutes');
  const [friendsData, setFriendsData] = useState({ friends: [], incoming: [], outgoing: [] });
  const [inbox, setInbox] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Friends search & email invite state
  const [userSearch, setUserSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [importingId, setImportingId] = useState(null);
  const [confirmRemoveFriend, setConfirmRemoveFriend] = useState(null);
  const [previewInboxItem, setPreviewInboxItem] = useState(null);
  const dismissTimersRef = React.useRef(new Map());

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [meRes, feedRes, lbRes, frRes, inbRes] = await Promise.all([
        getMySocialProfile().catch(() => null),
        getFriendsFeed(),
        getWeeklyLeaderboard(),
        listFriends(),
        getDirectInbox()
      ]);
      if (meRes?.profile) setMyProfile(meRes.profile);
      setFeed(feedRes);
      setLeaderboardRaw(lbRes);
      setFriendsData({
        friends: frRes?.friends || [],
        incoming: frRes?.incoming || [],
        outgoing: frRes?.outgoing || []
      });
      setInbox(inbRes);
    } catch (err) {
      setError(err.message || (t('Social.LoadError') || 'Could not load social data.'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Debounced user search by @handle / name
  useEffect(() => {
    const clean = userSearch.trim();
    if (clean.length < 2) {
      setSearchResults([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await searchSocialUsers(clean);
        setSearchResults(found);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [userSearch]);

  const rankedRows = useMemo(
    () => sortLeaderboardRows(leaderboardRaw, rankMetric),
    [leaderboardRaw, rankMetric]
  );

  const inviteLinks = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://jsctrainer.app';
    return buildFriendInviteLinks({
      handle: myProfile?.handle || '',
      displayName: myProfile?.displayName || '',
      origin,
      email: inviteEmail,
      lang: config?.language || 'en'
    });
  }, [myProfile?.handle, myProfile?.displayName, inviteEmail, config?.language]);

  const unreadInboxCount = useMemo(
    () => inbox.filter((i) => i.status === 'unread').length,
    [inbox]
  );
  const incomingCount = friendsData.incoming.length;

  const handleKudos = async (item) => {
    setFeed((prev) =>
      prev.map((f) =>
        f.key === item.key
          ? {
              ...f,
              kudosByMe: !f.kudosByMe,
              kudosCount: Math.max(0, (f.kudosCount || 0) + (f.kudosByMe ? -1 : 1))
            }
          : f
      )
    );
    try {
      const res = await toggleFeedKudos(item.ownerUserId, item.sessionId);
      setFeed((prev) =>
        prev.map((f) =>
          f.key === item.key ? { ...f, kudosByMe: res.kudosByMe, kudosCount: res.kudosCount } : f
        )
      );
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
      loadAll();
    }
  };

  const handleAddByHandle = async (handle) => {
    try {
      const res = await sendFriendRequest({ handle });
      if (showToast) {
        showToast(
          res.status === 'accepted'
            ? (t('Social.RequestAccepted') || 'You are now friends!')
            : (t('Social.RequestSent') || 'Friend request sent!'),
          'success'
        );
      }
      setSearchResults((prev) =>
        prev.map((u) => (u.handle === handle ? { ...u, friendshipStatus: res.status || 'pending_sent' } : u))
      );
      loadAll();
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    }
  };

  const handleInviteByEmail = async (e) => {
    e.preventDefault();
    const cleanEmail = inviteEmail.trim();
    if (!cleanEmail) {
      window.location.href = inviteLinks.mailtoUrl;
      return;
    }
    setSendingInvite(true);
    try {
      const res = await sendFriendRequest({ email: cleanEmail });
      if (res.matchedAccount) {
        if (showToast) {
          showToast(
            res.status === 'accepted'
              ? (t('Social.EmailMatchedAccepted') || 'Account found — you are now friends!')
              : (t('Social.EmailMatchedSent') || 'JSCTrainer account found! Friend request sent automatically.'),
            'success'
          );
        }
        setInviteEmail('');
        loadAll();
      } else {
        // Not registered yet -> open pre-filled email invite with personal profile link
        if (showToast) {
          showToast(
            t('Social.EmailOpeningClient') || 'Opening your email app with a ready-to-send invitation!',
            'info'
          );
        }
        window.location.href = inviteLinks.mailtoUrl;
      }
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setSendingInvite(false);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteLinks.inviteUrl);
      setCopiedInvite(true);
      if (showToast) showToast(t('Social.InviteCopied') || 'Invite link copied!', 'success');
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleRespond = async (friendshipId, decision) => {
    try {
      await respondFriendRequest(friendshipId, decision);
      if (showToast) {
        showToast(
          decision === 'accept'
            ? (t('Social.RequestAccepted') || 'Friend request accepted!')
            : (t('Social.RequestDeclined') || 'Request declined.'),
          'success'
        );
      }
      loadAll();
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    }
  };

  const handleRemoveFriend = async (friendshipId) => {
    try {
      await removeFriend(friendshipId);
      setConfirmRemoveFriend(null);
      if (showToast) showToast(t('Social.FriendRemoved') || 'Removed from friends.', 'info');
      loadAll();
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    }
  };

  const handleImportInbox = async (item) => {
    if (!item?.snapshot) return;
    setImportingId(item.id);
    try {
      const existing = await getRoutines();
      const unique = resolveUniqueRoutineName(item.title || item.snapshot.name, existing);
      const created = await createRoutine({
        ...item.snapshot,
        name: unique.name,
        imported: true,
        visibility: 'private'
      });
      await updateDirectInboxStatus(item.id, 'imported').catch(() => {});
      if (showToast) showToast(t('Share.ImportedSuccess') || 'Routine imported to your account!', 'success');
      navigate(`/edit/${created.id}`);
    } catch (err) {
      if (showToast) showToast(err.message, 'error');
    } finally {
      setImportingId(null);
    }
  };

  const handleDismissInbox = (item) => {
    const shareId = item.id;
    setInbox((prev) => prev.filter((i) => i.id !== shareId));

    const timer = setTimeout(async () => {
      dismissTimersRef.current.delete(shareId);
      try {
        await updateDirectInboxStatus(shareId, 'dismissed');
      } catch (err) {
        if (showToast) showToast(err.message, 'error');
        loadAll();
      }
    }, 5000);
    dismissTimersRef.current.set(shareId, timer);

    if (showToast) {
      showToast(t('Social.InboxDismissedUndo') || 'Received routine dismissed.', 'info', {
        duration: 5000,
        actionLabel: t('Common.Undo') || 'Undo',
        onAction: () => {
          const activeTimer = dismissTimersRef.current.get(shareId);
          if (activeTimer) {
            clearTimeout(activeTimer);
            dismissTimersRef.current.delete(shareId);
          }
          setInbox((prev) => (prev.some((i) => i.id === shareId) ? prev : [item, ...prev]));
        }
      });
    }
  };

  const locale = config?.language === 'es' ? 'es-ES' : 'en-US';

  return (
    <div className="page-container">
      <nav className="breadcrumb-bar" aria-label="Breadcrumb">
        <Link to="/">
          <ArrowLeftIcon size={14} />
          <span>{t('Nav.Home')}</span>
        </Link>
        <span aria-hidden="true">/</span>
        <span>{t('Social.Title') || 'Social & Friends'}</span>
      </nav>

      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <UsersIcon size={26} style={{ color: 'var(--primary-text)' }} />
            <span>{t('Social.Title') || 'Social & Friends'}</span>
          </h1>
          <p className="page-subtitle">
            {t('Social.Subtitle') || 'Follow friends, cheer their workouts, climb weekly rankings, and share routines directly.'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/profile" className="btn btn-ghost btn-sm">
            @{myProfile?.handle || 'profile'}
          </Link>
          <button
            type="button"
            className="icon-btn"
            onClick={loadAll}
            title={t('Community.Refresh') || 'Refresh'}
            aria-label={t('Community.Refresh') || 'Refresh'}
          >
            <RefreshIcon size={15} />
          </button>
        </div>
      </div>

      {/* 4 Focused Social Tabs */}
      <div className="config-tabs-bar" role="tablist" aria-label={t('Social.Title') || 'Social'}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'feed'}
          className={`discipline-tab-btn${activeTab === 'feed' ? ' active' : ''}`}
          onClick={() => setActiveTab('feed')}
        >
          <FlameIcon size={15} />
          <span>{t('Social.TabFeed') || 'Feed'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rankings'}
          className={`discipline-tab-btn${activeTab === 'rankings' ? ' active' : ''}`}
          onClick={() => setActiveTab('rankings')}
        >
          <TrophyIcon size={15} />
          <span>{t('Social.TabRankings') || 'Rankings'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'friends'}
          className={`discipline-tab-btn${activeTab === 'friends' ? ' active' : ''}`}
          onClick={() => setActiveTab('friends')}
        >
          <UsersIcon size={15} />
          <span>{t('Social.TabFriends') || 'Friends'}</span>
          {incomingCount > 0 && <span className="social-alert-badge">{incomingCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inbox'}
          className={`discipline-tab-btn${activeTab === 'inbox' ? ' active' : ''}`}
          onClick={() => setActiveTab('inbox')}
        >
          <InboxIcon size={15} />
          <span>{t('Social.TabInbox') || 'Received'}</span>
          {unreadInboxCount > 0 && <span className="social-alert-badge">{unreadInboxCount}</span>}
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="skeleton skeleton-card" style={{ height: 110 }} />
          <div className="skeleton skeleton-card" style={{ height: 110 }} />
        </div>
      ) : error ? (
        <div className="empty-state">
          <div className="empty-icon">👥</div>
          <p>{error}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={loadAll}>
            <RefreshIcon size={14} />
            <span>{t('Sync.Error') || 'Retry'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* TAB 1: ACTIVITY FEED + KUDOS */}
          {activeTab === 'feed' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {feed.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">🔥</div>
                  <p style={{ fontWeight: 600, color: 'var(--text)' }}>
                    {t('Social.EmptyFeedTitle') || 'No recent activity yet'}
                  </p>
                  <p style={{ fontSize: '.86rem' }}>
                    {t('Social.EmptyFeedDesc') || 'Complete a workout or invite friends to see their sessions and cheer them on!'}
                  </p>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('friends')}>
                    👥 {t('Social.InviteFriendsCta') || 'Invite Friends'}
                  </button>
                </div>
              ) : (
                feed.map((item) => (
                  <div key={item.key} className="card" style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <Link to={`/profile/${encodeURIComponent(item.authorHandle)}`} className="community-author-link">
                        {item.authorPicture ? (
                          <img src={item.authorPicture} alt="" className="community-author-avatar" style={{ width: 28, height: 28 }} />
                        ) : (
                          <span className="community-author-avatar-fallback" style={{ width: 28, height: 28 }}>
                            {(item.authorName || 'A').charAt(0).toUpperCase()}
                          </span>
                        )}
                        <div>
                          <div style={{ fontWeight: 700, color: 'var(--text)', fontSize: '.88rem' }}>
                            {item.authorName} {item.isMe && <span style={{ color: 'var(--text-3)', fontWeight: 500 }}>({t('Social.You') || 'You'})</span>}
                          </div>
                          <div style={{ fontSize: '.74rem', color: 'var(--primary-text)' }}>@{item.authorHandle}</div>
                        </div>
                      </Link>

                      <span style={{ fontSize: '.76rem', color: 'var(--text-3)' }}>
                        {new Date(item.completedAt).toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ·{' '}
                        {new Date(item.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span>{item.routineName}</span>
                          {item.sessionType === 'stopwatch' && (
                            <span className="section-level-badge" style={{ color: '#38bdf8' }}>⏱️ {t('Stopwatch.Badge') || 'Stopwatch'}</span>
                          )}
                        </div>
                        <div className="play-card-meta" style={{ marginTop: 4 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <ClockIcon size={13} /> {formatDuration(item.totalDurationSec)}
                          </span>
                          {item.overtimeTotalSec > 0 && (
                            <span style={{ color: '#10b981', fontWeight: 600 }}>+{formatDuration(item.overtimeTotalSec)} {t('Playback.OvertimeShort') || 'extra'}</span>
                          )}
                          {item.maxBpm > 0 && (
                            <span style={{ color: 'var(--primary-text)', fontWeight: 600 }}>🥁 {item.maxBpm} BPM</span>
                          )}
                          {item.totalReps > 0 && (
                            <span style={{ color: 'var(--success)', fontWeight: 600 }}>🔢 {item.totalReps}</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`community-like-btn${item.kudosByMe ? ' liked' : ''}`}
                        onClick={() => handleKudos(item)}
                        aria-pressed={Boolean(item.kudosByMe)}
                      >
                        <span>🔥</span>
                        <span>{t('Social.Kudos') || 'Kudos'}</span>
                        <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{item.kudosCount || 0}</strong>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: WEEKLY LEADERBOARD */}
          {activeTab === 'rankings' && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
                <div>
                  <h2 style={{ fontSize: '1.08rem', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <TrophyIcon size={18} style={{ color: '#f59e0b' }} />
                    <span>{t('Social.LeaderboardTitle') || 'Weekly Friends Ranking'}</span>
                  </h2>
                  <p style={{ fontSize: '.8rem', color: 'var(--text-3)', margin: '3px 0 0' }}>
                    {t('Social.LeaderboardSubtitle') || 'Monday to today · Only friends who share stats appear here'}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    { id: 'minutes', label: t('Social.MetricMinutes') || 'Minutes' },
                    { id: 'sessions', label: t('Social.MetricSessions') || 'Sessions' },
                    { id: 'streak', label: t('Tracking.Streak') || 'Streak' }
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`period-pill ${rankMetric === m.id ? 'active' : ''}`}
                      onClick={() => setRankMetric(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {rankedRows.map((row) => (
                  <div
                    key={row.userId}
                    className={`leaderboard-row${row.isMe ? ' is-me' : ''}`}
                  >
                    <div className="leaderboard-rank">{row.medal}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                        <Link to={`/profile/${encodeURIComponent(row.handle)}`} className="community-author-link">
                          {row.pictureUrl ? (
                            <img src={row.pictureUrl} alt="" className="community-author-avatar" />
                          ) : (
                            <span className="community-author-avatar-fallback">{(row.displayName || 'A').charAt(0).toUpperCase()}</span>
                          )}
                          <span style={{ color: 'var(--text)', fontWeight: 700 }}>{row.displayName}</span>
                          <span style={{ color: 'var(--text-3)' }}>@{row.handle}</span>
                        </Link>
                        <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--primary-text)' }}>
                          {rankMetric === 'minutes'
                            ? `${row.metricValue}m`
                            : rankMetric === 'streak'
                            ? `🔥 ${row.metricValue}d`
                            : `${row.metricValue}`}
                        </strong>
                      </div>
                      <div className="progress-track" style={{ height: 7 }}>
                        <div className="progress-fill overall" style={{ width: `${row.barPct}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {rankedRows.length <= 1 && (
                <div
                  style={{
                    marginTop: 16,
                    padding: '14px 16px',
                    borderRadius: 'var(--radius)',
                    border: '1px dashed var(--border-hover)',
                    background: 'var(--surface-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap'
                  }}
                >
                  <span style={{ fontSize: '.86rem', color: 'var(--text-2)' }}>
                    {t('Social.SoloRankCta') || 'Invite 1 friend to start your weekly leaderboard competition.'}
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <a
                      href={inviteLinks.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-primary btn-sm"
                    >
                      <MessageCircleIcon size={14} />
                      <span>{t('Social.InviteWhatsApp') || 'Invite via WhatsApp'}</span>
                    </a>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActiveTab('friends')}>
                      <UsersIcon size={14} />
                      <span>{t('Social.InviteFriendsCta') || 'Invite Friends'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FRIENDS, SEARCH & INVITATIONS (WhatsApp + Email + Link) */}
          {activeTab === 'friends' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {/* Invite a Friend via WhatsApp, Email, or Link */}
              <div className="card">
                <h2 style={{ fontSize: '1.05rem', marginBottom: 4 }}>
                  🎉 {t('Social.InviteCardTitle') || 'Invite friends to JSCTrainer'}
                </h2>
                <p style={{ fontSize: '.84rem', color: 'var(--text-2)', marginBottom: 12 }}>
                  {t('Social.InviteCardDesc') || 'Share your personal link via WhatsApp or invite by email. If they already have an account, we send the friend request automatically!'}
                </p>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                  <a
                    href={inviteLinks.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                    style={{ background: '#25D366', borderColor: '#25D366', color: '#052e16', fontWeight: 700 }}
                  >
                    <MessageCircleIcon size={14} />
                    <span>{t('Social.InviteWhatsApp') || 'Invite via WhatsApp'}</span>
                    <ExternalLinkIcon size={13} />
                  </a>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopyInvite}>
                    {copiedInvite ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
                    <span>{copiedInvite ? (t('Common.Done') || 'Copied') : (t('Social.CopyInviteLink') || 'Copy Invite Link')}</span>
                  </button>
                </div>

                <form onSubmit={handleInviteByEmail} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="email"
                    className="form-input"
                    style={{ flex: '1 1 220px' }}
                    value={inviteEmail}
                    placeholder={t('Social.InviteEmailPlaceholder') || 'friend@email.com (checks account or opens email)'}
                    onChange={(e) => setInviteEmail(e.target.value)}
                  />
                  <button type="submit" className="btn btn-secondary btn-sm" disabled={sendingInvite}>
                    <MailIcon size={14} />
                    <span>{sendingInvite ? '...' : (t('Social.InviteEmailBtn') || 'Invite by Email')}</span>
                  </button>
                </form>
              </div>

              {/* Search by @handle */}
              <div className="card">
                <h2 style={{ fontSize: '1.02rem', marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <SearchIcon size={16} style={{ color: 'var(--primary-text)' }} />
                  <span>{t('Social.SearchTitle') || 'Find friends by @handle'}</span>
                </h2>
                <input
                  type="text"
                  className="form-input"
                  value={userSearch}
                  placeholder={t('Social.SearchPlaceholder') || 'Type @handle or name (min 2 chars)...'}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
                {searching && (
                  <p style={{ fontSize: '.82rem', color: 'var(--text-3)', marginTop: 8 }}>
                    {t('Social.SearchingUsers') || 'Searching users…'}
                  </p>
                )}
                {!searching && userSearch.trim().length >= 2 && searchResults.length === 0 && (
                  <p style={{ fontSize: '.82rem', color: 'var(--text-3)', marginTop: 8 }}>
                    {t('Social.NoUsersFound') || 'No users found with that @handle or name.'}
                  </p>
                )}
                {searchResults.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                    {searchResults.map((u) => (
                      <div key={u.userId} className="routine-row" style={{ padding: '10px 12px' }}>
                        <Link to={`/profile/${encodeURIComponent(u.handle)}`} className="community-author-link">
                          {u.pictureUrl ? (
                            <img src={u.pictureUrl} alt="" className="community-author-avatar" />
                          ) : (
                            <span className="community-author-avatar-fallback">{(u.displayName || 'A').charAt(0).toUpperCase()}</span>
                          )}
                          <span style={{ color: 'var(--text)', fontWeight: 700 }}>{u.displayName}</span>
                          <span>@{u.handle}</span>
                        </Link>
                        <div>
                          {u.friendshipStatus === 'accepted' ? (
                            <span className="section-level-badge" style={{ color: '#10b981' }}>✓ {t('Social.FriendsBadge') || 'Friends'}</span>
                          ) : u.friendshipStatus === 'pending_sent' ? (
                            <span className="section-level-badge">{t('Social.PendingBadge') || 'Pending'}</span>
                          ) : u.friendshipStatus === 'pending_received' ? (
                            <button type="button" className="btn btn-primary btn-xs" onClick={() => handleRespond(u.friendshipId, 'accept')}>
                              {t('Social.AcceptBtn') || 'Accept'}
                            </button>
                          ) : (
                            <button type="button" className="btn btn-primary btn-xs" onClick={() => handleAddByHandle(u.handle)}>
                              + {t('Social.AddFriendBtn') || 'Add Friend'}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Incoming Requests */}
              {friendsData.incoming.length > 0 && (
                <div className="card">
                  <h2 style={{ fontSize: '1.02rem', marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <BellIcon size={16} style={{ color: 'var(--primary-text)' }} />
                    <span>{t('Social.IncomingRequests') || 'Friend Requests'} ({friendsData.incoming.length})</span>
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {friendsData.incoming.map((req) => (
                      <div key={req.friendshipId} className="routine-row" style={{ padding: '10px 12px' }}>
                        <Link to={`/profile/${encodeURIComponent(req.handle)}`} className="community-author-link">
                          <span style={{ color: 'var(--text)', fontWeight: 700 }}>{req.displayName}</span>
                          <span>@{req.handle}</span>
                        </Link>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn btn-primary btn-xs" onClick={() => handleRespond(req.friendshipId, 'accept')}>
                            ✓ {t('Social.AcceptBtn') || 'Accept'}
                          </button>
                          <button type="button" className="btn btn-ghost btn-xs" onClick={() => handleRespond(req.friendshipId, 'decline')}>
                            {t('Social.DeclineBtn') || 'Decline'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Accepted Friends List */}
              <div className="card">
                <h2 style={{ fontSize: '1.02rem', marginBottom: 10, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <UsersIcon size={16} style={{ color: 'var(--primary-text)' }} />
                  <span>{t('Social.MyFriends') || 'My Friends'} ({friendsData.friends.length})</span>
                </h2>
                {friendsData.friends.length === 0 ? (
                  <p style={{ fontSize: '.85rem', color: 'var(--text-3)', margin: 0 }}>
                    {t('Social.NoFriendsYet') || 'No friends yet — search by @handle or send your invite link via WhatsApp/email above.'}
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {friendsData.friends.map((fr) => (
                      <div key={fr.friendshipId} className="routine-row" style={{ padding: '10px 12px' }}>
                        <Link to={`/profile/${encodeURIComponent(fr.handle)}`} className="community-author-link">
                          {fr.pictureUrl ? (
                            <img src={fr.pictureUrl} alt="" className="community-author-avatar" />
                          ) : (
                            <span className="community-author-avatar-fallback">{(fr.displayName || 'A').charAt(0).toUpperCase()}</span>
                          )}
                          <span style={{ color: 'var(--text)', fontWeight: 700 }}>{fr.displayName}</span>
                          <span>@{fr.handle}</span>
                        </Link>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <Link to={`/profile/${encodeURIComponent(fr.handle)}`} className="btn btn-ghost btn-xs">
                            <FlameIcon size={13} />
                            <span>{t('Social.ViewStatsBtn') || 'Stats & Badges'}</span>
                          </Link>
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => setConfirmRemoveFriend(fr)}
                            title={t('Social.RemoveFriend') || 'Remove friend'}
                            aria-label={`${t('Social.RemoveFriend') || 'Remove friend'} @${fr.handle}`}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: DIRECT ROUTINE INBOX */}
          {activeTab === 'inbox' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {inbox.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">📩</div>
                  <p style={{ fontWeight: 600, color: 'var(--text)' }}>
                    {t('Social.EmptyInboxTitle') || 'No received routines'}
                  </p>
                  <p style={{ fontSize: '.86rem' }}>
                    {t('Social.EmptyInboxDesc') || 'When a friend sends you a routine via Share → Send to Friend, it will appear right here.'}
                  </p>
                </div>
              ) : (
                inbox.map((item) => (
                  <div key={item.id} className="card" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <Link to={`/profile/${encodeURIComponent(item.fromHandle)}`} className="community-author-link">
                        <span>📩 {t('Social.From') || 'From'} @{item.fromHandle}</span>
                      </Link>
                      {item.status === 'unread' && (
                        <span className="section-level-badge" style={{ color: 'var(--primary-text)' }}>
                          {t('Social.NewBadge') || 'New'}
                        </span>
                      )}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: 4 }}>{item.title}</div>
                    {item.message && (
                      <p style={{ fontSize: '.86rem', color: 'var(--text-2)', margin: '0 0 8px', fontStyle: 'italic' }}>
                        “{item.message}”
                      </p>
                    )}
                    <div className="play-card-meta" style={{ marginBottom: 12 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ClockIcon size={13} /> {formatDuration(item.durationSec)}
                      </span>
                      <span>{item.intervalCount} {t('Manage.IntervalCount')}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-glow btn-sm"
                        onClick={() => navigate(`/playback/dm:${item.id}`)}
                      >
                        <PlayIcon size={14} />
                        <span>{t('PlayToday.Start')}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={importingId === item.id}
                        onClick={() => handleImportInbox(item)}
                      >
                        <CopyIcon size={14} />
                        <span>{importingId === item.id ? '...' : (t('Share.ImportBtn') || 'Import to My Routines')}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setPreviewInboxItem(item)}
                      >
                        <EyeIcon size={14} />
                        <span>{t('Social.PreviewBtn') || 'Preview'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={t('Social.DismissInboxLabel') || 'Dismiss received routine'}
                        title={t('Social.DismissInboxLabel') || 'Dismiss received routine'}
                        onClick={() => handleDismissInbox(item)}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}

      {confirmRemoveFriend && (
        <Modal
          title={t('Social.RemoveConfirmTitle') || 'Remove friend?'}
          size="sm"
          onClose={() => setConfirmRemoveFriend(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmRemoveFriend(null)}>
                {t('CreateEdit.Cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleRemoveFriend(confirmRemoveFriend.friendshipId)}
              >
                {t('Social.RemoveFriend') || 'Remove friend'}
              </button>
            </>
          }
        >
          <div className="modal-body">
            <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '.9rem' }}>
              {t('Social.RemoveConfirmBody', { name: confirmRemoveFriend.displayName || `@${confirmRemoveFriend.handle}` }) ||
                `Remove ${confirmRemoveFriend.displayName || `@${confirmRemoveFriend.handle}`} from your friends list? You will no longer see each other’s feed or weekly ranking.`}
            </p>
          </div>
        </Modal>
      )}

      {previewInboxItem && (
        <Modal
          title={previewInboxItem.title}
          subtitle={`${t('Social.From') || 'From'} @${previewInboxItem.fromHandle} · ${formatDuration(previewInboxItem.durationSec)}`}
          size="md"
          onClose={() => setPreviewInboxItem(null)}
          closeLabel={t('Common.Close') || 'Close'}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPreviewInboxItem(null)}>
                {t('Common.Close') || 'Close'}
              </button>
              <button
                type="button"
                className="btn btn-glow"
                onClick={() => {
                  const id = previewInboxItem.id;
                  setPreviewInboxItem(null);
                  navigate(`/playback/dm:${id}`);
                }}
              >
                <PlayIcon size={15} />
                <span>{t('PlayToday.Start')}</span>
              </button>
            </>
          }
        >
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '55dvh', overflowY: 'auto' }}>
            {previewInboxItem.message && (
              <p style={{ fontSize: '.86rem', color: 'var(--text-2)', margin: '0 0 8px', fontStyle: 'italic' }}>
                “{previewInboxItem.message}”
              </p>
            )}
            {flattenRoutineItems(previewInboxItem.snapshot || {}).map((iv, idx) => (
              <div key={(iv.id || idx) + '_' + idx} className="routine-row" style={{ padding: '8px 12px' }}>
                <span style={{ fontSize: '.86rem', fontWeight: 600 }}>
                  {idx + 1}. {iv.description || iv.type}
                </span>
                <span className="timer-digits" style={{ fontSize: '.84rem', color: 'var(--primary-text)', fontWeight: 700 }}>
                  {iv.unit === 'minutes' ? `${iv.duration}m` : `${iv.duration}s`}
                </span>
              </div>
            ))}
          </div>
        </Modal>
      )}

      <AdBanner placement="library" />
    </div>
  );
}
