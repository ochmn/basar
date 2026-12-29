import * as THREE from 'three';
import { env, NOISE_GLSL } from './materials';

/**
 * Shell fur: the same surface drawn a few more times, each layer pushed out along the normal and thinned
 * by noise. One instanced draw call per furry part.
 */
export const furShells = (geo: THREE.BufferGeometry, layers: number, length: number, density = 34, droop = 0.5): THREE.InstancedMesh => {
  const uLayers = { value: layers };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.customProgramCacheKey = () => `fur-${length}-${density}-${droop}`;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uLayers = uLayers;
    s.uniforms.uTime = env.uTime;
    s.uniforms.uWind = env.uWind;
    s.uniforms.uRim = env.uRim;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uLayers; varying float vLayer; varying vec3 vFur;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
vLayer = (float(gl_InstanceID) + 1.) / uLayers;
vFur = position;
float bend = vLayer * vLayer * ${length.toFixed(3)};
transformed += normal * vLayer * ${length.toFixed(3)};
transformed.y -= bend * ${droop.toFixed(2)};
transformed.z -= bend * .45;
transformed.x += bend * sin(uTime * 3. + position.z * 6.) * uWind * .6;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vLayer; varying vec3 vFur; uniform vec3 uRim;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
{
  vec2 a = vFur.zy * vec2(.62, 1.) * ${density.toFixed(1)} + vFur.x * 23.;
  vec2 b = vFur.xz * vec2(1., .62) * ${density.toFixed(1)} + vFur.y * 17.;
  float strand = max(vnoise(a), vnoise(b));
  if (strand < .28 + vLayer * .62) discard;
  diffuseColor.rgb *= .62 + vLayer * .72;
}`)
      .replace('#include <opaque_fragment>', /* glsl */ `
outgoingLight += uRim * pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.) * .10 * vLayer;
#include <opaque_fragment>`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, layers);
  const id = new THREE.Matrix4();
  for (let i = 0; i < layers; i++) mesh.setMatrixAt(i, id);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  mesh.userData.setDetail = (share: number): void => {
    mesh.count = uLayers.value = Math.max(3, Math.round(layers * share));
  };
  return mesh;
};
