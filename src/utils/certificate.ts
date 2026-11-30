import type { CertConfig } from '../types';

export interface CertThemePalette {
  id: CertConfig['theme'];
  label: string;
  bg: string;
  cardBg: string;
  accent: string;
  text: string;
  muted: string;
  sealBg: string;
}

export const CERT_THEMES: Record<CertConfig['theme'], CertThemePalette> = {
  black: {
    id: 'black',
    label: 'Obsidian Gold',
    bg: '#0B0D12',
    cardBg: '#12161F',
    accent: '#D4AF37',
    text: '#F7F8FA',
    muted: '#9CA3AF',
    sealBg: '#1B202C',
  },
  navy: {
    id: 'navy',
    label: 'Royal Navy',
    bg: '#091529',
    cardBg: '#0F1E38',
    accent: '#E2BA4B',
    text: '#F4F7FB',
    muted: '#A3B3CA',
    sealBg: '#15294A',
  },
  emerald: {
    id: 'emerald',
    label: 'Institutional Emerald',
    bg: '#071C17',
    cardBg: '#0C2821',
    accent: '#DFB955',
    text: '#F3FAF7',
    muted: '#9AB8AE',
    sealBg: '#11372E',
  },
  burgundy: {
    id: 'burgundy',
    label: 'Imperial Burgundy',
    bg: '#1E0B10',
    cardBg: '#2B1017',
    accent: '#E2BD59',
    text: '#FAF4F5',
    muted: '#C6A3AB',
    sealBg: '#3A161F',
  },
  ivory: {
    id: 'ivory',
    label: 'Classic Ivory',
    bg: '#F7F3E9',
    cardBg: '#FFFDF8',
    accent: '#A9821E',
    text: '#171A21',
    muted: '#5D6472',
    sealBg: '#EFE7D2',
  },
};

export const CERT_FONTS = [
  'Cinzel',
  'Playfair Display',
  'Cormorant Garamond',
  'Montserrat',
  'Great Vibes',
  'Allura',
  'Dancing Script',
  'Pinyon Script',
];

export async function ensureCertFontsLoaded(_fonts: string[]): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await document.fonts.ready;
    } catch {
      // Non-fatal
    }
  }
}

function certTitleFontStack(pref: string): string {
  return `"${pref}", 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, 'Times New Roman', serif`;
}

function certScriptFontStack(pref: string): string {
  return `"${pref}", 'Brush Script MT', 'Segoe Script', 'Apple Chancery', 'Snell Roundhand', Georgia, cursive`;
}

