import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { CadLayer, SceneObjectData } from '../types/cad';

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
