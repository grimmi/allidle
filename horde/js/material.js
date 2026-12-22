// Materialien: ein gemeinsames für Bauten und Geräte (Fotooberflächen als Stapel), eines für Figuren.
import { Color, MeshDepthMaterial, MeshStandardMaterial, Vector4 } from '../vendor/three.js';

/** Gemeinsame Werte aller Materialien, je nach Tageszeit anders. */
export const shared = {
  uTime: { value: 0 },
  uHeight: { value: 1 }, // Höhe des Bildes in Pixeln
  uMist: { value: new Color('#2a2436') }, // Dunst, in dem die Ferne verschwindet
  uRim: { value: new Color('#7f8fc0') }, // Gegenlicht an den Kanten
  uSpots: { value: [new Vector4(), new Vector4(), new Vector4()] }, // Lichtkegel am Boden: x, z, Radius, Stärke
  uSpotColor: { value: new Color('#fff1c9') },
  uWet: { value: 0 },
  uFar: { value: new Vector4(0, -1, 3.5, 46) }, // Blickrichtung in die Tiefe (x, z) und wo der Dunst beginnt und endet
  uSurface: { value: null },
  uRelief: { value: null },
  uInside: { value: new Vector4() }, // Innenräume des Turms (Seitenansicht): an/aus, Höhe des Erdgeschosses, Stockwerkshöhe, Dach
  uFire: { value: new Vector4() }, // großes Feuer: x, z, Reichweite, Stärke
};

const NOISE = `
  float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`;
// Relief ohne vorberechnete Tangenten: Richtung der Bildachsen aus den Nachbarpixeln
const BUMP = `
  vec3 bump(vec3 n, vec2 uv, vec2 slope) {
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 a = dFdx(uv), b = dFdy(uv);
    vec3 t = cross(q1, n) * a.x + cross(n, q0) * b.x; vec3 s = cross(q1, n) * a.y + cross(n, q0) * b.y;
    float d = max(dot(t, t), dot(s, s)); float k = d == 0.0 ? 0.0 : inversesqrt(d);
    return normalize(t * slope.x * k + s * slope.y * k + n * sqrt(max(0.05, 1.0 - dot(slope, slope)))); }`;
// Skelett: je Bildzeile eine Haltung, je Gelenk drei Bildpunkte. anim: Zeile, zweite Zeile, deren Anteil, Treffer
const SKIN = `
  attribute vec4 bone; attribute vec4 anim; uniform highp sampler2D uBones;
  mat4 boneAt(int row, int b) { b *= 3; vec4 x = texelFetch(uBones, ivec2(b, row), 0), y = texelFetch(uBones, ivec2(b + 1, row), 0), z = texelFetch(uBones, ivec2(b + 2, row), 0);
    return mat4(x.x, y.x, z.x, 0.0, x.y, y.y, z.y, 0.0, x.z, y.z, z.z, 0.0, x.w, y.w, z.w, 1.0); }
  mat4 poseOf(int b) { int row = int(anim.x); float f = fract(anim.x); mat4 m = boneAt(row, b) * (1.0 - f) + boneAt(row + 1, b) * f;
    if (anim.z > 0.01) m = m * (1.0 - anim.z) + boneAt(int(anim.y), b) * anim.z; return m; }
  mat4 skinMatrix() { float w = bone.z / 255.0; mat4 m = poseOf(int(bone.x)); if (w < 0.99) m = m * w + poseOf(int(bone.y)) * (1.0 - w); return m; }`;
const withSkin = (code) => `${SKIN}\n${code}`.replace('void main() {', 'void main() {\n mat4 skinM = skinMatrix();')
  .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = mat3(skinM) * objectNormal;')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = (skinM * vec4(transformed, 1.0)).xyz;');
const WORLD = `
  vec4 worldAt = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    worldAt = instanceMatrix * worldAt;
  #endif
  vWorld = (modelMatrix * worldAt).xyz;`;
