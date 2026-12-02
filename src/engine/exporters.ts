import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { CadLayer, SceneObjectData } from '../types/cad';
import { Cad2DBlock, Cad2DEntity, DrawingSheetConfig } from '../types/cad2d';
import { sampleEntitySegments } from './cad2dKernel';
import { ProjectBOQSummary } from './constructionEngine';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSceneToOBJ(
  rootGroup: THREE.Group,
  filename = 'formacad-model.obj',
) {
  const exporter = new OBJExporter();
  const result = exporter.parse(rootGroup);
  const blob = new Blob([result], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, filename);
}

export function exportSceneToSTL(
  rootGroup: THREE.Group,
  filename = 'formacad-print.stl',
) {
  const exporter = new STLExporter();
  const result = exporter.parse(rootGroup, { binary: true });
  const blob = new Blob([result], { type: 'application/octet-stream' });
  triggerDownload(blob, filename);
}

export function exportSceneToGLB(
  rootGroup: THREE.Group,
  filename = 'formacad-scene.glb',
): Promise<void> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      rootGroup,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          triggerDownload(blob, filename);
        } else {
          const json = JSON.stringify(result, null, 2);
          const blob = new Blob([json], { type: 'application/json' });
          triggerDownload(blob, filename.replace('.glb', '.gltf'));
        }
        resolve();
      },
      (err) => reject(err),
      { binary: true },
    );
  });
}

export function exportProjectJSON(
  objects: SceneObjectData[],
  layers?: CadLayer[],
  filename = 'formacad-project.json',
) {
  const payload = {
    format: 'formacad-project',
    version: 2,
    exportedAt: new Date().toISOString(),
    layers: layers || [],
    objects,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  triggerDownload(blob, filename);
}

export function exportPngSnapshot(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  filename = 'formacad-render.png',
) {
  renderer.render(scene, camera);
  const dataUrl = renderer.domElement.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function export2DToDXF(
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
  filename = 'formacad-plan.dxf',
) {
  const lines: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$INSUNITS',
    '70',
    '6', // meters
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];

  const pushLine = (x1: number, y1: number, x2: number, y2: number, layer: string) => {
    lines.push(
      '0',
      'LINE',
      '8',
      layer || '0',
      '10',
      x1.toFixed(4),
      '20',
      (-y1).toFixed(4),
      '30',
      '0.0',
      '11',
      x2.toFixed(4),
      '21',
      (-y2).toFixed(4),
      '31',
      '0.0',
    );
  };

  for (const ent of entities) {
    if (!ent.visible) continue;
    if (ent.kind === 'line') {
      pushLine(ent.x1, ent.y1, ent.x2, ent.y2, ent.layer);
    } else if (ent.kind === 'circle') {
      lines.push(
        '0',
        'CIRCLE',
        '8',
        ent.layer || '0',
        '10',
        ent.cx.toFixed(4),
        '20',
        (-ent.cy).toFixed(4),
        '30',
        '0.0',
        '40',
        ent.r.toFixed(4),
      );
    } else if (ent.kind === 'text') {
      lines.push(
        '0',
        'TEXT',
        '8',
        ent.layer || '0',
        '10',
        ent.x.toFixed(4),
        '20',
        (-ent.y).toFixed(4),
        '30',
        '0.0',
        '40',
        Math.max(0.1, ent.height).toFixed(3),
        '1',
        ent.text,
      );
    } else {
      const segs = sampleEntitySegments(ent, blocks, 24);
      for (const [a, b] of segs) {
        pushLine(a.x, a.y, b.x, b.y, ent.layer);
      }
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  const blob = new Blob([lines.join('\n')], { type: 'application/dxf' });
  triggerDownload(blob, filename);
}

export function export2DToSVG(
  entities: Cad2DEntity[],
  blocks: Cad2DBlock[],
  sheet: DrawingSheetConfig,
  filename = 'formacad-sheet.svg',
) {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const scale = 24;
  const vbW = 1120;
  const vbH = 790;
  const cx = vbW / 2;
  const cy = vbH / 2;

  const svgParts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="${vbW}" height="${vbH}">`,
    `<rect width="100%" height="100%" fill="#1A1A1A"/>`,
    `<rect x="18" y="18" width="${vbW - 36}" height="${vbH - 36}" fill="none" stroke="#E5E5E5" stroke-width="1.5"/>`,
  ];

  for (const ent of entities) {
    if (!ent.visible) continue;
    const stroke = ent.color || '#E5E5E5';
    const sw = Math.max(0.8, ent.lineWeight * 2.2);
    const dash =
      ent.lineType === 'dashed'
        ? 'stroke-dasharray="6 4"'
        : ent.lineType === 'center'
          ? 'stroke-dasharray="10 3 2 3"'
          : ent.lineType === 'dashdot'
            ? 'stroke-dasharray="8 3 2 3"'
            : '';

    if (ent.kind === 'text') {
      svgParts.push(
        `<text x="${(cx + ent.x * scale).toFixed(1)}" y="${(cy + ent.y * scale).toFixed(1)}" fill="${stroke}" font-family="monospace" font-size="${Math.max(10, ent.height * scale).toFixed(1)}">${esc(ent.text)}</text>`,
      );
      continue;
    }

    const segs = sampleEntitySegments(ent, blocks, 24);
    for (const [a, b] of segs) {
      svgParts.push(
        `<line x1="${(cx + a.x * scale).toFixed(1)}" y1="${(cy + a.y * scale).toFixed(1)}" x2="${(cx + b.x * scale).toFixed(1)}" y2="${(cy + b.y * scale).toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" ${dash}/>`,
      );
    }
    if (ent.kind === 'dimension') {
      const dist = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
      const mx = cx + ((ent.x1 + ent.x2) * 0.5) * scale;
      const my = cy + ((ent.y1 + ent.y2) * 0.5) * scale - 6;
      svgParts.push(
        `<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" fill="#E87D24" font-family="monospace" font-size="11">${ent.labelOverride || `${dist.toFixed(2)} m`}</text>`,
      );
    }
  }

  // Title Block
  svgParts.push(
    `<rect x="${vbW - 318}" y="${vbH - 98}" width="300" height="80" fill="#232323" stroke="#E5E5E5" stroke-width="1"/>`,
    `<text x="${vbW - 306}" y="${vbH - 72}" fill="#E87D24" font-family="sans-serif" font-size="13" font-weight="bold">${esc(sheet.title)}</text>`,
    `<text x="${vbW - 306}" y="${vbH - 50}" fill="#CCCCCC" font-family="monospace" font-size="10">SHEET: ${esc(sheet.sheetNo)}  SCALE: 1:${sheet.scaleDenominator}  ${sheet.paperSize}</text>`,
    `<text x="${vbW - 306}" y="${vbH - 32}" fill="#9A9A9A" font-family="monospace" font-size="10">PRJ: ${esc(sheet.projectNo)}  BY: ${esc(sheet.drawnBy)}  ${esc(sheet.date)}</text>`,
    `</svg>`,
  );

  const blob = new Blob([svgParts.join('\n')], { type: 'image/svg+xml' });
  triggerDownload(blob, filename);
}

