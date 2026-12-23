package matter

import (
	"cmp"
	"math"
	"slices"
)

const (
	gravity    = 12.
	maxCenterY = 1.4
)

type xy struct{ x, z float64 }

func (a xy) dot(b xy) float64   { return a.x*b.x + a.z*b.z }
func (a xy) add(b xy) xy        { return xy{a.x + b.x, a.z + b.z} }
func (a xy) scale(k float64) xy { return xy{a.x * k, a.z * k} }

type box2 struct{ center, half xy }

func boxFor(lo, hi Cell) box2 {
	return box2{xy{float64(lo.X+hi.X+1) * .5, float64(lo.Z+hi.Z+1) * .5}, xy{float64(hi.X-lo.X+1) * .5, float64(hi.Z-lo.Z+1) * .5}}
}

type oriented struct {
	box2
	u, v xy
}

func (p *plate) box(b box2) oriented {
	c := p.point(Vec3{b.center.x, .5, b.center.z})
	sn, cs := math.Sincos(p.Angle)
	b.center = xy{c[0], c[2]}
	return oriented{b, xy{cs, sn}, xy{-sn, cs}}
}
func (b oriented) extent(n xy) float64 {
	return math.Abs(n.dot(b.u))*b.half.x + math.Abs(n.dot(b.v))*b.half.z
}
func contact(a, b oriented) (xy, float64, xy) {
	delta := b.center.add(a.center.scale(-1))
	depth := math.Inf(1)
	var n xy
	for _, axis := range [4]xy{a.u, a.v, b.u, b.v} {
		d := delta.dot(axis)
		overlap := a.extent(axis) + b.extent(axis) - math.Abs(d)
		if overlap <= 1e-8 {
			return xy{}, 0, xy{}
		}
		if overlap < depth {
			depth = overlap
			n = axis
			if d < 0 {
				n = n.scale(-1)
			}
		}
	}
	// Put the impulse at the midpoint of the overlapping contact interval.
	t := xy{-n.z, n.x}
	x, y := a.center.dot(t), b.center.dot(t)
	ra, rb := a.extent(t), b.extent(t)
	along := (max(x-ra, y-rb) + min(x+ra, y+rb)) * .5
	return n, depth, n.scale(a.center.dot(n) + a.extent(n) - depth*.5).add(t.scale(along))
}
func (m *motionWorld) resolve(a, b *plate) bool {
	if a.Sleeping && b.Sleeping || math.Abs(a.Center[1]-b.Center[1]) >= 1 || math.Hypot(a.Center[0]-b.Center[0], a.Center[2]-b.Center[2]) >= a.radius+b.radius {
		return false
	}
	var n, q xy
	var depth float64
	for _, l := range a.shapes {
		x := a.box(l)
		for _, r := range b.shapes {
			axis, d, pt := contact(x, b.box(r))
			if d > depth {
				n, depth, q = axis, d, pt
			}
		}
	}
	if depth == 0 {
		return false
	}
	m.touch(a)
	m.touch(b)
	ma, mb := 1/float64(a.Mass), 1/float64(b.Mass)
	at := Vec3{q.x, 0, q.z}
	va, vb := a.velocityAt(at), b.velocityAt(at)
	speed := (vb[0]-va[0])*n.x + (vb[2]-va[2])*n.z
	arm := func(p *plate) float64 { return (q.x-p.Center[0])*n.z - (q.z-p.Center[2])*n.x }
	ra, rb := arm(a), arm(b)
	if speed < 0 {
		j := -(1 + min(a.Restitution, b.Restitution)) * speed / (ma + mb + ra*ra/a.Inertia + rb*rb/b.Inertia)
		m.kick(a, at, Vec3{-n.x * j, 0, -n.z * j})
		m.kick(b, at, Vec3{n.x * j, 0, n.z * j})
	}
	sep := depth / (ma + mb)
	a.Center[0] -= n.x * ma * sep
	a.Center[2] -= n.z * ma * sep
	b.Center[0] += n.x * mb * sep
	b.Center[2] += n.z * mb * sep
	return speed < -.001
}

// Sweep conservative bounds before testing oriented boxes. The ID tie-break
// keeps contact order stable across restores. Re-sort after corrections;
// a completely separated substep needs no further solver passes.
func (m *motionWorld) solveContacts() {
	if len(m.sweep) < 2 {
		return
	}
	// A few isolated movers need no sort. Keep the full deterministic
	// sweep when there may be contact, including newly awakened neighbors.
	if len(m.active) <= 4 && len(m.sweep) >= 16 && !m.nearby() {
		return
	}
	for range 3 {
		slices.SortFunc(m.sweep, func(a, b *plate) int {
			if c := cmp.Compare(a.Center[0]-a.radius, b.Center[0]-b.radius); c != 0 {
				return c
			}
			return cmp.Compare(a.ID, b.ID)
		})
		candidates := false
		for i, a := range m.sweep {
			for _, b := range m.sweep[i+1:] {
				if b.Center[0]-b.radius >= a.Center[0]+a.radius {
					break
				}
				if a.Sleeping && b.Sleeping || math.Abs(b.Center[2]-a.Center[2]) >= a.radius+b.radius {
					continue
				}
				candidates = true
				if m.resolve(a, b) {
					m.hits++
				}
			}
		}
		if !candidates {
			return
		}
	}
}

func (m *motionWorld) nearby() bool {
	for _, a := range m.active {
		for _, b := range m.parts {
			if a != b && math.Abs(b.Center[0]-a.Center[0]) <= a.radius+b.radius && math.Abs(b.Center[2]-a.Center[2]) <= a.radius+b.radius {
				return true
			}
		}
	}
	return false
}

// One fixed logical tick at 60 Hz. Substeps and speed bounds keep the swept
// distance small relative to the unit-wide cells, even at the tip of a plate.
func (w *World) StepMotion() bool {
	if !w.Awake() {
		return false
	}
	m := w.motion
	m.stepRevision = w.revision + 1
	m.touched = m.touched[:0]
	for _, p := range m.active {
		m.touch(p)
	}
	const dt = 1.0 / 120
	for range 2 {
		for _, p := range m.active {
			p.Velocity[1] = max(-6., p.Velocity[1]-gravity*dt)
			for k := range p.Center {
				p.Center[k] += p.Velocity[k] * dt
			}
			p.Angle = math.Remainder(p.Angle+p.Spin*dt, 2*math.Pi)
			drag := .999
			if p.Center[1] <= .5 {
				p.Center[1] = .5
				if p.Velocity[1] < -.15 {
					m.landings++
				}
				p.Velocity[1] = min(4., -p.Velocity[1]*min(.85, p.Restitution))
				if p.Velocity[1] < .2 {
					p.Velocity[1] = 0
				}
				drag = .976
			}
			p.Velocity[0] *= drag
			p.Velocity[2] *= drag
			p.Spin *= drag
		}
		m.solveContacts()
	}
	awake := m.active[:0]
	for _, p := range m.active {
		if p.Center[1] == .5 && p.Velocity[1] == 0 && math.Hypot(p.Velocity[0], p.Velocity[2])+math.Abs(p.Spin)*p.radius < .045 {
			p.Velocity = Vec3{}
			p.Spin = 0
			p.Sleeping = true
		} else {
			awake = append(awake, p)
		}
	}
	m.active = awake
	w.dirty = w.dirty[:0]
	for _, p := range m.touched {
		w.dirty = append(w.dirty, p.cells...)
	}
	w.revision++
	return true
}
