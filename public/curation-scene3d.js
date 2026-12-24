// 큐레이션 배경(WebGL): 셰이더로 그린 하늘·바다·빛줄기 위에 Three.js 로 만든 3D 등대를 올린다.
// 좌표는 모두 화면 픽셀(왼쪽 아래가 0)이라 셰이더와 3D 모델이 같은 자리를 가리킨다.

const NOISE = `
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<4;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
float wrapAngle(float a){ return atan(sin(a), cos(a)); }`;

const VERTEX = 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';

// 하늘, 별, 달, 수평선 안개, 바다와 반사
const BACKDROP = `
uniform vec2 res; uniform float ratio, time, horizon, angle, power; uniform vec2 lamp, moon;
${NOISE}
void main(){
  vec2 p = gl_FragCoord.xy / ratio;
  float up = clamp((p.y - horizon) / (res.y - horizon), 0.0, 1.0);
  vec3 col = mix(vec3(0.050,0.200,0.260), vec3(0.012,0.050,0.090), smoothstep(0.0,0.55,up));
  col = mix(col, vec3(0.006,0.028,0.055), smoothstep(0.55,1.0,up));
  if (p.y > horizon) {
    vec2 cell = floor(p / 26.0); float r = hash(cell);
    vec2 star = (cell + 0.2 + 0.6 * vec2(hash(cell+3.1), hash(cell+7.7))) * 26.0;
    float tw = 0.55 + 0.45 * sin(time * (0.6 + r * 1.8) + r * 40.0);
    col += step(0.72, r) * tw * up * smoothstep(1.8, 0.0, length(p - star)) * vec3(0.85,0.93,0.97);
    col += (fbm(p * 0.004 + vec2(time * 0.012, 0.0)) - 0.45) * 0.09 * (1.0 - up) * vec3(0.4,0.9,0.85);
    // 달: 둥근 면에 빛이 비스듬히 비치는 구. 바다 얼룩, 분화구, 가장자리 어두움, 겹친 달무리
    float R = res.x > 700.0 ? 30.0 : 23.0;
    vec2 m = (p - moon) / R;
    float r2 = dot(m, m), d = length(p - moon);
    col += exp(-max(d - R, 0.0) / (R * 0.55)) * 0.20 * vec3(0.75,0.88,0.95);
    col += exp(-max(d - R, 0.0) / (R * 2.8)) * 0.11 * vec3(0.45,0.70,0.85);
    col += exp(-pow((d - R * 2.3) / (R * 0.22), 2.0)) * 0.025 * vec3(0.7,0.9,0.9);
    if (r2 < 1.3) {
      vec3 n = vec3(m, sqrt(max(1.0 - r2, 0.0)));
      vec2 uv = n.xy / (n.z + 0.65);                    // 구면을 따라 휘는 무늬 좌표
      float seas = smoothstep(0.42, 0.68, fbm(uv * 2.6 + 4.0));
      float rough = fbm(uv * 9.0 + 11.0);
      float crater = smoothstep(0.62, 0.80, noise(uv * 6.5 + 2.0)) - 0.6 * smoothstep(0.66, 0.84, noise(uv * 6.5 + vec2(2.18, 1.86)));
      vec3 face = mix(vec3(0.97,0.95,0.87), vec3(0.62,0.65,0.68), seas) * (0.86 + 0.28 * rough) + crater * 0.16;
      float lit = smoothstep(-0.12, 0.75, dot(n, normalize(vec3(0.55, 0.30, 0.62))));
      face *= (0.10 + 0.98 * lit) * (0.62 + 0.38 * n.z);
      face += vec3(0.05,0.09,0.13) * (1.0 - lit);        // 그늘진 쪽의 옅은 지구빛
      col = mix(col, face, smoothstep(R + 0.9, R - 0.9, d));
    }
    // 달 앞을 지나는 옅은 구름
    float veil = smoothstep(0.52, 0.85, fbm(vec2(p.x * 0.011 - time * 0.035, p.y * 0.035)));
    col = mix(col, vec3(0.10,0.20,0.27), veil * exp(-d / (R * 2.6)) * 0.45);
  } else {
    float depth = (horizon - p.y) / horizon;           // 0 수평선, 1 화면 아래
    float scale = 1.0 / (depth + 0.06);
    vec2 sea = vec2((p.x - res.x * 0.5) * scale * 0.02, scale * 2.4);
    float wave = fbm(sea * vec2(1.0, 2.2) + vec2(time * 0.18, time * 0.55));
    float ripple = fbm(sea * vec2(2.5, 6.0) - vec2(time * 0.4, -time * 0.3));
    col = mix(vec3(0.040,0.170,0.220), vec3(0.008,0.050,0.078), depth);
    col += (wave - 0.5) * 0.11 * vec3(0.5,0.9,1.0);
    float glint = smoothstep(0.56, 0.86, ripple * 0.6 + wave * 0.5);
    // 달빛 길
    float moonPath = exp(-pow((p.x - moon.x) / (14.0 + depth * 110.0), 2.0));
    col += moonPath * glint * 0.55 * vec3(0.8,0.9,0.9);
    // 등불 반사
    float dx = p.x - lamp.x + (wave - 0.5) * 70.0 * depth;
    col += exp(-pow(dx / (9.0 + depth * 75.0), 2.0)) * (0.10 + glint * 0.85) * power * vec3(1.0,0.72,0.42);
    // 빛줄기가 바다를 훑는 자리
    vec2 q = p - lamp;
    float diff = wrapAngle(atan(q.y, q.x) - angle);
    col += exp(-pow(diff / 0.17, 2.0)) * glint * exp(-length(q) / (res.x * 0.75)) * 0.9 * power * vec3(0.55,1.0,0.9);
  }
  col += exp(-abs(p.y - horizon) / 16.0) * 0.07 * vec3(0.45,0.9,0.85);
  gl_FragColor = vec4(col, 1.0);
}`;

