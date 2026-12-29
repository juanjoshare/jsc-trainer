import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getAuthToken } from '../api';
import { useConfig } from '../contexts/ConfigContext';
import { generateQrSvgString } from '../utils/qrCodeSvg';
import { buildRoutineExportPackage, downloadTextFile } from '../utils/routineTransfer';
import { sanitizeRoutineForCommunity, inferDisciplineFromRoutine } from '../utils/socialCommunity';
import {
  getMySocialProfile,
  publishRoutineToCommunity,
  unpublishRoutineFromCommunity
} from '../services/socialApi';
import { listFriends, sendRoutineToFriend } from '../services/friendsApi';
import Modal from './Modal';
import { DownloadIcon, ImageIcon, CheckIcon, CopyIcon } from './Icons';

function encodeOfflineShare(routine) {
  const compact = {
    name: routine.name,
    description: routine.description || '',
    activity: routine.activity || null,
    difficulty: routine.difficulty || 'intermediate',
    tags: routine.tags || [],
    items: (routine.items || []).map((it) =>
      it.itemType === 'section'
        ? it
        : { ...it, images: [] }
    )
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export default function ShareRoutineModal({ routine, onClose, showToast }) {
  const { t } = useConfig();
  const [shareUrl, setShareUrl] = useState('');
  const [creatingLink, setCreatingLink] = useState(true);
  const [copied, setCopied] = useState(false);
  const [communityDiscipline, setCommunityDiscipline] = useState(() => inferDisciplineFromRoutine(routine));
  const [isPublished, setIsPublished] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [friends, setFriends] = useState([]);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [directMessage, setDirectMessage] = useState('');
  const [sendingDirect, setSendingDirect] = useState(false);

  useEffect(() => {
    if (!getAuthToken() || !routine?.id) return;
    getMySocialProfile()
      .then((data) => {
        const ids = Array.isArray(data?.publishedRoutineIds) ? data.publishedRoutineIds : [];
        setIsPublished(ids.includes(routine.id));
      })
      .catch(() => {});
    listFriends()
      .then((data) => {
        const list = Array.isArray(data?.friends) ? data.friends : [];
        setFriends(list);
        if (list.length > 0) setSelectedFriendId((prev) => prev || list[0].userId);
      })
      .catch(() => {});
  }, [routine?.id]);

  const handleSendToFriend = async (e) => {
    e.preventDefault();
    if (!selectedFriendId) return;
    setSendingDirect(true);
    try {
      const sanitizedPayload = sanitizeRoutineForCommunity(routine, { discipline: communityDiscipline });
      await sendRoutineToFriend({
        toUserId: selectedFriendId,
        message: directMessage.trim().slice(0, 200),
        sanitizedPayload
      });
      setDirectMessage('');
      if (showToast) showToast(t('Social.RoutineSentSuccess') || 'Routine sent to your friend!', 'success');
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not send routine.', 'error');
    } finally {
      setSendingDirect(false);
    }
  };

  const handlePublishCommunity = async () => {
    setPublishing(true);
    try {
      const payload = sanitizeRoutineForCommunity(routine, { discipline: communityDiscipline });
      await publishRoutineToCommunity(payload);
      setIsPublished(true);
      if (showToast) showToast(t('Community.PublishedSuccess') || 'Routine published to Community!', 'success');
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not publish routine.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublishCommunity = async () => {
    setPublishing(true);
    try {
      await unpublishRoutineFromCommunity({ sourceRoutineId: routine.id });
      setIsPublished(false);
      if (showToast) showToast(t('Community.UnpublishedSuccess') || 'Routine removed from Community.', 'success');
    } catch (err) {
      if (showToast) showToast(err.message || 'Could not unpublish routine.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  useEffect(() => {
    let active = true;
    const createLink = async () => {
      setCreatingLink(true);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://jsctrainer.app';
      const token = getAuthToken();

      if (token) {
        try {
          const pkg = buildRoutineExportPackage(routine).routine;
          let res = await fetch('/api/share', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({ routine: pkg })
          });
          if (res.status === 404) {
            res = await fetch('/api/share.ashx', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({ routine: pkg })
            });
          }
          if (res.ok) {
            const data = await res.json();
            if (active && data?.shareCode) {
              setShareUrl(`${origin}/shared/${data.shareCode}`);
              setCreatingLink(false);
              return;
            }
          }
        } catch {
          // fallback to inline link below
        }
      }

      if (active) {
        try {
          const encoded = encodeOfflineShare(routine);
          setShareUrl(`${origin}/shared?d=${encoded}`);
        } catch {
          setShareUrl(`${origin}/shared`);
        }
        setCreatingLink(false);
      }
    };

    createLink();
    return () => {
      active = false;
    };
  }, [routine]);

  const qrSvg = useMemo(() => {
    if (!shareUrl) return '';
    try {
      return generateQrSvgString(shareUrl, { sizePx: 210 });
    } catch {
      return '';
    }
  }, [shareUrl]);

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (showToast) showToast(t('Share.LinkCopied') || 'Share link copied!', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const handleDownloadJson = () => {
    const pkg = buildRoutineExportPackage(routine);
    const safeName = (routine.name || 'routine').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadTextFile(JSON.stringify(pkg, null, 2), `${safeName}.json`, 'application/json');
    if (showToast) showToast(t('Share.JsonDownloaded') || 'JSON exported!', 'success');
  };

  const handleDownloadQr = () => {
    if (!qrSvg) return;
    const safeName = (routine.name || 'routine').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadTextFile(qrSvg, `${safeName}_qr.svg`, 'image/svg+xml');
  };

  return (
    <Modal
      title={t('Share.Title') || 'Share Routine'}
      subtitle={routine.name}
      size="md"
      onClose={onClose}
      closeLabel={t('Common.Close') || 'Close'}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadJson}>
              <DownloadIcon size={15} />
              <span>JSON</span>
            </button>
            {qrSvg && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleDownloadQr}>
                <ImageIcon size={15} />
                <span>{t('Share.SaveQr') || 'Save QR'}</span>
              </button>
            )}
          </div>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t('Common.Done') || 'Done'}
          </button>
        </div>
      }
    >
      <div className="modal-body" style={{ textAlign: 'center' }}>
        <div className="form-group" style={{ textAlign: 'left' }}>
          <label className="form-label" htmlFor="share-link-input">{t('Share.LinkLabel') || 'Share Link'}</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="share-link-input"
              type="text"
              readOnly
              className="form-input"
              value={creatingLink ? (t('Share.Generating') || 'Generating link...') : shareUrl}
              onClick={(e) => e.target.select()}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCopy} disabled={!shareUrl}>
              {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
              <span>{copied ? (t('Common.Done') || 'Copied') : (t('Share.Copy') || 'Copy')}</span>
            </button>
          </div>
        </div>

        {qrSvg ? (
          <div style={{ margin: '18px auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <div
              style={{ background: '#ffffff', padding: 12, borderRadius: 12, display: 'inline-block', border: '1px solid var(--border)' }}
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <span style={{ fontSize: '.78rem', color: 'var(--text-3)' }}>
              {t('Share.QrHint') || 'Scan this QR code to open and import this routine'}
            </span>
          </div>
        ) : (
          <p style={{ fontSize: '.82rem', color: 'var(--text-3)', margin: '14px 0' }}>
            {t('Share.QrTooLong') || 'Use JSON export or short online link for large routines with embedded images.'}
          </p>
        )}

        {/* Send Directly to a Friend Section */}
        <div
          style={{
            marginTop: 18,
            paddingTop: 16,
            borderTop: '1px solid var(--border)',
            textAlign: 'left'
          }}
        >
          <strong style={{ fontSize: '.92rem', display: 'block', marginBottom: 6 }}>
            📩 {t('Social.SendToFriendTitle') || 'Send directly to a Friend'}
          </strong>
          {friends.length === 0 ? (
            <p style={{ fontSize: '.78rem', color: 'var(--text-3)', margin: 0, lineHeight: 1.45 }}>
              {t('Social.SendToFriendEmpty') || 'Add friends first to send routines directly to their inbox.'}{' '}
              <Link to="/social?tab=friends" onClick={onClose} style={{ color: 'var(--primary-text)', fontWeight: 600 }}>
                {t('Social.InviteFriendsCta') || 'Invite Friends'} →
              </Link>
            </p>
          ) : (
            <form onSubmit={handleSendToFriend} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  aria-label={t('Social.SelectFriend') || 'Friend'}
                  className="form-select"
                  style={{ flex: '1 1 160px', fontSize: '.84rem' }}
                  value={selectedFriendId}
                  onChange={(e) => setSelectedFriendId(e.target.value)}
                >
                  {friends.map((fr) => (
                    <option key={fr.userId} value={fr.userId}>
                      {fr.displayName} (@{fr.handle})
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn btn-primary btn-sm" disabled={sendingDirect || !selectedFriendId}>
                  {sendingDirect ? '...' : (t('Social.SendRoutineBtn') || 'Send Routine')}
                </button>
              </div>
              <input
                type="text"
                className="form-input"
                maxLength={200}
                style={{ fontSize: '.82rem' }}
                value={directMessage}
                placeholder={t('Social.DirectMessagePlaceholder') || 'Optional note (e.g. Try this warmup at 110 BPM!)'}
                onChange={(e) => setDirectMessage(e.target.value)}
              />
            </form>
          )}
        </div>

        {/* Publish to Community Section */}
        <div
          style={{
            marginTop: 18,
            paddingTop: 16,
            borderTop: '1px solid var(--border)',
            textAlign: 'left'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <strong style={{ fontSize: '.92rem' }}>
              🌍 {t('Community.PublishTitle') || 'Publish to Community Library'}
            </strong>
            {isPublished && (
              <span className="section-level-badge" style={{ color: '#10b981' }}>
                ✓ {t('Community.PublishedBadge') || 'Published'}
              </span>
            )}
          </div>
          <p style={{ fontSize: '.78rem', color: 'var(--text-3)', margin: '0 0 10px', lineHeight: 1.4 }}>
            {t('Community.PublishHint') ||
              'Share a clean public copy (without your private schedule or personal images) so others can discover and clone it.'}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              aria-label={t('Focus.ActiveLabel') || 'Discipline'}
              className="form-select"
              style={{ flex: '1 1 150px', fontSize: '.84rem' }}
              value={communityDiscipline}
              onChange={(e) => setCommunityDiscipline(e.target.value)}
            >
              <option value="fitness">⚡ {t('Focus.Fitness') || 'Fitness & HIIT'}</option>
              <option value="music">🎸 {t('Focus.Music') || 'Music & Guitar'}</option>
              <option value="focus">🌬️ {t('Focus.MobilityFocus') || 'Mobility & Focus'}</option>
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={publishing}
              onClick={handlePublishCommunity}
            >
              {publishing
                ? '...'
                : isPublished
                ? (t('Community.UpdatePublishedBtn') || 'Update in Community')
                : (t('Community.PublishBtn') || 'Publish to Community')}
            </button>
            {isPublished && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={publishing}
                onClick={handleUnpublishCommunity}
              >
                {t('Community.UnpublishBtn') || 'Unpublish'}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

