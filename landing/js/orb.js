// The agent's "voice orb": a noise-deformed sphere that breathes when idle,
// swirls while thinking and ripples while the agent is answering.
import * as THREE from "three";

const NOISE = /* glsl */ `
// 3D simplex noise, Ashima Arts / Stefan Gustavson (MIT).
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

const vertexShader = /* glsl */ `
uniform float uTime; uniform float uLevel; uniform float uThink;
varying vec3 vNormal; varying vec3 vView; varying float vNoise;
${NOISE}
float field(vec3 p){
  float slow = snoise(p * 1.1 + vec3(0.0, uTime * 0.35, 0.0));
  float fast = snoise(p * 2.6 + vec3(uTime * (0.9 + uThink * 1.6)));
  return slow * (0.07 + uThink * 0.05) + fast * (0.012 + uLevel * 0.13);
}
void main(){
  vec3 p = position;
  float n = field(normalize(p));
  vec3 displaced = p + normal * n;
  // Approximate the new normal from neighbouring samples.
  vec3 t = normalize(cross(normal, vec3(0.0, 1.0, 0.001)));
  vec3 b = normalize(cross(normal, t));
  float e = 0.02;
  vec3 pt = normalize(p + t * e); vec3 pb = normalize(p + b * e);
  vec3 dt = pt + normalize(pt) * field(pt) - displaced;
  vec3 db = pb + normalize(pb) * field(pb) - displaced;
  vec3 nrm = normalize(cross(dt, db));
  if (dot(nrm, normal) < 0.0) nrm = -nrm;
  vNoise = n;
  vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
  vView = normalize(-mv.xyz);
  vNormal = normalize(normalMatrix * nrm);
  gl_Position = projectionMatrix * mv;
}`;

const fragmentShader = /* glsl */ `
uniform float uTime; uniform float uLevel; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
varying vec3 vNormal; varying vec3 vView; varying float vNoise;
void main(){
  float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.2);
  float band = 0.5 + 0.5 * sin(vNormal.y * 3.0 + vNormal.x * 2.0 + uTime * 0.6 + vNoise * 6.0);
  vec3 col = mix(uA, uB, band);
  col = mix(col, uC, smoothstep(0.1, 0.9, vNormal.y * 0.5 + 0.5) * 0.45);
  vec3 light = normalize(vec3(-0.4, 0.8, 0.6));
  float diff = max(dot(vNormal, light), 0.0);
  float spec = pow(max(dot(reflect(-light, vNormal), vView), 0.0), 24.0);
  col *= 0.9 + diff * 0.25;
  col += spec * 0.45 + fres * (0.55 + uLevel * 0.6) * mix(uC, vec3(1.0), 0.5);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createOrb(canvas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    canvas.parentElement.classList.add("orb-fallback");
    return { setState() {}, pulse() {} };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 0, 4.6);

  const uniforms = {
    uTime: { value: 0 }, uLevel: { value: 0 }, uThink: { value: 0 },
    uA: { value: new THREE.Color("#ff6f55") }, uB: { value: new THREE.Color("#2fb3a6") }, uC: { value: new THREE.Color("#ffc98f") },
  };
  const orb = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 48),
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader })
  );
  scene.add(orb);

  // A thin ring of particles that spins up while speaking.
  const N = 140, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, r = 1.42 + (Math.random() - 0.5) * 0.08;
    pos.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.06, Math.sin(a) * r], i * 3);
  }
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const ringMat = new THREE.PointsMaterial({ color: "#f2b179", size: 0.035, transparent: true, opacity: 0.0, depthWrite: false });
  const ring = new THREE.Points(ringGeo, ringMat);
  ring.rotation.x = 1.15;
  scene.add(ring);

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let state = "idle", level = 0, think = 0, kick = 0, visible = true, raf = 0;
  let last = performance.now(), elapsed = 0;

  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { last = performance.now(); loop(); }
  }).observe(canvas);

  function loop() {
    raf = 0;
    if (!visible || document.hidden) return;
    const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
    last = now; elapsed += dt;
    const t = elapsed;
    const speaking = state === "speaking";
    const targetLevel = speaking ? 0.45 + 0.35 * Math.abs(Math.sin(t * 7.3) * Math.sin(t * 3.1)) + kick : 0.04;
    level += (targetLevel - level) * Math.min(1, dt * 9);
    think += ((state === "thinking" ? 1 : 0) - think) * Math.min(1, dt * 3);
    kick *= Math.pow(0.02, dt);
    uniforms.uTime.value = reduced ? 0 : t;
    uniforms.uLevel.value = reduced ? 0 : level;
    uniforms.uThink.value = think;
    orb.rotation.y += dt * (0.15 + think * 1.2 + level * 0.6);
    orb.scale.setScalar(1 + level * 0.06 + Math.sin(t * 1.6) * 0.015);
    ring.rotation.z += dt * (0.2 + think * 2.5 + level * 1.5);
    ringMat.opacity += ((state === "idle" ? 0.0 : 0.85) - ringMat.opacity) * Math.min(1, dt * 4);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !raf) { last = performance.now(); loop(); } });
  loop();

  return {
    setState(s) { state = s; if (!raf) loop(); },
    pulse() { kick = Math.min(kick + 0.25, 0.5); },
  };
}