function certBodyFontStack(pref: string): string {
  return `"${pref}", system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;
}

export interface DrawCertPayload {
  recipientName: string;
  programName: string;
  certNumber: string;
  certDate: string;
  studentId: string;
  themeOverride?: CertConfig['theme'];
}

export async function drawCertificateCanvas(
  canvas: HTMLCanvasElement,
  payload: DrawCertPayload,
  certCfg: CertConfig
): Promise<void> {
  const titleFont = certTitleFontStack(certCfg.titleFont || 'Cinzel');
  const nameFont = certScriptFontStack(certCfg.nameFont || 'Great Vibes');
  const bodyFont = certBodyFontStack(certCfg.bodyFont || 'Montserrat');

  await ensureCertFontsLoaded([certCfg.titleFont, certCfg.nameFont, certCfg.bodyFont]);

  const width = 1600;
  const height = 1131;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const themeKey = payload.themeOverride || certCfg.theme || 'black';
  const palette = CERT_THEMES[themeKey] || CERT_THEMES.black;

  const bg = certCfg.bgColor || palette.bg;
  const accent = certCfg.accentColor || palette.accent;
  const textColor = certCfg.textColor || palette.text;
  const mutedColor = palette.muted;

  // Base background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle radial sheen
  const grad = ctx.createRadialGradient(width / 2, height * 0.42, 80, width / 2, height * 0.5, width * 0.7);
  grad.addColorStop(0, themeKey === 'ivory' ? 'rgba(212,175,55,0.08)' : 'rgba(212,175,55,0.10)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Outer luxury double border
  ctx.strokeStyle = accent;
  ctx.lineWidth = 5;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  ctx.lineWidth = 1.5;
  ctx.strokeRect(58, 58, width - 116, height - 116);

  // Corner geometric accents
  const corners: [number, number, number, number][] = [
    [58, 58, 1, 1],
    [width - 58, 58, -1, 1],
    [58, height - 58, 1, -1],
    [width - 58, height - 58, -1, -1],
  ];
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * 48);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * 48, cy);
    ctx.stroke();
  }

  ctx.textAlign = 'center';

  // Issuer Eyebrow
  ctx.fillStyle = accent;
  ctx.font = `700 22px ${bodyFont}`;
  ctx.fillText(
    (certCfg.issuerTitle || 'VRSTRADE TRADING ACADEMY').toUpperCase(),
    width / 2,
    145
  );

  // Main Certificate Heading
  ctx.fillStyle = textColor;
  ctx.font = `700 64px ${titleFont}`;
  ctx.fillText('CERTIFICATE OF COMPLETION', width / 2, 238);

  // Divider bar
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 210, 272);
  ctx.lineTo(width / 2 + 210, 272);
  ctx.stroke();

  // Citation intro
  ctx.fillStyle = mutedColor;
  ctx.font = `500 24px ${bodyFont}`;
  ctx.fillText('THIS IS TO PROUDLY CERTIFY THAT', width / 2, 352);

  // Recipient Name
  const name = (payload.recipientName || 'VRSTRADE Graduate').trim();
  const nameSize = name.length > 26 ? 78 : 98;
  ctx.fillStyle = accent;
  ctx.font = `400 ${nameSize}px ${nameFont}`;
  ctx.fillText(name, width / 2, 478);

  // Underline under name
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 360, 514);
  ctx.lineTo(width / 2 + 360, 514);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Achievement Body
  ctx.fillStyle = textColor;
  ctx.font = `400 26px ${bodyFont}`;
  ctx.fillText(
    'has successfully completed all coursework, market structure evaluation, and risk-management training for',
    width / 2,
    588
  );

  // Program Title
  ctx.fillStyle = textColor;
  ctx.font = `700 40px ${titleFont}`;
  ctx.fillText((payload.programName || 'Zero to Pro Mentorship').toUpperCase(), width / 2, 668);

  // Footer 3-column metadata
  const footY = 890;

  // Left: Date & Certificate ID
  ctx.textAlign = 'left';
  ctx.fillStyle = textColor;
  ctx.font = `600 24px ${bodyFont}`;
  ctx.fillText(payload.certDate || 'November 2026', 140, footY);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(140, footY + 18);
  ctx.lineTo(460, footY + 18);
  ctx.stroke();
  ctx.fillStyle = mutedColor;
  ctx.font = `600 16px ${bodyFont}`;
  ctx.fillText(`ISSUED · ${payload.certNumber || 'VRS-CERT'}`, 140, footY + 48);
  ctx.fillText(`STUDENT ID · ${payload.studentId}`, 140, footY + 74);

  // Center: Luxury Circular Seal
  ctx.textAlign = 'center';
  const sealX = width / 2;
  const sealY = footY + 12;
  ctx.fillStyle = palette.sealBg;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 82, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 82, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 70, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = `700 20px ${titleFont}`;
  ctx.fillText('VRSTRADE', sealX, sealY - 4);
  ctx.font = `600 12px ${bodyFont}`;
  ctx.fillText(certCfg.sealLabel || 'VERIFIED GRADUATE', sealX, sealY + 22);

  // Right: Mentor Signature
  ctx.textAlign = 'right';
  ctx.fillStyle = textColor;
  ctx.font = `400 50px ${certScriptFontStack('Great Vibes')}`;
  ctx.fillText(certCfg.signatureText || 'VRS Mentor', width - 140, footY - 4);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(width - 460, footY + 18);
  ctx.lineTo(width - 140, footY + 18);
  ctx.stroke();
  ctx.fillStyle = mutedColor;
  ctx.font = `600 16px ${bodyFont}`;
  ctx.fillText('LEAD STRATEGIST & MENTOR', width - 140, footY + 48);
}

export function exportCertificatePng(canvas: HTMLCanvasElement, studentId: string): void {
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `VRSTRADE-Certificate-${studentId}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
