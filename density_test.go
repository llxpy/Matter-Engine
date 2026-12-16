package matter_test

import (
	"errors"
	"maps"
	"slices"
	"testing"

	"matter"
)

func TestParticleRangesSurvivePartialTransfers(t *testing.T) {
	w := matter.New()
	a, b := matter.Cell{}, matter.Cell{X: 1}
	must(t, w.Seed(a, matter.Layer{Material: "沙", Qty: 100_000_000}))
	must(t, w.Seal())
	check := func(got []matter.IDRange, first, count int) {
		t.Helper()
		if len(got) != 1 || got[0].First != first || got[0].Count != count {
			t.Fatalf("want one range starting at %d with %d IDs; got %d ranges", first, count, len(got))
		}
	}
	check(w.CellIDs(a), 1, 100_000_000)
	_, err := w.Dig(a, 10, "袋")
	must(t, err)
	check(w.CellIDs(a), 1, 99_999_990)
	check(w.StoreIDs("袋", "沙"), 99_999_991, 10)
	must(t, w.Audit())
	_, err = w.Drop("袋", "沙", 4, b)
	must(t, err)
	check(w.StoreIDs("袋", "沙"), 99_999_991, 6)
	check(w.CellIDs(b), 99_999_997, 4)
	if w.Stored("袋", "沙") != 6 || w.Totals()["沙"] != 100_000_000 {
		t.Fatal("transfer changed the particle count")
	}
	must(t, w.Audit())
}

func TestDensityMovesSupportWithoutReplacingMatter(t *testing.T) {
	w, c := matter.New(), matter.Cell{}
	must(t, w.Define("冰", 2))
	must(t, w.Define("雪", 1))
	must(t, w.Seed(c, matter.Layer{Material: "冰", Qty: 3}, matter.Layer{Material: "雪", Qty: 7}))
	must(t, w.Place(matter.Body{Name: "箱", Origin: c, Width: 1, Depth: 1, Height: 1}))
	must(t, w.Seal())
	var side matter.Face
	for _, f := range w.Surface(c) {
		if f.Material == "雪" && f.Side == "+x" {
			side = f
		}
	}
	if side.Low != 2 || side.High != 9 {
		t.Fatalf("unexpected original snow face: %+v", side)
	}
	moves, err := w.SetDensity(c, 3)
	must(t, err)
	want := []matter.Band{
		{Material: "冰", Qty: 3, Density: 2, Low: 0, High: 2},
		{Material: "雪", Qty: 7, Density: 3, Low: 2, High: 5},
	}
	if !slices.Equal(w.Profile(c), want) || !slices.Equal(moves, []matter.Change{{Name: "箱", From: 9, To: 5}}) {
		t.Fatalf("bad compaction: %v, %v", w.Profile(c), moves)
	}
	rev := w.Revision()
	if _, err = w.DigFace(side, 1, "袋"); !errors.Is(err, matter.ErrInvalidFace) || w.Revision() != rev {
		t.Fatal("obsolete face remained usable after compaction")
	}
	moves, err = w.SetDensity(c, 1)
	must(t, err)
	if !slices.Equal(moves, []matter.Change{{Name: "箱", From: 5, To: 9}}) || w.Bodies()[0].Bottom != 9 {
		t.Fatalf("expansion failed to lift the box: %v", moves)
	}
	if !maps.Equal(w.Totals(), map[string]int{"冰": 3, "雪": 7}) {
		t.Fatal("density change created or consumed matter")
	}
	must(t, w.Audit())
}

func TestSealedWorldRejectsInjectionAndInvalidEditsAtomically(t *testing.T) {
	w, c, empty := matter.New(), matter.Cell{}, matter.Cell{Z: 1}
	for _, d := range []int{-1, 0, 1<<29 + 1} {
		if w.Define("雪", d) == nil {
			t.Fatalf("accepted invalid default density %d", d)
		}
	}
	must(t, w.Define("雪", 1<<29))
	must(t, w.Seed(c, matter.Layer{Material: "雪", Qty: 5}))
	must(t, w.Stock("袋", "雪", 2))
	must(t, w.Seal())
	rev, profile := w.Revision(), w.Profile(c)
	ids, bag := w.CellIDs(c), w.StoreIDs("袋", "雪")
	reject := func(err error) {
		t.Helper()
		if err == nil || w.Revision() != rev || !slices.Equal(w.Profile(c), profile) ||
			!slices.Equal(w.CellIDs(c), ids) || !slices.Equal(w.StoreIDs("袋", "雪"), bag) ||
			len(w.Profile(empty)) != 0 || len(w.Bodies()) != 0 || w.Stored("袋", "雪") != 2 {
			t.Fatal("invalid operation accepted or world changed after rejection")
		}
		must(t, w.Audit())
	}
	reject(w.Define("土", 2))
	reject(w.Seed(empty, matter.Layer{Material: "雪", Qty: 1}))
	reject(w.Stock("袋", "雪", 1))
	reject(w.Place(matter.Body{Name: "箱", Origin: c, Width: 1, Depth: 1, Height: 1}))
	for _, d := range []int{-1, 0, 1<<29 + 1} {
		_, err := w.SetDensity(c, d)
		reject(err)
	}
	_, err := w.SetDensity(empty, 1)
	reject(err)
	_, err = w.Drop("袋", "雪", 3, c)
	reject(err)
}
