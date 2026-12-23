package matter

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"unicode/utf8"
)

// Store only authoritative data. Quantities, heights, support edges and the
// capacity counter are reconstructed rather than trusted to the checkpoint.
type snapshot struct {
	Motion     *MotionState `json:",omitempty"`
	Format     string
	Revision   uint64
	Issued     int
	Origins    []origin
	Scars      []scar             `json:",omitempty"`
	Bindings   []Binding          `json:",omitempty"`
	Properties map[string]Physics `json:",omitempty"`
	Defaults   map[string]int
	Columns    []savedColumn
	Stores     map[string]map[string][]IDRange
	Bodies     []Body
}

type savedColumn struct {
	Cell   Cell
	Layers []savedLayer
}

type savedLayer struct {
	Material string
	Density  int
	IDs      []IDRange
}

const snapshotFormat = "matter/1"

// A small file can describe many huge, overlapping footprints. Bound the
// expanded contact graph on both sides of the format, not the particle count.
const maxSnapshotFeet = 1 << 20

// Save returns a deterministic JSON checkpoint of a sealed world. Consecutive
// particle IDs retain their run encoding and physical order.
func (w *World) Save() ([]byte, error) {
	if w == nil || !w.sealed {
		return nil, errors.New("seal the world before saving")
	}
	if err := w.Audit(); err != nil {
		return nil, err
	}
	s := snapshot{Motion: w.Motion(), Format: snapshotFormat, Revision: w.revision, Issued: w.issued, Origins: w.origins, Bindings: w.bindings, Scars: w.savedScars(), Properties: w.properties,
		Defaults: w.defaults, Stores: make(map[string]map[string][]IDRange), Bodies: w.Bodies()}
	for c, col := range w.cols {
		sc := savedColumn{Cell: c}
		for _, l := range col.layers {
			sc.Layers = append(sc.Layers, savedLayer{l.Material, l.Density, l.ids})
		}
		s.Columns = append(s.Columns, sc)
	}
	slices.SortFunc(s.Columns, func(a, b savedColumn) int {
		if a.Cell.Z != b.Cell.Z {
			return a.Cell.Z - b.Cell.Z
		}
		return a.Cell.X - b.Cell.X
	})
	for name, store := range w.stores {
		entries := make(map[string][]IDRange, len(store))
		for material, p := range store {
			entries[material] = p.ids
		}
		s.Stores[name] = entries
	}
	remaining := maxSnapshotFeet
	for _, n := range w.bodies {
		remaining -= len(n.feet)
		if remaining < 0 {
			return nil, errors.New("snapshot contact budget exceeded")
		}
	}
	return json.Marshal(s)
}

// Load creates a new sealed world. Face handles from any earlier instance
// remain invalid even when the restored revision happens to be identical.
func Load(data []byte) (*World, error) {
	if !utf8.Valid(data) {
		return nil, errors.New("snapshot is not UTF-8")
	}
	var s snapshot
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&s); err != nil {
		return nil, fmt.Errorf("invalid checkpoint: %w", err)
	}
	if dec.Decode(new(any)) != io.EOF {
		return nil, errors.New("trailing checkpoint data")
	}
	if s.Format != snapshotFormat || s.Defaults == nil || s.Stores == nil || s.Bodies == nil || s.Issued < 0 || s.Issued > maxUnits || s.Revision > 1<<63-1 {
		return nil, errors.New("invalid checkpoint header")
	}
	w := New()
	for m, d := range s.Defaults {
		if err := w.Define(m, d); err != nil {
			return nil, err
		}
	}
	for _, o := range s.Origins {
		if !named(o.Material) || o.Count <= 0 || o.First != w.issued+1 || o.Count > s.Issued-w.issued {
			return nil, errors.New("invalid origin ledger")
		}
		w.issued += o.Count
	}
	if w.issued != s.Issued {
		return nil, errors.New("incomplete origin ledger")
	}
	w.origins = s.Origins
	w.bindings = s.Bindings
	for m, p := range s.Properties {
		if err := w.DefinePhysics(m, p); err != nil {
			return nil, err
		}
	}
	w.capacityUsed = w.issued
	// Bound all additions before accumulating, including on wasm32. Audit
	// independently checks exact ID coverage and the material of every run.
	remaining := w.issued
	restore := func(ids []IDRange) (lot, error) {
		p := lot{ids: ids}
		for _, r := range ids {
			if r.First < 1 || r.First > w.issued || r.Count < 1 || r.Count > remaining || r.Count > w.issued-r.First+1 {
				return lot{}, errors.New("invalid inventory interval")
			}
			remaining -= r.Count
			p.Qty += r.Count
		}
		return p, nil
	}
	for _, sc := range s.Columns {
		if !valid(sc.Cell) || w.cols[sc.Cell] != nil {
			return nil, fmt.Errorf("invalid or duplicate column %v", sc.Cell)
		}
		col := w.columnAt(sc.Cell)
		for _, l := range sc.Layers {
			if !named(l.Material) || l.Density < 1 || l.Density > maxUnits || len(l.IDs) == 0 {
				return nil, fmt.Errorf("invalid layer at %v", sc.Cell)
			}
			p, err := restore(l.IDs)
			if err != nil {
				return nil, err
			}
			col.add(l.Material, l.Density, p)
		}
	}
	for name, items := range s.Stores {
		if !named(name) || len(items) == 0 {
			return nil, errors.New("invalid store")
		}
		store := make(map[string]*lot, len(items))
		w.stores[name] = store
		for m, ids := range items {
			if !named(m) {
				return nil, errors.New("invalid store material")
			}
			p, err := restore(ids)
			if err != nil {
				return nil, err
			}
			store[m] = &p
		}
	}
	if remaining != 0 {
		return nil, errors.New("missing particle inventory")
	}
	feet := maxSnapshotFeet
	for i, b := range s.Bodies {
		if b.Depth < 1 || b.Width < 1 || b.Width > feet/b.Depth {
			return nil, errors.New("invalid or excessive contact graph")
		}
		feet -= b.Width * b.Depth
		if err := w.Place(b); err != nil {
			return nil, err
		}
		if w.bodies[i].body.Bottom != b.Bottom {
			return nil, fmt.Errorf("incorrect support for %q", b.Name)
		}
	}
	minRevision := uint64(len(s.Bodies))
	if w.issued > 0 {
		minRevision++
	}
	if len(w.cols) != len(s.Columns) || s.Revision < minRevision {
		return nil, errors.New("incomplete snapshot structure")
	}
	w.revision = s.Revision
	if len(s.Scars) > 0 {
		w.scars = make(map[Edge]scar, len(s.Scars))
		for _, v := range s.Scars {
			if _, dup := w.scars[v.Edge]; dup || !v.Edge.Valid() {
				return nil, errors.New("invalid or duplicate bond")
			}
			w.scars[v.Edge] = v
		}
	}
	if err := w.Seal(); err != nil {
		return nil, err
	}
	if err := w.restoreMotion(s.Motion); err != nil {
		return nil, err
	}
	w.dirty = nil
	return w, nil
}
