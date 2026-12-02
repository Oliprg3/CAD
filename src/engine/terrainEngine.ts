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

  const cLow = new THREE.Color(0x3a642b);
  const cPad = new THREE.Color(0x4f7d3a);
  const cMid = new THREE.Color(0x4c7c37);
  const cGrassBright = new THREE.Color(0x639445);
  const cRock = new THREE.Color(0x6e8550);
  const cPeak = new THREE.Color(0x888e76);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeightAt(x, z, cfg);
    posAttr.setY(i, y);

    const grassPatch = valueNoise2D(x * 0.24, z * 0.24, cfg.seed + 13);
    const dist = Math.hypot(x, z);
    if (dist < cfg.padRadius + 0.9) {
      tmpColor.copy(cPad).lerp(cGrassBright, grassPatch * 0.24);
    } else if (y < -0.25) {
      tmpColor.copy(cLow).lerp(cMid, grassPatch * 0.35);
    } else if (y < cfg.amplitude * 0.38) {
      const t = THREE.MathUtils.clamp(
        (y + 0.25) / (cfg.amplitude * 0.38 + 0.25),
        0,
        1,
      );
      tmpColor.copy(cLow).lerp(cMid, t).lerp(cGrassBright, grassPatch * 0.32);
    } else if (y < cfg.amplitude * 0.74) {
      const t = THREE.MathUtils.clamp(
        (y - cfg.amplitude * 0.38) / (cfg.amplitude * 0.36 + 0.01),
        0,
        1,
      );
      tmpColor.copy(cMid).lerp(cGrassBright, 0.35 * grassPatch).lerp(cRock, t);
    } else {
      const t = THREE.MathUtils.clamp(
        (y - cfg.amplitude * 0.74) / (cfg.amplitude * 0.32 + 0.01),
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
    roughness: 0.94,
    metalness: 0.01,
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
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.42, 0.16), contour * 0.28);`,
        );
    };
  }

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  let waterMesh: THREE.Mesh | null = null;
  if (cfg.waterEnabled) {
    const wSegs = isSoftwareGl ? 22 : 40;
    const wGeo = new THREE.PlaneGeometry(size, size, wSegs, wSegs);
    wGeo.rotateX(-Math.PI / 2);
    const wMat = new THREE.MeshPhysicalMaterial({
      color: 0x265c78,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.78,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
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
 * Updates subtle vertex wave ripples on the water plane using fast analytic normals
 * (avoids expensive per-frame geometry.computeVertexNormals() triangle averaging).
 */
export function updateWaterWaves(waterMesh: THREE.Mesh, elapsed: number) {
  const posAttr = waterMesh.geometry.getAttribute('position');
  const normAttr = waterMesh.geometry.getAttribute('normal');
  if (!posAttr) return;
  const kx = 0.45;
  const kz = 0.38;
  const ax = 0.045;
  const az = 0.035;
  const phaseX = elapsed * 1.9;
  const phaseZ = -elapsed * 1.4;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const argX = x * kx + phaseX;
    const argZ = z * kz + phaseZ;
    const wave = Math.sin(argX) * ax + Math.cos(argZ) * az;
    posAttr.setY(i, wave);

    if (normAttr) {
      const dhdx = Math.cos(argX) * ax * kx;
      const dhdz = -Math.sin(argZ) * az * kz;
      const invLen = 1 / Math.hypot(-dhdx, 1, -dhdz);
      normAttr.setXYZ(i, -dhdx * invLen, invLen, -dhdz * invLen);
    }
  }
  posAttr.needsUpdate = true;
  if (normAttr) {
    normAttr.needsUpdate = true;
  } else {
    waterMesh.geometry.computeVertexNormals();
  }
}

export interface SolarComputedState {
  /** Active directional light position (sun by day/twilight, elevated moon arc at night). */
  position: THREE.Vector3;
  /** True solar sphere position along heliodon path (for visible sun orb). */
  sunPosition: THREE.Vector3;
  /** True solar unit direction (allowed below horizon for twilight sky gradient). */
  sunDirection: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  skyColor: THREE.Color;
  groundBounceColor: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  backgroundColor: THREE.Color;
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
  groundSkyColor: THREE.Color;
  fogDensity: number;
  envScale: number;
  altitudeDeg: number;
  azimuthDeg: number;
  dayFactor: number;
  twilightFactor: number;
  nightFactor: number;
  goldenFactor: number;
}

export function computeSolarPositionAtHour(
  hour: number,
  latitude: number,
  dayOfYear: number,
  northOffsetDeg: number,
  radius = 44,
  clampMinAltitudeDeg: number | null = null,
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
  const effectiveAltRad =
    clampMinAltitudeDeg === null
      ? altRad
      : Math.max(THREE.MathUtils.degToRad(clampMinAltitudeDeg), altRad);

  const position = new THREE.Vector3(
    Math.cos(effectiveAltRad) * Math.sin(finalAzRad) * radius,
    Math.sin(effectiveAltRad) * radius,
    Math.cos(effectiveAltRad) * Math.cos(finalAzRad) * radius,
  );

  return {
    position,
    altitudeDeg,
    azimuthDeg: (THREE.MathUtils.radToDeg(finalAzRad) + 360) % 360,
  };
}

/**
 * Computes physically grounded solar position, atmospheric blue sky gradient,
 * golden-hour scattering, nocturnal moonlight rig, and dynamic fill/IBL parameters.
 */
export function computeSolarState(cfg: SunSimulationConfig): SolarComputedState {
  const trueSolar = computeSolarPositionAtHour(
    cfg.timeOfDay,
    cfg.latitude,
    cfg.dayOfYear,
    cfg.northOffsetDeg,
    44,
    null,
  );

  const altitudeDeg = trueSolar.altitudeDeg;
  const azimuthDeg = trueSolar.azimuthDeg;
  const sunPosition = trueSolar.position;
  const sunDirection = sunPosition.clone().normalize();

  // Smooth atmospheric curves
  const dayFactor = THREE.MathUtils.smoothstep(altitudeDeg, 0, 38);
  const twilightFactor = THREE.MathUtils.smoothstep(altitudeDeg, -8, 9);
  const nightFactor = THREE.MathUtils.smoothstep(-altitudeDeg, 1, 9);
  const goldenFactor = Math.sin(
    THREE.MathUtils.clamp((altitudeDeg + 4) / 26, 0, 1) * Math.PI,
  ) * (1 - dayFactor * 0.72);

  // Active directional light: follows sun above horizon, smoothly transitions to elevated cool moon at night
  const azRad = THREE.MathUtils.degToRad(azimuthDeg);
  const moonAz = azRad + Math.PI * 0.75;
  const moonAlt = THREE.MathUtils.degToRad(32);
  const moonPosition = new THREE.Vector3(
    Math.cos(moonAlt) * Math.sin(moonAz) * 44,
    Math.sin(moonAlt) * 44,
    Math.cos(moonAlt) * Math.cos(moonAz) * 44,
  );
  const clampedDayLight = computeSolarPositionAtHour(
    cfg.timeOfDay,
    cfg.latitude,
    cfg.dayOfYear,
    cfg.northOffsetDeg,
    44,
    3.5,
  ).position;

  const position = clampedDayLight.clone().lerp(moonPosition, nightFactor);

  // Solar / Lunar key color & intensity
  const lowSunColor = new THREE.Color(0xff7e38);
  const warmMidSun = new THREE.Color(0xffe7c2);
  const noonSun = new THREE.Color(0xfff9f0);
  const moonColor = new THREE.Color(0x9bc0f0);

  const solarColor = lowSunColor
    .clone()
    .lerp(warmMidSun, THREE.MathUtils.smoothstep(altitudeDeg, 2, 16))
    .lerp(noonSun, dayFactor);
  const sunColor = solarColor.lerp(moonColor, nightFactor);

  const solarDiskGain =
    THREE.MathUtils.lerp(0.85, 2.55, dayFactor) *
    THREE.MathUtils.smoothstep(altitudeDeg, -4, 6);
  const moonGain = 0.52 * nightFactor;
  const sunIntensity = (solarDiskGain + moonGain) * cfg.sunIntensity;

  // Natural atmospheric sky gradient (blue sky day -> golden twilight -> deep starry night)
  const nightZenith = new THREE.Color(0x070d1c);
  const duskZenith = new THREE.Color(0x284573);
  const dayZenith = new THREE.Color(0x2262bd);
  const zenithColor = nightZenith
    .clone()
    .lerp(duskZenith, twilightFactor)
    .lerp(dayZenith, dayFactor);

  const nightHorizon = new THREE.Color(0x132038);
  const duskHorizon = new THREE.Color(0xe5874a);
  const dayHorizon = new THREE.Color(0xa6d2f5);
  const horizonColor = nightHorizon
    .clone()
    .lerp(duskHorizon, twilightFactor * (1 - dayFactor * 0.78))
    .lerp(dayHorizon, dayFactor);

  const groundSkyColor = new THREE.Color(0x0b1019)
    .lerp(new THREE.Color(0x3b3530), twilightFactor)
    .lerp(new THREE.Color(0x526370), dayFactor);

  const backgroundColor = cfg.skyAtmosphere
    ? horizonColor.clone().lerp(zenithColor, 0.35)
    : new THREE.Color(0x1d1d1d);

  // Hemisphere sky & terrain bounce lighting
  const skyColor = cfg.skyAtmosphere
    ? new THREE.Color(0x2a3e63)
        .lerp(new THREE.Color(0xffc99e), goldenFactor * 0.65)
        .lerp(new THREE.Color(0xb8dcff), dayFactor)
    : new THREE.Color(0xc8c8c8);

  const groundBounceColor = new THREE.Color(0x171b24)
    .lerp(new THREE.Color(0x45392f), twilightFactor)
    .lerp(new THREE.Color(0x635b4d), dayFactor);

  const hemiIntensity =
    THREE.MathUtils.lerp(0.24, 0.92, dayFactor) * cfg.ambientIntensity;

  // Dynamic architectural sky counter-fill (prevents crushed shadow faces by day, cools down at night)
  const rimColor = cfg.skyAtmosphere
    ? new THREE.Color(0x3a527a)
        .lerp(new THREE.Color(0xa4c8ee), dayFactor)
    : new THREE.Color(0xd4d0c8);
  const rimIntensity =
    (cfg.skyAtmosphere
      ? THREE.MathUtils.lerp(0.16, 0.52, dayFactor)
      : 0.45) * cfg.ambientIntensity;

  // Realistic fog & IBL scaling (so nocturnal interiors glow warmly instead of washed out by bright IBL)
  const fogDensity = cfg.skyAtmosphere
    ? THREE.MathUtils.lerp(0.0034, 0.0016, dayFactor)
    : 0.002;
  const envScale = cfg.skyAtmosphere
    ? THREE.MathUtils.lerp(0.16, 1.0, Math.max(dayFactor, twilightFactor * 0.42))
    : 1.0;

  return {
    position,
    sunPosition,
    sunDirection,
    sunColor,
    sunIntensity,
    skyColor,
    groundBounceColor,
    hemiIntensity,
    rimColor,
    rimIntensity,
    backgroundColor,
    zenithColor,
    horizonColor,
    groundSkyColor,
    fogDensity,
    envScale,
    altitudeDeg,
    azimuthDeg,
    dayFactor,
    twilightFactor,
    nightFactor,
    goldenFactor,
  };
}

/**
 * Physically inspired procedural sky dome shader featuring Rayleigh blue sky,
 * golden-hour horizon scattering, blazing solar disc + Mie aureole, wispy clouds, and night stars.
 */
export function createSkyDomeMesh(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(170, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x2262bd) },
      uHorizonColor: { value: new THREE.Color(0xa6d2f5) },
      uGroundColor: { value: new THREE.Color(0x526370) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
      uSunColor: { value: new THREE.Color(0xfff5e0) },
      uSunGlow: { value: 1.0 },
      uDayFactor: { value: 0.85 },
      uNightFactor: { value: 0.0 },
      uGoldenFactor: { value: 0.15 },
      uCloudDrift: { value: 0.0 },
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
      uniform float uDayFactor;
      uniform float uNightFactor;
      uniform float uGoldenFactor;
      uniform float uCloudDrift;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float cloudFbm(vec2 p) {
        float v = 0.0;
        v += 0.58 * noise2(p);
        v += 0.28 * noise2(p * 2.13 + vec2(4.2, 1.7));
        v += 0.14 * noise2(p * 4.37 - vec2(2.1, 6.3));
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        vec3 sDir = normalize(uSunDir);
        float h = dir.y;

        vec3 col = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, pow(clamp(h, 0.0, 1.0), 0.52))
          : mix(uHorizonColor, uGroundColor, pow(clamp(-h * 2.2, 0.0, 1.0), 0.65));

        float sunDot = max(dot(dir, sDir), 0.0);
        float horizonBand = exp(-abs(h) * 6.5);

        // Forward Mie horizon scatter & golden-hour solar blush
        vec3 scatterTint = mix(uSunColor, vec3(1.0, 0.55, 0.24), uGoldenFactor * 0.72);
        col += scatterTint * pow(sunDot, 4.0) * (0.20 + 0.34 * horizonBand) * uSunGlow;
        col += uSunColor * pow(sunDot, 28.0) * 0.42 * uSunGlow;

        // Soft wispy architectural clouds above horizon
        if (h > 0.025) {
          vec2 cloudUv = dir.xz / (h + 0.18) * 1.45 + vec2(uCloudDrift, uCloudDrift * 0.35);
          float cMask = cloudFbm(cloudUv);
          float cloudDensity = smoothstep(0.52, 0.84, cMask) * smoothstep(0.025, 0.22, h);
          vec3 cloudLit = mix(vec3(0.95, 0.97, 1.0), uSunColor * 1.08, 0.22 + 0.45 * pow(sunDot, 5.0));
          cloudLit *= mix(0.22, 1.0, clamp(uDayFactor + uGoldenFactor * 0.55, 0.0, 1.0));
          col = mix(col, cloudLit, cloudDensity * 0.56 * (1.0 - uNightFactor * 0.85));
        }

        // Crisp blazing solar disc + tight aureole above horizon
        float aboveHorizon = smoothstep(-0.02, 0.03, h);
        float disc = smoothstep(0.99935, 0.99982, sunDot);
        col += uSunColor * (pow(sunDot, 220.0) * 1.15 + disc * 3.2) * uSunGlow * aboveHorizon;

        // Subtle crisp stars on clear night sky
        if (uNightFactor > 0.05 && h > 0.06) {
          vec2 starGrid = floor(dir.xz / (h + 0.35) * 145.0);
          float starSeed = hash21(starGrid);
          if (starSeed > 0.992) {
            float twinkle = 0.55 + 0.45 * fract(starSeed * 91.7);
            col += vec3(0.82, 0.90, 1.0) * twinkle * uNightFactor * smoothstep(0.06, 0.35, h) * 0.85;
          }
        }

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
  cloudDrift = 0,
) {
  skyMesh.visible = visible;
  if (!visible) return;
  const mat = skyMesh.material as THREE.ShaderMaterial;
  mat.uniforms.uZenithColor.value.copy(solar.zenithColor);
  mat.uniforms.uHorizonColor.value.copy(solar.horizonColor);
  mat.uniforms.uGroundColor.value.copy(solar.groundSkyColor);
  mat.uniforms.uSunDir.value.copy(solar.sunDirection);
  mat.uniforms.uSunColor.value.copy(solar.sunColor);
  mat.uniforms.uSunGlow.value = solar.twilightFactor;
  mat.uniforms.uDayFactor.value = solar.dayFactor;
  mat.uniforms.uNightFactor.value = solar.nightFactor;
  mat.uniforms.uGoldenFactor.value = solar.goldenFactor;
  mat.uniforms.uCloudDrift.value = cloudDrift;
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
 * Creates a clean architectural heliodon gizmo: glowing solar orb + soft corona halo,
 * subtle dashed ray guide, and daily solar trajectory arc.
 */
export function createSunGizmoGroup(): SunGizmoRefs {
  const group = new THREE.Group();
  const orbGroup = new THREE.Group();

  const orbCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });
  const orbCore = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 20, 14),
    orbCoreMat,
  );
  orbGroup.add(orbCore);

  const orbHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffc978,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const orbHalo = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 2.35, 32),
    orbHaloMat,
  );
  orbGroup.add(orbHalo);

  group.add(orbGroup);

  // Subtle solar angle ray guide from sun orb toward site origin
  const rayGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 20, 0),
    new THREE.Vector3(0, 0, 0),
  ]);
  const rayLine = new THREE.Line(
    rayGeo,
    new THREE.LineDashedMaterial({
      color: 0xf4a852,
      dashSize: 1.0,
      gapSize: 0.85,
      transparent: true,
      opacity: 0.28,
    }),
  );
  group.add(rayLine);

  // Daily Solar Arc Curve (05:30 to 20:30)
  const arcGeo = new THREE.BufferGeometry();
  const arcLine = new THREE.Line(
    arcGeo,
    new THREE.LineBasicMaterial({
      color: 0xe2a964,
      transparent: true,
      opacity: 0.28,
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

  const sunAboveHorizon = solar.altitudeDeg > -1.2;
  refs.orbGroup.visible = sunAboveHorizon;
  refs.rayLine.visible = sunAboveHorizon;

  if (sunAboveHorizon) {
    refs.orbGroup.position.copy(solar.sunPosition);
    refs.orbGroup.lookAt(cameraPos);
    refs.orbCoreMat.color.copy(solar.sunColor);
    refs.orbHaloMat.opacity = 0.16 + 0.24 * solar.twilightFactor;

    const rayPos = refs.rayLine.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    rayPos.setXYZ(
      0,
      solar.sunPosition.x,
      solar.sunPosition.y,
      solar.sunPosition.z,
    );
    rayPos.setXYZ(1, 0, 0.2, 0);
    rayPos.needsUpdate = true;
    refs.rayLine.computeLineDistances();
  }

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
        44,
        null,
      );
      if (sample.altitudeDeg >= -1.5) {
        arcPts.push(sample.position);
      }
    }
    refs.arcLine.geometry.dispose();
    refs.arcLine.geometry = new THREE.BufferGeometry().setFromPoints(arcPts);
  }
}
