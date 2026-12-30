// Cielo de la hora dorada, bruma y revelado de la imagen: lo que da el aire de cine a todo el mapa.
import * as THREE from "three";

/** Hacia el sol: lo comparten la luz, las sombras, el cielo y el brillo del mar. */
export const SUN = new THREE.Vector3(-0.7, 0.25, 0.48).normalize();
/** Bruma a un lado del sol; hacia él se vuelve ámbar y al otro lado, azulada. */
export const FOG = 0xc4b2ab;
export const [FOG_NEAR, FOG_FAR] = [120, 9000];
const WIDE_AIR = 5000; // m: las salas con bruma propia (podio) no se tiñen

const vec3 = ({ x, y, z }: THREE.Vector3) => `vec3(${[x, y, z].map((v) => v.toFixed(5)).join(", ")})`;

/** Cambia la bruma y el revelado de Three.js. Hay que llamarla antes de compilar el primer material. */
export function gradeShaders() {
  const chunks = THREE.ShaderChunk;
  chunks.fog_pars_vertex = "#ifdef USE_FOG\n  varying float vFogDepth;\n  varying highp vec3 vFogWay;\n#endif";
  chunks.fog_vertex = "#ifdef USE_FOG\n  vFogDepth = - mvPosition.z;\n  vFogWay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif";
  chunks.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor;
    varying float vFogDepth;
    varying highp vec3 vFogWay;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear;
      uniform float fogFar;
      /** Color de la bruma al mirar hacia \`way\`. */
      vec3 hazeAt(vec3 way) {
        if (fogFar < ${WIDE_AIR.toFixed(1)}) return fogColor;
        float facing = 0.5 + 0.5 * dot(normalize(way), ${vec3(SUN)});
        return min(vec3(1.0), fogColor * mix(vec3(0.8, 0.92, 1.1), vec3(1.29, 1.02, 0.7), facing * facing * facing));
      }
    #endif
  #endif`;
  chunks.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth));
    #else
      float fogFactor = fogFar < ${WIDE_AIR.toFixed(1)} ? smoothstep(fogNear, fogFar, vFogDepth) : 1.0 - exp(-2.3 * max(0.0, vFogDepth - fogNear) / (fogFar - fogNear));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeAt(vFogWay), fogFactor);
    #endif
  #endif`;
  chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{\s*return color;\s*\}/, `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = pow(ACESFilmicToneMapping(color), vec3(0.4545)); // el contraste se ajusta como lo ve el ojo
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.42);
    float light = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(light), c, 1.06) + mix(vec3(-0.012, 0.004, 0.010), vec3(0.018, 0.004, -0.016), smoothstep(0.1, 0.8, light)); // sombras frías, luces cálidas
    return pow(clamp(c, 0.0, 1.0), vec3(2.2));
  }`);
}

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, size = 0.5;
    for (int i = 0; i < 7; i++) { sum += noise(p) * size; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; size *= 0.5; }
    return sum;
  }`;

/** Pinta el cielo una sola vez, con más brillo que la pantalla: así el sol se refleja de verdad en chapa y agua. */
function paintSky(renderer: THREE.WebGLRenderer) {
  const target = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
  target.texture.wrapS = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `varying vec2 vUv;${NOISE}
      const vec3 SUN = ${vec3(SUN)};
      void main() {
        float turn = (vUv.x - 0.5) * 6.2831853, rise = (vUv.y - 0.5) * 3.1415927;
        vec3 way = vec3(cos(rise) * cos(turn), sin(rise), cos(rise) * sin(turn));
        float up = max(way.y, 0.0);
        float near = max(dot(way, SUN), 0.0);
        float side = 0.5 + 0.5 * dot(normalize(way.xz), normalize(SUN.xz));
        vec3 low = mix(vec3(0.42, 0.45, 0.54), vec3(1.25, 0.62, 0.3), side * side * side);
        vec3 high = mix(vec3(0.2, 0.36, 0.62), vec3(0.045, 0.13, 0.36), smoothstep(0.08, 0.75, up));
        vec3 sky = mix(low, high, 1.0 - exp(-up * 4.6));
        vec3 glow = vec3(1.0, 0.5, 0.2) * pow(near, 7.0) * 0.5 + vec3(1.0, 0.62, 0.32) * pow(near, 60.0) * 1.2 + vec3(1.0, 0.8, 0.55) * pow(near, 900.0) * 7.0;
        sky += glow + vec3(1.0, 0.86, 0.66) * smoothstep(0.99985, 0.99994, near) * 60.0;
        // Nubes en un techo plano: hacia el horizonte se juntan solas.
        vec2 at = way.xz / (up + 0.09);
        vec2 toSun = normalize(SUN.xz);
        float shape = fbm(at * 0.62 + 3.1);
        float beyond = fbm((at + toSun * 0.32) * 0.62 + 3.1);
        float cloud = smoothstep(0.46, 0.64, shape) * smoothstep(0.0, 0.05, up) * (1.0 - smoothstep(0.5, 0.95, up) * 0.6);
        float lit = clamp(0.5 + (shape - beyond) * 3.4, 0.0, 1.0);
        vec3 bright = mix(vec3(0.95, 0.72, 0.62), vec3(1.9, 1.05, 0.55), side) * (1.0 + pow(near, 12.0) * 1.6);
        sky = mix(sky, mix(vec3(0.26, 0.25, 0.36) + low * 0.12, bright, lit * (1.0 - cloud * 0.35)), cloud * 0.92);
        float veil = smoothstep(0.42, 0.8, fbm(at * vec2(0.22, 0.9) + 11.0)) * smoothstep(0.1, 0.35, up);
        sky = mix(sky, bright * 0.7, veil * 0.3);
        vec3 ground = vec3(0.16, 0.13, 0.11) + low * 0.12;
        gl_FragColor = vec4(way.y < 0.0 ? mix(low * 0.7, ground, smoothstep(0.0, 0.18, -way.y)) : sky, 1.0);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.setRenderTarget(before);
  quad.geometry.dispose();
  material.dispose();
  return target;
}

/** Cúpula del cielo y su reflejo para las superficies brillantes. */
export function createSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const painted = paintSky(renderer);
  const mirror = new THREE.PMREMGenerator(renderer);
  painted.texture.mapping = THREE.EquirectangularReflectionMapping;
  const reflections = mirror.fromEquirectangular(painted.texture);
  mirror.dispose();
  painted.texture.mapping = THREE.UVMapping;
  const material = new THREE.MeshBasicMaterial({ map: painted.texture, side: THREE.BackSide, depthWrite: false });
  // En el horizonte el cielo es la misma bruma que cubre el mar: no se ve la raya.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <fog_fragment>", `#ifdef USE_FOG
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeAt(vFogWay), exp(-max(0.0, normalize(vFogWay).y) * 24.0) * 0.96);
    #endif`);
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(13_000, 48, 32), material);
  dome.scale.z = -1; // así el cielo que se ve coincide con el que se refleja
  dome.renderOrder = -1;
  scene.add(dome);
  scene.fog = new THREE.Fog(FOG, FOG_NEAR, FOG_FAR);
  scene.environment = reflections.texture;
  return { dome, dispose() { painted.dispose(); reflections.dispose(); } };
}
