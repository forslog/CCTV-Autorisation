import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { INITIAL_PDF_FIELDS, PdfFieldConfig } from '../data/pdfSchema';
import {
  drawOfficialPageBackground,
  drawPage3ReferenceLine,
  RenderOverlayOptions,
} from './pdfTemplateRenderer';
import { CablingBOMSummary } from './cablingCalculator';

// Configure PDF.js worker using Vite's asset URL import
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

/**
 * Renders the pages of an uploaded original PDF file into HTMLImageElements
 * so they can be used as the exact unmodified background in the interactive preview.
 */
export async function renderUploadedPdfPagesToImages(
  pdfBuffer: ArrayBuffer
): Promise<HTMLImageElement[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBuffer.slice(0)),
  });
  const pdf = await loadingTask.promise;
  const images: HTMLImageElement[] = [];

  const numPages = Math.min(pdf.numPages, 3);
  for (let i = 1; i <= numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2.2 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    // Remove light-gray highlight boxes on Page 1, 2, 3 while preserving dark ink & lines
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    for (let p = 0; p < data.length; p += 4) {
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      // Neutral light-gray background highlight (typical Word/PDF gray shading ~160..242)
      if (
        r >= 150 &&
        g >= 150 &&
        b >= 150 &&
        Math.abs(r - g) <= 12 &&
        Math.abs(g - b) <= 12
      ) {
        data[p] = 255;
        data[p + 1] = 255;
        data[p + 2] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const dataUrl = canvas.toDataURL('image/png');
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    images.push(img);
  }

  return images;
}

/**
 * Generates and downloads the final filled 3-page PDF using `jspdf` and the
 * exact field coordinates (`xLeft`, `xRight`, `y`, `fontSize`, `align`, `dir`)
 * defined in `pdfSchema.ts`.
 */
export interface ExportFilledPdfParams {
  originalPdfBuffer: ArrayBuffer | null;
  uploadedPageImages?: HTMLImageElement[];
  fields?: PdfFieldConfig[];
  values: Record<string, string>;
  options: RenderOverlayOptions;
  filename?: string;
  attachFloorPlanImage?: string;
  cablingBom?: CablingBOMSummary;
  applicantName?: string;
}

/**
 * Generates and downloads the final filled PDF (Pages 1, 2, 3 and optional Page 4 Technical Annex)
 * using `jspdf` and the exact field coordinates (`xLeft`, `xRight`, `y`, `fontSize`, `align`, `dir`)
 * defined in `pdfSchema.ts`.
 */
export async function exportFilledPdf(params: ExportFilledPdfParams): Promise<void> {
  const {
    originalPdfBuffer,
    uploadedPageImages,
    fields = INITIAL_PDF_FIELDS,
    values,
    options,
    filename,
    attachFloorPlanImage,
    cablingBom,
    applicantName,
  } = params;

  // Ensure Google Font 'Cairo' is completely loaded before rendering text onto the PDF
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  // Standard A4 in points: 595.28 x 841.89
  const A4_WIDTH_PT = 595.28;
  const A4_HEIGHT_PT = 841.89;
  const HIGH_DPI_SCALE = 3.0; // ~216 DPI for crisp print-grade Arabic typography
  const canvasW = Math.round(A4_WIDTH_PT * HIGH_DPI_SCALE);
  const canvasH = Math.round(A4_HEIGHT_PT * HIGH_DPI_SCALE);

  const schemaFields = fields.length > 0 ? fields : INITIAL_PDF_FIELDS;

  // Resolve uploaded page backgrounds if an original PDF was loaded
  let pageImages: HTMLImageElement[] = uploadedPageImages || [];
  if (pageImages.length === 0 && originalPdfBuffer) {
    pageImages = await renderUploadedPdfPagesToImages(originalPdfBuffer);
  }

  // Create standard A4 portrait PDF document with jsPDF
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const px = (xPct: number) => (xPct / 100) * canvasW;
  const py = (yPct: number) => (yPct / 100) * canvasH;
  const fs = (pt: number) => (pt / A4_WIDTH_PT) * canvasW;

  for (const pageNum of [1, 2, 3] as const) {
    if (pageNum > 1) {
      doc.addPage('a4', 'portrait');
    }

    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvasW;
    pageCanvas.height = canvasH;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) continue;

    // 1. Draw the page background (uploaded PDF page or 1:1 official template)
    const uploadedImg = pageImages[pageNum - 1];
    if (uploadedImg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.drawImage(uploadedImg, 0, 0, canvasW, canvasH);
    } else {
      drawOfficialPageBackground(ctx, pageNum, canvasW, canvasH);
    }

    // 2. Render Page 3 un-underlined Republic header and reference line ("رقم / 142 م ت ش ع / م ت ع / م ت ا م م / 2020") in original Amiri font
    if (pageNum === 3) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px(10.0), py(1.2), px(80.0), py(3.4));
      ctx.fillStyle = '#0f172a';
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.font = `700 ${fs(14.5)}px "Amiri", "Cairo", serif`;
      ctx.fillText(
        'الجمهوريـــــــــــــة الجزائريـــــــــــــة الديمقراطيـــــــــــــة الشعبيـــــــــــــة',
        px(49.5),
        py(3.8)
      );
      ctx.restore();

      drawPage3ReferenceLine(ctx, canvasW, canvasH, schemaFields, values, {
        ...options,
        showFieldBoxes: false,
      });
    }

    // 3. Render Market Strikethrough on Page 3 ("1 – اشطب العبارة المستغنى عنها")
    if (pageNum === 3 && options.marketStrike !== 'none') {
      ctx.save();
      ctx.strokeStyle = options.inkColor;
      ctx.lineWidth = fs(2.1);
      ctx.lineCap = 'round';

      if (
        options.marketStrike === 'strike_external' ||
        options.marketStrike === 'strike_both'
      ) {
        ctx.beginPath();
        ctx.moveTo(px(16.2), py(19.25));
        ctx.lineTo(px(27.8), py(19.25));
        ctx.stroke();
      }

      if (
        options.marketStrike === 'strike_national' ||
        options.marketStrike === 'strike_both'
      ) {
        ctx.beginPath();
        ctx.moveTo(px(20.2), py(15.85));
        ctx.lineTo(px(29.4), py(15.85));
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Position and draw each field for this page using exact coordinates from pdfSchema.ts
    const pageFields = schemaFields.filter(
      (f) =>
        f.page === pageNum &&
        f.id !== 'p3_ref_number' &&
        f.id !== 'p3_ref_year'
    );

    for (const field of pageFields) {
      const isWilayaHeader =
        field.syncKey === 'wilaya_header' ||
        field.id === 'p1_wilaya' ||
        field.id === 'p2_wilaya' ||
        field.id === 'p3_wilaya';
      const rawVal =
        values[field.id] !== undefined && values[field.id].trim() !== ''
          ? values[field.id]
          : isWilayaHeader
          ? values['p1_wilaya'] || 'ولاية وهران'
          : '';
      const xL = px(field.xLeft + options.globalOffsetX);
      const xR = px(field.xRight + options.globalOffsetX);
      const yBase = py(field.y + options.globalOffsetY);
      const boxWidth = Math.max(20, xR - xL);
      const scaledPt = isWilayaHeader
        ? field.fontSize
        : field.fontSize * options.fontSizeScale;
      const fontPx = fs(scaledPt);

      if (field.maskBackground) {
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(xL - fs(2), yBase - fontPx * 1.1, boxWidth + fs(4), fontPx * 1.45);
        ctx.restore();
      }

      if (!rawVal.trim()) continue;

      const headerWeight = field.page === 3 ? '700' : '400';

      ctx.save();
      ctx.fillStyle = isWilayaHeader ? '#0f172a' : options.inkColor;
      ctx.font = isWilayaHeader
        ? `${headerWeight} ${fontPx}px "Amiri", "Cairo", serif`
        : `${options.fontWeight} ${fontPx}px "Cairo", sans-serif`;
      ctx.direction = field.dir;

      let anchorX = xR;
      if (field.align === 'right') {
        ctx.textAlign = 'right';
        anchorX = xR - fs(2);
      } else if (field.align === 'center') {
        ctx.textAlign = 'center';
        anchorX = (xL + xR) / 2;
      } else {
        ctx.textAlign = 'left';
        anchorX = xL + fs(2);
      }

      if (field.multiline) {
        const paragraphs = rawVal.split('\n');
        const wrappedLines: string[] = [];
        for (const p of paragraphs) {
          const words = p.trim().split(/\s+/);
          let currentLine = '';
          for (const word of words) {
            const testLine = currentLine ? `${currentLine} ${word}` : word;
            if (ctx.measureText(testLine).width > boxWidth - fs(6) && currentLine) {
              wrappedLines.push(currentLine);
              currentLine = word;
            } else {
              currentLine = testLine;
            }
          }
          if (currentLine) wrappedLines.push(currentLine);
        }

        const visibleLines = wrappedLines.slice(0, 3);
        const lineHeight = fontPx * 1.25;
        const cellHeightPx = py(field.height || 5.5);
        const cellTopPx = yBase - fontPx * 0.95;
        const cellCenterY = cellTopPx + cellHeightPx / 2;
        const totalBlockH = (visibleLines.length - 1) * lineHeight;
        const firstLineY = cellCenterY - totalBlockH / 2 + fontPx * 0.32;

        visibleLines.forEach((line, idx) => {
          ctx.fillText(line, anchorX, firstLineY + idx * lineHeight, boxWidth - fs(4));
        });
      } else {
        ctx.fillText(rawVal, anchorX, yBase, boxWidth - fs(2));
      }

      ctx.restore();
    }

    const pageDataUrl = pageCanvas.toDataURL('image/png');
    doc.addImage(
      pageDataUrl,
      'PNG',
      0,
      0,
      A4_WIDTH_PT,
      A4_HEIGHT_PT,
      `page_${pageNum}`,
      'FAST'
    );
  }

  // === OPTIONAL PAGE 4: ANNEXE TECHNIQUE (PLAN DE SITUATION 2D & BOM CÂBLAGE) ===
  if (attachFloorPlanImage) {
    doc.addPage('a4', 'portrait');
    const p4Canvas = document.createElement('canvas');
    p4Canvas.width = canvasW;
    p4Canvas.height = canvasH;
    const p4Ctx = p4Canvas.getContext('2d');
    if (p4Ctx) {
      // 1. Crisp White Background
      p4Ctx.fillStyle = '#ffffff';
      p4Ctx.fillRect(0, 0, canvasW, canvasH);

      // 2. Official Header Banner (Wilaya d'Oran DRAG)
      p4Ctx.fillStyle = '#047857';
      p4Ctx.fillRect(0, 0, canvasW, py(6.5));

      p4Ctx.fillStyle = '#ffffff';
      p4Ctx.direction = 'rtl';
      p4Ctx.textAlign = 'center';
      p4Ctx.font = `700 ${fs(13.5)}px "Amiri", "Cairo", serif`;
      p4Ctx.fillText(
        'الجمهوريـــــــــــــة الجزائريـــــــــــــة الديمقراطيـــــــــــــة الشعبيـــــــــــــة',
        canvasW / 2,
        py(2.2)
      );

      p4Ctx.direction = 'ltr';
      p4Ctx.font = `700 ${fs(10.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.fillText(
        'WILAYA D’ORAN · DIRECTION DE LA RÉGLEMENTATION ET DES AFFAIRES GÉNÉRALES (DRAG)',
        canvasW / 2,
        py(3.8)
      );

      p4Ctx.font = `600 ${fs(9.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.fillText(
        'ANNEXE TECHNIQUE N° 01 : PLAN DE MASSE, IMPLANTATION VIDÉOSURVEILLANCE & MÉTRÉ CÂBLAGE',
        canvasW / 2,
        py(5.3)
      );

      // Applicant info strip
      p4Ctx.fillStyle = '#f8fafc';
      p4Ctx.fillRect(px(4.0), py(7.4), px(92.0), py(3.2));
      p4Ctx.strokeStyle = '#cbd5e1';
      p4Ctx.lineWidth = fs(1);
      p4Ctx.strokeRect(px(4.0), py(7.4), px(92.0), py(3.2));

      p4Ctx.fillStyle = '#0f172a';
      p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.textAlign = 'left';
      const resolvedApplicant = applicantName || values['p1_applicant_name'] || 'Conforme dossier principal';
      p4Ctx.fillText(`Demandeur / Établissement : ${resolvedApplicant}`, px(5.5), py(9.4));

      p4Ctx.textAlign = 'right';
      p4Ctx.fillText('Cadre Réglementaire : Décret Exécutif N° 09-410 (Équipements Sensibles)', px(94.5), py(9.4));

      // 3. Render Floor Plan Image onto Page 4
      const planImg = new Image();
      await new Promise<void>((resolve) => {
        planImg.onload = () => resolve();
        planImg.onerror = () => resolve();
        planImg.src = attachFloorPlanImage;
      });

      const imgX = px(4.0);
      const imgY = py(11.6);
      const imgW = px(92.0);
      const imgH = py(44.5);

      p4Ctx.fillStyle = '#f8fafc';
      p4Ctx.fillRect(imgX, imgY, imgW, imgH);
      if (planImg.complete && planImg.naturalWidth > 0) {
        p4Ctx.drawImage(planImg, imgX, imgY, imgW, imgH);
      }
      p4Ctx.strokeStyle = '#047857';
      p4Ctx.lineWidth = fs(1.5);
      p4Ctx.strokeRect(imgX, imgY, imgW, imgH);

      // 4. Cabling BOM Section
      const bomY = py(57.5);
      const bomH = py(26.5);
      p4Ctx.fillStyle = '#ffffff';
      p4Ctx.fillRect(px(4.0), bomY, px(92.0), bomH);
      p4Ctx.strokeStyle = '#94a3b8';
      p4Ctx.lineWidth = fs(1.2);
      p4Ctx.strokeRect(px(4.0), bomY, px(92.0), bomH);

      // Section title bar
      p4Ctx.fillStyle = '#0f172a';
      p4Ctx.fillRect(px(4.0), bomY, px(92.0), py(3.2));
      p4Ctx.fillStyle = '#ffffff';
      p4Ctx.font = `700 ${fs(9.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.textAlign = 'left';
      p4Ctx.fillText('SPÉCIFICATIONS TECHNIQUES DU CÂBLAGE & INFRASTRUCTURE RÉSEAU (BOM)', px(5.5), bomY + py(2.1));

      p4Ctx.textAlign = 'right';
      p4Ctx.font = `600 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.fillText('Norme TIA/EIA 568-C.2 · Catégorie 6 Gigabit', px(94.5), bomY + py(2.1));

      // 2 columns of technical data
      const col1X = px(5.5);
      const col2X = px(51.0);
      let curY = bomY + py(5.5);
      const rowGap = py(3.3);

      p4Ctx.fillStyle = '#1e293b';
      p4Ctx.textAlign = 'left';

      if (cablingBom) {
        // Col 1: Cabling metric
        p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText('• Métré Linéaire Câblage Cat6 :', col1X, curY);
        p4Ctx.font = `500 ${fs(8.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText(
          `Total : ${cablingBom.totalCableMeters} m  (Extérieur UV : ${cablingBom.outdoorCableMeters} m | Intérieur LSZH : ${cablingBom.indoorCableMeters} m)`,
          col1X + px(1.0),
          curY + py(1.5)
        );

        // Col 2: Active equipment
        p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText('• Équipement Actif & Alimentation PoE :', col2X, curY);
        p4Ctx.font = `500 ${fs(8.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText(
          `${cablingBom.recommendedPoeSwitch}  (Charge PoE : ${cablingBom.totalPoeWatts} W)`,
          col2X + px(1.0),
          curY + py(1.5)
        );

        curY += rowGap;

        // Col 1: Coils and Conduits
        p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText('• Fournitures & Cheminement :', col1X, curY);
        p4Ctx.font = `500 ${fs(8.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText(
          `Tourets 305m : ${cablingBom.recommendedCoils305m} bobine(s)  |  Tubes IRL / Goulottes : ~${cablingBom.conduitLengthMeters} m`,
          col1X + px(1.0),
          curY + py(1.5)
        );

        // Col 2: Storage 30 days
        p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText('• Sauvegarde & Stockage Légal (30 Jours) :', col2X, curY);
        p4Ctx.font = `500 ${fs(8.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText(
          `${cablingBom.storageRecommendationHdd}`,
          col2X + px(1.0),
          curY + py(1.5)
        );

        curY += rowGap;

        // Col 1: Connectors & Glands
        p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText('• Connectique & Étanchéité :', col1X, curY);
        p4Ctx.font = `500 ${fs(8.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText(
          `Fiches RJ45 blindées : ${cablingBom.totalRj45Plugs} unités  |  Presse-étoupes IP67 : ${cablingBom.totalIp67Glands} unités`,
          col1X + px(1.0),
          curY + py(1.5)
        );

        // Col 2: UPS Backup
        p4Ctx.font = `700 ${fs(8.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText('• Protection Ondulée (Secours Électrique) :', col2X, curY);
        p4Ctx.font = `500 ${fs(8.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
        p4Ctx.fillText(
          `${cablingBom.upsBackupRecommendation}`,
          col2X + px(1.0),
          curY + py(1.5)
        );
      }

      // 5. Official Signature & Stamp Box
      const signY = py(85.5);
      const signH = py(12.0);
      const boxW = px(29.0);
      const gap = px(2.5);

      // Box 1: Installer stamp
      p4Ctx.strokeRect(px(4.0), signY, boxW, signH);
      p4Ctx.fillStyle = '#f8fafc';
      p4Ctx.fillRect(px(4.0), signY, boxW, py(2.5));
      p4Ctx.fillStyle = '#0f172a';
      p4Ctx.font = `700 ${fs(7.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.textAlign = 'center';
      p4Ctx.fillText('VISA / CACHET ENTREPRISE AGRÉÉE', px(4.0) + boxW / 2, signY + py(1.6));

      // Box 2: Applicant declaration
      const box2X = px(4.0) + boxW + gap;
      p4Ctx.strokeRect(box2X, signY, boxW, signH);
      p4Ctx.fillStyle = '#f8fafc';
      p4Ctx.fillRect(box2X, signY, boxW, py(2.5));
      p4Ctx.fillStyle = '#0f172a';
      p4Ctx.fillText('DATE & SIGNATURE DU DEMANDEUR', box2X + boxW / 2, signY + py(1.6));
      p4Ctx.font = `500 ${fs(7.0)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.fillText(`Fait à Oran, le ${new Date().toLocaleDateString('fr-FR')}`, box2X + boxW / 2, signY + py(5.5));

      // Box 3: DRAG Wilaya d'Oran
      const box3X = box2X + boxW + gap;
      p4Ctx.strokeRect(box3X, signY, boxW, signH);
      p4Ctx.fillStyle = '#047857';
      p4Ctx.fillRect(box3X, signY, boxW, py(2.5));
      p4Ctx.fillStyle = '#ffffff';
      p4Ctx.font = `700 ${fs(7.5)}px "Plus Jakarta Sans", "Cairo", sans-serif`;
      p4Ctx.fillText('RÉSERVÉ À LA DRAG WILAYA D’ORAN', box3X + boxW / 2, signY + py(1.6));

      const p4DataUrl = p4Canvas.toDataURL('image/png');
      doc.addImage(
        p4DataUrl,
        'PNG',
        0,
        0,
        A4_WIDTH_PT,
        A4_HEIGHT_PT,
        'page_4_annexe',
        'FAST'
      );
    }
  }

  doc.save(filename || 'Dossier_Equipements_Sensibles_Oran_Cairo.pdf');
}

