package matter

import (
	"errors"
	"slices"
)

// An edge bundles the horizontal contacts between two model columns. Intact
// edges are implicit. Canonical ordering makes a reversed click the same edit.
type Edge struct{ A, B Cell }

func edge(a, b Cell) Edge {
	if a.X > b.X || a.Z > b.Z {
		a, b = b, a
	}
	return Edge{a, b}
}
func (e Edge) Valid() bool {
	if !valid(e.A) || !valid(e.B) {
		return false
	}
	dx, dz := e.B.X-e.A.X, e.B.Z-e.A.Z
	return dx >= 0 && dz >= 0 && dx+dz == 1
}
func (e Edge) Along(sign int) Edge {
	dx, dz := (e.B.Z-e.A.Z)*sign, (e.B.X-e.A.X)*sign
	return Edge{Cell{e.A.X + dx, e.A.Z + dz}, Cell{e.B.X + dx, e.B.Z + dz}}
}

type scar struct {
	Edge
	Damage int64
	// Revision at rupture. Old waves cannot cross a repaired and rebroken edge.
	Rupture uint64 `json:",omitempty"`
}
type Bond struct {
	Edge
	Instance string `json:"实例"`
	Capacity int64  `json:"强度"`
	Damage   int64  `json:"损伤"`
	Broken   bool   `json:"已断开"`
}

// A column is seeded once. Only its original, still attached particles can
// carry a load. Loose material added later on top is never a reinforcement.
type contactBand struct{ low, high, density, count, strength int }

func (w *World) contacts(c Cell) (*Binding, []contactBand) {
	col := w.cols[c]
	if col == nil {
		return nil, nil
	}
	var bands []contactBand
	var owner *Binding
	y := 0
	for _, l := range col.layers {
		count := 0
		for _, r := range l.ids {
			if !r.Attached {
				break
			}
			if owner == nil {
				owner = w.binding(r.First)
			}
			count += r.Count
		}
		if count == 0 || owner == nil {
			break
		}
		h := (count + l.Density - 1) / l.Density
		bands = append(bands, contactBand{y, y + h, l.Density, count, w.profile(l.Material, owner).Strength})
		if count < l.Qty {
			break
		}
		y += h
	}
	return owner, bands
}
func (p contactBand) at(y int) int { return min(p.density, p.count-(y-p.low)*p.density) }

// Sum the common filled levels analytically, treating the final, partially
// occupied level separately. Never expand a layer to particles or voxels.
func (w *World) Bond(a, b Cell) (Bond, bool) {
	e := edge(a, b)
	if !e.Valid() {
		return Bond{}, false
	}
	left, x := w.contacts(e.A)
	if left == nil {
		return Bond{}, false
	}
	right, y := w.contacts(e.B)
	if right != left {
		return Bond{}, false
	}
	var capacity int64
	for i, j := 0, 0; i < len(x) && j < len(y); {
		p, q := x[i], y[j]
		lo, hi := max(p.low, q.low), min(p.high, q.high)
		if hi > lo {
			n := (hi-lo-1)*min(p.density, q.density) + min(p.at(hi-1), q.at(hi-1))
			capacity += int64(n) * int64(min(p.strength, q.strength))
		}
		if p.high <= q.high {
			i++
		}
		if q.high <= p.high {
			j++
		}
	}
	if capacity == 0 {
		return Bond{}, false
	}
	s := w.scars[e]
	return Bond{e, left.Instance, capacity, s.Damage, s.Rupture != 0}, true
}
func (w *World) severed(a, b Cell) bool { return w.scars[edge(a, b)].Rupture != 0 }
func (w *World) Bonds(c Cell) []Bond {
	out := []Bond{}
	for _, d := range directions {
		if b, ok := w.Bond(c, Cell{c.X + d.dx, c.Z + d.dz}); ok {
			out = append(out, b)
		}
	}
	return out
}

// Stress consumes remaining strength; only surplus can feed another edge.
func (w *World) Stress(a, b Cell, load int64) (Bond, int64, error) {
	v, ok := w.Bond(a, b)
	if !ok || v.Broken || load <= 0 || load > 1<<53-1 {
		return Bond{}, 0, errors.New("施力需要同一实例内完好的相邻接面与正整数载荷")
	}
	if w.scars == nil {
		w.scars = make(map[Edge]scar)
	}
	w.revision++
	w.dirty = []Cell{v.A, v.B}
	spent := min(v.Capacity-v.Damage, load)
	v.Damage += spent
	s := scar{Edge: v.Edge, Damage: v.Damage}
	if v.Damage == v.Capacity {
		s.Rupture = w.revision
		v.Broken = true
	}
	w.scars[v.Edge] = s
	if v.Broken {
		w.splitMotion(v.Edge, load)
	}
	return v, load - spent, nil
}
func (w *World) Repair(a, b Cell) (Bond, error) {
	v, ok := w.Bond(a, b)
	if !ok || v.Damage == 0 {
		return Bond{}, errors.New("只能修复仍接触的受损连接")
	}
	if w.motion != nil && w.motion.owner[a] != w.motion.owner[b] {
		return Bond{}, errors.New("独立分块已分离，不能隔空修复")
	}
	delete(w.scars, v.Edge)
	v.Damage = 0
	v.Broken = false
	w.revision++
	w.dirty = []Cell{v.A, v.B}
	return v, nil
}

// A crack may advance along its own seam, never across a missing cell,
// a disconnected flank, a healed origin, or a different instance.
func (w *World) CanSpread(from Edge, sign int, stamp uint64) bool {
	if (sign != 1 && sign != -1) || stamp == 0 || w.scars[from].Rupture != stamp {
		return false
	}
	to := from.Along(sign)
	v, ok := w.Bond(to.A, to.B)
	if !ok || v.Broken || w.severed(from.A, to.A) || w.severed(from.B, to.B) {
		return false
	}
	owner, _ := w.contacts(from.A)
	return owner != nil && owner.Instance == v.Instance
}
func (w *World) refreshBonds(c Cell) {
	if len(w.scars) == 0 {
		return
	}
	for _, d := range directions {
		e := edge(c, Cell{c.X + d.dx, c.Z + d.dz})
		s, ok := w.scars[e]
		if !ok {
			continue
		}
		v, ok := w.Bond(e.A, e.B)
		if !ok {
			delete(w.scars, e)
			continue
		}
		if s.Rupture != 0 || s.Damage >= v.Capacity {
			if s.Rupture == 0 {
				s.Rupture = w.revision
			}
			s.Damage = v.Capacity
			w.scars[e] = s
		}
	}
}
func (w *World) auditBonds() error {
	for e, s := range w.scars {
		b, ok := w.Bond(e.A, e.B)
		if !ok || !e.Valid() || s.Edge != e || s.Damage <= 0 || s.Damage > b.Capacity || s.Rupture > w.revision || (s.Rupture != 0) != (s.Damage == b.Capacity) {
			return errors.New("invalid bond damage or endpoint")
		}
	}
	return nil
}
func (w *World) savedScars() []scar {
	var a []scar
	for _, s := range w.scars {
		a = append(a, s)
	}
	slices.SortFunc(a, func(x, y scar) int {
		if x.A.Z != y.A.Z {
			return x.A.Z - y.A.Z
		}
		if x.A.X != y.A.X {
			return x.A.X - y.A.X
		}
		return x.B.X - y.B.X
	})
	return a
}
