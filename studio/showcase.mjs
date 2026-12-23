// Matter object study 01. Stylised exterior surfaces in arbitrary display units.
import { hardwareContext, linkProgram, gridVertex } from "./raster.mjs";
const $ = (id) => document.getElementById(id),
  canvas = $("view"),
  g = hardwareContext(canvas);
const data = [],
  { sin, cos, PI } = Math,
  TAU = PI * 2,
  add = (a, b) => a.map((x, i) => x + b[i]),
  sub = (a, b) => a.map((x, i) => x - b[i]),
  mul = (a, n) => a.map((x) => x * n),
  cross = (a, b) =>
    a.map(
      (_, i) =>
        a[(i + 1) % 3] * b[(i + 2) % 3] - a[(i + 2) % 3] * b[(i + 1) % 3],
    ),
  unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
function face(a, b, c, d, k, ns) {
  const n = unit(cross(sub(b, a), sub(d, a)));
  const v = [a, b, c, d];
  for (const i of [0, 1, 2, 0, 2, 3])
    data.push(...v[i], ...(ns ? ns[i] : n), k);
}
function loft(rows, k = 0, axis = 0, curve = 5, steps = 40) {
  const ring = ([x, y, h, w, z = 0]) =>
    Array.from({ length: steps }, (_, i) => {
      const t = (TAU * i) / steps,
        fn = (a) => Math.sign(a) * Math.pow(Math.abs(a), 2 / curve),
        j = h * fn(cos(t)),
        l = w * fn(sin(t));
      return axis === 0 ? [x, y + j, z + l] : [x + j, y, z + l];
    });
  const loops = rows.map(ring);
  for (let j = 1; j < loops.length; j++) {
    const a = loops[j - 1],
      b = loops[j];
    const normal = (v, i) =>
      unit(
        cross(
          sub(v[(i + 1) % steps], v[(i + steps - 1) % steps]),
          sub(b[i % steps], a[i % steps]),
        ),
      );
    for (let i = 0; i < steps; i++) {
      const q = (i + 1) % steps;
      face(a[i], a[q], b[q], b[i], k, [
        normal(a, i),
        normal(a, q),
        normal(b, q),
        normal(b, i),
      ]);
    }
  }
  for (const j of [0, loops.length - 1]) {
    let [x, y, , , z = 0] = rows[j];
    for (let i = 0; i < steps; i++)
      face(loops[j][i], loops[j][(i + 1) % steps], [x, y, z], [x, y, z], k);
  }
}
function box(x, y, z, w, h, d, k = 0, b = 0.009) {
  b = Math.min(b, w * 0.28, h * 0.28, d * 0.28);
  loft(
    [
      [-w / 2, b],
      [-w / 2 + b, 0],
      [w / 2 - b, 0],
      [w / 2, b],
    ].map(([a, m]) => [x + a, y, h / 2 - m, d / 2 - m, z]),
    k,
    0,
    10,
    20,
  );
}
function rod(a, b, r, k = 0, n = 24, r2 = r) {
  let f = unit(sub(b, a)),
    u = unit(cross(f, Math.abs(f[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])),
    v = cross(f, u),
    dir = (i) => add(mul(u, cos((i * TAU) / n)), mul(v, sin((i * TAU) / n)));
  for (let i = 0; i < n; i++) {
    let l = dir(i),
      m = dir(i + 1),
      p = add(a, mul(l, r)),
      q = add(a, mul(m, r)),
      s = add(b, mul(m, r2)),
      t = add(b, mul(l, r2));
    face(p, q, s, t, k, [l, m, m, l]);
    face(p, q, a, a, k);
    face(t, s, b, b, k);
  }
}
function line(points, r, k = 0, n = 12) {
  for (let i = 1; i < points.length; i++)
    rod(points[i - 1], points[i], r, k, n);
}
function pin(x, y, z, r, k = 2) {
  const s = Math.sign(z);
  rod([x, y, z], [x, y, z + s * 0.018], r, k, 24, r * 0.86);
  rod([x, y, z + s * 0.018], [x, y, z + s * 0.022], r * 0.86, k, 24, r * 0.54);
}
const wood = 1,
  black = 3;
// Laminated butt and rolled heel.
loft(
  [
    [-5.2, -0.59, 0.603, 0.206],
    [-5.14, -0.58, 0.63, 0.235],
    [-4.9, -0.55, 0.62, 0.24],
    [-3.5, -0.39, 0.5, 0.225],
    [-3.23, -0.355, 0.45, 0.21],
    [-3.1, -0.32, 0.355, 0.19],
    [-2.99, -0.285, 0.27, 0.168],
    [-2.77, -0.28, 0.239, 0.16],
    [-2.49, -0.26, 0.273, 0.185],
    [-2.37, -0.25, 0.28, 0.19],
  ],
  wood,
  0,
  3.3,
);
loft(
  [
    [-5.29, -0.59, 0.58, 0.192],
    [-5.26, -0.59, 0.625, 0.225],
    [-5.19, -0.59, 0.63, 0.23],
  ],
  0,
  0,
  3.4,
);
box(-2.47, 0.016, 0, 0.46, 0.045, 0.16);
for (let i = 0; i < 13; i++)
  box(-5.287, -1.06 + 0.078 * i, 0, 0.012, 0.013, 0.28, 2);
for (const s of [-1, 1]) {
  box(-4.66, -0.952, 0.206 * s, 0.21, 0.108, 0.038);
  pin(-4.72, -0.952, s * 0.223, 0.029);
  pin(-4.6, -0.952, s * 0.223, 0.029);
}
line(
  [
    [-4.73, -0.93, -0.17],
    [-4.78, -1.106, -0.238],
    [-4.54, -1.106, -0.238],
    [-4.58, -0.93, -0.17],
  ],
  0.019,
  2,
);
// Folded receiver, cover and pressed ribs.
box(-1.04, -0.169, 0, 2.78, 0.731, 0.43, 0, 0.028);
box(-1.06, -0.523, 0, 2.73, 0.041, 0.425, 2);
loft(
  [
    [-2.43, 0.145, 0.052, 0.16],
    [-2.35, 0.2, 0.117, 0.204],
    [-2.12, 0.242, 0.175, 0.218],
    [-1.9, 0.25, 0.19, 0.223],
    [0.135, 0.25, 0.19, 0.223],
    [0.22, 0.235, 0.174, 0.207],
  ],
  0,
  0,
  2.4,
);
for (const x of [-1.91, -1.44, -1.08, -0.72])
  loft(
    [
      [x - 0.042, 0.25, 0.19, 0.221],
      [x - 0.023, 0.25, 0.204, 0.235],
      [x + 0.023, 0.25, 0.204, 0.235],
      [x + 0.042, 0.25, 0.19, 0.221],
    ],
    0,
    0,
    2.4,
  );
box(-2.37, 0.224, 0, 0.159, 0.104, 0.106, 2);
for (const s of [-1, 1]) {
  const z = s * 0.215;
  box(-1.035, 0.129, z, 2.65, 0.033, 0.021, 2);
  for (const [x, y, r] of [
    [-2.24, -0.014, 0.053],
    [-2.15, -0.394, 0.054],
    [-1.83, -0.289, 0.048],
    [-1.48, -0.305, 0.049],
    [-1.11, -0.34, 0.036],
    [0.04, -0.016, 0.055],
    [0.208, -0.108, 0.055],
    [0.095, -0.394, 0.052],
  ])
    pin(x, y, z, r);
  for (const [t, d, k] of [
    [1, 0, 2],
    [0.9, 0.012, 3],
    [0.73, 0.016, 0],
  ])
    loft(
      [
        [-0.88, -0.306, 0.043 * t, 0.008, z + s * d],
        [-0.79, -0.306, 0.087 * t, 0.016, z + s * d],
        [-0.39, -0.306, 0.087 * t, 0.016, z + s * d],
        [-0.315, -0.306, 0.043 * t, 0.008, z + s * d],
      ],
      k,
    );
}
box(-0.366, 0.202, 0.213, 1.15, 0.171, 0.04, black);
box(-0.285, 0.203, 0.239, 0.74, 0.116, 0.04, 2);
rod([-0.61, 0.2, 0.235], [-0.63, 0.228, 0.492], 0.044, 0, 24, 0.06);
pin(-1.61, -0.046, 0.221, 0.112);
line(
  [
    [-1.61, -0.046, 0.262],
    [-1.29, -0.013, 0.262],
    [-0.28, -0.013, 0.262],
  ],
  0.052,
  0,
);
box(-0.382, 0.027, 0.284, 0.3, 0.073, 0.089, 2);
for (let i = 0; i < 5; i++)
  box(-0.46 + i * 0.04, 0.068, 0.29, 0.014, 0.014, 0.075, 3);
// Grip and curved guard.
loft(
  [
    [-2.391, -1.67, 0.199, 0.128],
    [-2.38, -1.632, 0.236, 0.165],
    [-2.31, -1.49, 0.212, 0.157],
    [-1.976, -0.81, 0.164, 0.15],
    [-1.907, -0.65, 0.219, 0.169],
    [-1.89, -0.533, 0.184, 0.148],
  ],
  4,
  1,
  3.4,
);
box(-1.913, -0.574, 0, 0.46, 0.081, 0.346);
line(
  [
    [-1.764, -0.544, 0],
    [-1.719, -0.818, 0],
    [-1.646, -0.89, 0],
    [-1.103, -0.89, 0],
    [-1.014, -0.802, 0],
    [-1.014, -0.533, 0],
  ],
  0.026,
  0,
);
line(
  [
    [-1.36, -0.54, 0],
    [-1.388, -0.66, 0],
    [-1.455, -0.756, 0],
    [-1.55, -0.784, 0],
  ],
  0.032,
  2,
);
box(-0.997, -0.621, 0, 0.115, 0.23, 0.22);
rod([-1.013, -0.69, 0], [-1.09, -0.912, 0], 0.039);
// Arced steel magazine and embossed longitudinal flutes.
const arc = (t, u = 0, z = 0) => [
  -0.485 + 0.125 * t + 0.78 * t * t + u * (1 - 0.265 * t * t),
  -0.491 - 1.96 * t + 0.19 * t * t + u * 0.68 * t,
  z,
];
function band(a, b, w, d, k = 0, n = 32) {
  let verts = (t, i) => {
    const v = (i * TAU) / 32,
      h = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.24);
    return arc(t, w * h(cos(v)), d * h(sin(v)));
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 32; j++) {
      let t = a + ((b - a) * i) / n,
        v = t + (b - a) / n;
      face(verts(t, j), verts(t, j + 1), verts(v, j + 1), verts(v, j), k);
    }
}
band(0, 1, 0.423, 0.175);
for (const t of [0.084, 0.14, 0.954, 0.989])
  band(t, t + 0.02, 0.443, 0.192, 2, 2);
