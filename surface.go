package matter

import "errors"

// Face describes one exposed rectangle of a cell. Sides span [Low, High);
// a horizontal top/bottom sits at Low == High. Body is empty for terrain.
type Face struct {
	Part           int `json:",omitempty"`
	Cell           Cell
	Material, Body string
	Side           string
	Low, High      int
	Revision       uint64
	Stress         int  `json:",omitempty"`
	Cut            bool `json:",omitempty"`
	owner          *World
	layer          int
}

var directions = [...]struct {
	dx, dz int
	name   string
}{
	{1, 0, "+x"}, {-1, 0, "-x"}, {0, 1, "+z"}, {0, -1, "-z"},
}

type span struct {
	low, high      int
	material, body string
	layer          int
}

func (w *World) spans(c Cell) []span {
	col := w.cols[c]
	if col == nil {
		return nil
	}
	ss := make([]span, 0, len(col.layers)+len(col.stack))
	y := 0
	for i, l := range col.layers {
		ss = append(ss, span{y, y + l.thickness(), l.Material, "", i})
		y += l.thickness()
	}
	for _, id := range col.stack {
		b := w.bodies[id].body
		ss = append(ss, span{b.Bottom, b.Bottom + b.Height, "", b.Name, -1})
	}
	return ss
}

// Surface emits only exposed boundaries in c. Neighbor spans occlude sides
// regardless of material. Camera projection and frustum culling belong to the caller.
func (w *World) Surface(c Cell) []Face {
	own := w.spans(c)
	if len(own) == 0 {
		return nil
	}
	var out []Face
	emit := func(s span, side string, lo, hi int) {
		part := 0
		if w.motion != nil {
			part = w.motion.owner[c].ID
		}
		out = append(out, Face{Part: part, Cell: c, Material: s.material, Body: s.body, Side: side, Low: lo, High: hi, Revision: w.revision, owner: w, layer: s.layer})
	}
	for i, s := range own {
		if i+1 == len(own) || s.high < own[i+1].low {
			emit(s, "top", s.high, s.high)
		}
		if w.motion != nil && i == 0 || s.low > 0 && (i == 0 || s.low > own[i-1].high) {
			emit(s, "bottom", s.low, s.low)
		}
	}
	if len(w.scars) > 0 && len(own) > 0 && own[len(own)-1].body == "" {
		stress := 0
		for _, d := range directions {
			e := edge(c, Cell{c.X + d.dx, c.Z + d.dz})
			if state, ok := w.scars[e]; ok && state.Rupture == 0 {
				if v, ok := w.Bond(e.A, e.B); ok {
					stress = max(stress, int(v.Damage*100/v.Capacity), 1)
				}
			}
		}
		for i := range out {
			if out[i].Side == "top" && out[i].layer == len(own)-1 {
				out[i].Stress = stress
			}
		}
	}
	for _, d := range directions {
		neighbor := Cell{c.X + d.dx, c.Z + d.dz}
		if w.openSeam(c, neighbor) {
			for _, s := range own {
				emit(s, d.name, s.low, s.high)
				out[len(out)-1].Cut = true
			}
			continue
		}
		other := w.spans(neighbor)
		j := 0
		for _, s := range own {
			lo := s.low
			for j < len(other) && other[j].high <= lo {
				j++
			}
			for k := j; k < len(other) && other[k].low < s.high; k++ {
				o := other[k]
				if lo < o.low {
					emit(s, d.name, lo, o.low)
				}
				lo = max(lo, o.high)
				if lo >= s.high {
					break
				}
			}
			if lo < s.high {
				emit(s, d.name, lo, s.high)
			}
		}
	}
	return out
}

var ErrInvalidFace = errors.New("stale, occluded or non-material face: query the surface again")

// DigFace consumes a live material face. Recheck actual exposure in case the
// caller changed an exported field. Removing a buried layer compacts those above.
func (w *World) DigFace(f Face, qty int, store string) ([]Change, error) {
	if f.owner != w || f.Revision != w.revision || f.Body != "" {
		return nil, ErrInvalidFace
	}
	for _, live := range w.Surface(f.Cell) {
		if live == f {
			return w.take(f.Cell, f.layer, qty, store)
		}
	}
	return nil, ErrInvalidFace
}
