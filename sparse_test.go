package matter

import (
	"strconv"
	"testing"
)

func TestSparseTransfersReleaseEmptyEntries(t *testing.T) {
	w := New()
	store := "start"
	if w.Stock(store, "snow", 1) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	for i := 0; i < 100; i++ {
		c := Cell{X: i}
		if _, err := w.Drop(store, "snow", 1, c); err != nil {
			t.Fatal(err)
		}
		store = strconv.Itoa(i)
		if _, err := w.Dig(c, 1, store); err != nil {
			t.Fatal(err)
		}
	}
	if len(w.cols) != 0 || len(w.stores) != 1 || w.Stored(store, "snow") != 1 || w.Audit() != nil {
		t.Fatalf("one particle left %d columns and %d stores", len(w.cols), len(w.stores))
	}
}

func TestEmptyCellKeepsReservationAndSupport(t *testing.T) {
	w := New()
	c := Cell{}
	if err := w.Seed(c, Layer{"snow", 1}); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Dig(c, 1, "bag"); err != nil || w.Seed(c, Layer{"ice", 1}) == nil {
		t.Fatal("emptied cell became available for reseeding")
	}
	if w.Place(Body{Name: "box", Origin: c, Width: 1, Depth: 1, Height: 1}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	for i := 0; i < 2; i++ {
		if _, err := w.Drop("bag", "snow", 1, c); err != nil || w.Bodies()[0].Bottom != 1 {
			t.Fatal("refill lost support")
		}
		if _, err := w.Dig(c, 1, "bag"); err != nil || w.Bodies()[0].Bottom != 0 {
			t.Fatal("emptying column did not lower box")
		}
	}
}

func TestDigMiddleMergesRoundedHeights(t *testing.T) {
	w := New()
	c := Cell{}
	if w.Define("snow", 2) != nil || w.Seed(c, Layer{"snow", 1}, Layer{"ice", 1}, Layer{"snow", 1}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	for _, f := range w.Surface(c) {
		if f.Material == "ice" {
			if _, err := w.DigFace(f, 1, "bag"); err != nil {
				t.Fatal(err)
			}
			break
		}
	}
	if got := w.Profile(c); len(got) != 1 || got[0].High != 1 || w.Audit() != nil {
		t.Fatal("two half-filled layers must compact to one height step", got)
	}
}
