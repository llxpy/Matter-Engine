package matter

import "errors"

// Location identifies a particle in a store or in a cell. When Store is set,
// the spatial fields are unused. Otherwise Band, Level and Slot match Samples.
type Location struct {
	Part              int   `json:"分块首编号,omitempty"`
	Position          *Vec3 `json:"世界位置,omitempty"`
	ID                int
	Template          string  `json:"模型,omitempty"`
	Instance          string  `json:"来源实例,omitempty"`
	Attached          bool    `json:"仍连接"`
	Physics           Physics `json:"物理"`
	Material, Store   string
	Cell              Cell
	Band, Level, Slot int
}

// indexOf returns the particle's physical offset without expanding any ranges.
func (p lot) indexOf(id int) int {
	offset := 0
	for _, r := range p.ids {
		i := id - r.First
		if i >= 0 && i < r.Count {
			if r.Reverse {
				i = r.Count - 1 - i
			}
			return offset + i
		}
		offset += r.Count
	}
	return -1
}

func (p lot) attachedAt(pos int) bool {
	for _, r := range p.ids {
		if pos < r.Count {
			return r.Attached
		}
		pos -= r.Count
	}
	return false
}

// Locate searches current ownership ranges, not the birth ledger. The search
// needs constant extra space even for lots containing millions of particles.
func (w *World) Locate(id int) (Location, bool) {
	if id < 1 || id > w.issued {
		return Location{}, false
	}
	for c, col := range w.cols {
		y := 0
		for band, l := range col.layers {
			if pos := l.indexOf(id); pos >= 0 {
				return w.describe(Location{ID: id, Material: l.Material, Cell: c, Band: band,
					Level: y + pos/l.Density, Slot: pos % l.Density}, l.attachedAt(pos)), true
			}
			y += l.thickness()
		}
	}
	for name, store := range w.stores {
		for material, p := range store {
			if p.indexOf(id) >= 0 {
				return w.describe(Location{ID: id, Material: material, Store: name}, false), true
			}
		}
	}
	return Location{}, false
}

// Transfer moves existing particles between stores in the same order as Drop.
// The inventory changes, but no surface needs to be rebuilt.
func (w *World) Transfer(from, to, material string, qty int) error {
	s := w.stores[from]
	p := s[material]
	if from == to || !named(from) || !named(to) || !named(material) || qty <= 0 || p == nil || qty > p.Qty {
		return errors.New("invalid stores, material or transfer quantity")
	}
	w.deposit(to, material, p.split(qty))
	if p.Qty == 0 {
		delete(s, material)
		if len(s) == 0 {
			delete(w.stores, from)
		}
	}
	w.revision++
	w.dirty = nil
	return nil
}

// Stats counts live inventory and storage. Columns include body footprints;
// Ranges counts ownership runs in terrain and stores, excluding birth records.
type Stats struct {
	Particles, Columns, Layers, Stores, Ranges, Bodies int
}

// Stats recounts logical particles without enumerating individual IDs.
func (w *World) Stats() Stats {
	s := Stats{Columns: len(w.cols), Stores: len(w.stores), Bodies: len(w.bodies)}
	for _, col := range w.cols {
		s.Layers += len(col.layers)
		for _, l := range col.layers {
			s.Particles += l.Qty
			s.Ranges += len(l.ids)
		}
	}
	for _, store := range w.stores {
		for _, p := range store {
			s.Particles += p.Qty
			s.Ranges += len(p.ids)
		}
	}
	return s
}
