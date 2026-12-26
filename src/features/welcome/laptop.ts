import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { clamp, laptopShare, lerp, narrowness } from './motion'
import { drawScreen } from './screen'

export interface LaptopColors {
  light: boolean
  accent: string
  glow: string
  streak: string
  core: string
}

export interface Laptop {
  /** `open` is 0 (closed) to 1; `travel` moves the streaks, `speed` stretches them; the pointer turns the laptop a little. */
  draw(state: { open: number; travel: number; speed: number; streaks: number; pointerX: number; pointerY: number }): void
  /** Where the lid's top edge is on the canvas, in CSS pixels from the top. */
  lidTop(): number
  color(colors: LaptopColors): void
  resize(width: number, height: number, ratio: number): void
  dispose(): void
}

const WIDTH = 3.126
const DEPTH = 2.062
const THICK = 0.108
const HINGE = new THREE.Vector3(0, 0.124, -1.019)
const FIELD = 30
/** The point the camera keeps its angle to when a narrow screen moves it back. */
const PIVOT = new THREE.Vector3(0, 0.6, 0)
const STREAKS = 140

/** A flat rounded plate lying on the ground, `height` thick, centred on x and z. */
function plate(width: number, depth: number, radius: number, height: number, bevel: number) {
  const w = width / 2 - bevel
  const d = depth / 2 - bevel
  const r = Math.max(0.001, radius - bevel)
  const shape = new THREE.Shape()
  shape.moveTo(-w + r, -d)
  shape.lineTo(w - r, -d).absarc(w - r, -d + r, r, -Math.PI / 2, 0, false)
  shape.lineTo(w, d - r).absarc(w - r, d - r, r, 0, Math.PI / 2, false)
  shape.lineTo(-w + r, d).absarc(-w + r, d - r, r, Math.PI / 2, Math.PI, false)
  shape.lineTo(-w, -d + r).absarc(-w + r, -d + r, r, Math.PI, Math.PI * 1.5, false)
  const geometry = height
    ? new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 10 })
    : new THREE.ShapeGeometry(shape, 10)
  if (height) geometry.translate(0, 0, bevel)
  else {
    // Texture coordinates over the whole plate.
    const at = geometry.attributes.position
    const uv = geometry.attributes.uv
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / width + 0.5, at.getY(i) / depth + 0.5)
  }
  return geometry.rotateX(-Math.PI / 2)
}

interface Key {
  x: number
  z: number
  width: number
  depth: number
  label: string
}

/** Six rows of keys, as wide as the letters need: [label, units]. */
function keyboard(): Key[] {
  const letters = (row: string): [string, number][] => [...row].map((key) => [key, 1])
  const rows: [string, number][][] = [
    [['esc', 1.4], ...Array.from({ length: 12 }, (_, i): [string, number] => [`F${i + 1}`, 1]), ['', 1.1]],
    [...letters('^1234567890ß´'), ['⌫', 1.5]],
    [['⇥', 1.5], ...letters('QWERTZUIOPÜ+#')],
    [['⇪', 1.8], ...letters('ASDFGHJKLÖÄ'), ['⏎', 1.7]],
    [['⇧', 2.3], ...letters('YXCVBNM,.-'), ['⇧', 2.2]],
    [['fn', 1], ['ctrl', 1], ['alt', 1], ['cmd', 1.3], ['', 5.2], ['cmd', 1.3], ['alt', 1], ['◂', 0.9], ['▾', 0.9], ['▸', 0.9]],
  ]
  const gap = 0.03
  const across = 2.694
  const depths = [0.115, 0.17, 0.17, 0.17, 0.17, 0.17]
  const keys: Key[] = []
  let z = -0.878
  rows.forEach((row, r) => {
    const units = row.reduce((sum, [, size]) => sum + size, 0)
    const unit = (across - gap * (row.length - 1)) / units
    let x = -across / 2
    for (const [label, size] of row) {
      const width = unit * size
      keys.push({ x: x + width / 2, z: z + depths[r] / 2, width, depth: depths[r], label })
      x += width + gap
    }
    z += depths[r] + 0.024
  })
  return keys
}

