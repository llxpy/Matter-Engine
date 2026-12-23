package matter

import (
	"errors"
	"math"
	"slices"
)

// Pose is the transform of a connected set of source cells, not another
// inventory. Pivot stays in recipe space. Center is the current center of mass.
type Pose struct {
	ID          int     `json:"首编号"`
	Pivot       Vec3    `json:"原重心"`
	Center      Vec3    `json:"重心"`
	Velocity    Vec3    `json:"速度"`
	Angle       float64 `json:"转角"`
	Spin        float64 `json:"角速度"`
	Mass        int64   `json:"质量"`
	Inertia     float64 `json:"转动惯量"`
	Restitution float64 `json:"回弹"`
	Sleeping    bool    `json:"休眠"`
}
type MotionState struct {
	Parts    []Pose `json:"分块"`
	Hits     uint64 `json:"碰撞次数"`
	Landings uint64 `json:"落地次数"`
}
type plate struct {
	Pose
	cells     []Cell
	shapes    []box2
	radius    float64
	changedAt uint64
}
type motionWorld struct {
	parts           []*plate
	sweep           []*plate
	active, touched []*plate
	stepRevision    uint64
	owner           map[Cell]*plate
	hits, landings  uint64
}

var ErrRig = errors.New("动力学拼板只支持单个纯粒子实例、1 至 256 个单位高度单层地格，不能混入散料或刚体")
var ErrFixed = errors.New("动力学模式下材料地格固定在分块内，请通过施力或推动改变状态")

func (p Pose) point(v Vec3) Vec3 {
	sn, cs := math.Sincos(p.Angle)
	x, z := v[0]-p.Pivot[0], v[2]-p.Pivot[2]
	return Vec3{p.Center[0] + cs*x - sn*z, p.Center[1] + v[1] - p.Pivot[1], p.Center[2] + sn*x + cs*z}
}
func (p Pose) velocityAt(q Vec3) Vec3 {
	return Vec3{p.Velocity[0] - p.Spin*(q[2]-p.Center[2]), p.Velocity[1], p.Velocity[2] + p.Spin*(q[0]-p.Center[0])}
}
func (w *World) Motion() *MotionState {
	if w.motion == nil {
		return nil
	}
	state := &MotionState{}
	w.CopyMotion(state)
	return state
}

// CopyMotion reuses caller-owned storage. No slices in dst alias the world.
func (w *World) CopyMotion(dst *MotionState) bool {
	if w.motion == nil {
		*dst = MotionState{}
		return false
	}
	dst.Hits, dst.Landings = w.motion.hits, w.motion.landings
	dst.Parts = slices.Grow(dst.Parts[:0], len(w.motion.parts))
	for _, p := range w.motion.parts {
		dst.Parts = append(dst.Parts, p.Pose)
	}
	return true
}
func (w *World) MotionEnabled() bool { return w.motion != nil }

func (w *World) Awake() bool {
	return w.motion != nil && len(w.motion.active) > 0
}

// MotionCursor is private to one reader. A zero cursor, a new world, or a
// fracture forces a complete table. Only splitting can change the topology.
// A cursor is disposable and never serialized into a checkpoint.
type MotionCursor struct {
	world    *World
	revision uint64
	count    int
}

// Read updates dst's counters and replaces Parts with the changed poses.
// Read returns the total number of parts and whether to replace the whole
// ID-sorted table. Merge all other batches by ID, not slice position.
func (c *MotionCursor) Read(w *World, dst *MotionState) (total int, full bool) {
	m := w.motion
	if m == nil {
		*c = MotionCursor{}
		*dst = MotionState{}
		return 0, false
	}
	total = len(m.parts)
	dst.Hits, dst.Landings = m.hits, m.landings
	dst.Parts = dst.Parts[:0]
	switch {
	case c.world != w || c.count != total || c.revision > w.revision:
		full = true
		w.CopyMotion(dst)
	case c.revision == w.revision:
	case c.revision+1 == w.revision && m.stepRevision == w.revision:
		// Ordinary tick: skip even scanning sleeping plates. A dense frame
		// still uses stable slot order, regardless of the order of activation.
		if len(m.touched) == total {
			w.CopyMotion(dst)
		} else {
			for _, p := range m.touched {
				dst.Parts = append(dst.Parts, p.Pose)
			}
		}
	default:
		// Several commands or ticks may have passed between observations.
		for _, p := range m.parts {
			if p.changedAt > c.revision {
				dst.Parts = append(dst.Parts, p.Pose)
			}
		}
	}
	*c = MotionCursor{w, w.revision, total}
	return total, full
}

func (m *motionWorld) trackActive() {
	for _, p := range m.parts {
		if !p.Sleeping {
			m.active = append(m.active, p)
		}
	}
}

