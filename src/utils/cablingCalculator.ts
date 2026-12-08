import { FloorPlanData, SecurityDeviceElement } from '../data/floorPlanSchema';

export interface CameraCableDetail {
  deviceId: string;
  label: string;
  model: string;
  type: string;
  isOutdoor: boolean;
  distanceMeters: number; // Straight line distance
  cableLengthMeters: number; // Manhattan distance + drops + slack
  cableType: 'Cat6 F/UTP Extérieur UV' | 'Cat6 U/UTP Intérieur LSZH' | 'Cat6 Blindé Hi-PoE';
  poePowerWatts: number;
  connectorsCount: number;
  ip67Glands: number;
}

export interface CablingBOMSummary {
  nvrLocation: { x: number; y: number; label: string };
  cameraDetails: CameraCableDetail[];
  totalCableMeters: number;
  outdoorCableMeters: number;
  indoorCableMeters: number;
  recommendedCoils305m: number;
  totalPoeWatts: number;
  recommendedPoeSwitch: string;
  totalRj45Plugs: number;
  totalIp67Glands: number;
  conduitLengthMeters: number;
  upsBackupRecommendation: string;
  storageRecommendationHdd: string;
}

/**
 * Calculates the complete Bill of Materials (BOM) for CCTV cabling & networking
 * based on the 2D architectural positioning of cameras relative to the NVR/DVR.
 */
export function calculateCablingBOM(plan: FloorPlanData): CablingBOMSummary {
  // 1. Locate the NVR / DVR recorder
  const nvr = plan.devices.find((d) => d.type === 'dvr');
  const nvrX = nvr ? nvr.x : plan.widthMeters / 2;
  const nvrY = nvr ? nvr.y : plan.heightMeters / 2;
  const nvrLabel = nvr ? nvr.label : 'Emplacement NVR Central (Par défaut)';

  // 2. Calculate cabling path for each connected device
  const cameras = plan.devices.filter(
    (d) =>
      d.type === 'camera_bullet' ||
      d.type === 'camera_dome' ||
      d.type === 'camera_ptz' ||
      d.type === 'pir_sensor'
  );

  let outdoorCableMeters = 0;
  let indoorCableMeters = 0;
  let totalPoeWatts = 0;
  let totalIp67Glands = 0;

  const cameraDetails: CameraCableDetail[] = cameras.map((cam) => {
    const straightDist = Math.hypot(cam.x - nvrX, cam.y - nvrY);
    // Manhattan routing along perimeter/corridor walls + vertical drops (2.5m ceiling + 1.2m rack) + 12% slack
    const horizontalManhattan = Math.abs(cam.x - nvrX) + Math.abs(cam.y - nvrY);
    const verticalDrops = 3.8; // drops from ceiling to camera mount and rack
    const rawLength = (horizontalManhattan + verticalDrops) * 1.12;
    const finalLength = Math.max(8, Math.round(rawLength * 2) / 2); // Minimum 8m per run

    const isPTZ = cam.type === 'camera_ptz';
    const isOutdoor = cam.isOutdoor || isPTZ;

    let cableType: CameraCableDetail['cableType'] = 'Cat6 U/UTP Intérieur LSZH';
    let poeWatts = 8.5; // Standard Dome

    if (isPTZ) {
      cableType = 'Cat6 Blindé Hi-PoE';
      poeWatts = 25.0; // Motorized PTZ + Heater
    } else if (isOutdoor) {
      cableType = 'Cat6 F/UTP Extérieur UV';
      poeWatts = 12.0; // Bullet with IR LEDs 30m
    }

    if (isOutdoor) {
      outdoorCableMeters += finalLength;
      totalIp67Glands += 1;
    } else {
      indoorCableMeters += finalLength;
    }

    totalPoeWatts += poeWatts;

    return {
      deviceId: cam.id,
      label: cam.label,
      model: cam.modelName,
      type: cam.type,
      isOutdoor,
      distanceMeters: Math.round(straightDist * 10) / 10,
      cableLengthMeters: finalLength,
      cableType,
      poePowerWatts: poeWatts,
      connectorsCount: 2, // 1 at camera side + 1 at patch panel/switch side
      ip67Glands: isOutdoor ? 1 : 0,
    };
  });

  const totalCableMeters = Math.round(outdoorCableMeters + indoorCableMeters);
  const recommendedCoils305m = Math.max(1, Math.ceil(totalCableMeters / 305));
  const totalRj45Plugs = cameras.length * 2 + 10; // Extra spare plugs for crimping
  const conduitLengthMeters = Math.round(totalCableMeters * 0.7); // Estimated conduit/trunking run

  // Switch recommendation
  let recommendedPoeSwitch = 'Switch PoE+ Gigabit 8 Ports (Budget 65W)';
  if (cameras.length > 8 || totalPoeWatts > 60) {
    recommendedPoeSwitch = 'Switch PoE+ Gigabit 16 Ports (Budget 150W)';
  } else if (cameras.length > 16 || totalPoeWatts > 140) {
    recommendedPoeSwitch = 'Switch PoE+ Gigabit 24 Ports (Budget 250W)';
  }

  // UPS Battery backup recommendation
  const estimatedTotalWattLoad = totalPoeWatts + 45; // +45W for NVR + HDD + Monitor
  let upsBackupRecommendation = 'Onduleur 800VA / 480W (Autonomie ~35 min)';
  if (estimatedTotalWattLoad > 120) {
    upsBackupRecommendation = 'Onduleur 1200VA / 720W (Autonomie ~45 min)';
  } else if (estimatedTotalWattLoad > 200) {
    upsBackupRecommendation = 'Onduleur Online 2000VA / 1600W (Autonomie ~60 min)';
  }

  // HDD Storage recommendation for 30 days legal retention
  const storageGb = cameras.length * 24.5 * 30;
  const storageRecommendationHdd =
    storageGb <= 1800
      ? 'Disque Dur Surveillance 2 To (WD Purple / Seagate SkyHawk)'
      : storageGb <= 3800
      ? 'Disque Dur Surveillance 4 To (WD Purple / Seagate SkyHawk)'
      : 'Disque Dur Surveillance 8 To (WD Purple Pro)';

  return {
    nvrLocation: { x: nvrX, y: nvrY, label: nvrLabel },
    cameraDetails,
    totalCableMeters,
    outdoorCableMeters: Math.round(outdoorCableMeters),
    indoorCableMeters: Math.round(indoorCableMeters),
    recommendedCoils305m,
    totalPoeWatts: Math.round(totalPoeWatts),
    recommendedPoeSwitch,
    totalRj45Plugs,
    totalIp67Glands,
    conduitLengthMeters,
    upsBackupRecommendation,
    storageRecommendationHdd,
  };
}
