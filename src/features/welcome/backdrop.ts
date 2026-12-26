/** The moving light behind the laptop and the middle pace card: one full-screen triangle and a small shader. */

export interface BackdropColors {
  base: string
  mid: string
  glow: string
  haze: string
}

export interface Backdrop {
  /** `progress` is how open the laptop is; the beam rises from `originY` (a share of the height) while it is closed. */
  draw(time: number, progress: number, originY: number): void
  color(colors: BackdropColors): void
  resize(width: number, height: number, ratio: number): void
  dispose(): void
}

const VERTEX = `attribute vec2 at; void main() { gl_Position = vec4(at, 0.0, 1.0); }`

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float ratio, time, progress, originY;
uniform vec3 base, mid, glow, haze;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) {
  return noise(p) * 0.62 + noise(p * 2.03 + 7.1) * 0.27 + noise(p * 4.1 + 3.7) * 0.11;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 uv = px / size;
  float aspect = size.x / size.y;
  float t = time * 0.05;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);

  // Slow folds that bend everything below.
  vec2 fold = vec2(cloud(p * 1.25 + vec2(t, -t * 0.7)), cloud(p * 1.25 + vec2(4.3 - t * 0.8, 2.1 + t))) - 0.5;

  // A bright edge along the top.
  float top = smoothstep(0.36, 0.0, uv.y + fold.y * 0.42 - 0.04);

  // The beam that leaves the laptop, wide at the bottom, soft and leaning at the top.
  float up = clamp((originY - uv.y) / max(originY, 0.001), 0.0, 1.0);
  float lean = 0.05 + fold.x * 0.7 * up + up * 0.3;
  float width = mix(0.25, 0.40, up) + fold.y * 0.14;
  float beam = exp(-pow((p.x - lean) / width, 2.0) * 1.35);
  beam *= smoothstep(originY + 0.03, originY - 0.14, uv.y) * mix(1.0, 0.38, smoothstep(0.15, 0.8, up));
  beam *= 1.0 - smoothstep(0.35, 0.95, progress);

  // Curtains at both sides.
  float right = smoothstep(0.30, 0.0, abs(p.x - 0.62 * aspect * 0.86 - fold.y * 0.9 - (uv.y - 0.25) * 0.5)) * smoothstep(0.66, 0.12, uv.y);
  float left = smoothstep(0.36, 0.0, abs(p.x + 0.54 * aspect + fold.x * 0.8)) * smoothstep(0.7, 0.05, uv.y) * mix(0.35, 0.8, progress);

  // A faint haze in the middle, so the dark is never flat.
  float air = exp(-dot(p * vec2(0.9, 1.0) - vec2(-0.1, 0.42), p * vec2(0.9, 1.0) - vec2(-0.1, 0.42)) * 4.5) * cloud(p * 1.6 + fold + t) * 0.5;

  float light = clamp(air + top + beam * 0.95 + right * 0.62 + left * 0.55, 0.0, 1.15);
  light *= 0.86 + 0.28 * cloud(p * 2.2 - t);

  // Hairline folds caught by the light.
  float line = pow(1.0 - abs(fract(cloud(p * 0.9 + fold * 0.6 + 3.0) * 5.0 + t) * 2.0 - 1.0), 14.0);
  light += line * 0.05 * smoothstep(0.75, 0.2, uv.y);

  vec3 color = mix(base, mid, smoothstep(0.0, 0.55, light));
  color = mix(color, glow, smoothstep(0.35, 1.0, light));
  float corner = smoothstep(0.55, 0.0, length((uv - vec2(0.80 + fold.x * 0.3, -0.06)) * vec2(1.0, 2.6)));
  color = mix(color, haze, corner * 0.34);

  float grain = hash(floor(gl_FragCoord.xy / ratio) ) - 0.5;
  color += grain * 0.028;
  gl_FragColor = vec4(color, 1.0);
}`

function rgb(color: string): [number, number, number] {
  const hex = color.trim().replace('#', '')
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex
  return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16) / 255) as [number, number, number]
}

/** Returns undefined where the browser has no WebGL; the page then shows its plain background. */
export function createBackdrop(canvas: HTMLCanvasElement): Backdrop | undefined {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false })
  if (!gl) return undefined

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    return shader
  }
  const program = gl.createProgram()
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('Backdrop shader:', gl.getProgramInfoLog(program))
    return undefined
  }
  gl.useProgram(program)

  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'at')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const locations = { size: uniform('size'), ratio: uniform('ratio'), time: uniform('time'), progress: uniform('progress'), originY: uniform('originY') }

  return {
    draw(time, progress, originY) {
      gl.uniform1f(locations.time, time)
      gl.uniform1f(locations.progress, progress)
      gl.uniform1f(locations.originY, originY)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    color(colors) {
      for (const [name, value] of Object.entries(colors)) gl.uniform3fv(uniform(name), rgb(value))
    },
    resize(width, height, ratio) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(locations.size, canvas.width, canvas.height)
      gl.uniform1f(locations.ratio, ratio)
    },
    dispose() {
      gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
    },
  }
}
