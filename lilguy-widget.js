// lil guy Widget — 目だけ版
// Scriptable iOS widget
// tap → opens takooo66.github.io/lilguy/

// upH/loH match HTML values (out of 74 SVG units = full eye height)
const STATES = [
  { r:[0,4],   label:'still up', upH:18, loH:8,  pupRy:26, fill:'#bccabc', glow:true  },
  { r:[4,12],  label:'zzz',      upH:70, loH:0,  pupRy:7,  fill:'#181c18', glow:false },
  { r:[12,16], label:'meh',      upH:46, loH:18, pupRy:16, fill:'#58625a', glow:false },
  { r:[16,21], label:'warming',  upH:24, loH:10, pupRy:22, fill:'#899590', glow:false },
  { r:[21,24], label:'peak',     upH:14, loH:6,  pupRy:28, fill:'#c8d4ca', glow:true  },
]

// Geometry is taken 1:1 from index.html's SVG (viewBox 320x140).
// Eye spans y=28..102 (h=74), center y=70. Iris/pupil are fixed-size and
// centered; the lids hide everything above y=28+upH and below y=102-loH.
// rot matches the HTML's rotate(±2 cx 70) on each eye group.
//
// The widget background is not guaranteed to be black (iOS clear/tinted
// widgets show the wallpaper), so nothing is masked with black shapes.
// Instead every shape is clipped to the visible part of the almond.
const EYE_TOP = 28, EYE_BOT = 102, EYE_CY = 70
const EYES = [{ x0:20, x1:130, cx:75, rot:2 }, { x0:190, x1:300, cx:245, rot:-2 }]
const IRIS_RX = 24, IRIS_RY = 21, PUP_RX = 5

function getState() {
  const h = new Date().getHours()
  return STATES.find(s => h >= s.r[0] && h < s.r[1]) || STATES[0]
}

function hexToColor(hex, alpha = 1) {
  return new Color(hex, alpha)
}

// map SVG coords → canvas coords, rotated by deg around (rcx, rcy) like SVG rotate()
// DrawContext has no transforms, so every shape is built from points through T.
function makeT(scale, ox, oy, deg = 0, rcx = 0, rcy = 0) {
  const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a)
  return (x, y) => {
    const dx = x - rcx, dy = y - rcy
    const rx = rcx + dx * cos - dy * sin
    const ry = rcy + dx * sin + dy * cos
    return new Point(ox + rx * scale, oy + ry * scale)
  }
}

// --- polygons in SVG space (arrays of [x, y]) ---

function bezier(p0, p1, p2, p3, t) {
  const u = 1 - t
  return [
    u*u*u*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*p3[0],
    u*u*u*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*p3[1],
  ]
}

// Almond: M x0 70 C x0+15 28, x1-15 28, x1 70 C x1-15 102, x0+15 102, x0 70 Z
function almondPoly(e, n = 32) {
  const a = [e.x0, EYE_CY], b = [e.x1, EYE_CY]
  const pts = []
  for (let i = 0; i < n; i++) pts.push(bezier(a, [e.x0 + 15, EYE_TOP], [e.x1 - 15, EYE_TOP], b, i / n))
  for (let i = 0; i < n; i++) pts.push(bezier(b, [e.x1 - 15, EYE_BOT], [e.x0 + 15, EYE_BOT], a, i / n))
  return pts
}

function ellipsePoly(cx, cy, rx, ry, n = 48) {
  const pts = []
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)])
  }
  return pts
}

// keep the part of poly on the side where f(p) >= 0 (f linear along the edge)
function clipHalf(poly, f) {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length]
    const fp = f(p), fq = f(q)
    if (fp >= 0) out.push(p)
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq)
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
  }
  return out
}

// Sutherland–Hodgman: clip poly by a convex polygon (counter-clockwise or clockwise)
function clipConvex(poly, clip) {
  let area = 0
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length]
    area += a[0] * b[1] - b[0] * a[1]
  }
  const sign = area >= 0 ? 1 : -1
  let out = poly
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length]
    out = clipHalf(out, p => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])))
  }
  return out
}

function polyPath(T, poly) {
  const p = new Path()
  poly.forEach((pt, i) => i === 0 ? p.move(T(pt[0], pt[1])) : p.addLine(T(pt[0], pt[1])))
  p.closeSubpath()
  return p
}

function fillPoly(ctx, T, poly, color) {
  if (poly.length < 3) return
  ctx.setFillColor(color)
  ctx.addPath(polyPath(T, poly))
  ctx.fillPath()
}

function scalePoly(poly, cx, cy, sx, sy) {
  return poly.map(p => [cx + (p[0] - cx) * sx, cy + (p[1] - cy) * sy])
}

function drawEye(ctx, T, scale, e, state) {
  const upH = Math.min(state.upH, 74)
  const loH = Math.min(state.loH, 74 - upH)
  const lidTop = EYE_TOP + upH, lidBot = EYE_BOT - loH

  // visible part of the eye = almond between the lids
  let open = almondPoly(e)
  open = clipHalf(open, p => p[1] - lidTop)
  open = clipHalf(open, p => lidBot - p[1])
  if (open.length < 3 || lidBot - lidTop < 0.5) return

  const ocx = (e.x0 + e.x1) / 2, ocy = (lidTop + lidBot) / 2
  const w = e.x1 - e.x0, h = lidBot - lidTop

  // --- glow: soft green halo behind the open part ---
  if (state.glow) {
    for (let i = 3; i >= 1; i--) {
      const g = i * 3
      fillPoly(ctx, T, scalePoly(open, ocx, ocy, (w + g * 2) / w, (h + g * 2) / h), hexToColor('#588d5c', 0.12))
    }
  }

  // --- sclera, iris, pupil (clipped to the open part) ---
  fillPoly(ctx, T, open, hexToColor(state.fill))
  fillPoly(ctx, T, clipConvex(ellipsePoly(e.cx, EYE_CY, IRIS_RX, IRIS_RY), open), hexToColor('#588d5c'))
  fillPoly(ctx, T, clipConvex(ellipsePoly(e.cx, EYE_CY, PUP_RX, state.pupRy), open), Color.black())

  // --- dark rim around the open part (HTML: black stroke on the sclera) ---
  ctx.setStrokeColor(Color.black())
  ctx.setLineWidth(1.75 * scale)
  ctx.addPath(polyPath(T, open))
  ctx.strokePath()
}

async function createWidget() {
  const w = new ListWidget()
  w.backgroundColor = Color.black()
  w.url = 'https://takooo66.github.io/lilguy/'
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000)

  const state = getState()

  const cw = 155, ch = 155
  const ctx = new DrawContext()
  ctx.size = new Size(cw, ch)
  ctx.opaque = false
  ctx.respectScreenScale = true

  // fit SVG x=10..310 (eyes + glow margin) into the canvas width
  const scale = cw / 300
  for (const e of EYES) {
    const T = makeT(scale, -10 * scale, ch / 2 - EYE_CY * scale, e.rot, e.cx, EYE_CY)
    drawEye(ctx, T, scale, e, state)
  }

  const img = ctx.getImage()
  const stack = w.addStack()
  stack.layoutVertically()
  stack.addSpacer()
  const imgEl = stack.addImage(img)
  imgEl.imageSize = new Size(cw, ch)
  stack.addSpacer()

  return w
}

const widget = await createWidget()

if (config.runsInWidget) {
  Script.setWidget(widget)
} else {
  await widget.presentSmall()
}

Script.complete()