for (const s of [-1, 1])
  for (const u of [-0.375, -0.243, -0.117, 0.009, 0.135, 0.26, 0.376])
    line(
      Array.from({ length: 29 }, (_, i) =>
        arc(0.176 + i * 0.027, u, s * (Math.abs(u) > 0.31 ? 0.154 : 0.17)),
      ),
      0.025,
      0,
    );
for (let j = 0; j < 2; j++) {
  const t = j ? 1.009 : 0;
  face(
    arc(t, -0.425, -0.178),
    arc(t, 0.425, -0.178),
    arc(t, 0.425, 0.178),
    arc(t, -0.425, 0.178),
    0,
  );
}
for (let j = 0; j < 4; j++)
  rod(
    arc(1.009, -0.38, -0.12 + j * 0.08),
    arc(1.009, 0.38, -0.12 + j * 0.08),
    0.009,
    0,
    10,
  );
// Fore-end, sight silhouettes and asymmetric tip.
rod([0.22, -0.066, 0], [4.94, -0.066, 0], 0.101);
rod([0.23, -0.27, 0], [4.52, -0.27, 0], 0.023, 2);
box(0.52, 0.102, 0, 0.57, 0.412, 0.386);
box(0.508, 0.327, 0, 0.551, 0.112, 0.304, 2);
box(0.398, 0.399, 0, 0.636, 0.056, 0.202);
box(0.108, 0.47, 0, 0.104, 0.097, 0.243);
for (let i = 0; i < 10; i++)
  box(0.185 + 0.046 * i, 0.432, 0, 0.014, 0.007, 0.168, 2);
