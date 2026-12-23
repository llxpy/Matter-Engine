package matter

import (
	"errors"
	"fmt"
)

// Model is a reusable local layout. Cells are seeded first; bodies stack in
// declaration order. Instances share the design, never particle IDs or support.
type Model struct {
	Template string
	Physics  Physics
	Cells    []ModelCell
	Bodies   []Body
}

// ModelCell describes a local coordinate with layers ordered bottom to top.
type ModelCell struct {
	Cell   Cell
	Layers []Layer
}

// Coordinates are bounded before rotation and translation, including on wasm32.
func modelPoint(local, origin Cell, turns int) Cell {
	for range turns {
		local = Cell{-local.Z, local.X}
	}
	return Cell{origin.X + local.X, origin.Z + local.Z}
}

// Instantiate places a named model before Seal. Each of 0..3 quarter turns maps
// (x,z) to (-z,x) about the local cell (0,0), then origin is added. Names of
// instances and bodies share a namespace; body names become name/localName.
// Model cells must be unused, but bodies can rest on existing terrain or bodies.
// Failure leaves the world untouched. DirtyCells covers the whole placement.
func (w *World) Instantiate(model Model, name string, origin Cell, turns int) error {
	if w.sealed {
		return ErrSealed
	}
	if !named(name) || w.names[name] || !valid(origin) || turns < 0 || turns > 3 ||
		len(model.Cells) == 0 && len(model.Bodies) == 0 {
		return errors.New("invalid or duplicate model instance")
	}
	profile := model.Physics
	if profile == (Physics{}) {
		profile = Physics{Mass: 1, Strength: 1}
	}
	if !profile.Valid() {
		return errors.New("invalid model physics")
	}
	plan := Model{Cells: make([]ModelCell, len(model.Cells)), Bodies: make([]Body, len(model.Bodies))}
	for i, c := range model.Cells {
		if !valid(c.Cell) {
			return fmt.Errorf("invalid local cell %v", c.Cell)
		}
		c.Cell = modelPoint(c.Cell, origin, turns)
		if w.cols[c.Cell] != nil {
			return fmt.Errorf("occupied cell %v", c.Cell)
		}
		plan.Cells[i] = c
	}
	for i, b := range model.Bodies {
		if !named(b.Name) || !valid(b.Origin) || b.Width <= 0 || b.Depth <= 0 || b.Width > maxFootprint/b.Depth {
			return fmt.Errorf("invalid local body %q", b.Name)
		}
		// The far corner is inclusive: rotating a row of three cells spans
		// offsets 0..2, not 0..3. Either corner can become the new minimum.
		far := Cell{b.Origin.X + b.Width - 1, b.Origin.Z + b.Depth - 1}
		if !valid(far) {
			return fmt.Errorf("local body %q exceeds coordinate bounds", b.Name)
		}
		a, z := modelPoint(b.Origin, origin, turns), modelPoint(far, origin, turns)
		b.Origin = Cell{min(a.X, z.X), min(a.Z, z.Z)}
		b.Width = max(a.X, z.X) - b.Origin.X + 1
		b.Depth = max(a.Z, z.Z) - b.Origin.Z + 1
		b.Name = name + "/" + b.Name
		if w.names[b.Name] {
			return fmt.Errorf("duplicate body %q", b.Name)
		}
		plan.Bodies[i] = b
	}

	// Seed and Place validate the complete batch against the remaining budget.
	// Existing supports affect final heights only, so the trial needs no copy of
	// the world. Replay allocates fresh IDs and connects to the real supports.
	trial := New()
	trial.capacityUsed = w.capacityUsed
	if err := trial.placeModel(plan); err != nil {
		return err
	}
	first := w.issued + 1
	if err := w.placeModel(plan); err != nil {
		return err
	}
	if w.issued >= first {
		template := model.Template
		if !named(template) {
			template = name
		}
		w.bindings = append(w.bindings, Binding{first, w.issued - first + 1, template, name, profile})
		for _, cell := range plan.Cells {
			for _, l := range w.cols[cell.Cell].layers {
				for i := range l.ids {
					l.ids[i].Attached = true
				}
			}
		}
	}
	w.names[name] = true
	return nil
}

func (w *World) placeModel(plan Model) error {
	var dirty []Cell
	for _, c := range plan.Cells {
		if err := w.Seed(c.Cell, c.Layers...); err != nil {
			return err
		}
		dirty = append(dirty, c.Cell)
	}
	for _, b := range plan.Bodies {
		if err := w.Place(b); err != nil {
			return err
		}
		dirty = append(dirty, w.dirty...)
	}
	w.dirty = dirty
	return nil
}