const HEAD = 'uniform vec3 uMist, uRim, uSpotColor; uniform vec4 uFar, uFire, uInside; uniform vec4 uSpots[3]; uniform float uWet, uTime; varying vec3 vWorld;';
const LIGHT = (spot, rim) => `
  float spotLight = 0.0;
  for (int i = 0; i < 3; i++) { vec4 s = uSpots[i]; float d = length((vWorld.xz - s.xy) * vec2(1.0, 0.75)) / max(0.01, s.z);
    spotLight += s.w * (smoothstep(1.0, 0.2, d) * 0.8 + smoothstep(0.75, 0.0, d) * 0.4); }
  spotLight *= smoothstep(4.5, 0.0, vWorld.y);
  vec3 worldNormal = inverseTransformDirection(normal, viewMatrix);
  totalEmissiveRadiance += diffuseColor.rgb * uSpotColor * min(spotLight, 1.9) * ${spot} * (0.55 + 0.45 * clamp(worldNormal.y - worldNormal.x, -0.6, 1.0));
  vec3 toFire = vec3(uFire.x - vWorld.x, 1.2 - vWorld.y, uFire.y - vWorld.z); float fireAt = length(toFire);
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.36, 0.09) * uFire.w * pow(max(0.0, 1.0 - fireAt / max(0.1, uFire.z)), 2.0) * (0.35 + 0.65 * clamp(dot(worldNormal, toFire / max(0.01, fireAt)), 0.0, 1.0));
  if (uInside.x > 0.0 && vWorld.x < -0.02 && vWorld.x > -2.75 && abs(vWorld.z) < 1.5 && vWorld.y < uInside.w) {
    // Jede Etage hat ihre Lampe
    vec3 bulb = vec3(-1.3, uInside.y + (floor((vWorld.y - uInside.y + 0.03) / uInside.z) + 0.72) * uInside.z, 0.1) - vWorld; float far = length(bulb);
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.68, 0.38) * 0.75 / (0.35 + far * far) * clamp(dot(worldNormal, bulb / far) * 0.65 + 0.35, 0.0, 1.0);
  }
  float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += uRim * edge * ${rim} * (0.3 + diffuseColor.rgb);`;
// Himmelslicht kommt kaum in Räume und spiegelt sich in Pfützen nur gedämpft
const SKYLIGHT = (more = '') => `#include <aomap_fragment>
  float roomy = uInside.x * step(vWorld.x, -0.04) * step(-2.75, vWorld.x) * step(abs(vWorld.z), 1.5) * step(vWorld.y, uInside.w);
  float storey = fract((vWorld.y - uInside.y + 0.02) / uInside.z);
  float open = mix(1.0, (0.16 + 0.34 * smoothstep(-1.4, 1.5, vWorld.z)) * (0.6 + 0.4 * smoothstep(0.0, 0.3, storey)) * (0.55 + 0.45 * smoothstep(1.0, 0.6, storey)), roomy);
  ${more}
  reflectedLight.indirectDiffuse *= open; reflectedLight.indirectSpecular *= open;`;
const MIST = `
  float haze = smoothstep(uFar.z, uFar.w, dot(vWorld.xz, uFar.xy));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, haze * (0.97 - 0.25 * smoothstep(4.0, 22.0, vWorld.y)));`;

/**
 * Bauten, Geräte, Straße. Eckpunkte tragen color (Tönung) und mat (Ebene, Leuchten, Glätte, Metall).
 * ground: Straße aus Asphalt, Schutt und Pfützen. bones: hängt an Figuren (Helme, Gewehre).
 */
