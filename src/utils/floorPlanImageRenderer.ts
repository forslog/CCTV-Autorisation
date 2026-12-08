import { FloorPlanData } from '../data/floorPlanSchema';

/**
 * Renders the 2D architectural floor plan onto an HTML canvas and returns a high-resolution PNG Data URL.
 * Used for both standalone PNG download and embedding into Page 4 of the official DRAG PDF dossier.
 */
export function renderFloorPlanToDataUrl(
  plan: FloorPlanData,
  applicantName: string = 'Demandeur Wilaya d’Oran',
  width = 1600,
  height = 1100
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const BASE_SCALE = 36;

  // 1. Pure White Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // 2. Official Header Cartouche (Wilaya d'Oran / DRAG)
  ctx.fillStyle = '#047857';
  ctx.fillRect(0, 0, width, 80);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'RÉPUBLIQUE ALGÉRIENNE DÉMOCRATIQUE ET POPULAIRE · WILAYA D’ORAN',
    30,
    34
  );
  ctx.font = '14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `DIRECTION DE LA RÉGLEMENTATION ET DES AFFAIRES GÉNÉRALES (DRAG) · Dossier d'Agrément Vidéosurveillance`,
    30,
    56
  );
  ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Plan d'Implantation CCTV : ${plan.name} · Demandeur : ${applicantName}`,
    30,
    74
  );

  // 3. Coordinate Transformation for Floor Plan Area
  const marginX = 40;
  const marginTop = 100;
  const planAreaW = width - marginX * 2;
  const planAreaH = height - marginTop - 130;

  const scaleFactor = Math.min(
    planAreaW / (plan.widthMeters * BASE_SCALE),
    planAreaH / (plan.heightMeters * BASE_SCALE)
  );

  ctx.save();
  ctx.translate(marginX, marginTop);
  ctx.scale(scaleFactor, scaleFactor);

  // Background Grid on plan
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  for (let x = 0; x <= plan.widthMeters * BASE_SCALE; x += BASE_SCALE) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, plan.heightMeters * BASE_SCALE);
    ctx.stroke();
  }
  for (let y = 0; y <= plan.heightMeters * BASE_SCALE; y += BASE_SCALE) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(plan.widthMeters * BASE_SCALE, y);
    ctx.stroke();
  }

  // Draw Rooms
  plan.rooms.forEach((r) => {
    ctx.fillStyle = r.color || '#f8fafc';
    ctx.fillRect(
      r.x * BASE_SCALE,
      r.y * BASE_SCALE,
      r.width * BASE_SCALE,
      r.height * BASE_SCALE
    );
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeRect(
      r.x * BASE_SCALE,
      r.y * BASE_SCALE,
      r.width * BASE_SCALE,
      r.height * BASE_SCALE
    );

    // Room Label
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(r.name, r.x * BASE_SCALE + 10, r.y * BASE_SCALE + 22);

    // Dimension
    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    ctx.fillText(
      `${r.width}m × ${r.height}m`,
      r.x * BASE_SCALE + r.width * BASE_SCALE - 65,
      r.y * BASE_SCALE + r.height * BASE_SCALE - 8
    );
  });

  // Draw Stairs (Escaliers)
  (plan.stairs || []).forEach((stair) => {
    const sx = stair.x * BASE_SCALE;
    const sy = stair.y * BASE_SCALE;
    const sw = stair.width * BASE_SCALE;
    const sl = stair.length * BASE_SCALE;
    const stepCount = stair.steps || 12;
    const stepH = sl / stepCount;

    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(sx, sy, sw, sl);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, sy, sw, sl);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1;
    for (let i = 1; i < stepCount; i++) {
      ctx.beginPath();
      ctx.moveTo(sx, sy + i * stepH);
      ctx.lineTo(sx + sw, sy + i * stepH);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('ESCALIER', sx + 4, sy + 14);
  });

  // Draw Vehicular Gates (Portails)
  (plan.gates || []).forEach((gate) => {
    const gx = gate.x * BASE_SCALE;
    const gy = gate.y * BASE_SCALE;
    const gw = gate.width * BASE_SCALE;

    // Pillars
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(gx - 6, gy - 6, 12, 12);
    ctx.fillRect(gx + gw - 6, gy - 6, 12, 12);

    // Gate Bar
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + gw, gy);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('PORTAIL', gx + 8, gy - 8);
  });

  // Draw Windows
  plan.windows.forEach((win) => {
    const wx = win.x * BASE_SCALE;
    const wy = win.y * BASE_SCALE;
    const ww = win.width * BASE_SCALE;
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(wx - ww / 2, wy - 4, ww, 8);
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(wx - ww / 2, wy - 4, ww, 8);
  });

  // Draw Doors
  plan.doors.forEach((d) => {
    const dx = d.x * BASE_SCALE;
    const dy = d.y * BASE_SCALE;
    ctx.fillStyle = d.isEmergencyExit ? '#16a34a' : '#78350f';
    ctx.fillRect(dx - 12, dy - 6, 24, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText(d.isEmergencyExit ? 'ISSUE' : 'PORTE', dx - 10, dy + 3);
  });

  // Draw Devices & Vision Cones
  plan.devices.forEach((dev) => {
    const cx = dev.x * BASE_SCALE;
    const cy = dev.y * BASE_SCALE;

    if (
      dev.type === 'camera_bullet' ||
      dev.type === 'camera_dome' ||
      dev.type === 'camera_ptz'
    ) {
      const angleRad = (dev.rotation * Math.PI) / 180;
      const halfFov = ((dev.fovAngle || 80) * Math.PI) / 360;
      const rangePx = (dev.range || 10) * BASE_SCALE;

      ctx.beginPath();
      if (dev.type === 'camera_ptz') {
        ctx.arc(cx, cy, rangePx, 0, Math.PI * 2);
      } else {
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, rangePx, angleRad - halfFov, angleRad + halfFov);
        ctx.closePath();
      }
      ctx.fillStyle =
        dev.type === 'camera_ptz'
          ? 'rgba(168, 85, 247, 0.20)'
          : dev.isOutdoor
          ? 'rgba(16, 185, 129, 0.22)'
          : 'rgba(56, 189, 248, 0.22)';
      ctx.fill();
      ctx.strokeStyle =
        dev.type === 'camera_ptz'
          ? '#9333ea'
          : dev.isOutdoor
          ? '#059669'
          : '#0284c7';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Camera Circle
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.fillStyle =
        dev.type === 'camera_ptz'
          ? '#9333ea'
          : dev.type === 'camera_bullet'
          ? '#047857'
          : '#0284c7';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(dev.label, cx + 14, cy + 4);
    } else if (dev.type === 'dvr') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - 14, cy - 10, 28, 20);
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 14, cy - 10, 28, 20);
      ctx.fillStyle = '#047857';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText(dev.label, cx + 18, cy + 5);
    } else if (dev.type === 'monitor_screen') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx - 12, cy - 8, 24, 16);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 12, cy - 8, 24, 16);
      ctx.fillStyle = '#0284c7';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(dev.label, cx + 16, cy + 4);
    } else if (dev.type === 'alarm_siren') {
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(dev.label, cx + 14, cy + 4);
    }
  });

  ctx.restore();

  // 4. Bottom Footer & Detailed Legend Box
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(20, height - 110, width - 40, 95);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, height - 110, width - 40, 95);

  const bulletCount = plan.devices.filter((d) => d.type === 'camera_bullet').length;
  const domeCount = plan.devices.filter((d) => d.type === 'camera_dome').length;
  const ptzCount = plan.devices.filter((d) => d.type === 'camera_ptz').length;
  const totalCams = bulletCount + domeCount + ptzCount;
  const outdoorCams = plan.devices.filter(
    (d) =>
      d.type === 'camera_ptz' ||
      ((d.type === 'camera_bullet' || d.type === 'camera_dome') && d.isOutdoor)
  ).length;
  const indoorCams = totalCams - outdoorCams;
  const dvrCount = plan.devices.filter((d) => d.type === 'dvr').length;
  const gateCount = (plan.gates || []).length;
  const stairCount = (plan.stairs || []).length;

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('LÉGENDE TECHNIQUE & CONFORMITÉ RÉGLEMENTAIRE (DRAG ORAN) :', 36, height - 85);

  ctx.font = '11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `• Caméras Extérieures : ${outdoorCams} (${bulletCount} Bullet + ${ptzCount} PTZ 360°)  |  • Caméras Intérieures : ${indoorCams} (Dômes AcuSense)`,
    36,
    height - 65
  );
  ctx.fillText(
    `• Enregistreur NVR/DVR : ${dvrCount} unité(s) 4K  |  • Portails Véhicules : ${gateCount}  |  • Escaliers : ${stairCount}  |  • Rétention légale : 30 jours`,
    36,
    height - 47
  );

  ctx.fillStyle = '#047857';
  ctx.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `Document certifié conforme pour instruction auprès des services de sécurité et de la DRAG de la Wilaya d'Oran`,
    36,
    height - 28
  );

  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText(
    `Date d'édition : ${new Date().toLocaleDateString('fr-FR')}`,
    width - 40,
    height - 28
  );

  return canvas.toDataURL('image/png');
}
