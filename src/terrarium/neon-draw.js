// 雙層發光霓虹線稿繪圖工具
// 設計思路對應 m5-aquarium 的 neon.h / line_art：先畫暗光暈外框，再疊亮核心線條

export function neonStroke(ctx, palette, drawPath, width = 1.8, alpha = 1.0) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 外層暗色光暈
  ctx.globalAlpha = alpha * 0.65;
  ctx.strokeStyle = palette.glow;
  ctx.lineWidth = width * 2.8;
  ctx.shadowColor = palette.core;
  ctx.shadowBlur = width * 5.5;
  ctx.beginPath();
  drawPath(ctx);
  ctx.stroke();

  // 內層高亮度核心線
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = width;
  ctx.shadowColor = palette.core;
  ctx.shadowBlur = width * 2.2;
  ctx.beginPath();
  drawPath(ctx);
  ctx.stroke();

  ctx.restore();
}

export function neonLine(ctx, palette, x1, y1, x2, y2, width = 1.6, alpha = 1.0) {
  neonStroke(ctx, palette, (c) => {
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
  }, width, alpha);
}

export function neonCircle(ctx, palette, x, y, r, width = 1.6, alpha = 1.0) {
  neonStroke(ctx, palette, (c) => {
    c.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  }, width, alpha);
}

export function neonDot(ctx, palette, x, y, r = 2.2, alpha = 1.0) {
  ctx.save();
  ctx.globalAlpha = alpha * 0.55;
  ctx.fillStyle = palette.glow;
  ctx.shadowColor = palette.core;
  ctx.shadowBlur = r * 4.5;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = alpha;
  ctx.fillStyle = palette.core;
  ctx.shadowBlur = r * 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function neonPoly(ctx, palette, pts, closed = true, width = 1.6, alpha = 1.0) {
  if (!pts || pts.length < 2) return;
  neonStroke(ctx, palette, (c) => {
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      c.lineTo(pts[i][0], pts[i][1]);
    }
    if (closed) c.closePath();
  }, width, alpha);
}
