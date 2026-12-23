// Package matter implements a deterministic, discrete world without a renderer.
// Distances, mass and time are simulation units, not SI quantities.
package matter

import (
	"errors"
	"fmt"
	"strings"
)

// Cell is a horizontal coordinate. Elevation increases upwards from zero.
type Cell struct{ X, Z int }

// Layer describes a quantity of particles, not a height. See Profile for geometry.
type Layer struct {
	Material string
	Qty      int
}

// Body is an upright, indivisible block. Origin is its minimum X,Z corner.
// Place derives Bottom from its support, ignoring any input Bottom value.
type Body struct {
	Name                 string
	Origin               Cell
	Width, Depth, Height int
	Bottom               int
}

// Change records vertical motion resulting from a material transfer.
type Change struct {
	Name     string
	From, To int
}

type column struct {
	layers []stratum
	height int
	// Body IDs are strictly increasing in height order, including overhangs.
	stack []int
}

type World struct {
	motion       *motionWorld
	cols         map[Cell]*column
	stores       map[string]map[string]*lot
	defaults     map[string]int
	origins      []origin
	bindings     []Binding
	scars        map[Edge]scar
	properties   map[string]Physics
	issued       int
	sealed       bool
	bodies       []node
	names        map[string]bool
	capacityUsed int
	revision     uint64
	dirty        []Cell
}

func New() *World {
	return &World{cols: make(map[Cell]*column), stores: make(map[string]map[string]*lot), defaults: make(map[string]int), names: make(map[string]bool)}
}

// Limits keep coordinate offsets and height sums safe on 32-bit targets too.
const maxUnits = 1 << 29
const maxFootprint = 65536
const boundary = 100000000

func valid(c Cell) bool {
	return c.X >= -boundary && c.X <= boundary && c.Z >= -boundary && c.Z <= boundary
}
func named(s string) bool { return strings.TrimSpace(s) != "" }
func (w *World) columnAt(c Cell) *column {
	if w.cols[c] == nil {
		w.cols[c] = &column{}
	}
	return w.cols[c]
}

// Seed defines an unused cell. Use Drop to add matter to an existing cell.
func (w *World) Seed(c Cell, layers ...Layer) error {
	if w.sealed {
		return ErrSealed
	}
	if !valid(c) || w.cols[c] != nil {
		return fmt.Errorf("invalid or occupied cell %v", c)
	}
	count := 0
	for _, l := range layers {
		if !named(l.Material) || l.Qty <= 0 || l.Qty > maxUnits-w.capacityUsed-count {
			return fmt.Errorf("invalid layer at %v: %v", c, l)
		}
		count += l.Qty
	}
	col := &column{}
	for _, l := range layers {
		col.add(l.Material, w.density(l.Material), w.issue(l.Material, l.Qty))
	}
	w.cols[c] = col
	w.capacityUsed += count
	w.revision++
	w.dirty = []Cell{c}
	return nil
}

func (w *World) deposit(store, material string, p lot) {
	if w.stores[store] == nil {
		w.stores[store] = make(map[string]*lot)
	}
	if w.stores[store][material] == nil {
		w.stores[store][material] = &lot{}
	}
	w.stores[store][material].join(p)
}

// Stock is a source of initial matter. Only Seed and Stock add material to a world.
func (w *World) Stock(store, material string, qty int) error {
	if w.sealed {
		return ErrSealed
	}
	if !named(store) || !named(material) || qty <= 0 || qty > maxUnits-w.capacityUsed {
		return errors.New("invalid stock")
	}
	w.deposit(store, material, w.issue(material, qty))
	w.capacityUsed += qty
	w.revision++
	w.dirty = nil
	return nil
}

// Dig is a logical top-layer transfer; a renderer should prefer DigFace for hits.
func (w *World) Dig(c Cell, qty int, store string) ([]Change, error) {
	col := w.cols[c]
	if col == nil || len(col.layers) == 0 {
		return nil, errors.New("empty cell")
	}
	return w.take(c, len(col.layers)-1, qty, store)
}

func (w *World) take(c Cell, index, qty int, store string) ([]Change, error) {
	if w.motion != nil {
		return nil, ErrFixed
	}
	col := w.cols[c]
	if !named(store) || qty <= 0 || col == nil || index < 0 || index >= len(col.layers) || qty > col.layers[index].Qty {
		return nil, errors.New("invalid store, layer or quantity")
	}
	l := &col.layers[index]
	old := l.thickness()
	removed := l.split(qty)
	for i := range removed.ids {
		removed.ids[i].Attached = false
	}
	w.deposit(store, l.Material, removed)
	col.height += l.thickness() - old
	if l.Qty == 0 {
		col.layers = removeLayer(col.layers, index)
		if index > 0 && index < len(col.layers) {
			// Joining the two neighbors can change their combined rounded height.
			col.merge(index)
			col.measure()
		}
	}
	changes := w.settle(c)
	if len(col.layers) == 0 {
		col.layers = nil
		// Until Seal, an emptied cell must still reject a second Seed.
		if w.sealed && len(col.stack) == 0 {
			delete(w.cols, c)
		}
	}
	return changes, nil
}

func removeLayer(l []stratum, i int) []stratum {
	copy(l[i:], l[i+1:])
	l[len(l)-1] = stratum{}
	return l[:len(l)-1]
}

// Drop adds material to a column below any rigid bodies. It also works off camera.
func (w *World) Drop(store, material string, qty int, c Cell) ([]Change, error) {
	if w.motion != nil {
		return nil, ErrFixed
	}
	if !valid(c) || qty <= 0 || w.Stored(store, material) < qty {
		return nil, errors.New("invalid cell or insufficient material")
	}
	s := w.stores[store]
	p := s[material].split(qty)
	if s[material].Qty == 0 {
		delete(s, material)
		if len(s) == 0 {
			delete(w.stores, store)
		}
	}
	w.columnAt(c).add(material, w.density(material), p)
	return w.settle(c), nil
}

func (w *World) Stored(store, material string) int {
	if p := w.stores[store][material]; p != nil {
		return p.Qty
	}
	return 0
}
func (w *World) Revision() uint64 { return w.revision }
func (w *World) Layers(c Cell) []Layer {
	if col := w.cols[c]; col != nil {
		var layers []Layer
		for _, l := range col.layers {
			layers = append(layers, Layer{l.Material, l.Qty})
		}
		return layers
	}
	return nil
}
func (w *World) Bodies() []Body {
	out := make([]Body, len(w.bodies))
	for i, n := range w.bodies {
		out[i] = n.body
	}
	return out
}

// Totals independently recounts material in columns and stores, excluding rigid bodies.
func (w *World) Totals() map[string]int {
	total := make(map[string]int)
	for _, c := range w.cols {
		for _, l := range c.layers {
			total[l.Material] += l.Qty
		}
	}
	for _, s := range w.stores {
		for m, q := range s {
			total[m] += q.Qty
		}
	}
	return total
}

// ValidCell reports whether c lies within the simulation coordinate bounds.
func ValidCell(c Cell) bool { return valid(c) }

// ValidDensity reports whether a layer can use d particles per unit volume.
func ValidDensity(d int) bool { return d > 0 && d <= maxUnits }