loft(
  [
    [0.34, -0.239, 0.237, 0.196],
    [0.398, -0.235, 0.257, 0.22],
    [0.654, -0.211, 0.256, 0.233],
    [1.04, -0.195, 0.224, 0.265],
    [1.57, -0.197, 0.211, 0.26],
    [1.926, -0.192, 0.203, 0.21],
    [2.028, -0.175, 0.188, 0.189],
  ],
  wood,
  0,
  3,
);
for (const s of [-1, 1])
  loft(
    [
      [0.682, -0.22, 0.034, 0.017, s * 0.218],
      [0.889, -0.23, 0.111, 0.065, s * 0.223],
      [1.289, -0.214, 0.126, 0.068, s * 0.224],
      [1.67, -0.205, 0.092, 0.063, s * 0.21],
      [1.869, -0.187, 0.038, 0.022, s * 0.197],
    ],
    wood,
    0,
    2.5,
  );
rod([0.65, 0.181, 0], [2.573, 0.181, 0], 0.103, 0);
loft(
  [
    [0.802, 0.175, 0.129, 0.16],
    [0.857, 0.186, 0.16, 0.192],
    [1.09, 0.187, 0.154, 0.184],
    [1.58, 0.18, 0.159, 0.197],
    [1.925, 0.17, 0.145, 0.165],
  ],
  wood,
  0,
  2.6,
);
for (const x of [0.819, 1.937]) box(x, 0.17, 0, 0.092, 0.31, 0.367);
box(2.005, -0.175, 0, 0.115, 0.401, 0.411);
for (let i = 0; i < 6; i++)
  rod([2.071 + i * 0.066, 0.181, 0], [2.096 + i * 0.066, 0.181, 0], 0.117);