export function exportBOQToCSV(
  boq: ProjectBOQSummary,
  projectName: string,
  filename = 'formacad-boq-schedule.csv',
) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const rows: string[] = [
    ['Project', projectName, 'Generated', new Date().toISOString()].map(esc).join(','),
    [
      'Element Name',
      'Kind',
      'Discipline',
      'Layer',
      'Level',
      'W (m)',
      'H (m)',
      'D (m)',
      'Footprint (m2)',
      'Volume (m3)',
      'Concrete (m3)',
      'Steel/Rebar (kg)',
      'Glazing (m2)',
      'Est. Cost (USD)',
    ]
      .map(esc)
      .join(','),
  ];

  for (const r of boq.rows) {
    rows.push(
      [
        r.name,
        r.kind,
        r.discipline,
        r.layer,
        r.levelName,
        r.widthM.toFixed(2),
        r.heightM.toFixed(2),
        r.depthM.toFixed(2),
        r.footprintM2.toFixed(2),
        r.volumeM3.toFixed(2),
        r.concreteM3.toFixed(2),
        r.steelKg.toFixed(1),
        r.glazingM2.toFixed(2),
        r.estimatedCostUsd.toFixed(2),
      ]
        .map(esc)
        .join(','),
    );
  }

  rows.push(
    [
      'TOTAL',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      boq.totalFootprintM2.toFixed(2),
      boq.totalVolumeM3.toFixed(2),
      boq.totalConcreteM3.toFixed(2),
      boq.totalSteelKg.toFixed(1),
      boq.totalGlazingM2.toFixed(2),
      boq.totalEstimatedCostUsd.toFixed(2),
    ]
      .map(esc)
      .join(','),
  );

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, filename);
}

