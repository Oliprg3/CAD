import * as THREE from 'three';
import { SunSimulationConfig, TerrainConfig } from '../types/cad';

// Deterministic 2D value noise + fBM for procedural architectural site terrain
function hash2(ix: number, iz: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, seed: number): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    value += amp * (valueNoise2D(x * freq, z * freq, seed + i * 19) * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

/**
 * Evaluates world-space terrain elevation Y at (x, z), blending smoothly into
 * a flat central architectural site pad (`padRadius`).
 */
export function getTerrainHeightAt(
  x: number,
  z: number,
  cfg: TerrainConfig,
): number {
  if (!cfg.enabled) return 0;

  const dist = Math.hypot(x, z);
  const pad = Math.max(0, cfg.padRadius);
  const transition = 6.5;
  let blend = 1;
  if (dist <= pad) {
    blend = 0;
  } else if (dist < pad + transition) {
    const t = (dist - pad) / transition;
    blend = t * t * (3 - 2 * t);
  }

  let h = fbm2D(x * cfg.frequency, z * cfg.frequency, cfg.seed) * cfg.amplitude;
  h +=
    Math.sin(x * cfg.frequency * 0.7) *
    Math.cos(z * cfg.frequency * 0.7) *
    (cfg.amplitude * 0.25);

  if (cfg.terraces > 0) {
    const step = Math.max(0.25, cfg.amplitude / cfg.terraces);
    h = Math.round(h / step) * step;
  }

  return h * blend - 0.02 * (1 - blend);
}

/**
 * Builds the procedural 3D terrain mesh with natural elevation vertex colors
 * and optional topographic contour lines injected via `onBeforeCompile`.
 */
export function buildTerrainGroup(
  cfg: TerrainConfig,
  clippingPlanes: THREE.Plane[],
  isSoftwareGl: boolean,
): { group: THREE.Group; waterMesh: THREE.Mesh | null } {
  const group = new THREE.Group();
  if (!cfg.enabled) return { group, waterMesh: null };

  const size = 110;
  const segs = isSoftwareGl ? 48 : 64;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const posAttr = geo.getAttribute('position');
  const colors = new Float32Array(posAttr.count * 3);

  const cLow = new THREE.Color(0x4a483c);
  const cPad = new THREE.Color(0x4c4e46);
  const cMid = new THREE.Color(0x5e6450);
  const cRock = new THREE.Color(0x736f68);
  const cPeak = new THREE.Color(0x98948b);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeightAt(x, z, cfg);
    posAttr.setY(i, y);

    const dist = Math.hypot(x, z);
    if (dist < cfg.padRadius + 0.8) {
      tmpColor.copy(cPad);
    } else if (y < -0.3) {
      tmpColor.copy(cLow);
    } else if (y < cfg.amplitude * 0.35) {
      const t = THREE.MathUtils.clamp(
        (y + 0.3) / (cfg.amplitude * 0.35 + 0.3),
        0,
        1,
      );
      tmpColor.copy(cLow).lerp(cMid, t);
    } else if (y < cfg.amplitude * 0.72) {
      const t = THREE.MathUtils.clamp(
        (y - cfg.amplitude * 0.35) / (cfg.amplitude * 0.37 + 0.01),
        0,
        1,
      );
      tmpColor.copy(cMid).lerp(cRock, t);
    } else {
      const t = THREE.MathUtils.clamp(
        (y - cfg.amplitude * 0.72) / (cfg.amplitude * 0.35 + 0.01),
        0,
        1,
      );
      tmpColor.copy(cRock).lerp(cPeak, t);
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    clippingPlanes,
    side: clippingPlanes.length > 0 ? THREE.DoubleSide : THREE.FrontSide,
  });

  if (cfg.contoursEnabled) {
    terrainMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying float vWorldElev;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vWorldElev = (modelMatrix * vec4(transformed, 1.0)).y;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying float vWorldElev;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float interval = 0.5;
           float elev = vWorldElev / interval;
           float lineDist = abs(fract(elev - 0.5) - 0.5) / max(0.0001, fwidth(elev));
           float contour = 1.0 - smoothstep(0.0, 1.35, lineDist);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.55, 0.18), contour * 0.42);`,
        );
    };
  }

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  let waterMesh: THREE.Mesh | null = null;
  if (cfg.waterEnabled) {
    const wSegs = isSoftwareGl ? 24 : 44;
    const wGeo = new THREE.PlaneGeometry(size, size, wSegs, wSegs);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b4d4f,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.72,
      clearcoat: 0.85,
      depthWrite: false,
      clippingPlanes,
    });
    waterMesh = new THREE.Mesh(wGeo, wMat);
    waterMesh.position.y = cfg.waterLevel;
    waterMesh.receiveShadow = true;
    waterMesh.renderOrder = 3;
    group.add(waterMesh);
  }

  return { group, waterMesh };
}

/**
 * Updates subtle vertex wave ripples on the water plane during simulation playback.
 */
export function updateWaterWaves(waterMesh: THREE.Mesh, elapsed: number) {
  const posAttr = waterMesh.geometry.getAttribute('position');
  if (!posAttr) return;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const wave =
      Math.sin(x * 0.45 + elapsed * 1.9) * 0.045 +
      Math.cos(z * 0.38 - elapsed * 1.4) * 0.035;
    posAttr.setY(i, wave);
  }
  posAttr.needsUpdate = true;
  waterMesh.geometry.computeVertexNormals();
}

export interface SolarComputedState {
  position: THREE.Vector3;
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  skyColor: THREE.Color;
  groundBounceColor: THREE.Color;
  hemiIntensity: number;
  backgroundColor: THREE.Color;
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
  altitudeDeg: number;
  azimuthDeg: number;
  dayFactor: number;
  twilightFactor: number;
}

export function computeSolarPositionAtHour(
  hour: number,
  latitude: number,
  dayOfYear: number,
  northOffsetDeg: number,
  radius = 34,
): { position: THREE.Vector3; altitudeDeg: number; azimuthDeg: number } {
  const hourAngleDeg = (hour - 12) * 15;
  const declinationDeg =
    23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));

  const latRad = THREE.MathUtils.degToRad(latitude);
  const decRad = THREE.MathUtils.degToRad(declinationDeg);
  const haRad = THREE.MathUtils.degToRad(hourAngleDeg);

  const sinAlt =
    Math.sin(latRad) * Math.sin(decRad) +
    Math.cos(latRad) * Math.cos(decRad) * Math.cos(haRad);
  const altRad = Math.asin(THREE.MathUtils.clamp(sinAlt, -0.99, 0.99));
  const altitudeDeg = THREE.MathUtils.radToDeg(altRad);

  const cosAz =
    (Math.sin(decRad) - Math.sin(latRad) * sinAlt) /
    Math.max(0.001, Math.cos(latRad) * Math.cos(altRad));
  let azRad = Math.acos(THREE.MathUtils.clamp(cosAz, -1, 1));
  if (hourAngleDeg > 0) azRad = Math.PI * 2 - azRad;

  const finalAzRad = azRad + THREE.MathUtils.degToRad(northOffsetDeg);
  const clampedAltRad = Math.max(THREE.MathUtils.degToRad(2.5), altRad);

  const position = new THREE.Vector3(
    Math.cos(clampedAltRad) * Math.sin(finalAzRad) * radius,
    Math.sin(clampedAltRad) * radius,
    Math.cos(clampedAltRad) * Math.cos(finalAzRad) * radius,
  );

  return {
    position,
    altitudeDeg,
    azimuthDeg: (THREE.MathUtils.radToDeg(finalAzRad) + 360) % 360,
  };
}

/**
 * Computes physically grounded solar position, color temperature, and sky/fog atmosphere
 * from Time of Day, Latitude, Day of Year, North Orientation, and Lighting Multipliers.
 */
export function computeSolarState(cfg: SunSimulationConfig): SolarComputedState {
  const { position, altitudeDeg, azimuthDeg } = computeSolarPositionAtHour(
    cfg.timeOfDay,
    cfg.latitude,
    cfg.dayOfYear,
    cfg.northOffsetDeg,
    34,
  );

  const sunDirection = position.clone().normalize();
  const dayFactor = THREE.MathUtils.clamp((altitudeDeg - 1) / 42, 0, 1);
  const twilightFactor = THREE.MathUtils.clamp((altitudeDeg + 7) / 15, 0, 1);

  const sunColor = new THREE.Color(0xff8a3c).lerp(
    new THREE.Color(0xfff5e6),
    dayFactor,
  );
  const sunIntensity =
    THREE.MathUtils.lerp(0.28, 2.35, dayFactor) *
    twilightFactor *
    cfg.sunIntensity;

  const nightBg = new THREE.Color(0x141416);
  const duskBg = new THREE.Color(0x2d241f);
  const dayBg = new THREE.Color(0x28292b);
  const backgroundColor = cfg.skyAtmosphere
    ? nightBg
        .clone()
        .lerp(duskBg, twilightFactor)
        .lerp(dayBg, dayFactor * 0.85)
    : new THREE.Color(0x1d1d1d);

  const nightZenith = new THREE.Color(0x111114);
  const duskZenith = new THREE.Color(0x242020);
  const dayZenith = new THREE.Color(0x3a3b3e);
  const zenithColor = nightZenith
    .clone()
    .lerp(duskZenith, twilightFactor)
    .lerp(dayZenith, dayFactor);

  const nightHorizon = new THREE.Color(0x181719);
  const duskHorizon = new THREE.Color(0x634532);
  const dayHorizon = new THREE.Color(0x52504c);
  const horizonColor = nightHorizon
    .clone()
    .lerp(duskHorizon, twilightFactor)
    .lerp(dayHorizon, dayFactor);

  const skyColor = cfg.skyAtmosphere
    ? new THREE.Color(0x4b4744).lerp(new THREE.Color(0xdad6ce), dayFactor)
    : new THREE.Color(0xc8c8c8);

  const groundBounceColor = new THREE.Color(0x201e1c).lerp(
    new THREE.Color(0x48443d),
    dayFactor,
  );

  const hemiIntensity =
    THREE.MathUtils.lerp(0.25, 0.85, dayFactor) * cfg.ambientIntensity;

  return {
    position,
    sunDirection,
    sunColor,
    sunIntensity,
    skyColor,
    groundBounceColor,
    hemiIntensity,
    backgroundColor,
    zenithColor,
    horizonColor,
    altitudeDeg,
    azimuthDeg,
    dayFactor,
    twilightFactor,
  };
}

/**
 * Lightweight procedural atmospheric sky dome shader with warm horizon haze
 * and solar disc glow (zero external HDRI dependencies, zero blue tint).
 */
export function createSkyDomeMesh(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(155, 28, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x36373a) },
      uHorizonColor: { value: new THREE.Color(0x54504a) },
      uGroundColor: { value: new THREE.Color(0x1b1b1c) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
      uSunColor: { value: new THREE.Color(0xffdfa8) },
      uSunGlow: { value: 0.65 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizonColor, uGroundColor, pow(clamp(-h * 2.5, 0.0, 1.0), 0.7));

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sunAmt, 14.0) * 0.32 * uSunGlow;
        col += uSunColor * pow(sunAmt, 180.0) * 0.75 * uSunGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  return mesh;
}

export function updateSkyDome(
  skyMesh: THREE.Mesh,
  solar: SolarComputedState,
  visible: boolean,
) {
  skyMesh.visible = visible;
  if (!visible) return;
  const mat = skyMesh.material as THREE.ShaderMaterial;
  mat.uniforms.uZenithColor.value.copy(solar.zenithColor);
  mat.uniforms.uHorizonColor.value.copy(solar.horizonColor);
  mat.uniforms.uSunDir.value.copy(solar.sunDirection);
  mat.uniforms.uSunColor.value.copy(solar.sunColor);
  mat.uniforms.uSunGlow.value = solar.twilightFactor;
}

export interface SunGizmoRefs {
  group: THREE.Group;
  orbGroup: THREE.Group;
  orbCoreMat: THREE.MeshBasicMaterial;
  orbHaloMat: THREE.MeshBasicMaterial;
  rayLine: THREE.Line;
  arcLine: THREE.Line;
  lastArcKey: string;
}

/**
 * Creates a visible 3D Sun Orb mesh, corona halo, directional ray guide,
 * and daily solar trajectory arc in the viewport.
 */
export function createSunGizmoGroup(): SunGizmoRefs {
  const group = new THREE.Group();
  const orbGroup = new THREE.Group();

  const orbCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
  const orbCore = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 20, 14),
    orbCoreMat,
  );
  orbGroup.add(orbCore);

  const orbHaloMat = new THREE.MeshBasicMaterial({
    color: 0xe87d24,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const orbHalo = new THREE.Mesh(
    new THREE.RingGeometry(1.45, 2.15, 32),
    orbHaloMat,
  );
  orbGroup.add(orbHalo);

  // Subtle compass cross-bars on sun orb
  const crossGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-2.6, 0, 0),
    new THREE.Vector3(2.6, 0, 0),
    new THREE.Vector3(0, -2.6, 0),
    new THREE.Vector3(0, 2.6, 0),
  ]);
  const crossMat = new THREE.LineBasicMaterial({
    color: 0xe87d24,
    transparent: true,
    opacity: 0.55,
  });
  orbGroup.add(new THREE.LineSegments(crossGeo, crossMat));

  group.add(orbGroup);

  // Ray line from sun orb down toward site origin
  const rayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 20, 0),
    new THREE.Vector3(0, 0, 0),
  ]);
  const rayLine = new THREE.Line(
    rayGeo,
    new THREE.LineDashedMaterial({
      color: 0xe87d24,
      dashSize: 0.9,
      gapSize: 0.6,
      transparent: true,
      opacity: 0.45,
    }),
  );
  group.add(rayLine);

  // Daily Solar Arc Curve (05:30 to 20:30)
  const arcGeo = new THREE.BufferGeometry();
  const arcLine = new THREE.Line(
    arcGeo,
    new THREE.LineBasicMaterial({
      color: 0xb8864a,
      transparent: true,
      opacity: 0.42,
    }),
  );
  group.add(arcLine);

  return {
    group,
    orbGroup,
    orbCoreMat,
    orbHaloMat,
    rayLine,
    arcLine,
    lastArcKey: '',
  };
}

export function updateSunGizmo(
  refs: SunGizmoRefs,
  cfg: SunSimulationConfig,
  solar: SolarComputedState,
  cameraPos: THREE.Vector3,
) {
  refs.group.visible = cfg.showSunGizmo;
  if (!cfg.showSunGizmo) return;

  refs.orbGroup.position.copy(solar.position);
  refs.orbGroup.lookAt(cameraPos);
  refs.orbCoreMat.color.copy(solar.sunColor);
  refs.orbHaloMat.opacity = 0.18 + 0.25 * solar.twilightFactor;

  const rayPos = refs.rayLine.geometry.getAttribute(
    'position',
  ) as THREE.BufferAttribute;
  rayPos.setXYZ(0, solar.position.x, solar.position.y, solar.position.z);
  rayPos.setXYZ(1, 0, 0.2, 0);
  rayPos.needsUpdate = true;
  refs.rayLine.computeLineDistances();

  const arcKey = `${cfg.latitude}_${cfg.dayOfYear}_${cfg.northOffsetDeg}`;
  if (refs.lastArcKey !== arcKey) {
    refs.lastArcKey = arcKey;
    const arcPts: THREE.Vector3[] = [];
    for (let h = 5.5; h <= 20.5; h += 0.5) {
      const sample = computeSolarPositionAtHour(
        h,
        cfg.latitude,
        cfg.dayOfYear,
        cfg.northOffsetDeg,
        34,
      );
      if (sample.altitudeDeg >= -2) {
        arcPts.push(sample.position);
      }
    }
    refs.arcLine.geometry.dispose();
    refs.arcLine.geometry = new THREE.BufferGeometry().setFromPoints(arcPts);
  }
}
