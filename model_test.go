package matter

import (
	"errors"
	"math"
	"slices"
	"testing"
)

func TestModelQuarterTurnsAndIndependentParticles(t *testing.T) {
	w := New()
	if err := w.Define("snow", 2); err != nil {
		t.Fatal(err)
	}
	m := Model{
		Cells:  []ModelCell{{Cell{1, 3}, []Layer{{"snow", 5}}}, {Cell{5, 8}, []Layer{{"ice", 1}}}},
		Bodies: []Body{{Name: "deck", Origin: Cell{-1, 2}, Width: 3, Depth: 2, Height: 1}},
	}
	cases := []struct {
		name              string
		snow, ice, corner Cell
		width, depth      int
	}{
		{"A", Cell{1, 3}, Cell{5, 8}, Cell{-1, 2}, 3, 2},
		{"B", Cell{-3, 1}, Cell{-8, 5}, Cell{-3, -1}, 2, 3},
		{"C", Cell{-1, -3}, Cell{-5, -8}, Cell{-1, -3}, 3, 2},
		{"D", Cell{3, -1}, Cell{8, -5}, Cell{2, -1}, 2, 3},
	}
	for turns, tc := range cases {
		at := Cell{turns * 20, -10}
		world := func(c Cell) Cell { return Cell{c.X + at.X, c.Z + at.Z} }
		if err := w.Instantiate(m, tc.name, at, turns); err != nil {
			t.Fatal(err)
		}
		want := Body{Name: tc.name + "/deck", Origin: world(tc.corner), Width: tc.width, Depth: tc.depth, Height: 1, Bottom: 3}
		if got := w.Bodies()[turns]; got != want {
			t.Fatalf("turn %d: got %+v, want %+v", turns, got, want)
		}
		if ids := w.CellIDs(world(tc.snow)); len(ids) != 1 || ids[0].First != 1+6*turns || ids[0].Count != 5 {
			t.Fatalf("turn %d: particle IDs %v", turns, ids)
		}
		if dirty := w.DirtyCells(); !slices.Contains(dirty, world(tc.ice)) || !slices.Contains(dirty, want.Origin) {
			t.Fatal("missing part of model footprint", dirty)
		}
	}
	if err := w.Seal(); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Dig(Cell{1, -7}, 5, "bag"); err != nil {
		t.Fatal(err)
	}
	if got := w.Bodies(); got[0].Bottom != 0 || got[1].Bottom != 3 || w.Audit() != nil {
		t.Fatal(got)
	}
	if err := w.Instantiate(m, "E", Cell{100, 0}, 0); !errors.Is(err, ErrSealed) {
		t.Fatal("sealed world accepted an instance", err)
	}
}

func TestModelUsesExistingSupports(t *testing.T) {
	w := New()
	if err := w.Seed(Cell{2, 0}, Layer{"sand", 7}); err != nil {
		t.Fatal(err)
	}
	m := Model{Bodies: []Body{{Name: "beam", Width: 1, Depth: 3, Height: 2}, {Name: "cap", Width: 1, Depth: 1, Height: 1}}}
	if err := w.Instantiate(m, "dock", Cell{4, 0}, 1); err != nil {
		t.Fatal(err)
	}
	if got := w.Bodies(); got[0].Bottom != 7 || got[1].Bottom != 9 {
		t.Fatal(got)
	}
	if changes, err := w.Dig(Cell{2, 0}, 3, "bag"); err != nil || len(changes) != 2 || changes[1].To != 6 {
		t.Fatal(changes, err)
	}
}

func TestModelFailureIsAtomic(t *testing.T) {
	w := New()
	if err := w.Seed(Cell{7, 0}, Layer{"snow", 2}); err != nil {
		t.Fatal(err)
	}
	if err := w.Place(Body{Name: "test/used", Origin: Cell{8, 0}, Width: 1, Depth: 1, Height: 1}); err != nil {
		t.Fatal(err)
	}
	c := ModelCell{Cell{}, []Layer{{"ice", 1}}}
	b := Body{Name: "a", Width: 1, Depth: 1, Height: 1}
	good := Model{Cells: []ModelCell{c}, Bodies: []Body{b}}
	rev, dirty := w.Revision(), w.DirtyCells()
	for _, tc := range []struct {
		label  string
		model  Model
		origin Cell
		turns  int
	}{
		{"invalid turns", good, Cell{}, 4},
		{"negative turns", good, Cell{}, -1},
		{"occupied", good, Cell{7, 0}, 0},
		{"duplicate cell", Model{Cells: []ModelCell{c, c}}, Cell{}, 0},
		{"duplicate body", Model{Cells: good.Cells, Bodies: []Body{b, b}}, Cell{}, 0},
		{"name clash", Model{Cells: good.Cells, Bodies: []Body{{Name: "used", Width: 1, Depth: 1, Height: 1}}}, Cell{}, 0},
		{"bad layer", Model{Cells: []ModelCell{c, {Cell{1, 0}, []Layer{{"snow", 0}}}}}, Cell{}, 0},
		{"combined capacity", Model{Cells: good.Cells, Bodies: []Body{{Name: "b", Width: 1, Depth: 1, Height: maxUnits - 3}}}, Cell{}, 0},
		{"negation overflow", Model{Cells: []ModelCell{{Cell{0, math.MinInt}, c.Layers}}}, Cell{}, 1},
		{"bad footprint", Model{Bodies: []Body{{Name: "b", Width: math.MaxInt, Depth: 2, Height: 1}}}, Cell{}, 3},
		{"rotated edge", Model{Cells: good.Cells, Bodies: []Body{{Name: "b", Width: 1, Depth: 2, Height: 1}}}, Cell{-boundary, 0}, 1},
	} {
		t.Run(tc.label, func(t *testing.T) {
			if err := w.Instantiate(tc.model, "test", tc.origin, tc.turns); err == nil {
				t.Fatal("accepted invalid instance")
			}
			if w.Revision() != rev || !slices.Equal(w.DirtyCells(), dirty) || len(w.cols) != 2 || len(w.names) != 1 || w.issued != 2 || w.capacityUsed != 3 || w.Audit() != nil {
				t.Fatal("failed placement changed the world")
			}
		})
	}
	if err := w.Instantiate(good, "test", Cell{}, 0); err != nil {
		t.Fatal(err)
	}
	if err := w.Instantiate(Model{Cells: good.Cells}, "test", Cell{10, 0}, 0); err == nil {
		t.Fatal("accepted a duplicate instance name")
	}
}