// Corrections can displace a sleeper without applying an impulse.
func (m *motionWorld) touch(p *plate) {
	if p.changedAt != m.stepRevision {
		p.changedAt = m.stepRevision
		m.touched = append(m.touched, p)
	}
}

// VisitMotionCells visits the source cells touched by the most recent
// integration step. Transform changes do not affect neighboring local faces.
func (w *World) VisitMotionCells(visit func(Cell)) {
	if w.motion != nil && w.motion.stepRevision == w.revision {
		for _, cell := range w.dirty {
			visit(cell)
		}
	}
}

func (w *World) EnableMotion() error {
	if w.motion != nil {
		return nil
	}
	if err := w.initMotion(); err != nil {
		return err
	}
	// The first moving mesh also exposes the bottom faces and part IDs.
	w.revision++
	w.dirty = nil
	for _, p := range w.motion.parts {
		w.dirty = append(w.dirty, p.cells...)
	}
	return nil
}
func (w *World) initMotion() error {
	if !w.sealed || len(w.bindings) != 1 || len(w.bodies) != 0 || len(w.stores) != 0 || len(w.cols) == 0 || len(w.cols) > 256 {
		return ErrRig
	}
	for _, col := range w.cols {
		if len(col.layers) != 1 || col.height != 1 {
			return ErrRig
		}
		for _, r := range col.layers[0].ids {
			if !r.Attached || w.binding(r.First) == nil {
				return ErrRig
			}
		}
	}
	w.motion = w.partition()
	return nil
}
func (w *World) partition() *motionWorld {
	m := &motionWorld{owner: make(map[Cell]*plate)}
	cells := make([]Cell, 0, len(w.cols))
	for c := range w.cols {
		cells = append(cells, c)
	}
	slices.SortFunc(cells, func(a, b Cell) int {
		if a.Z != b.Z {
			return a.Z - b.Z
		}
		return a.X - b.X
	})
	for _, start := range cells {
		if m.owner[start] != nil {
			continue
		}
		p := &plate{cells: []Cell{start}}
		m.owner[start] = p
		for i := 0; i < len(p.cells); i++ {
			c := p.cells[i]
			for _, d := range directions {
				n := Cell{c.X + d.dx, c.Z + d.dz}
				if w.cols[n] != nil && m.owner[n] == nil && !w.severed(c, n) {
					p.cells = append(p.cells, n)
					m.owner[n] = p
				}
			}
		}
		w.measurePlate(p)
		m.parts = append(m.parts, p)
	}
	slices.SortFunc(m.parts, func(a, b *plate) int { return a.ID - b.ID })
	m.sweep = slices.Clone(m.parts)
	return m
}
func (w *World) measurePlate(p *plate) {
	p.ID = maxUnits + 1
	p.Sleeping = true
	lo, hi := p.cells[0], p.cells[0]
	for _, c := range p.cells {
		l := w.cols[c].layers[0]
		pr := w.profile(l.Material, &w.bindings[0])
		mass := int64(l.Qty) * int64(pr.Mass)
		p.Mass += mass
		p.Restitution += float64(mass) * float64(pr.Rebound) / 1000
		for _, r := range l.ids {
			p.ID = min(p.ID, r.First)
		}
		p.Pivot[0] += float64(mass) * (float64(c.X) + .5)
		p.Pivot[2] += float64(mass) * (float64(c.Z) + .5)
		lo = Cell{min(lo.X, c.X), min(lo.Z, c.Z)}
		hi = Cell{max(hi.X, c.X), max(hi.Z, c.Z)}
	}
	p.Pivot[0] /= float64(p.Mass)
	p.Pivot[2] /= float64(p.Mass)
	p.Pivot[1] = .5
	p.Center = p.Pivot
	p.Restitution /= float64(p.Mass)
	for _, c := range p.cells {
		l := w.cols[c].layers[0]
		pr := w.profile(l.Material, &w.bindings[0])
		mass := float64(l.Qty) * float64(pr.Mass)
		x, z := float64(c.X)+.5-p.Pivot[0], float64(c.Z)+.5-p.Pivot[2]
		p.Inertia += mass * (x*x + z*z + 1.0/6)
		p.radius = max(p.radius, math.Hypot(x, z)+.708)
	}
	// Rectangular fragments need only one collision shape. Holes and L shapes
	// keep their constituent cells instead of a false enclosing rectangle.
	if (hi.X-lo.X+1)*(hi.Z-lo.Z+1) == len(p.cells) {
		p.shapes = []box2{boxFor(lo, hi)}
	} else {
		for _, c := range p.cells {
			p.shapes = append(p.shapes, boxFor(c, c))
		}
	}
}
func (w *World) splitMotion(e Edge, load int64) {
	old := w.motion
	if old == nil {
		return
	}
	next := w.partition()
	if len(next.parts) == len(old.parts) {
		return
	}
	next.hits, next.landings = old.hits, old.landings
	for _, p := range next.parts {
		src := old.owner[p.cells[0]]
		if len(p.cells) == len(src.cells) {
			p.Pose = src.Pose
			continue
		}
		p.Center = src.point(p.Pivot)
		p.Velocity = src.velocityAt(p.Center)
		p.Angle = src.Angle
		p.Spin = src.Spin
		p.Sleeping = src.Sleeping
	}
	w.motion = next
	next.trackActive()
	a, b := next.owner[e.A], next.owner[e.B]
	if a == b {
		return
	}
	src := old.owner[e.A]
	// Reassign every face of the old plate, including cells far from the crack.
	w.dirty = slices.Clone(src.cells)
	q := src.point(Vec3{float64(e.A.X+e.B.X+1) * .5, .5, float64(e.A.Z+e.B.Z+1) * .5})
	sn, cs := math.Sincos(src.Angle)
	dx, dz := float64(e.B.X-e.A.X), float64(e.B.Z-e.A.Z)
	// Local separation response in game units. No extra particles are emitted.
	j := float64(min(a.Mass, b.Mass)) * min(4.5, 1.6+math.Sqrt(float64(load))*.35)
	dir := Vec3{j * (cs*dx - sn*dz), j * .68, j * (sn*dx + cs*dz)}
	next.kick(a, q, Vec3{-dir[0], dir[1], -dir[2]})
	next.kick(b, q, dir)
}
func (m *motionWorld) kick(p *plate, q, j Vec3) {
	if p.Sleeping {
		m.active = append(m.active, p)
	}
	for i := range j {
		p.Velocity[i] += j[i] / float64(p.Mass)
	}
	p.Spin += ((q[0]-p.Center[0])*j[2] - (q[2]-p.Center[2])*j[0]) / p.Inertia
	p.limit()
	p.Sleeping = false
}
func (p *plate) limit() {
	if v := math.Hypot(p.Velocity[0], p.Velocity[2]); v > 8 {
		p.Velocity[0] *= 8 / v
		p.Velocity[2] *= 8 / v
	}
	// Limit upward energy to the remaining bounce height. Repeated pushes
	// cannot lift one plate clear of another in this planar solver.
	p.Velocity[1] = min(4., math.Sqrt(2*gravity*max(0., maxCenterY-p.Center[1])), max(-6., p.Velocity[1]))
	p.Spin = min(6/p.radius, max(-6/p.radius, p.Spin))
}
func (w *World) Push(c Cell, impulse Vec3) error {
	if w.motion == nil || w.motion.owner[c] == nil || impulse == (Vec3{}) {
		return errors.New("推动需要动力学分块和非零冲量")
	}
	for _, v := range impulse {
		if math.IsNaN(v) || math.Abs(v) > 1e12 {
			return errors.New("冲量越界")
		}
	}
	p := w.motion.owner[c]
	w.motion.kick(p, p.point(Vec3{float64(c.X) + .5, .5, float64(c.Z) + .5}), impulse)
	w.revision++
	p.changedAt = w.revision
	w.dirty = w.dirty[:0]
	return nil
}
func (w *World) restoreMotion(s *MotionState) error {
	if s == nil {
		return nil
	}
	if err := w.initMotion(); err != nil {
		return err
	}
	if len(w.motion.parts) != len(s.Parts) {
		return ErrRig
	}
	for i, v := range s.Parts {
		p := w.motion.parts[i]
		badGeometry := v.ID != p.ID || v.Pivot != p.Pivot || v.Mass != p.Mass || v.Inertia != p.Inertia || v.Restitution != p.Restitution
		badPlanar := math.Abs(v.Angle) > math.Pi || math.Abs(v.Spin)*p.radius > 6.000001 || math.Hypot(v.Velocity[0], v.Velocity[2]) > 8.000001
		apex := v.Center[1] + math.Pow(max(0., v.Velocity[1]), 2)/(2*gravity)
		badHeight := v.Center[1] < .5 || v.Center[1] > maxCenterY || v.Velocity[1] < -6 || v.Velocity[1] > 4 || apex > maxCenterY+1e-9
		badSleep := v.Sleeping && (v.Velocity != (Vec3{}) || v.Spin != 0 || v.Center[1] != .5)
		if badGeometry || badPlanar || badHeight || badSleep {
			return errors.New("invalid fragment pose")
		}
		for _, n := range v.Center {
			if math.Abs(n) > 2*boundary {
				return ErrRig
			}
		}
		p.Pose = v
	}
	w.motion.trackActive()
	w.motion.hits, w.motion.landings = s.Hits, s.Landings
	return nil
}
