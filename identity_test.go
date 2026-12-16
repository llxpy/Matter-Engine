package matter

import (
	"slices"
	"testing"
)

func TestLocateAcrossStoresAndReversedRanges(t *testing.T) {
	w := New()
	c, source := Cell{-3, 1}, Cell{2, 2}
	if w.Define("snow", 2) != nil || w.Seed(c, Layer{"ice", 3}, Layer{"snow", 2}) != nil ||
		w.Seed(source, Layer{"snow", 6}) != nil || w.Stock("A", "sand", 1) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	check := func(want Location) {
		t.Helper()
		if got, ok := w.Locate(want.ID); !ok || got != want {
			t.Fatalf("got %+v, want %+v", got, want)
		}
	}
	// IDs 11..6 enter A in descending order. The transfer moves 9..6 to B.
	for range 6 {
		if _, err := w.Dig(source, 1, "A"); err != nil {
			t.Fatal(err)
		}
	}
	rev := w.Revision()
	if err := w.Transfer("A", "B", "snow", 4); err != nil {
		t.Fatal(err)
	}
	if w.Revision() != rev+1 || len(w.DirtyCells()) != 0 {
		t.Fatal("inventory transfer should advance revision without dirtying terrain")
	}
	check(Location{ID: 10, Material: "snow", Store: "A"})
	check(Location{ID: 6, Material: "snow", Store: "B"})
	if _, err := w.Drop("B", "snow", 4, c); err != nil {
		t.Fatal(err)
	}
	// Snow now contains two ranges, [4,5] and [9,8,7,6], above three ice levels.
	check(Location{ID: 9, Material: "snow", Cell: c, Band: 1, Level: 4})
	check(Location{ID: 6, Material: "snow", Cell: c, Band: 1, Level: 5, Slot: 1})
	if _, err := w.SetDensity(c, 3); err != nil {
		t.Fatal(err)
	}
	check(Location{ID: 6, Material: "snow", Cell: c, Band: 1, Level: 4, Slot: 2})
	if err := w.Transfer("A", "B", "snow", 2); err != nil {
		t.Fatal(err)
	}
	check(Location{ID: 12, Material: "sand", Store: "A"})
	if w.stores["A"]["snow"] != nil || w.Stats().Stores != 2 {
		t.Fatal("only the depleted material should be removed")
	}
	if err := w.Transfer("A", "B", "sand", 1); err != nil {
		t.Fatal(err)
	}
	if got := w.Stats(); got != (Stats{Particles: 12, Columns: 1, Layers: 2, Stores: 1, Ranges: 5}) {
		t.Fatal(got)
	}
	if err := w.Audit(); err != nil {
		t.Fatal(err)
	}
}

func TestInvalidTransferPreservesState(t *testing.T) {
	w := New()
	if w.Stock("A", "snow", 3) != nil || w.Seed(Cell{}, Layer{"ice", 1}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	rev, dirty, stats, ids := w.Revision(), w.DirtyCells(), w.Stats(), w.StoreIDs("A", "snow")
	for _, tc := range []struct {
		from, to, material string
		qty                int
	}{
		{"A", "A", "snow", 1}, {"A", " ", "snow", 1}, {"missing", "B", "snow", 1},
		{"A", "B", "ice", 1}, {"A", "B", "snow", 0}, {"A", "B", "snow", -1}, {"A", "B", "snow", 4},
	} {
		if err := w.Transfer(tc.from, tc.to, tc.material, tc.qty); err == nil {
			t.Fatal("accepted", tc)
		}
		if w.Revision() != rev || !slices.Equal(w.DirtyCells(), dirty) || w.Stats() != stats || !slices.Equal(ids, w.StoreIDs("A", "snow")) {
			t.Fatal("failed transfer mutated state", tc)
		}
	}
}

func TestLocateLargeRunAndStats(t *testing.T) {
	w := New()
	const count = 100_000_000
	if w.Define("snow", 100_000) != nil || w.Seed(Cell{}, Layer{"snow", count}) != nil ||
		w.Place(Body{Name: "deck", Width: 2, Depth: 1, Height: 1}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	rev := w.Revision()
	if got, ok := w.Locate(count); !ok || got.Level != 999 || got.Slot != 99_999 {
		t.Fatal(got, ok)
	}
	for _, id := range []int{-1, 0, count + 1} {
		if _, ok := w.Locate(id); ok {
			t.Fatal("found nonexistent particle", id)
		}
	}
	if got := w.Stats(); got != (Stats{Particles: count, Columns: 2, Layers: 1, Ranges: 1, Bodies: 1}) || w.Revision() != rev {
		t.Fatal(got)
	}
}