export function worldMaterial({ ground = false, bones = null } = {}) {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uBones: { value: bones } });
    let vertex = `attribute vec4 mat; varying vec4 vMat; varying vec2 vTile; varying vec3 vWorld;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', `#include <project_vertex>\n vMat = mat; vTile = uv;\n${WORLD}`);
    if (bones) vertex = withSkin(vertex);
    shader.vertexShader = vertex;
    let fragment = `precision highp sampler2DArray; uniform sampler2DArray uSurface, uRelief; varying vec4 vMat; varying vec2 vTile; ${HEAD}\n${NOISE}\n${shader.fragmentShader}`
      .replace('void main() {', `${BUMP}\nvoid main() {`);
    fragment = ground ? fragment
      .replace('#include <color_fragment>', `
      #ifdef PLAIN
        // Sparsame Straße: je Bildpunkt eine Ebene statt sieben
        vec2 gp = vWorld.xz; float road = smoothstep(3.15, 3.0, abs(gp.y + 0.1) + n2(gp * 3.0) * 0.4 - 0.2); float stain = n2(gp * 0.9 + 3.0);
        vec3 base = texture(uSurface, vec3(gp * mix(0.36, 0.42, road), road > 0.5 ? 0.0 : 11.0)).rgb;
        float line = smoothstep(0.085, 0.07, abs(gp.y)) * step(0.45, fract(gp.x * 0.3)) + smoothstep(0.055, 0.045, abs(abs(gp.y + 0.1) - 2.72));
        diffuseColor.rgb = mix(base * (0.62 + stain * 0.75), vec3(0.44, 0.42, 0.36), line * road * 0.5);
        float puddle = smoothstep(0.62, 0.72, stain) * road * uWet, damp = uWet * 0.5, puddles = puddle; diffuseColor.rgb *= 1.0 - damp * 0.45 - puddle * 0.25; vec2 slope = vec2(0.0);
      #else
        vec2 gp = vWorld.xz; float road = smoothstep(3.3, 3.0, abs(gp.y + 0.1) + n2(gp * 5.0) * 0.25 + n2(gp * 1.4) * 0.3 - 0.2);
        vec2 tile = gp * 0.42; vec2 turned = mat2(0.8, 0.6, -0.6, 0.8) * gp * 0.23 + 0.37;
        vec3 a1 = texture(uSurface, vec3(tile, 0.0)).rgb, a2 = texture(uSurface, vec3(turned, 0.0)).rgb;
        float blend = smoothstep(0.35, 0.65, n2(gp * 0.7));
        vec3 asphalt = mix(a1, a2, blend) * vec3(0.92, 0.94, 1.0);
        vec3 r1 = texture(uRelief, vec3(tile, 0.0)).rgb, r2 = texture(uRelief, vec3(turned, 0.0)).rgb; vec3 rr = mix(r1, r2, blend);
        float stain = n2(gp * 0.9 + 3.0) * 0.6 + n2(gp * 2.7) * 0.4; asphalt *= 0.62 + stain * 0.75;
        vec2 tarP = gp * vec2(0.8, 2.3); float tar = smoothstep(0.03, 0.012, abs(n2(tarP + 9.0) - 0.5)) * smoothstep(0.4, 0.6, n2(gp * 0.6 + 2.0)); asphalt *= 1.0 - tar * 0.7;
        float worn = smoothstep(0.32, 0.62, n2(gp * 3.1) * 0.6 + texture(uSurface, vec3(gp * 0.9, 0.0)).g * 1.6);
        float line = smoothstep(0.085, 0.07, abs(gp.y)) * step(0.45, fract(gp.x * 0.3)) + smoothstep(0.055, 0.045, abs(abs(gp.y + 0.1) - 2.72));
        asphalt = mix(asphalt, vec3(0.44, 0.42, 0.36), line * worn * 0.72);
        vec3 dirt = mix(texture(uSurface, vec3(gp * 0.36, 11.0)).rgb * vec3(0.9, 0.8, 0.72), texture(uSurface, vec3(gp * 0.5, 10.0)).rgb * 0.6, smoothstep(0.3, 0.7, n2(gp * 0.8 + 5.0)));
        float litter = smoothstep(0.66, 0.78, n2(gp * 2.2 + 11.0) * 0.6 + n2(gp * 7.0) * 0.4); 
        diffuseColor.rgb = mix(dirt, mix(asphalt, dirt, litter * 0.55), road);
        float low = n2(gp * vec2(0.5, 1.0) + 4.0) * 0.75 + (1.0 - rr.z) * 0.1 + n2(gp * 3.0) * 0.17;
        float puddle = smoothstep(0.60, 0.74, low) * mix(0.35, 1.0, road) * uWet; float damp = smoothstep(0.42, 0.62, low) * uWet;
        diffuseColor.rgb *= 1.0 - damp * 0.45; diffuseColor.rgb *= 1.0 - puddle * 0.55;
        float puddles = puddle; vec2 slope = (mix(texture(uRelief, vec3(gp * 0.5, 10.0)).rg, rr.xy, road) * 2.0 - 1.0) * (1.0 - puddle);
        slope += puddle * uWet * 0.035 * vec2(sin(gp.x * 21.0 + uTime * 6.0), sin(gp.y * 25.0 - uTime * 7.0)) * step(0.6, uWet);
      #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.93, 0.5, max(damp, uWet * 0.55)), 0.04, puddle);')
      .replace('#include <normal_fragment_maps>', '#ifndef PLAIN\n normal = bump(normal, vWorld.xz * vec2(1.0, -1.0), slope * 1.1);\n #endif')
      : fragment
        .replace('#include <color_fragment>', `
        float layer = floor(vMat.x + 0.5); 
        #ifdef PLAIN
          vec3 relief = vec3(0.5, 0.5, 0.75);
        #else
          vec3 relief = texture(uRelief, vec3(vTile, layer)).rgb;
        #endif
        diffuseColor.rgb *= texture(uSurface, vec3(vTile, layer)).rgb * vColor.rgb;
        ${bones ? '' : `float grime = texture(uSurface, vec3((vWorld.xy + vWorld.zy) * 0.17, 2.0)).g;
        diffuseColor.rgb *= 0.55 + grime * 3.6 * 0.55; diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(-0.05, 0.7, vWorld.y);`}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(relief.z * vMat.z - uWet * 0.22 * clamp(vMat.z, 0.0, 1.0), 0.06, 1.0);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.w;')
        .replace('#include <normal_fragment_maps>', '#ifndef PLAIN\n normal = bump(normal, vTile * vec2(1.0, -1.0), relief.xy * 2.0 - 1.0);\n #endif');
    shader.fragmentShader = fragment
      .replace('#include <aomap_fragment>', SKYLIGHT(ground ? 'reflectedLight.indirectSpecular *= mix(0.7, 0.3, puddles);' : ''))
      .replace('#include <emissivemap_fragment>', `${ground ? '' : 'totalEmissiveRadiance += vColor.rgb * vMat.y;'}\n${LIGHT(ground ? '1.0' : '0.6', ground ? '0.0' : '0.5')}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${MIST}`);
  };
  material.customProgramCacheKey = () => `welt-${ground}-${Boolean(bones)}`;
  return material;
}

