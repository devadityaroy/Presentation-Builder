// A closed, twisted stack of thin ribbons, extruded along an elliptical spine.
// Generate once, then tilt in the vertex shader. No texture downloads or idle loop.
const vertex = `#version 300 es
in vec3 position;
in vec3 normal;
in float band;
uniform vec2 rotation;
uniform vec2 scale;
out vec3 n;
out vec3 point;
out float edge;
void main(){
  vec2 c=cos(rotation),s=sin(rotation);
  mat3 rx=mat3(1.,0.,0.,0.,c.x,s.x,0.,-s.x,c.x);
  mat3 ry=mat3(c.y,0.,s.y,0.,1.,0.,-s.y,0.,c.y);
  point=ry*rx*position;
  n=ry*rx*normal;
  edge=band;
  float depth=1.-point.z*.135;
  gl_Position=vec4(point.xy*scale,-point.z*.19,depth);
}`;
const fragment = `#version 300 es
precision highp float;
in vec3 n;
in vec3 point;
in float edge;
out vec4 result;
float light(float x, float w){return exp(-x*x/(w*w));}
void main(){
 vec3 N=normalize(n),V=normalize(vec3(0.,0.,7.4)-point);
 vec3 r=reflect(-V,N);
 float f=pow(1.-abs(dot(V,N)),3.);
 float k=r.y+.38*r.x+.08*sin(4.*r.x+point.y*3.);
 float m=.055+.27*smoothstep(-.22,.6,k)+.09*r.x;
 m+=light(k-.56,.23)*.52 +light(k-.53,.036)*.45+light(k+.46,.1)*.64;
 m+=light(k+.79,.035)*.58 + light(r.x-.65+.31*r.y,.075)*.55;
 m+=light(k-.08,.08)*.34;
 float rim=abs(edge);
 float shadow=.65+.35*clamp(N.y+.5,0.,1.);
 vec3 silver=vec3(.88,.91,.96)*m*shadow+vec3(.24,.26,.29)*f;
 silver*=.72+.28*rim;
 silver+=vec3(.12,.115,.11)*rim;
 float warmth=light(r.x+.12+r.y*.4,.25)*.65+light(k+.15,.14)*.48;
 vec3 metal=mix(silver,vec3(1.1,.36,.105)*(.25+m),warmth);
 metal+=vec3(1.,.41,.16)*light(k+.23,.024)*.5;
 metal+=vec3(.2,.19,.18)*light(edge-.98,.035);
 float noise=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
 result=vec4(metal+noise*.024,1.);
}`;
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const cross = ([a, b, c], [x, y, z]) => [
  b * z - c * y,
  c * x - a * z,
  a * y - b * x,
];
function surface(t, w, depth) {
  const a = Math.cos(t),
    b = Math.sin(t),
    twist = 1.5 * t + 0.72 + 0.38 * Math.sin(2 * t);
  const wide = 0.64 * w * Math.cos(twist) - depth * Math.sin(twist);
  const high = 0.68 * w * Math.sin(twist) + depth * Math.cos(twist);
  return [
    (2.43 + wide) * a,
    1.04 * b + 0.23 * a + 0.2 * Math.sin(2 * t + 0.65) + wide * b,
    0.83 * Math.sin(t - 0.65) + high,
  ];
}
function build() {
  const data = [],
    idx = [],
    steps = 220,
    layers = 17;
  // A half turn at the seam pairs opposite layers.
  for (let j = 0; j < layers; j++) {
    const h = (j - (layers - 1) / 2) * 0.029;
    const sections = [
      [-0.57, h - 0.012, -0.84],
      [-0.576, h - 0.008, 0.96],
      [-0.576, h + 0.008, 0.96],
      [-0.57, h + 0.012, 0.76],
      [0, h + 0.02, 0],
      [0.57, h + 0.012, 0.76],
      [0.576, h + 0.008, 0.96],
      [0.576, h - 0.008, 0.96],
      [0.57, h - 0.012, 0.76],
      [0, h - 0.02, 0],
      [-0.57, h - 0.012, -0.84],
    ];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 * Math.PI;
      for (let k = 0; k < sections.length; k++) {
        const [w, d, e] = sections[k],
          p = surface(t, w, d);
        const before =
            sections[(k + sections.length - 2) % (sections.length - 1)],
          after = sections[(k + 1) % (sections.length - 1)];
        const u = subtract(surface(t + 0.002, w, d), surface(t - 0.002, w, d));
        const v = subtract(surface(t, ...after), surface(t, ...before));
        const n = cross(u, v),
          len = Math.hypot(...n);
        const a = data.length / 7,
          b = a - sections.length;
        data.push(...p, ...n.map((n) => n / len), e);
        if (i && k) idx.push(b - 1, b, a, a, b - 1, a - 1);
      }
    }
  }
  return [new Float32Array(data), new Uint16Array(idx)];
}
export function sculpture(canvas) {
  const gl = canvas.getContext("webgl2", {
    antialias: true,
    alpha: true,
    powerPreference: "low-power",
  });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const [points, index] = build(),
    buffers = [];
  for (const [kind, array] of [
    [gl.ARRAY_BUFFER, points],
    [gl.ELEMENT_ARRAY_BUFFER, index],
  ]) {
    const buffer = gl.createBuffer();
    buffers.push(buffer);
    gl.bindBuffer(kind, buffer);
    gl.bufferData(kind, array, gl.STATIC_DRAW);
  }
  for (const [name, size, offset] of [
    ["position", 3, 0],
    ["normal", 3, 12],
    ["band", 1, 24],
  ]) {
    const id = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(id);
    gl.vertexAttribPointer(id, size, gl.FLOAT, false, 28, offset);
  }
  const rotate = gl.getUniformLocation(program, "rotation"),
    scale = gl.getUniformLocation(program, "scale");
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0, 0, 0, 0);
  let id = 0,
    rx = 0,
    ry = 0,
    tx = 0,
    ty = 0;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  function draw() {
    id = 0;
    rx += (tx - rx) * 0.13;
    ry += (ty - ry) * 0.13;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(rotate, rx, ry);
    gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_SHORT, 0);
    if (Math.abs(rx - tx) + Math.abs(ry - ty) > 0.001)
      id = requestAnimationFrame(draw);
  }
  const queue = () => {
    if (!id) id = requestAnimationFrame(draw);
  };
  const resize = () => {
    const dpr = Math.min(devicePixelRatio, 1.5, 2100 / canvas.clientWidth);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(scale, 0.315, 0.56);
    queue();
  };
  const move = (e) => {
    if (reduce.matches) return;
    tx = (e.clientY / innerHeight - 0.4) * 0.48;
    ty = (e.clientX / innerWidth - 0.5) * 0.52;
    queue();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  window.addEventListener("pointermove", move, { passive: true });
  return () => {
    cancelAnimationFrame(id);
    window.removeEventListener("pointermove", move);
    observer.disconnect();
    buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteProgram(program);
  };
}
