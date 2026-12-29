/**
 * Zero-Dependency HTML Canvas Renderer for Shareable Achievement PNG Cards (1080x1350)
 * Works 100% offline with Web Share API (mobile native share) + desktop PNG download fallback.
 */

const THEME_PALETTES = {
  obsidian: { bg1: '#0b0c18', bg2: '#171333', accent: '#6c63ff', accent2: '#2dd4bf', card: 'rgba(255,255,255,0.06)' },
  cyber: { bg1: '#050814', bg2: '#12183a', accent: '#00f2fe', accent2: '#ff007f', card: 'rgba(255,255,255,0.07)' },
  emerald: { bg1: '#04120e', bg2: '#092e24', accent: '#10b981', accent2: '#34d399', card: 'rgba(255,255,255,0.06)' },
  sunset: { bg1: '#140914', bg2: '#341326', accent: '#f59e0b', accent2: '#f43f5e', card: 'rgba(255,255,255,0.06)' },
  light: { bg1: '#0f172a', bg2: '#1e1b4b', accent: '#6366f1', accent2: '#ec4899', card: 'rgba(255,255,255,0.08)' }
};

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxWidth, maxLines = 2) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

export async function renderAchievementCardBlob(model, { theme = 'obsidian' } = {}) {
  if (typeof document === 'undefined') {
    throw new Error('Canvas rendering requires a browser document.');
  }
  const palette = THEME_PALETTES[theme] || THEME_PALETTES.obsidian;
  const W = 1080;
  const H = 1350;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Rich gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, palette.bg1);
  bg.addColorStop(1, palette.bg2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle glow orbs
  const orb1 = ctx.createRadialGradient(180, 220, 20, 180, 220, 420);
  orb1.addColorStop(0, `${palette.accent}44`);
  orb1.addColorStop(1, 'transparent');
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, W, H);

  const orb2 = ctx.createRadialGradient(900, 1100, 20, 900, 1100, 460);
  orb2.addColorStop(0, `${palette.accent2}33`);
  orb2.addColorStop(1, 'transparent');
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, W, H);

  // Outer sleek frame
  drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 44);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header brand + date
  ctx.fillStyle = palette.accent;
  ctx.font = '800 34px Outfit, system-ui, -apple-system, sans-serif';
  ctx.fillText(`⚡ ${model.brand || 'JSCTrainer'}`, 108, 146);

  if (model.dateLabel) {
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '600 28px Outfit, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(model.dateLabel, W - 108, 146);
    ctx.textAlign = 'left';
  }

  // Kicker pill
  let y = 240;
  ctx.font = '700 26px Outfit, system-ui, -apple-system, sans-serif';
  const kickerText = model.kicker || 'WORKOUT COMPLETED';
  const kickerW = Math.min(W - 216, ctx.measureText(kickerText).width + 52);
  drawRoundedRect(ctx, 108, y, kickerW, 56, 28);
  ctx.fillStyle = `${palette.accent}2e`;
  ctx.fill();
  ctx.strokeStyle = `${palette.accent}88`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(kickerText, 134, y + 37);
  y += 108;

  // Routine / Activity Title
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 72px Outfit, system-ui, -apple-system, sans-serif';
  const titleLines = wrapTextLines(ctx, model.title, W - 216, 2);
  for (const line of titleLines) {
    ctx.fillText(line, 108, y);
    y += 86;
  }

  // Peak Celebration Badge (optional)
  if (model.badgeText) {
    y += 12;
    ctx.font = '700 30px Outfit, system-ui, -apple-system, sans-serif';
    const badgeLines = wrapTextLines(ctx, `🏆 ${model.badgeText}`, W - 256, 2);
    const boxH = badgeLines.length * 42 + 34;
    drawRoundedRect(ctx, 108, y, W - 216, boxH, 24);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#6ee7b7';
    let by = y + 48;
    for (const bl of badgeLines) {
      ctx.fillText(bl, 136, by);
      by += 42;
    }
    y += boxH + 40;
  } else {
    y += 32;
  }

  // Stats Grid (2x2)
  const stats = Array.isArray(model.stats) ? model.stats : [];
  const cardGap = 28;
  const colW = (W - 216 - cardGap) / 2;
  const cardH = 220;
  const gridStartY = Math.max(y, 600);

  stats.forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = 108 + col * (colW + cardGap);
    const cy = gridStartY + row * (cardH + cardGap);

    drawRoundedRect(ctx, cx, cy, colW, cardH, 30);
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.font = '700 24px Outfit, system-ui, -apple-system, sans-serif';
    ctx.fillText(st.label, cx + 34, cy + 56);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px Outfit, system-ui, -apple-system, sans-serif';
    ctx.fillText(st.value, cx + 34, cy + 134);

    if (st.sub) {
      ctx.fillStyle = '#34d399';
      ctx.font = '700 26px Outfit, system-ui, -apple-system, sans-serif';
      ctx.fillText(st.sub, cx + 34, cy + 182);
    }
  });

  // Footer strip
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(108, H - 170);
  ctx.lineTo(W - 108, H - 170);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '600 28px Outfit, system-ui, -apple-system, sans-serif';
  ctx.fillText(model.footerText || 'JSCTrainer', 108, H - 110);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to generate PNG blob.'));
      },
      'image/png',
      0.95
    );
  });
}

export async function shareOrDownloadAchievementCard(model, { theme = 'obsidian' } = {}) {
  const blob = await renderAchievementCardBlob(model, { theme });
  const slug = String(model.title || 'session')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);
  const fileName = `jsctrainer_${slug || 'achievement'}.png`;

  if (typeof File !== 'undefined' && typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${model.title} — JSCTrainer`,
          text: model.badgeText || model.footerText
        });
        return { method: 'share' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { method: 'cancelled' };
      }
      // Fall through to PNG download if share fails
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { method: 'download' };
}