// 등대 앞으로 지나가는 빛: 안개 속 먼지가 일렁이는 원뿔 모양
const BEAM = `
uniform vec2 res; uniform float ratio, time, angle, power, flare; uniform vec2 lamp;
${NOISE}
float cone(float a, float dir, float width){ float d = wrapAngle(a - dir) / width; return exp(-d * d); }
void main(){
  vec2 p = gl_FragCoord.xy / ratio - lamp;
  float len = length(p), a = atan(p.y, p.x);
  float fade = exp(-len / (res.x * 0.62));
  // 각도 a 는 왼쪽 수평선에서 +180°↔-180°로 튀므로, 무늬에는 끊기지 않는 sin 값을 쓴다
  float dust = 0.55 + 0.9 * fbm(vec2(len * 0.009 - time * 0.55, sin(a - angle) * 14.0));
  float main_ = cone(a, angle, 0.115) * 0.40 + cone(a, angle, 0.034) * 0.42;
  float back = cone(a, angle + 3.14159, 0.09) * 0.11;
  vec3 col = (main_ + back) * fade * dust * smoothstep(3.0, 30.0, len) * vec3(0.66,1.0,0.92);
  col += exp(-len / 9.0) * vec3(1.0,0.93,0.78) * 1.2;
  col += exp(-len / 46.0) * (0.32 + flare * 0.5) * vec3(1.0,0.72,0.42);
  col += flare * exp(-length(p * vec2(0.5, 2.2)) / 14.0) * vec3(1.0,0.9,0.75) * 0.6;  // 번쩍임은 등불 주위에만
  gl_FragColor = vec4(col * power, 1.0);
}`;

/** 바위섬 위의 등대. 높이 약 150 단위, 원점은 수면. */
function buildLighthouse(THREE) {
  const group = new THREE.Group();
  const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...extra });
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  };
  const rock = mat(0x243a46, { flatShading: true });
  const wall = mat(0xe9e2d2);
  const band = mat(0x9c3f35);
  const iron = mat(0x16252e, { metalness: 0.4 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });

  [[0, 2, 0, 34, 1.5, 0.45], [-30, -1, 6, 20, 1.3, 0.5], [28, -2, 8, 22, 1.4, 0.4], [10, 0, 18, 16, 1.2, 0.45], [-52, -4, 12, 13, 1.6, 0.4]]
    .forEach(([x, y, z, r, sx, sy], i) => {
      const m = add(new THREE.IcosahedronGeometry(r, 0), rock, x, y, z);
      m.scale.set(sx, sy, 1);
      m.rotation.set(i * 0.7, i * 1.3, i * 0.4);
    });
  // 몸통: 아래로 갈수록 넓고, 붉은 띠 두 줄
  const radius = (y) => 16 - (y - 12) * (6 / 96);
  const section = (from, to, material) => add(new THREE.CylinderGeometry(radius(to), radius(from), to - from, 24), material, 0, (from + to) / 2);
  section(12, 40, wall); section(40, 56, band); section(56, 80, wall); section(80, 94, band); section(94, 108, wall);
  for (const y of [30, 68, 100]) add(new THREE.BoxGeometry(4, 7, 2), glow, -2, y, radius(y));
  add(new THREE.BoxGeometry(7, 12, 2), iron, 0, 19, radius(19));
  // 난간
  add(new THREE.CylinderGeometry(17, 15, 4, 24), iron, 0, 110);
  add(new THREE.TorusGeometry(16, 0.8, 6, 32), iron, 0, 121).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    add(new THREE.CylinderGeometry(0.6, 0.6, 10, 6), iron, Math.cos(a) * 16, 116, Math.sin(a) * 16);
  }
  // 등실과 지붕
  add(new THREE.CylinderGeometry(9, 9, 18, 16), glow, 0, 121);
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    add(new THREE.BoxGeometry(1.2, 18, 1.2), iron, Math.cos(a) * 9.3, 121, Math.sin(a) * 9.3);
  }
  add(new THREE.ConeGeometry(13, 15, 16), band, 0, 137.5);
  add(new THREE.SphereGeometry(2.6, 10, 10), iron, 0, 147);
  return { group, lampHeight: 122 };
}

