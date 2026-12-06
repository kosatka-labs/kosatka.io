// Растр первого экрана: сетка точек, размер которых следует за медленно плывущими пятнами.
// Рисуется шейдером WebGL. Без WebGL остаётся неподвижный узор из стилей (.hero__art).
(() => {
  const host = document.querySelector('[data-halftone]')
  const canvas = host?.querySelector('canvas')
  if (!canvas) return

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
  if (!gl) return

  const VERTEX = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `

  const FRAGMENT = `
    precision highp float;
    uniform vec2 uRes;    // размер холста в пикселях устройства
    uniform float uTime;  // секунды
    uniform float uPitch; // шаг сетки в пикселях устройства

    const vec3 VIOLET = vec3(0.3216, 0.2902, 0.9137); // #524ae9
    const vec3 EMBER = vec3(0.9882, 0.3137, 0.0);     // #fc5000

    // Поле пятен: несколько волн с небольшим искривлением координат. От -1 до 1.
    float field(vec2 p, float t) {
      vec2 q = p;
      q += 0.16 * vec2(sin(q.y * 4.6 + t * 0.47), cos(q.x * 3.8 - t * 0.39));
      float v = sin(q.x * 4.3 + t * 0.52);
      v += sin(q.y * 5.6 - t * 0.44);
      v += sin((q.x + q.y) * 3.1 + t * 0.37);
      v += sin(length(q - vec2(0.9, 0.45)) * 6.4 - t * 0.60);
      return v * 0.25;
    }

    // Форма точки: 1 в центре клетки, 0 в её углах.
    // При малой доле цвета даёт круглую точку, при большой — круглый просвет.
    float spot(vec2 g) {
      vec2 c = cos(g * 6.28318530718);
      return 0.5 - 0.25 * (c.x + c.y);
    }

    void main() {
      vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
      float share = smoothstep(-0.62, 0.62, field(px / uRes.y, uTime)); // доля оранжевого
      vec2 g = px / uPitch;
      float hit = 0.0;
      for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 3; j++) {
          vec2 shift = (vec2(float(i), float(j)) - 1.0) / (3.0 * uPitch);
          hit += step(1.0001 - share, spot(g + shift));
        }
      }
      gl_FragColor = vec4(mix(VIOLET, EMBER, hit / 9.0), 1.0);
    }
  `

  function compile(type, source) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
  }

  const vertex = compile(gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT)
  if (!vertex || !fragment) return

  const program = gl.createProgram()
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)

  // Один треугольник, который закрывает весь холст.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const aPos = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(aPos)
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

  const uRes = gl.getUniformLocation(program, 'uRes')
  const uTime = gl.getUniformLocation(program, 'uTime')
  const uPitch = gl.getUniformLocation(program, 'uPitch')

  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  let time = 12 // с какого места поля начинается показ
  let last = 0
  let frame = 0
  let visible = true

  function draw() {
    gl.uniform1f(uTime, time)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.round(host.clientWidth * ratio))
    const height = Math.max(1, Math.round(host.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    // На ширину блока приходится около 136 точек; шаг — от 5,5 до 11 px.
    const pitch = Math.min(11, Math.max(5.5, host.clientWidth / 136))
    gl.viewport(0, 0, width, height)
    gl.uniform2f(uRes, width, height)
    gl.uniform1f(uPitch, pitch * ratio)
    draw()
  }

  function tick(now) {
    frame = 0
    if (last) time += Math.min(0.1, (now - last) / 1000)
    last = now
    draw()
    schedule()
  }

  function schedule() {
    const run = visible && !document.hidden && !still.matches
    if (run && !frame) frame = requestAnimationFrame(tick)
    if (!run) {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      last = 0
    }
  }

  new ResizeObserver(resize).observe(host)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  }).observe(host)
  document.addEventListener('visibilitychange', schedule)
  still.addEventListener('change', schedule)

  host.classList.add('is-live')
  resize()
  schedule()
})()