function legends(keys: Key[]) {
  const canvas = document.createElement('canvas')
  canvas.width = 2048
  canvas.height = 853
  const c = canvas.getContext('2d')
  if (c) {
    c.fillStyle = '#fff'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const key of keys) {
      c.font = `500 ${key.label.length > 1 ? 21 : 34}px 'Geist', system-ui, sans-serif`
      c.fillText(key.label, ((key.x + 1.38) / 2.76) * canvas.width, ((key.z + 0.336 + 0.575) / 1.15) * canvas.height)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

const STREAK_VERTEX = `
attribute vec4 seed;
uniform float travel, stretch, size;
uniform vec2 view;
varying vec2 at;
varying float fade;
void main() {
  // Each streak flies along z past the camera, and starts again far behind the laptop.
  float span = 26.0;
  float z = mod(seed.x * span + travel * (0.6 + seed.y * 0.8), span) - 20.0;
  float turn = seed.z * 6.2831853;
  float away = 1.9 + seed.w * 5.2;
  vec3 head = vec3(cos(turn) * away, sin(turn) * away * 0.7 + 1.1, z);
  vec3 tail = head - vec3(0.0, 0.0, 0.35 + stretch * (0.9 + seed.y * 1.1));
  vec4 a = projectionMatrix * viewMatrix * vec4(tail, 1.0);
  vec4 b = projectionMatrix * viewMatrix * vec4(head, 1.0);
  if (a.w < 0.3 || b.w < 0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 along = (b.xy / b.w - a.xy / a.w) * view;
  vec2 side = normalize(vec2(-along.y, along.x) + 1e-5);
  vec4 here = mix(a, b, position.x);
  float thick = size * (0.35 + seed.y * 0.65) * mix(0.25, 1.0, position.x) * clamp(9.0 / here.w, 0.4, 2.4);
  here.xy += side * position.y * thick / view * here.w * 2.0;
  at = position.xy;
  fade = smoothstep(-20.0, -13.0, z) * (0.55 + seed.y * 0.45);
  gl_Position = here;
}`

const STREAK_FRAGMENT = `
uniform vec3 core, tint;
uniform float opacity;
varying vec2 at;
varying float fade;
void main() {
  float across = 1.0 - abs(at.y);
  float body = pow(at.x, 1.8) * smoothstep(0.0, 0.7, across);
  vec3 color = mix(tint, core, smoothstep(0.1, 0.8, across) * at.x);
  gl_FragColor = vec4(color, body * fade * opacity);
  #include <colorspace_fragment>
}`

const SHADOW_FRAGMENT = `
uniform vec2 size;
uniform float opacity;
varying vec2 at;
void main() {
  vec2 q = abs((at - 0.5) * vec2(5.326, 4.262)) - size + 0.115;
  float d = length(max(q, 0.0)) - 0.115;
  gl_FragColor = vec4(vec3(0.0), pow(1.0 - clamp(d / 0.85, 0.0, 1.0), 2.6) * opacity);
}`

/** Returns undefined where the browser has no WebGL 2; the page then goes without the laptop. */
export function createLaptop(canvas: HTMLCanvasElement): Laptop | undefined {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
  } catch {
    return undefined
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  RectAreaLightUniformsLib.init()

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(FIELD, 1, 0.1, 60)
  const body = new THREE.Group()
  scene.add(body)

  const metal = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.78 })
  const well = new THREE.MeshStandardMaterial({ roughness: 0.9 })
  const caps = new THREE.MeshStandardMaterial({ roughness: 0.58 })
  const seam = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.7 })
  const glass = new THREE.MeshStandardMaterial({ color: '#020203', roughness: 0.1 })
  const picture = document.createElement('canvas')
  const pictureMap = new THREE.CanvasTexture(picture)
  pictureMap.colorSpace = THREE.SRGBColorSpace
  pictureMap.anisotropy = 8
  const panel = new THREE.MeshStandardMaterial({ color: '#000000', roughness: 0.16, emissive: '#ffffff', emissiveMap: pictureMap, envMapIntensity: 0.35 })

  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }

  add(body, plate(WIDTH, DEPTH, 0.115, THICK, 0.018), metal)
  add(body, plate(2.76, 1.15, 0.05, 0, 0), well, 0, THICK + 0.0005, -0.336)
  const keys = keyboard()
  const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), caps, keys.length)
  keys.forEach((key, i) => cap.setMatrixAt(i, new THREE.Matrix4().makeScale(key.width, 0.012, key.depth).setPosition(key.x, THICK + 0.006, key.z)))
  body.add(cap)
  const letters = new THREE.MeshBasicMaterial({ map: legends(keys), transparent: true, depthWrite: false })
  add(body, plate(2.76, 1.15, 0.05, 0, 0), letters, 0, THICK + 0.0131, -0.336)
  add(body, plate(1.3, 0.7, 0.05, 0, 0), seam, 0, THICK + 0.0004, 0.621)
  add(body, plate(1.292, 0.692, 0.048, 0, 0), metal, 0, THICK + 0.0008, 0.621)
  add(body, new THREE.CylinderGeometry(0.03, 0.03, 2.626, 28).rotateZ(Math.PI / 2), seam, 0, 0.118, -1.013)

  // The lid lies along +z when closed and turns up around the hinge.
  const lid = new THREE.Group()
  lid.position.copy(HINGE)
  body.add(lid)
  add(lid, plate(WIDTH, 2.05, 0.115, 0.042, 0.012), metal, 0, 0, 1.025)
  const down = (geometry: THREE.BufferGeometry) => geometry.rotateZ(Math.PI)
  add(lid, down(plate(3.106, 2.03, 0.105, 0, 0)), glass, 0, -0.0004, 1.025)
  const display = plate(3.034, 1.958, 0.075, 0, 0)
  const uv = display.attributes.uv
  // Seen from below, so the picture is mirrored back.
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 1 - uv.getX(i), 1 - uv.getY(i))
  add(lid, down(display), panel, 0, -0.0012, 1.025)
  const shine = new THREE.RectAreaLight('#ffffff', 14.4, 3.034, 1.958)
  shine.position.set(0, -0.004, 1.025)
  shine.rotation.x = -Math.PI / 2
  lid.add(shine)

  const shadow = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { size: { value: new THREE.Vector2(WIDTH / 2, DEPTH / 2) }, opacity: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: SHADOW_FRAGMENT,
  })
  add(scene, new THREE.PlaneGeometry(5.326, 4.262).rotateX(-Math.PI / 2), shadow, 0, -0.002, 0)

  const streak = new THREE.InstancedBufferGeometry()
  streak.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3))
  streak.setIndex([0, 1, 2, 0, 2, 3])
  streak.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: STREAKS * 4 }, () => Math.random()), 4))
  streak.instanceCount = STREAKS
  const streaks = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      travel: { value: 0 },
      stretch: { value: 0 },
      size: { value: 5.5 },
      opacity: { value: 0 },
      view: { value: new THREE.Vector2(1, 1) },
      core: { value: new THREE.Color() },
      tint: { value: new THREE.Color() },
    },
    vertexShader: STREAK_VERTEX,
    fragmentShader: STREAK_FRAGMENT,
  })
  const flying = add(scene, streak, streaks)
  flying.frustumCulled = false

  // Soft boxes around the laptop, only seen as reflections.
  const prefilter = new THREE.PMREMGenerator(renderer)
  let reflections: THREE.WebGLRenderTarget | undefined
  const surround = (colors: LaptopColors) => {
    const room = new THREE.Scene()
    const parts: THREE.Mesh[] = []
    const lamp = (width: number, height: number, x: number, y: number, z: number, color: string, strength: number) => {
      const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide })
      const mesh = add(room, new THREE.PlaneGeometry(width, height), material, x, y, z)
      mesh.lookAt(0, 0, 0)
      parts.push(mesh)
    }
    const wall = new THREE.MeshBasicMaterial({ color: colors.light ? '#aeb4b6' : '#0e1613', side: THREE.BackSide })
    parts.push(add(room, new THREE.SphereGeometry(60, 24, 12), wall))
    lamp(70, 46, 0, 34, -8, colors.light ? '#ffffff' : colors.glow, colors.light ? 1.9 : 1.2)
    lamp(90, 30, 0, 16, -44, colors.light ? '#ffffff' : colors.glow, colors.light ? 1.5 : 1.7)
    lamp(26, 34, -42, 8, 6, '#ffffff', colors.light ? 1.6 : 0.14)
    lamp(26, 34, 42, 8, 6, '#ffffff', colors.light ? 1.6 : 0.14)
    reflections?.dispose()
    reflections = prefilter.fromScene(room, 0.035)
    scene.environment = reflections.texture
    for (const part of parts) {
      part.geometry.dispose()
      ;(part.material as THREE.Material).dispose()
    }
  }

  let height = 1
  let width = 1
  let back = 1
  let top = 0
  const corner = new THREE.Vector3()

  return {
    draw({ open, travel, speed, streaks: visible, pointerX, pointerY }) {
      const middle = open * (1 - open)
      camera.position.set(0, lerp(0.815, 2.51, open) + middle * 0.65, lerp(9.016, 6.657, open) - middle * 0.07)
      camera.position.sub(PIVOT).multiplyScalar(back).add(PIVOT)
      camera.rotation.x = lerp(0.1617, -0.1735, open) - middle * 0.027
      // On a phone the open laptop sits higher, so the page below it comes closer.
      camera.setViewOffset(width, height, 0, lerp(-0.033, 0.089, open) * narrowness(width, height) * height, width, height)
      lid.rotation.x = lerp(-0.0942, -1.6232, open) - middle * 0.138
      body.rotation.set(pointerY * 0.018, pointerX * 0.05, 0)
      streaks.uniforms.travel.value = travel
      streaks.uniforms.stretch.value = speed
      streaks.uniforms.opacity.value = visible
      flying.visible = visible > 0
      renderer.render(scene, camera)
      corner.set(0, 0.042, 2.05).applyMatrix4(lid.matrixWorld).project(camera)
      top = ((1 - corner.y) / 2) * height
    },
    lidTop: () => top,
    color(colors) {
      metal.color.set(colors.light ? '#b9bfc4' : '#1a1c1f')
      seam.color.set(colors.light ? '#8f969b' : '#191b1e')
      well.color.set(colors.light ? '#a3a9ad' : '#030304')
      caps.color.set(colors.light ? '#e8ebec' : '#0a0a0c')
      letters.color.set(colors.light ? '#54595d' : '#7f8a86')
      shine.color.set(colors.light ? '#ffffff' : '#323931')
      shine.intensity = colors.light ? 0.6 : 11
      shadow.uniforms.opacity.value = colors.light ? 0.62 : 0
      streaks.uniforms.core.value.set(colors.core)
      streaks.uniforms.tint.value.set(colors.streak)
      drawScreen(picture, colors.accent)
      pictureMap.needsUpdate = true
      surround(colors)
    },
    resize(nextWidth, nextHeight, ratio) {
      width = nextWidth
      height = nextHeight
      back = clamp(0.741 / laptopShare(width, height), 0.6, 4)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height, false)
      streaks.uniforms.view.value.set(width, height)
    },
    dispose() {
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.geometry.dispose()
        const material = object.material as THREE.MeshBasicMaterial
        material.map?.dispose()
        material.dispose()
      })
      cap.dispose()
      pictureMap.dispose()
      reflections?.dispose()
      prefilter.dispose()
      renderer.dispose()
    },
  }
}
