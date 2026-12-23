package matter

import (
	"errors"
	"fmt"
	"sort"
)

// Physics uses integer simulation units. A material-specific profile, when
// present, overrides the model's defaults as a whole. Mass is per particle.
type Physics struct {
	Mass     int `json:"单粒质量"`
	Strength int `json:"断裂阈值"`
	Rebound  int `json:"回弹千分比"`
}

func (p Physics) Valid() bool {
	return p.Mass >= 1 && p.Mass <= 1_000_000 && p.Strength >= 1 && p.Strength <= 1_000_000 && p.Rebound >= 0 && p.Rebound <= 1000
}

// Binding is one immutable birth record per particle-bearing instance. Inventory
// runs can merge across these boundaries without losing their original identity.
type Binding struct {
	First, Count       int
	Template, Instance string
	Physics            Physics
}

func (w *World) DefinePhysics(material string, p Physics) error {
	if w.sealed {
		return ErrSealed
	}
	if w.defaults[material] == 0 || !p.Valid() {
		return errors.New("invalid material or physics")
	}
	if w.properties == nil {
		w.properties = make(map[string]Physics)
	}
	if _, exists := w.properties[material]; exists {
		return errors.New("duplicate material physics")
	}
	w.properties[material] = p
	return nil
}
func (w *World) binding(id int) *Binding {
	i := sort.Search(len(w.bindings), func(i int) bool { return w.bindings[i].First > id }) - 1
	if i < 0 || id-w.bindings[i].First >= w.bindings[i].Count {
		return nil
	}
	return &w.bindings[i]
}
func (w *World) profile(m string, b *Binding) Physics {
	if p, ok := w.properties[m]; ok {
		return p
	}
	if b != nil {
		return b.Physics
	}
	return Physics{}
}
func (w *World) describe(loc Location, attached bool) Location {
	b := w.binding(loc.ID)
	if b != nil {
		loc.Template = b.Template
		loc.Instance = b.Instance
		loc.Attached = attached
	}
	loc.Physics = w.profile(loc.Material, b)
	if w.motion != nil && attached {
		p := w.motion.owner[loc.Cell]
		loc.Part = p.ID
		pos := p.point(Vec3{float64(loc.Cell.X) + .5, float64(loc.Level) + .5, float64(loc.Cell.Z) + .5})
		loc.Position = &pos
	}
	return loc
}

// Tear separates an exposed packet in a single attached material layer. This
// is a discrete shared-load rule, not a continuous stress or crack solver.
func (w *World) Tear(c Cell, qty int, store string, load int64) ([]Change, error) {
	col := w.cols[c]
	if col == nil || len(col.layers) == 0 || qty < 1 || !named(store) || load <= 0 || load > 1<<53-1 {
		return nil, errors.New("撕裂需要模型地格、粒子数量、容器和有效载荷")
	}
	l := col.layers[len(col.layers)-1]
	r := l.ids[len(l.ids)-1]
	if !r.Attached || qty > r.Count {
		return nil, errors.New("需要同一段仍连接在模型上的外层粒子")
	}
	p := w.profile(l.Material, w.binding(r.First))
	if limit := int64(qty) * int64(p.Strength); load < limit {
		return nil, fmt.Errorf("载荷 %d 未达到断裂阈值 %d", load, limit)
	}
	return w.take(c, len(col.layers)-1, qty, store)
}

// Structure is a read-only, on-demand view of the remaining connected parts.
// The first particle of a part is a deterministic label for this snapshot.
type Fragment struct {
	First     int   `json:"首编号"`
	Particles int   `json:"粒子数"`
	Mass      int64 `json:"质量"`
}
type Structure struct {
	Template string     `json:"模型"`
	Instance string     `json:"实例"`
	Original int        `json:"原始粒子数"`
	Attached int        `json:"连接粒子数"`
	Damaged  int        `json:"受损接面"`
	Broken   int        `json:"断开接面"`
	Parts    []Fragment `json:"分块"`
}

// Adjacent filled height intervals of the same instance touch vertically or
// through a side. Detached particles never weld back just by touching a face.
func (w *World) Structures() []Structure {
	out := make([]Structure, len(w.bindings))
	if len(out) == 0 {
		return out
	}
	index := make(map[*Binding]int, len(out))
	for i := range w.bindings {
		b := &w.bindings[i]
		index[b] = i
		out[i] = Structure{Template: b.Template, Instance: b.Instance, Original: b.Count, Parts: []Fragment{}}
	}
	type segment struct {
		lo, hi, parent, owner int
		part                  Fragment
	}
	var nodes []segment
	columns := make(map[Cell][]int)
	root := func(i int) int {
		for nodes[i].parent != i {
			nodes[i].parent = nodes[nodes[i].parent].parent
			i = nodes[i].parent
		}
		return i
	}
	link := func(i, j int) {
		i, j = root(i), root(j)
		if i == j || nodes[i].owner != nodes[j].owner {
			return
		}
		if nodes[i].part.Particles < nodes[j].part.Particles {
			i, j = j, i
		}
		nodes[j].parent = i
		a, b := &nodes[i].part, nodes[j].part
		a.First = min(a.First, b.First)
		a.Particles += b.Particles
		a.Mass += b.Mass
	}
	for c, col := range w.cols {
		y := 0
		var ids []int
		for _, l := range col.layers {
			offset := 0
			for _, r := range l.ids {
				if r.Attached {
					b := w.binding(r.First)
					owner := index[b]
					i := len(nodes)
					lo, hi := y+offset/l.Density, y+(offset+r.Count-1)/l.Density+1
					nodes = append(nodes, segment{lo, hi, i, owner, Fragment{r.First, r.Count, int64(r.Count) * int64(w.profile(l.Material, b).Mass)}})
					if n := len(ids); n > 0 && nodes[ids[n-1]].hi >= lo {
						link(ids[n-1], i)
					}
					ids = append(ids, i)
					out[owner].Attached += r.Count
				}
				offset += r.Count
			}
			y += l.thickness()
		}
		if len(ids) > 0 {
			columns[c] = ids
		}
	}
	for c, ids := range columns {
		for _, neighbor := range []Cell{{c.X + 1, c.Z}, {c.X, c.Z + 1}} {
			other := columns[neighbor]
			if s, ok := w.scars[Edge{c, neighbor}]; ok {
				group := &out[nodes[ids[0]].owner]
				if s.Rupture != 0 {
					group.Broken++
					continue
				}
				group.Damaged++
			}
			for i, j := 0, 0; i < len(ids) && j < len(other); {
				a, b := nodes[ids[i]], nodes[other[j]]
				if a.lo < b.hi && b.lo < a.hi {
					link(ids[i], other[j])
				}
				if a.hi <= b.hi {
					i++
				} else {
					j++
				}
			}
		}
	}
	for i, n := range nodes {
		if n.parent == i {
			out[n.owner].Parts = append(out[n.owner].Parts, n.part)
		}
	}
	for _, s := range out {
		sort.Slice(s.Parts, func(i, j int) bool { return s.Parts[i].First < s.Parts[j].First })
	}
	return out
}
