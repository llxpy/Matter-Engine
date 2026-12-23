package matter

import (
	"errors"
	"fmt"
	"slices"
)

// IDRange covers the IDs [First, First+Count). Reverse stores them high-to-low
// so repeated single-particle transfers remain compact without reordering IDs.
type IDRange struct {
	First, Count int
	Reverse      bool `json:",omitempty"`
	Attached     bool `json:",omitempty"`
}

func (r IDRange) at(i int) int {
	if r.Reverse {
		return r.First + r.Count - 1 - i
	}
	return r.First + i
}

// joinRange only joins runs whose physical order is preserved.
func (r *IDRange) joinRange(q IDRange) bool {
	if r.Attached != q.Attached {
		return false
	}
	if (!r.Reverse || r.Count == 1) && (!q.Reverse || q.Count == 1) && r.First+r.Count == q.First {
		r.Reverse = false
	} else if (r.Reverse || r.Count == 1) && (q.Reverse || q.Count == 1) && q.First+q.Count == r.First {
		r.First = q.First
		r.Reverse = true
	} else {
		return false
	}
	r.Count += q.Count
	return true
}

type origin struct {
	IDRange
	Material string
}
type lot struct {
	Qty int
	ids []IDRange
}
type stratum struct {
	lot
	Material string
	Density  int
}

// Band is the geometry of one homogeneous stratum. A cell has unit area.
type Band struct {
	Material                string
	Qty, Density, Low, High int
}

var ErrSealed = errors.New("initialization closed: transfer existing matter instead")
var ErrDensity = errors.New("density outside 1..536870912")

// Define sets the packing of newly seeded or deposited material. No mass changes.
func (w *World) Define(material string, density int) error {
	if w.sealed {
		return ErrSealed
	}
	if !named(material) || w.defaults[material] != 0 {
		return errors.New("empty or duplicate material definition")
	}
	if density < 1 || density > maxUnits {
		return ErrDensity
	}
	w.defaults[material] = density
	return nil
}

func (w *World) density(m string) int {
	if d := w.defaults[m]; d > 0 {
		return d
	}
	return 1
}

// Seal closes the only routes that create particles or introduce new bodies.
func (w *World) Seal() error {
	if err := w.Audit(); err != nil {
		return err
	}
	for c, col := range w.cols {
		if len(col.layers) == 0 && len(col.stack) == 0 {
			delete(w.cols, c)
		}
	}
	w.sealed = true
	return nil
}

func (w *World) issue(m string, q int) lot {
	r := IDRange{First: w.issued + 1, Count: q}
	w.issued += q
	if n := len(w.origins); n > 0 && w.origins[n-1].Material == m {
		w.origins[n-1].Count += q
	} else {
		w.origins = append(w.origins, origin{r, m})
	}
	return lot{q, []IDRange{r}}
}

func (p *lot) join(q lot) {
	p.Qty += q.Qty
	for _, r := range q.ids {
		n := len(p.ids)
		if n == 0 || !p.ids[n-1].joinRange(r) {
			p.ids = append(p.ids, r)
		}
	}
}

// split is called only after the quantity has been validated. Take from the
// exposed end; preserve order and never share writable ranges between owners.
func (p *lot) split(q int) lot {
	if q == p.Qty {
		whole := *p
		*p = lot{}
		return whole
	}
	out := lot{Qty: q}
	p.Qty -= q
	for q > 0 {
		n := len(p.ids) - 1
		r := &p.ids[n]
		take := min(q, r.Count)
		r.Count -= take
		part := IDRange{First: r.First + r.Count, Count: take, Attached: r.Attached}
		if r.Reverse {
			part.First, part.Reverse = r.First, take > 1
			r.First += take
			if r.Count == 1 {
				r.Reverse = false
			}
		}
		out.ids = append(out.ids, part)
		if r.Count == 0 {
			p.ids = p.ids[:n]
		}
		q -= take
	}
	slices.Reverse(out.ids)
	return out
}

func (l stratum) thickness() int { return (l.Qty + l.Density - 1) / l.Density }
func (c *column) measure() {
	c.height = 0
	for _, l := range c.layers {
		c.height += l.thickness()
	}
}
func (c *column) merge(index int) {
	if index <= 0 || index >= len(c.layers) {
		return
	}
	a, b := &c.layers[index-1], &c.layers[index]
	if a.Material == b.Material && a.Density == b.Density {
		a.join(b.lot)
		c.layers = removeLayer(c.layers, index)
	}
}
func (c *column) add(m string, d int, p lot) {
	n := len(c.layers)
	if n > 0 && c.layers[n-1].Material == m && c.layers[n-1].Density == d {
		l := &c.layers[n-1]
		old := l.thickness()
		l.join(p)
		c.height += l.thickness() - old
		return
	}
	l := stratum{p, m, d}
	c.layers = append(c.layers, l)
	c.height += l.thickness()
}

