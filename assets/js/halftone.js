// Растр первого экрана: сетка точек, размер которых следует за медленно плывущими пятнами.
// Один раз за загрузку страницы в нём всплывает на ходу пара косаток, дальше только море.
// Косатка — силуэт логотипа из тех же точек: в каждой клетке поверх моря встаёт тёмная или светлая точка.
// Круги на воде меняют размер точек моря, брызги — светлые точки.
// Рисуется шейдером WebGL. Без WebGL остаётся неподвижный узор из стилей (.hero__art).
(() => {
  const host = document.querySelector('[data-halftone]')
  const canvas = host?.querySelector('canvas')
  if (!canvas) return

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
  if (!gl) return

  const ACTORS = 2 // косаток на экране одновременно
  const RIPPLES = 12 // кругов на воде одновременно
  // Где тело гнётся, в длинах тела от центра силуэта. Сняты со средней линии силуэта.
  const NECK = [0.18, -0.06] // за головой
  const STOCK = [-0.15, -0.02] // хвостовой стебель, сразу за спинным плавником

  const VERTEX = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `

  const FRAGMENT = `
    precision highp float;
    uniform vec2 uRes;    // размер холста в пикселях устройства
    uniform float uTime;  // секунды
    uniform float uPitch; // шаг сетки в пикселях устройства

    uniform sampler2D uSprite;        // силуэт: R — тело, G — светлые пятна, B — пятна, которые в логотипе оранжевые
    uniform vec4 uActorA[${ACTORS}];  // центр x, центр y, длина, угол
    uniform vec4 uActorB[${ACTORS}];  // направление (1 или -1), линия воды, подъём хвоста, наклон головы
    uniform vec4 uRipple[${RIPPLES}]; // центр x, центр y, возраст в секундах, сила круга
    uniform float uFoam[${RIPPLES}];  // сила брызг того же всплеска
    uniform float uShow;              // 1, пока на экране есть косатки или круги от них

    const vec3 VIOLET = vec3(0.3216, 0.2902, 0.9137); // #524ae9
    const vec3 EMBER = vec3(0.9882, 0.3137, 0.0);     // #fc5000
    const vec3 DARK = vec3(0.0275, 0.0235, 0.0275);   // #070607
    const vec3 LIGHT = vec3(0.9686, 0.9647, 0.9490);  // #f7f6f2
    const float ASPECT = 0.7310;                      // высота силуэта к его длине
    const vec2 NECK = vec2(${NECK});                  // сгиб за головой
    const vec2 STOCK = vec2(${STOCK});                // сгиб хвостового стебля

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

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    vec2 turn(vec2 p, float a) {
      float c = cos(a);
      float s = sin(a);
      return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    }

    // Круги на воде: волна расходится от места всплеска и гаснет. Сплюснута по высоте — вид на воду сбоку.
    float ripples(vec2 px) {
      float sum = 0.0;
      for (int k = 0; k < ${RIPPLES}; k++) {
        vec4 r = uRipple[k];
        if (r.w <= 0.0) continue;
        float dist = length((px - r.xy) / vec2(1.0, 0.42)) / uPitch; // в клетках
        float band = dist - (2.0 + r.z * 8.5);
        float life = smoothstep(0.0, 0.15, r.z) * (1.0 - smoothstep(0.7, 2.6, r.z));
        sum += r.w * life * exp(-band * band / 16.0) * cos(band * 1.05);
      }
      return sum;
    }

    // Брызги: светлые точки разлетаются над местом всплеска.
    float foam(vec2 cc, vec2 cell) {
      float sum = 0.0;
      for (int k = 0; k < ${RIPPLES}; k++) {
        float power = uFoam[k];
        if (power <= 0.0) continue;
        vec4 r = uRipple[k];
        vec2 q = (cc - r.xy) / uPitch; // в клетках, q.y < 0 — над водой
        q.y -= 5.0 * r.z * r.z;        // брызги падают обратно
        float band = length(q * vec2(1.0, 0.8)) - (1.0 + 9.0 * power * (1.0 - exp(-2.6 * r.z)));
        float life = smoothstep(0.0, 0.06, r.z) * (1.0 - smoothstep(0.35, 1.15, r.z));
        float above = 1.0 - smoothstep(-1.5, 1.0, (cc.y - r.y) / uPitch);
        float grain = step(0.5, hash(cell + float(k) * 17.0));
        sum += life * above * grain * exp(-band * band / 5.0);
      }
      return 0.34 * clamp(sum, 0.0, 1.0);
    }

    // Сколько косатки в клетке с центром cc: x — тело, y — светлое пятно, z — пятно, которое в логотипе оранжевое.
    vec3 orca(vec2 cc) {
      vec3 best = vec3(0.0);
      for (int k = 0; k < ${ACTORS}; k++) {
        vec4 a = uActorA[k];
        vec4 b = uActorB[k];
        if (a.z <= 0.0) continue;
        vec2 d = cc - a.xy;
        if (dot(d, d) > a.z * a.z * 0.5625) continue; // дальше трёх четвертей длины силуэта нет
        d.x *= b.x;
        vec2 l = turn(d, -a.w) / a.z; // в длинах тела, ось x — от хвоста к носу
        // Сгибы. От точки экрана идём назад к несогнутому силуэту: голову и хвост поворачиваем обратно,
        // а рядом со сгибом смешиваем оба положения — тело гнётся плавно, без излома.
        l = mix(l, NECK + turn(l - NECK, -b.w), smoothstep(NECK.x - 0.08, NECK.x + 0.08, l.x));
        l = mix(l, STOCK + turn(l - STOCK, -b.z), 1.0 - smoothstep(STOCK.x - 0.07, STOCK.x + 0.07, l.x));
        vec2 size = vec2(1.0, ASPECT);
        vec2 uv = l / size + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
        // Центр клетки и четыре точки вокруг: край силуэта выходит мягким, точки к нему уменьшаются.
        vec2 e = 0.45 * uPitch / (a.z * size);
        vec4 t = texture2D(uSprite, uv) * 0.4;
        t += texture2D(uSprite, uv + vec2(e.x, e.y)) * 0.15;
        t += texture2D(uSprite, uv + vec2(-e.x, e.y)) * 0.15;
        t += texture2D(uSprite, uv + vec2(e.x, -e.y)) * 0.15;
        t += texture2D(uSprite, uv + vec2(-e.x, -e.y)) * 0.15;
        // Под линией воды тело уходит в глубину за две-три клетки.
        float above = 1.0 - smoothstep(-0.5, 2.5, (cc.y - b.y) / uPitch);
        float body = t.r * above;
        if (body > best.x) best = vec3(body, t.g, t.b);
      }
      return best;
    }

    void main() {
      vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
      vec2 g = px / uPitch;
      vec2 cell = floor(g);
      vec2 cc = (cell + 0.5) * uPitch;
      // Косатки, круги и брызги считаются, только пока они на экране. Остальное время это одно море.
      float wave = 0.0;
      float foamShare = 0.0;
      vec3 o = vec3(0.0);
      if (uShow > 0.5) {
        wave = ripples(px);
        foamShare = foam(cc, cell);
        o = orca(cc);
      }
      float share = smoothstep(-0.62, 0.62, field(px / uRes.y, uTime) + wave); // доля оранжевого
      float inkShare = 0.47 * smoothstep(0.1, 0.62, o.x);
      // Оранжевые пятна логотипа здесь тоже светлые: оранжевые терялись бы в оранжевой воде.
      vec3 ink = mix(DARK, LIGHT, step(0.5, max(o.y, o.z)));
      float hit = 0.0;
      float inkHit = 0.0;
      float foamHit = 0.0;
      for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 3; j++) {
          vec2 shift = (vec2(float(i), float(j)) - 1.0) / (3.0 * uPitch);
          float sp = spot(g + shift);
          hit += step(1.0001 - share, sp);
          inkHit += step(1.0001 - inkShare, sp);
          foamHit += step(1.0001 - foamShare, sp);
        }
      }
      vec3 color = mix(VIOLET, EMBER, hit / 9.0);
      color = mix(color, LIGHT, foamHit / 9.0);
      color = mix(color, ink, inkHit / 9.0);
      gl_FragColor = vec4(color, 1.0);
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
  const uActorA = gl.getUniformLocation(program, 'uActorA')
  const uActorB = gl.getUniformLocation(program, 'uActorB')
  const uRipple = gl.getUniformLocation(program, 'uRipple')
  const uFoam = gl.getUniformLocation(program, 'uFoam')
  const uShow = gl.getUniformLocation(program, 'uShow')
  gl.uniform1i(gl.getUniformLocation(program, 'uSprite'), 0)

  // Силуэт берётся из файла логотипа: контур — в красный канал, светлые и оранжевые пятна — в зелёный и синий.
  let spriteReady = false
  fetch('logo/kosatka.svg')
    .then((response) => response.text())
    .then((text) => {
      const svg = new DOMParser().parseFromString(text, 'image/svg+xml')
      const [, , boxW, boxH] = svg.documentElement.getAttribute('viewBox').split(/\s+/).map(Number)
      const shape = (selector) => new Path2D(svg.querySelector(selector).getAttribute('d'))
      const width = 256
      const height = Math.round((width * boxH) / boxW)
      const sheet = document.createElement('canvas')
      sheet.width = width
      sheet.height = height
      const ctx = sheet.getContext('2d')
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, width, height)
      ctx.scale(width / boxW, height / boxH)
      const outline = shape('clipPath path')
      ctx.fillStyle = '#f00'
      ctx.fill(outline)
      ctx.clip(outline)
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = '#0f0'
      ctx.fill(shape('path[fill="#f7f6f2"]'))
      ctx.fillStyle = '#00f'
      ctx.fill(shape('path[fill="#fc5000"]'))
      const pixels = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      spriteReady = true
      draw()
    })
    .catch(() => {}) // без силуэта остаётся одно море

  // ——— Расписание. Всё считается от времени шейдера. ———

  const START = 12 // с какого места поля начинается показ
  const LEAD = 1.4 // пауза до первой косатки: первый экран успевает собраться

  let time = START
  // Расписание идёт с той секунды, когда растр большей частью на экране: на телефоне он стоит под текстом,
  // и одно-единственное всплытие не должно пройти за краем экрана.
  let born = null
  let lead = LEAD
  let layout = { width: 1, height: 1, ratio: 1, zones: [] }

  // Случайное число от 0 до 1, одно и то же для одной пары «номер, соль».
  function rand(n, salt) {
    let x = Math.imul((n + 1) ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b)
    x ^= x >>> 13
    x = Math.imul(x, 0xc2b2ae35)
    x ^= x >>> 16
    return (x >>> 0) / 4294967296
  }

  const lerp = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k))
  const between = (lo, hi, k) => (hi > lo ? lerp(lo, hi, k) : (lo + hi) / 2)
  // Плавный переход от 0 к 1, пока v идёт от lo до hi.
  const ease = (lo, hi, v) => {
    const k = Math.max(0, Math.min(1, (v - lo) / (hi - lo)))
    return k * k * (3 - 2 * k)
  }

  // ——— Тело и вода. Длина косатки связывает пиксели с метрами, поэтому время и высота не подобраны на глаз,
  // а следуют из скоростей и сил. ———

  const BODY = 6.5 // длина косатки, м
  const G = 9.81 / BODY // ускорение падения, длин тела в секунду за секунду
  const MASS = { x: 0.02, y: -0.06 } // центр тяжести от центра силуэта, в длинах тела
  const GIRTH = 0.24 // толщина тела в его длинах, снята с силуэта
  // Точки силуэта от его центра и часть тела, к которой каждая относится: голова, середина или хвост.
  const SPOTS = {
    nose: [0.5, -0.03, 'head'],
    crown: [0.3, -0.17, 'head'], // темя, здесь дыхало
    back: [0.08, -0.22, 'mid'],
    fin: [-0.075, -0.366, 'mid'],
    rump: [-0.3, 0.03, 'tail'],
    tail: [-0.45, 0.24, 'tail'],
  }

  // Какая доля тела над водой, когда его ось на высоте h. Сечение тела — круг.
  function bared(h) {
    const c = Math.max(-1, Math.min(1, (2 * h) / GIRTH))
    return (Math.acos(-c) + c * Math.sqrt(1 - c * c)) / Math.PI
  }

  // Силуэт в покое изогнут: его части смотрят в эти стороны. Отсюда считается, насколько довернуть каждую.
  const aim = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0])
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const REST = { spine: aim(STOCK, NECK), head: aim(NECK, SPOTS.nose), tail: aim(STOCK, SPOTS.tail) }
  const REACH = {
    head: Math.hypot(SPOTS.nose[0] - NECK[0], SPOTS.nose[1] - NECK[1]),
    tail: Math.hypot(SPOTS.tail[0] - STOCK[0], SPOTS.tail[1] - STOCK[1]),
  }

  // Поза по четырём точкам: сгиб шеи, сгиб хвостового стебля, нос и конец хвоста. Точка — [вперёд, вверх].
  // Возвращает центр силуэта, поворот тела и довороты головы и хвоста.
  function lay(neck, stock, lead, trail) {
    const turnTo = (a, b) => Math.atan2(a[1] - b[1], b[0] - a[0]) // на экране ось y смотрит вниз
    const angle = turnTo(stock, neck) - REST.spine
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    return {
      x: neck[0] - (c * NECK[0] - s * NECK[1]),
      h: neck[1] + (s * NECK[0] + c * NECK[1]),
      angle,
      head: wrap(turnTo(neck, lead) - REST.head - angle),
      tail: wrap(turnTo(stock, trail) - REST.tail - angle),
    }
  }

  // Где при такой позе находится точка силуэта: x — вперёд от точки отсчёта, h — высота над водой.
  function spot(p, [px, py, part]) {
    let x = px
    let y = py
    const bend = (pivot, a) => {
      const dx = x - pivot[0]
      const dy = y - pivot[1]
      x = pivot[0] + Math.cos(a) * dx - Math.sin(a) * dy
      y = pivot[1] + Math.sin(a) * dx + Math.cos(a) * dy
    }
    if (part === 'head') bend(NECK, p.head)
    if (part === 'tail') bend(STOCK, p.tail)
    const c = Math.cos(p.angle)
    const s = Math.sin(p.angle)
    return { x: p.x + c * x - s * y, h: p.h - (s * x + c * y) }
  }

  // Всё, что следует из движения: когда косатка видна, где и когда её точки пересекают воду.
  // Под водой точки видны ещё на две клетки в глубину — отсюда запас: у маленькой косатки это десятая часть длины.
  function survey(pose, begin, end) {
    const out = { from: 0, to: 0, marks: {} }
    const names = Object.keys(SPOTS)
    const depth = 0.1
    let before = null
    let seen = false
    for (let t = begin; t < end; t += 0.005) {
      const p = pose(t)
      const now = Object.fromEntries(names.map((name) => [name, spot(p, SPOTS[name])]))
      if (names.some((name) => now[name].h > -depth)) {
        if (!seen) out.from = t
        seen = true
        out.to = t
      }
      names.forEach((name) => {
        if (before && before[name].h < 0 && now[name].h >= 0) out.marks[name + 'Out'] = { t, x: now[name].x }
        if (before && before[name].h >= 0 && now[name].h < 0) out.marks[name + 'In'] = { t, x: now[name].x }
      })
      before = now
    }
    return out
  }

  // Прямое тело: нос в точке nose, ось под углом tilt к воде (четверть оборота — нос вверх).
  function straight(nose, tilt) {
    const u = [Math.cos(tilt), Math.sin(tilt)]
    const back = (from, d) => [from[0] - u[0] * d, from[1] - u[1] * d]
    const neck = back(nose, REACH.head)
    const stock = back(neck, Math.hypot(NECK[0] - STOCK[0], NECK[1] - STOCK[1]))
    return lay(neck, stock, nose, back(stock, REACH.tail))
  }

  // Довороты головы и хвоста, при которых изогнутый силуэт становится прямым.
  const FLAT = straight([0, 0], 0)

  // ——— Перекат на ходу. Центр тела идёт вперёд с постоянной скоростью. Под водой вес снят водой,
  // и косатка поднимается по прямой. Ту часть тела, что вышла наружу, вода уже не держит: она тянет вниз
  // тем сильнее, чем больше тела над водой. Отсюда горб пути у поверхности. Тело идёт по этому пути,
  // как поезд по рельсам: нос, спина и хвост проходят одни и те же точки, поэтому гнётся оно само. ———

  const CRUISE = { speed: 5 / BODY, slope: (33 * Math.PI) / 180 } // ход 5 м/с под углом 33° к поверхности
  const STIFF = 0.5 // жёсткость тела: 0 — голова и хвост целиком лежат на пути, 1 — тело не гнётся вовсе
  const ROOM = 1.7 // сколько длин тела показ занимает в ширину
  const EDGE = 0.95 // на каком расстоянии от края зоны стоит точка отсчёта, в длинах тела

  function rolling() {
    const BEAT = 2.4 * (CRUISE.speed / (9.5 / BODY)) // взмахов хвоста в секунду: 2,4 на разгоне до 9,5 м/с, на ходу реже
    const vx = CRUISE.speed * Math.cos(CRUISE.slope)
    const vy = CRUISE.speed * Math.sin(CRUISE.slope)
    // Горб пути: от секунды, когда спина касается поверхности, до секунды, когда она снова под водой.
    const step = 0.001
    const cap = []
    let h = -GIRTH / 2
    let v = vy
    while (h >= -GIRTH / 2 && cap.length < 20000) {
      cap.push(h)
      v -= G * bared(h) * step
      h += v * step
    }
    const sink = v // с этой скоростью ось уходит вниз после горба
    const span = (cap.length - 1) * step
    const peak = Math.max(...cap)
    const peakAt = cap.indexOf(peak) * step

    // Высота оси тела над водой через t секунд после вершины горба. До горба и после него путь прямой.
    const height = (t) => {
      const at = t + peakAt
      if (at <= 0) return -GIRTH / 2 + vy * at
      if (at >= span) return cap[cap.length - 1] + sink * (at - span)
      const i = at / step
      const k = Math.floor(i)
      return cap[k] + (cap[k + 1] - cap[k]) * (i - k)
    }
    const track = (x) => height(x / vx)

    // Точка пути на расстоянии d по прямой от точки с координатой x0: вперёд при d > 0, назад при d < 0.
    const along = (x0, d) => {
      const h0 = track(x0)
      let lo = Math.min(x0, x0 + d)
      let hi = Math.max(x0, x0 + d)
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2
        const far = Math.hypot(mid - x0, track(mid) - h0) > Math.abs(d)
        if (far === d > 0) hi = mid
        else lo = mid
      }
      const x = (lo + hi) / 2
      return [x, track(x)]
    }

    // Как лежит тело через t секунд после вершины: оба сгиба, нос и конец хвоста стоят на пути.
    const pose = (t) => {
      const x = vx * t
      const neck = along(x, NECK[0] - MASS.x)
      const stock = along(x, STOCK[0] - MASS.x)
      const p = lay(neck, stock, along(neck[0], REACH.head), along(stock[0], -REACH.tail))
      // Жёсткое тело: голова и хвост идут за путём не до конца, остаток пути — к прямой спине.
      return { ...p, head: p.head + (FLAT.head - p.head) * STIFF, tail: p.tail + (FLAT.tail - p.tail) * STIFF }
    }

    const seen = survey(pose, -3, 3) // показ длится две с половиной секунды, обзор — с запасом
    const m = seen.marks
    // Выдох — чуть позже, чем темя показалось из воды: голова за это время уходит вперёд.
    if (m.crownOut) m.blow = { t: m.crownOut.t + 0.1, x: m.crownOut.x + vx * 0.1 }
    return {
      from: seen.from,
      to: seen.to,
      pose,
      // Хвост работает под водой. Взмах гаснет, пока конец хвоста выше десятой части длины под водой:
      // над водой и у самой поверхности хвост идёт за телом. p — поза в эту секунду.
      wag: (t, p) => 0.1 * Math.sin(2 * Math.PI * BEAT * t) * (1 - ease(-0.2, -0.1, spot(p, SPOTS.tail).h)),
      // Круги — там и тогда, где точки тела пересекают воду: метка, сила круга, сила брызг, высота над водой.
      rings: [
        [m.crownOut, 0.45, 0, 0],
        [m.blow, 0, 0.5, 0.07], // выдох: облачко светлых точек над головой
        [m.noseIn, 0.4, 0, 0],
        [m.tailIn, 0.45, 0.25, 0],
        [m.finIn, 0.25, 0, 0],
      ],
    }
  }

  const model = rolling()

  // Где растр виден: на телефоне — весь блок, на широком экране — справа от заголовка и под ним.
  function measure() {
    const width = host.clientWidth
    const height = host.clientHeight
    const zones = []
    const box = (el) => ({
      left: el.offsetLeft - host.offsetLeft,
      top: el.offsetTop - host.offsetTop,
      right: el.offsetLeft - host.offsetLeft + el.offsetWidth,
      bottom: el.offsetTop - host.offsetTop + el.offsetHeight,
    })
    const covers = (b) => b.right > 8 && b.left < width - 8 && b.bottom > 8 && b.top < height - 8
    const title = document.querySelector('.hero__title')
    const aside = document.querySelector('.hero__aside')
    const t = title && box(title)
    const a = aside && box(aside)
    if (t && a && covers(t) && covers(a)) {
      zones.push({ x0: t.right, y0: 0, x1: width, y1: a.top })
      zones.push({ x0: 0, y0: t.bottom, x1: a.left, y1: height })
    } else {
      zones.push({ x0: 0, y0: 0, x1: width, y1: height })
    }
    return zones.filter((z) => z.x1 - z.x0 > 200 && z.y1 - z.y0 > 150)
  }

  // Единственное появление: где, в какую сторону, какого размера. Пока растр не показан, его нет.
  function plan() {
    const { width, zones } = layout
    if (!zones.length || born === null) return null
    const r = (salt) => rand(0, salt)
    const areas = zones.map((z) => (z.x1 - z.x0) * (z.y1 - z.y0))
    let pick = r(2) * areas.reduce((sum, area) => sum + area, 0)
    const zone = zones.find((z, i) => (pick -= areas[i]) < 0) || zones[0]
    const zw = zone.x1 - zone.x0
    const zh = zone.y1 - zone.y0
    let len = Math.max(190, Math.min(360, width * 0.3)) * (0.85 + 0.3 * r(3))
    const dir = r(4) < 0.5 ? 1 : -1
    const start = born + lead + r(6) * 1.2
    len = Math.min(len, zh / 0.72, zw / ROOM)
    return {
      start, dir, len,
      x: between(zone.x0 + EDGE * len, zone.x1 - EDGE * len, r(5)),
      water: between(zone.y0 + 0.46 * len, zone.y1 - 0.22 * len, r(7)),
    }
  }

  // Всплытие: e.x — точка отсчёта модели, e.water — линия воды. Косатка появляется, когда первая её точка
  // подошла к поверхности, и пропадает, когда последняя ушла под воду.
  function show(e, out) {
    const t = model.from + time - e.start
    if (t > model.from && t < model.to) {
      const p = model.pose(t)
      out.actors.push({
        x: e.x + e.dir * e.len * p.x,
        y: e.water - e.len * p.h,
        len: e.len,
        angle: p.angle,
        dir: e.dir,
        water: e.water,
        tail: p.tail + model.wag(t, p),
        head: p.head,
      })
    }
    for (const [mark, power, foam, lift] of model.rings) {
      if (mark) out.ripples.push({ x: e.x + e.dir * e.len * mark.x, y: e.water - e.len * lift, age: t - mark.t, power, foam })
    }
    // Вторая косатка идёт следом: поменьше, чуть дальше и с опозданием.
    if (e.pair) {
      const second = { ...e, pair: false, start: e.start + 0.55, len: e.len * 0.7 }
      second.x = e.x - e.dir * e.len * 0.62
      second.water = e.water - e.len * 0.1
      show(second, out)
    }
  }

  function scene() {
    const out = { actors: [], ripples: [] }
    if (!spriteReady) return out
    // Одно появление на загрузку страницы: пара всплывает и уходит, дальше только море.
    const e = plan()
    if (e) show({ ...e, pair: true }, out)
    out.ripples = out.ripples.filter((r) => r.age > 0 && r.age < 2.7).sort((a, b) => a.age - b.age)
    return out
  }

  const actorA = new Float32Array(ACTORS * 4)
  const actorB = new Float32Array(ACTORS * 4)
  const rippleData = new Float32Array(RIPPLES * 4)
  const foamData = new Float32Array(RIPPLES)

  function draw() {
    const { ratio } = layout
    const { actors, ripples } = scene()
    actorA.fill(0)
    actorB.fill(0)
    rippleData.fill(0)
    foamData.fill(0)
    actors.slice(0, ACTORS).forEach((a, i) => {
      actorA.set([a.x * ratio, a.y * ratio, a.len * ratio, a.angle], i * 4)
      actorB.set([a.dir, a.water * ratio, a.tail, a.head], i * 4)
    })
    ripples.slice(0, RIPPLES).forEach((r, i) => {
      rippleData.set([r.x * ratio, r.y * ratio, r.age, r.power], i * 4)
      foamData[i] = r.foam
    })
    gl.uniform4fv(uActorA, actorA)
    gl.uniform4fv(uActorB, actorB)
    gl.uniform4fv(uRipple, rippleData)
    gl.uniform1fv(uFoam, foamData)
    gl.uniform1f(uShow, actors.length || ripples.length ? 1 : 0)
    gl.uniform1f(uTime, time)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  let last = 0
  let frame = 0
  let visible = true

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
    layout = { width: host.clientWidth, height: host.clientHeight, ratio, zones: measure() }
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
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting
      // Растр считается показанным, когда на экране три четверти его высоты (или экрана, если он ниже):
      // на невысоком окне его нижний край остаётся за экраном.
      const need = Math.min(0.75, (0.75 * window.innerHeight) / Math.max(1, host.clientHeight))
      if (born === null && entry.intersectionRatio >= need) {
        // Виден сразу после загрузки — ждём, пока соберётся первый экран. Докрутили позже — почти не ждём.
        const atLoad = time - START < 0.5
        born = atLoad ? START : time
        lead = atLoad ? LEAD : 0.3
      }
      schedule()
    },
    { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
  ).observe(host)
  document.addEventListener('visibilitychange', schedule)
  still.addEventListener('change', schedule)

  host.classList.add('is-live')
  resize()
  // Свободное место меряется по заголовку, а он меняет ширину, когда догружаются шрифты.
  document.fonts?.ready.then(resize)
  schedule()
})()