rod([2.437, 0.186, 0], [2.73, -0.067, 0], 0.117);
rod([2.51, -0.066, 0], [2.825, -0.066, 0], 0.148);
box(2.69, -0.225, 0, 0.206, 0.125, 0.153);
rod([4.205, -0.066, 0], [4.617, -0.066, 0], 0.152);
box(4.449, 0.139, 0, 0.132, 0.411, 0.135);
rod([4.233, -0.034, 0], [4.444, 0.285, 0], 0.058);
box(4.424, -0.233, 0, 0.14, 0.155, 0.127);
for (const s of [-1, 1])
  line(
    [
      [4.44, 0.262, 0],
      [4.44, 0.357, 0.113 * s],
      [4.44, 0.518, 0.117 * s],
      [4.44, 0.57, 0.092 * s],
    ],
    0.038,
  );
rod([4.44, 0.31, 0], [4.44, 0.514, 0], 0.019, 2);
rod([4.616, -0.066, 0], [4.91, -0.066, 0], 0.117);
for (let i = 0; i < 7; i++)
  rod([4.62 + i * 0.023, -0.066, 0], [4.631 + i * 0.023, -0.066, 0], 0.128, 2);
for (let i = 0; i < 64; i++) {
  let p = (j, b, r) => {
    let t = (j * TAU) / 64;
    return [
      b ? 5.074 - 0.153 * cos(t) : 4.809,
      -0.066 + r * cos(t),
      r * sin(t),
    ];
  };
  face(
    p(i, 0, 0.136),
    p(i + 1, 0, 0.136),
    p(i + 1, 1, 0.136),
    p(i, 1, 0.136),
    0,
  );
  face(
    p(i, 1, 0.136),
    p(i + 1, 1, 0.136),
    p(i + 1, 1, 0.084),
    p(i, 1, 0.084),
    2,
  );
  face(
    p(i, 0, 0.084),
    p(i + 1, 0, 0.084),
    p(i + 1, 1, 0.084),
    p(i, 1, 0.084),
    3,
  );
}
const bg = linkProgram(
  g,
  gridVertex,
  `#version 300 es
precision highp float;in vec2 pos;out vec4 color;
void main(){vec2 p=pos;float t=exp(-1.8*dot(p*vec2(.78,1.),p*vec2(.78,1.)));vec3 c=mix(vec3(.042,.052,.064),vec3(.237,.26,.276),t);float y=p.y+.59;c-=.064*exp(-p.x*p.x*4.-y*y*160.);c+=.009*fract(sin(dot(gl_FragCoord.xy,vec2(24.232,54.331)))*35432.2);color=vec4(c,1.);}`,
);
const pr = linkProgram(
  g,
  `#version 300 es
layout(location=0)in vec3 point;layout(location=1)in vec3 normal;layout(location=2)in float mat;uniform mat3 rot;uniform vec2 scale,pan;uniform vec3 pivot;out vec3 P,N,V;flat out float K;
void main(){P=point;N=rot*normal;K=mat;V=rot*(point-pivot);gl_Position=vec4(V.xy*scale+pan,-V.z*.08,1.);}`,
  `#version 300 es
precision highp float;in vec3 P,N,V;flat in float K;out vec4 color;uniform float light;
float rnd(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=vec2(0,1);return mix(mix(mix(rnd(i),rnd(i+a.yxx),f.x),mix(rnd(i+a.xyx),rnd(i+a.yyx),f.x),f.y),mix(mix(rnd(i+a.xxy),rnd(i+a.yxy),f.x),mix(rnd(i+a.xyy),rnd(i+1.),f.x),f.y),f.z);}
void main(){vec3 n=normalize(N);if(n.z<0.)n=-n;vec3 L=normalize(vec3(-.52,light,.66));float d=max(0.,dot(n,L));float f=pow(1.-n.z,3.);float grain=rnd(floor(P*1450.))-.5;float patinaNoise=noise(P*9.);float fine=noise(P*vec3(25.,370.,370.));float rough=noise(P*53.);vec3 base=vec3(.134,.15,.17)+.076*patinaNoise+.036*rough;float shine=.64;
if(K==2.)base*=1.52;if(K==3.)base*=.49;
if(K==1.||K==4.){vec3 a=K==1.?P:P.yxz;float slow=noise(a*vec3(1.65,4.6,3.));float r=length(vec2(a.y+.08*sin(3.*a.x)+.103*slow,a.z*1.35+.24));float ring=sin(123.*r+slow*11.+rough*.78);float veins=noise(vec3(a.x*3.,r*98.,a.z*21.));float u=clamp(.14+slow*.54+ring*.096+veins*.26+.085*rough,0.,1.);base=mix(vec3(.186,.049,.021),vec3(.84,.433,.144),u);base*=.83+.23*veins;shine=.31;if(K==4.){base*=vec3(.66,.46,.44);base+=.025*sin(a.x*214.);}}
vec3 R=reflect(vec3(0.,0.,-1.),n);float strip=pow(max(0.,dot(R,normalize(vec3(.18,light,.18)))),16.);float edge=pow(max(0.,dot(R,normalize(vec3(.1,-.8,-.53)))),9.);vec3 c=base*(.51+.61*d+.16*n.y)+vec3(.81,.88,1.)*(strip*.49+edge*.34+f*.26)*shine;
c+=vec3(1.,.86,.69)*shine*.68*pow(max(0.,dot(n,normalize(L+vec3(0,0,1)))),36.);c+=grain*.032+(fine-.5)*.036;if(K!=1.&&K!=4.)c+=smoothstep(.77,.91,fine)*.16*rough; color=vec4(c,1.);}`,
);
const vao = g.createVertexArray();
g.bindVertexArray(vao);
g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
g.bufferData(g.ARRAY_BUFFER, new Float32Array(data), g.STATIC_DRAW);
for (let i = 0; i < 3; i++) {
  g.enableVertexAttribArray(i);
  g.vertexAttribPointer(i, i === 2 ? 1 : 3, g.FLOAT, false, 28, i * 12);
}
const u = Object.fromEntries(
  ["rot", "scale", "pivot", "pan", "light"].map((n) => [
    n,
    g.getUniformLocation(pr, n),
  ]),
);
let yaw,
  pitch,
  zoom,
  pivot,
  px,
  py,
  drag,
  spin = false,
  lighting = 0.95,
  frame = 0;