// SetDensity repacks the top stratum in one column. A partial final voxel still
// occupies a full height step; rounding occupied space must not create IDs.
func (w *World) SetDensity(c Cell, d int) ([]Change, error) {
	if w.motion != nil {
		return nil, ErrFixed
	}
	if d < 1 || d > maxUnits {
		return nil, ErrDensity
	}
	col := w.cols[c]
	if col == nil || len(col.layers) == 0 {
		return nil, errors.New("empty cell")
	}
	i := len(col.layers) - 1
	if col.layers[i].Density == d {
		w.dirty = nil
		return nil, nil
	}
	old := col.layers[i].thickness()
	col.layers[i].Density = d
	col.height += col.layers[i].thickness() - old
	col.merge(i)
	if len(col.layers) <= i {
		col.measure()
	}
	return w.settle(c), nil
}

// Top reads just the uppermost material without copying the buried layers.
func (w *World) Top(c Cell) (Band, bool) {
	col := w.cols[c]
	if col == nil || len(col.layers) == 0 {
		return Band{}, false
	}
	l := col.layers[len(col.layers)-1]
	return Band{l.Material, l.Qty, l.Density, col.height - l.thickness(), col.height}, true
}

func (w *World) Profile(c Cell) []Band {
	col := w.cols[c]
	if col == nil {
		return nil
	}
	out := make([]Band, 0, len(col.layers))
	y := 0
	for _, l := range col.layers {
		out = append(out, Band{l.Material, l.Qty, l.Density, y, y + l.thickness()})
		y += l.thickness()
	}
	return out
}

func (w *World) CellIDs(c Cell) []IDRange {
	var out []IDRange
	if col := w.cols[c]; col != nil {
		for _, l := range col.layers {
			out = append(out, l.ids...)
		}
	}
	return out
}

func (w *World) StoreIDs(store, material string) []IDRange {
	if p := w.stores[store][material]; p != nil {
		return slices.Clone(p.ids)
	}
	return nil
}

// Audit sweeps the ownership intervals and their birth ledger. It detects holes,
// duplicates and wrong material even if the total count happens to match.
func (w *World) Audit() error {
	seen := map[string]bool{}
	end := 1
	for _, b := range w.bindings {
		if b.First < end || b.Count <= 0 || b.First > w.issued || b.Count > w.issued-b.First+1 || !named(b.Template) || !named(b.Instance) || seen[b.Instance] || !b.Physics.Valid() {
			return errors.New("invalid particle binding")
		}
		seen[b.Instance] = true
		end = b.First + b.Count
	}
	var all []origin
	check := func(p lot, m string) error {
		sum := 0
		for _, r := range p.ids {
			if r.First < 1 || r.Count <= 0 || r.Count > w.issued-r.First+1 {
				return errors.New("invalid particle range")
			}
			if r.Attached {
				b := w.binding(r.First)
				if b == nil || r.First+r.Count > b.First+b.Count {
					return errors.New("invalid attached particle range")
				}
			}
			sum += r.Count
			all = append(all, origin{r, m})
		}
		if sum != p.Qty {
			return fmt.Errorf("%s: particle count differs from inventory", m)
		}
		return nil
	}
	for c, col := range w.cols {
		y := 0
		for _, l := range col.layers {
			if l.Qty <= 0 || l.Density < 1 || l.Density > maxUnits {
				return fmt.Errorf("invalid band at %v", c)
			}
			if err := check(l.lot, l.Material); err != nil {
				return err
			}
			y += l.thickness()
		}
		if y != col.height {
			return fmt.Errorf("invalid height at %v", c)
		}
	}
	for _, s := range w.stores {
		for m, p := range s {
			for _, r := range p.ids {
				if r.Attached {
					return errors.New("stored particle still attached")
				}
			}
			if err := check(*p, m); err != nil {
				return err
			}
		}
	}
	slices.SortFunc(all, func(a, b origin) int { return a.First - b.First })
	next, j := 1, 0
	for _, r := range all {
		if r.First != next || j >= len(w.origins) {
			return fmt.Errorf("missing or duplicated ID near %d", next)
		}
		src := w.origins[j]
		end := src.First + src.Count
		next += r.Count
		if r.Material != src.Material || next > end {
			return fmt.Errorf("material mismatch near ID %d", r.First)
		}
		if next == end {
			j++
		}
	}
	if next != w.issued+1 || j != len(w.origins) {
		return errors.New("particle inventory incomplete")
	}
	return w.auditBonds()
}