export function mountScene3d(canvas, host, THREE, win = window) {
  const still = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.autoClear = false;

  const uniforms = {
    res: { value: new THREE.Vector2(1, 1) }, ratio: { value: 1 }, time: { value: 0 }, horizon: { value: 0 },
    lamp: { value: new THREE.Vector2() }, moon: { value: new THREE.Vector2() }, angle: { value: 1.9 }, power: { value: still ? 1 : 0 }, flare: { value: 0 },
  };
  const screen = (fragmentShader, extra) => {
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, ...extra }));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return scene;
  };
  const backdrop = screen(BACKDROP);
  const beam = screen(BEAM, { blending: THREE.AdditiveBlending, transparent: true });

  const world = new THREE.Scene();
  const { group, lampHeight } = buildLighthouse(THREE);
  world.add(group);
  world.add(new THREE.HemisphereLight(0x7fb7d8, 0x04121b, 0.9));
  const moonlight = new THREE.DirectionalLight(0xbfe4ff, 1.6);
  moonlight.position.set(-1, 0.6, 0.8);
  const lantern = new THREE.PointLight(0xffc27a, 1.8, 0, 0);
  world.add(moonlight, lantern);
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -500, 500);
  const fixed = new THREE.Camera();

  let w = 0, h = 0, pointer = null, lastSweep = 0;

  function resize() {
    const box = host.getBoundingClientRect();
    if (!box.width) return;
    w = box.width; h = Math.min(box.height, 900);
    const ratio = Math.min(win.devicePixelRatio || 1, w > 900 ? 1.5 : 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    canvas.style.height = `${h}px`;
    canvas.classList.toggle('cur-fade', box.height > h + 1); // 긴 화면에서는 그림 아래쪽을 바탕색으로 흐리게
    camera.right = w; camera.top = h; camera.updateProjectionMatrix();
    const horizon = h * 0.26, scale = Math.max(0.55, Math.min(1.15, w / 1100));
    const x = w * (w > 700 ? 0.85 : 0.8);
    group.position.set(x, horizon - 6 * scale, 0);
    group.scale.setScalar(scale);
    group.rotation.x = 0.08;
    uniforms.res.value.set(w, h);
    uniforms.ratio.value = ratio;
    uniforms.horizon.value = horizon;
    // 좁은 화면에서는 제목을 가리지 않도록 달을 수평선 가까이 낮춘다
    uniforms.moon.value.set(w * (w > 700 ? 0.12 : 0.16), horizon + (h - horizon) * (w > 700 ? 0.7 : 0.2));
    uniforms.lamp.value.set(x, group.position.y + lampHeight * scale);
    lantern.position.set(x - 18, uniforms.lamp.value.y, 60);
    render(0);
  }

  function render(t) {
    const seconds = t / 1000;
    uniforms.time.value = seconds;
    // 커서가 있으면 커서를 비추고, 없으면 왼쪽 하늘과 바다를 천천히 훑는다
    const sweep = Math.PI - 0.35 + Math.sin(seconds * 0.3) * 0.95;
    const goal = pointer ? Math.atan2(pointer.y - uniforms.lamp.value.y, pointer.x - uniforms.lamp.value.x) : sweep;
    const diff = Math.atan2(Math.sin(goal - uniforms.angle.value), Math.cos(goal - uniforms.angle.value));
    uniforms.angle.value += diff * (still ? 1 : 0.045);
    // 훑는 빛이 정면을 지날 때 번쩍인다
    const turn = Math.sin(seconds * 0.9);
    uniforms.flare.value = still ? 0 : Math.max(0, turn) ** 24;
    lastSweep = seconds;
    renderer.clear();
    renderer.render(backdrop, fixed);
    renderer.clearDepth();
    renderer.render(world, camera);
    renderer.render(beam, fixed);
  }

  host.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    pointer = { x: e.clientX - box.left, y: box.height - (e.clientY - box.top) };
  });
  host.addEventListener('pointerleave', () => { pointer = null; });
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => render(lastSweep * 1000));
  if (win.ResizeObserver) new win.ResizeObserver(resize).observe(host);
  resize();
  if (still) return;
  // 처음에 등불이 켜진다
  if (win.gsap) win.gsap.to(uniforms.power, { value: 1, duration: 2.4, ease: 'power2.inOut', delay: 0.3 });
  else uniforms.power.value = 1;
  const loop = (t) => {
    if (!host.hidden && !win.document.hidden && w) render(t);
    win.requestAnimationFrame(loop);
  };
  win.requestAnimationFrame(loop);
}
