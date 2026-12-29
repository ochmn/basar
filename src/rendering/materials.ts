import * as THREE from 'three';

/** Weather and time, shared by every outdoor material so the whole world changes together. */
export const env = {
  uTime: { value: 0 },
  /** 0 breeze … 1 gale. */
  uWind: { value: 0.2 },
  /** Snow lying on upward faces, 0…1. */
  uSnow: { value: 0 },
  /** Strength of drifting cloud shadows. */
  uCloud: { value: 0.6 },
  uRim: { value: new THREE.Color(0xffe3b0) },
};

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return vnoise(p)*.55 + vnoise(p*2.1+7.)*.3 + vnoise(p*4.3+3.)*.15; }
`;

export interface WorldMaterialOptions {
  /** Bends with the wind: metres of sway per metre of height. */
  sway?: number;
  /** How well snow sticks. */
  snow?: number;
  /** Warm light along the silhouette, for characters. */
  rim?: number;
  /** Extra GLSL that may edit `diffuseColor`, with `vWPos` and `vWNor` in scope. */
  fragment?: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Light every blade like the ground it grows from. */
  groundNormal?: boolean;
}

let variant = 0;

export const worldMaterial = (params: THREE.MeshLambertMaterialParameters, o: WorldMaterialOptions = {}): THREE.MeshLambertMaterial => {
  const m = new THREE.MeshLambertMaterial(params);
  const key = `world-${variant++}`;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, env, o.uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uWind; varying vec3 vWPos; varying vec3 vWNor;
mat4 worldFrame(){
  #ifdef USE_INSTANCING
    return modelMatrix * instanceMatrix;
  #else
    return modelMatrix;
  #endif
}`)
      .replace('#include <beginnormal_vertex>', o.groundNormal
        ? 'vec3 objectNormal = normalize(transpose(mat3(worldFrame())) * vec3(0., 1., 0.));'
        : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  mat4 wf = worldFrame();
  vec4 wp = wf * vec4(transformed, 1.);
  ${o.sway ? `
  float gust = sin(wp.x*.35 + uTime*(1.1+uWind*2.2)) * .6 + sin(wp.z*.6 + wp.x*.2 + uTime*(2.3+uWind*3.)) * .4;
  float lean = (gust * (.25 + uWind*.55) + uWind*.7) * ${o.sway.toFixed(3)} * max(0., transformed.y);
  vec3 push = vec3(lean, 0., lean*.35);
  float sc = dot(wf[1].xyz, wf[1].xyz);
  transformed += (transpose(mat3(wf)) * push) / sc;
  wp.xyz += push;` : ''}
  vWPos = wp.xyz;
  vWNor = normalize(mat3(wf) * ${o.groundNormal ? 'objectNormal' : 'normal'});
}`);
    // Blades are lit like the ground from both sides, so back faces must not flip the normal.
    if (o.groundNormal) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uWind, uSnow, uCloud; uniform vec3 uRim; varying vec3 vWPos; varying vec3 vWNor;
${Object.entries(o.uniforms ?? {}).map(([k, u]) => (u.value instanceof THREE.Texture ? `uniform sampler2D ${k};` : `uniform float ${k};`)).join('\n')}
${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${o.fragment ?? ''}
{
  float patchy = vnoise(vWPos.xz * 1.7) * .5 + vnoise(vWPos.xz * .4) * .5;
  float lie = smoothstep(.2, .8, normalize(vWNor).y + (patchy - .5) * .5);
  float cover = smoothstep(1. - uSnow * 1.25, 1.35 - uSnow * 1.25, patchy) * lie * ${(o.snow ?? 1).toFixed(2)};
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9, .94, .97), cover * .93);
  float cl = smoothstep(.48, .72, fbm(vWPos.xz * .035 + vec2(uTime * .018, uTime * .007)));
  diffuseColor.rgb *= 1. - cl * uCloud * .34;
}`)
      .replace('#include <opaque_fragment>', `${o.rim ? `
{
  float f = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 2.6);
  outgoingLight += uRim * f * ${o.rim.toFixed(2)} * (.35 + .65 * saturate(vWNor.y * .6 + .4));
}` : ''}
#include <opaque_fragment>`);
  };
  return m;
};