function draw() {
  frame = 0;
  const w = canvas.width,
    h = canvas.height;
  g.viewport(0, 0, w, h);
  g.disable(g.DEPTH_TEST);
  g.bindVertexArray(null);
  g.useProgram(bg);
  g.drawArrays(g.TRIANGLES, 0, 3);
  g.enable(g.DEPTH_TEST);
  g.clear(g.DEPTH_BUFFER_BIT);
  g.useProgram(pr);
  g.bindVertexArray(vao);
  const c = cos(yaw),
    s = sin(yaw),
    v = cos(pitch),
    t = sin(pitch);
  g.uniformMatrix3fv(u.rot, false, [
    c,
    s * t,
    -s * v,
    0,
    v,
    t,
    s,
    -c * t,
    c * v,
  ]);
  const unit = zoom * Math.min(w / 12.4, h / 6.9);
  g.uniform2f(u.scale, (2 * unit) / w, (2 * unit) / h);
  g.uniform3fv(u.pivot, pivot);
  g.uniform2f(u.pan, px, py);
  g.uniform1f(u.light, lighting);
  g.drawArrays(g.TRIANGLES, 0, data.length / 7);
  $("mag").textContent = zoom.toFixed(1) + "×";
  if (spin) {
    yaw += 0.004;
    render();
  }
}
function render() {
  if (!frame) frame = requestAnimationFrame(draw);
}
function rotate(v) {
  spin = v;
  $("spin").textContent = spin ? "停止旋转" : "自动旋转";
  render();
}
const views = [
  [-0.22, -0.16, 1, [0, -0.79, 0]],
  [0, 0, 1, [0, -0.8, 0]],
  [0.29, -0.32, 2.7, [-1.05, -0.1, 0]],
  [-0.31, -0.25, 3.25, [1.28, 0, 0]],
  [0.36, -0.15, 2.1, [-3.78, -0.51, 0]],
  [-0.37, 0.12, 1.84, [-0.13, -1.5, 0]],
];
function preset(i) {
  rotate(false);
  [yaw, pitch, zoom, pivot] = views[i];
  px = py = 0;
  document
    .querySelectorAll("[data-i]")
    .forEach((el) => el.classList.toggle("on", +el.dataset.i === i));
  render();
}
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  rotate(false);
  drag = [e.clientX, e.clientY, e.button === 2 || e.shiftKey];
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  const x = e.clientX - drag[0],
    y = e.clientY - drag[1];
  if (drag[2]) {
    px += (2 * x) / innerWidth;
    py -= (2 * y) / innerHeight;
  } else {
    yaw += x * 0.008;
    pitch = Math.max(-1.56, Math.min(1.56, pitch + y * 0.008));
  }
  drag[0] = e.clientX;
  drag[1] = e.clientY;
  render();
};
canvas.onlostpointercapture = () => (drag = null);
canvas.ondblclick = () => preset(0);
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom = Math.max(0.6, Math.min(9, zoom * Math.exp(-e.deltaY * 0.0013)));
  render();
};
document
  .querySelectorAll("[data-i]")
  .forEach((el) => (el.onclick = () => preset(+el.dataset.i)));
$("spin").onclick = () => rotate(!spin);
$("lamp").onclick = () => {
  lighting = lighting > 0 ? -0.39 : 0.95;
  $("lamp").classList.toggle("on", lighting < 0);
  render();
};
window.onresize = () => {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  render();
};
window.onresize();
preset(0);
$("count").textContent = (data.length / 21).toLocaleString() + " TRI";