/** Körper mit Kleidung. Farbe je Instanz tönt, anim.w lässt Treffer aufblitzen, heat glimmt verbrannt. */
export function figureMaterial(figure, bones) {
  const material = new MeshStandardMaterial({ map: figure.map, roughness: 0.72, metalness: 0, alphaTest: 0.35 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uBones: { value: bones }, uCloth: { value: figure.normalMap } });
    shader.vertexShader = withSkin(`attribute float heat; varying vec3 vWorld; varying float vHit; varying float vHeat;\n${shader.vertexShader}`
      .replace('#include <project_vertex>', `#include <project_vertex>\n vHit = anim.w; vHeat = heat;\n${WORLD}`));
    shader.fragmentShader = `uniform sampler2D uCloth; varying float vHit; varying float vHeat; ${HEAD}\n${NOISE}\n${shader.fragmentShader}`
      .replace('void main() {', `${BUMP}\nvoid main() {`)
      .replace('#include <roughnessmap_fragment>', `float isSkin = step(0.5, vMapUv.x);
        float roughnessFactor = mix(0.88, 0.48, isSkin) - uWet * 0.25;
        float burnt = clamp(vHeat, 0.0, 1.0); diffuseColor.rgb *= 1.0 - burnt * 0.86; diffuseColor.rgb *= 0.72 + 0.28 * smoothstep(0.0, 0.45, vWorld.y);`)
      .replace('#include <normal_fragment_maps>', '#ifndef PLAIN\n if (isSkin < 0.5) normal = bump(normal, vMapUv * vec2(2.0, -1.0), (texture2D(uCloth, vMapUv * vec2(2.0, 1.0)).rg * 2.0 - 1.0) * 1.2);\n #endif')
      .replace('#include <emissivemap_fragment>', `${LIGHT('0.75', '0.7')}
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.16, 0.06) * isSkin * 0.05;
        totalEmissiveRadiance += vec3(1.0, 0.8, 0.6) * vHit * (0.2 + diffuseColor.rgb);
        float ember = smoothstep(0.62, 0.86, n2(vMapUv * vec2(90.0, 45.0) + uTime * 0.6)); totalEmissiveRadiance += vec3(1.0, 0.22, 0.03) * ember * smoothstep(0.35, 0.9, burnt) * 1.6;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${MIST}`);
  };
  material.customProgramCacheKey = () => 'figur';
  return material;
}
/** Schatten der bewegten Figuren. */
export function figureShadow(bones) {
  const material = new MeshDepthMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = { value: bones };
    shader.vertexShader = withSkin(shader.vertexShader);
  };
  material.customProgramCacheKey = () => 'figur-schatten';
  return material;
}
