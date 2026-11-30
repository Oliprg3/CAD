import * as THREE from 'three';
import { MaterialPresetId } from '../types/cad';

export interface MaterialPresetMeta {
  id: MaterialPresetId;
  label: string;
  defaultColor: string;
  roughness: number;
  metalness: number;
  opacity: number;
  swatch: string;
}

export const MATERIAL_PRESETS: Record<MaterialPresetId, MaterialPresetMeta> = {
  concrete: {
    id: 'concrete',
    label: 'Architectural Concrete',
    defaultColor: '#8C9298',
    roughness: 0.86,
    metalness: 0.04,
    opacity: 1,
    swatch: '#8C9298',
  },
  oak: {
    id: 'oak',
    label: 'Quarter-Sawn Oak',
    defaultColor: '#A67850',
    roughness: 0.62,
    metalness: 0.02,
    opacity: 1,
    swatch: '#A67850',
  },
  aluminum: {
    id: 'aluminum',
    label: 'Brushed Aluminum',
    defaultColor: '#C4CAD0',
    roughness: 0.24,
    metalness: 0.92,
    opacity: 1,
    swatch: '#C4CAD0',
  },
  brick: {
    id: 'brick',
    label: 'Terracotta Masonry',
    defaultColor: '#9C5440',
    roughness: 0.88,
    metalness: 0.02,
    opacity: 1,
    swatch: '#9C5440',
  },
  plaster: {
    id: 'plaster',
    label: 'Acoustic Plaster',
    defaultColor: '#D9D6CE',
    roughness: 0.82,
    metalness: 0.0,
    opacity: 1,
    swatch: '#D9D6CE',
  },
  glass: {
    id: 'glass',
    label: 'Architectural Glass',
    defaultColor: '#B8C8CC',
    roughness: 0.06,
    metalness: 0.08,
    opacity: 0.36,
    swatch: '#9EB5BB',
  },
  clay: {
    id: 'clay',
    label: 'Sculpting Clay',
    defaultColor: '#B5AEA6',
    roughness: 0.72,
    metalness: 0.04,
    opacity: 1,
    swatch: '#B5AEA6',
  },
  steel: {
    id: 'steel',
    label: 'Graphite Steel',
    defaultColor: '#3B424C',
    roughness: 0.34,
    metalness: 0.88,
    opacity: 1,
    swatch: '#3B424C',
  },
  fabric: {
    id: 'fabric',
    label: 'Woven Linen Fabric',
    defaultColor: '#B8B0A4',
    roughness: 0.94,
    metalness: 0.0,
    opacity: 1,
    swatch: '#B8B0A4',
  },
  marble: {
    id: 'marble',
    label: 'Calacatta Marble',
    defaultColor: '#E5E1D8',
    roughness: 0.18,
    metalness: 0.02,
    opacity: 1,
    swatch: '#E5E1D8',
  },
};

const textureCache = new Map<MaterialPresetId, THREE.CanvasTexture>();

function createNoise(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function getProceduralTexture(
  preset: MaterialPresetId,
  maxAnisotropy = 4,
): THREE.CanvasTexture | null {
  if (preset === 'glass' || preset === 'clay') return null;
  const cached = textureCache.get(preset);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rand = createNoise(
    preset.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 7),
  );

  if (preset === 'concrete') {
    ctx.fillStyle = '#dcdedf';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4500; i++) {
      const v = 195 + Math.floor((rand() - 0.5) * 45);
      ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
    ctx.strokeStyle = 'rgba(90,95,100,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size / 2 - 1);
    ctx.strokeRect(1, size / 2 + 1, size - 2, size / 2 - 2);
  } else if (preset === 'oak') {
    ctx.fillStyle = '#d4b896';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const wave = Math.sin(y * 0.11) * 10 + (rand() - 0.5) * 14;
      const tone = 188 + Math.floor(wave);
      ctx.fillStyle = `rgb(${Math.min(245, tone + 22)}, ${Math.min(230, tone)}, ${Math.max(120, tone - 28)})`;
      ctx.fillRect(0, y, size, 2);
    }
    ctx.fillStyle = 'rgba(70, 45, 25, 0.22)';
    ctx.fillRect(0, 0, size, 2);
    ctx.fillRect(0, size / 2, size, 2);
  } else if (preset === 'aluminum' || preset === 'steel') {
    ctx.fillStyle = '#e4e7ea';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 212 + Math.floor((rand() - 0.5) * 28);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  } else if (preset === 'brick') {
    ctx.fillStyle = '#c8c4be';
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 4;
    const rowH = size / rows;
    const colW = size / cols;
    const mortar = 3;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const shade = 205 + Math.floor((rand() - 0.5) * 38);
        ctx.fillStyle = `rgb(${shade}, ${Math.floor(shade * 0.72)}, ${Math.floor(shade * 0.6)})`;
        ctx.fillRect(
          c * colW + offset + mortar / 2,
          r * rowH + mortar / 2,
          colW - mortar,
          rowH - mortar,
        );
      }
    }
  } else if (preset === 'plaster') {
    ctx.fillStyle = '#f2f0ec';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 3000; i++) {
      const v = 232 + Math.floor((rand() - 0.5) * 20);
      ctx.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
  } else if (preset === 'fabric') {
    ctx.fillStyle = '#e8e4dc';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 4) {
      const v = 224 + Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
      ctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      const v = 216 + Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgba(${v},${v - 3},${v - 6},0.45)`;
      ctx.fillRect(x, 0, 2, size);
    }
  } else if (preset === 'marble') {
    ctx.fillStyle = '#f3f1ec';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      let x = rand() * size;
      let y = 0;
      ctx.moveTo(x, y);
      while (y < size) {
        y += 12;
        x += (rand() - 0.45) * 22;
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle =
        i % 3 === 0 ? 'rgba(130, 125, 118, 0.28)' : 'rgba(165, 160, 152, 0.16)';
      ctx.lineWidth = i % 3 === 0 ? 2.2 : 1.0;
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;

  textureCache.set(preset, texture);
  return texture;
}
