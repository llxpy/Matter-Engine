package matter

import (
	"math/rand"
	"slices"
	"testing"
)

func TestReversedIntervalsAndSampling(t *testing.T) {
	w, c := New(), Cell{}
	if w.Seed(c, Layer{"沙", 1024}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	for i := 0; i < 1024; i++ {
		if _, err := w.Dig(c, 1, "箱"); err != nil {
			t.Fatal(err)
		}
	}
	r := w.StoreIDs("箱", "沙")
	if len(r) != 1 || !r[0].Reverse || r[0].Count != 1024 {
		t.Fatal("repeated digs fragmented the store", len(r))
	}
	if _, err := w.Drop("箱", "沙", 12, c); err != nil {
		t.Fatal(err)
	}
	s := w.Samples(c, 4, 12)
	if len(s) != 3 || s[0].ID != 9 || s[0].Level != 3 || s[1].ID != 5 || s[2].ID != 1 {
		t.Fatal(s)
	}
	if err := w.Audit(); err != nil {
		t.Fatal(err)
	}
}

// Compare arbitrarily fragmented transfers with two simple stacks of explicit IDs.
func TestRangeTransfersMatchParticleStack(t *testing.T) {
	w, c := New(), Cell{}
	if w.Seed(c, Layer{"沙", 80}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	cell := make([]int, 80)
	for i := range cell {
		cell[i] = i + 1
	}
	var bag []int
	rng := rand.New(rand.NewSource(17))
	for i := 0; i < 1500; i++ {
		if len(bag) == 0 || len(cell) > 0 && rng.Intn(2) == 1 {
			n := 1 + rng.Intn(len(cell))
			k := len(cell) - n
			if _, err := w.Dig(c, n, "箱"); err != nil {
				t.Fatal(err)
			}
			bag = append(bag, cell[k:]...)
			cell = cell[:k]
		} else {
			n := 1 + rng.Intn(len(bag))
			k := len(bag) - n
			if _, err := w.Drop("箱", "沙", n, c); err != nil {
				t.Fatal(err)
			}
			cell = append(cell, bag[k:]...)
			bag = bag[:k]
		}
		if err := w.Audit(); err != nil {
			t.Fatal(i, err)
		}
		stride := 1 + rng.Intn(9)
		s := w.Samples(c, stride, 80)
		for j, id := range cell {
			if (id-1)%stride == 0 {
				if len(s) == 0 || s[0].ID != id || s[0].Level != j {
					t.Fatalf("step %d: ID order diverged at %d", i, j)
				}
				s = s[1:]
			}
		}
		if len(s) != 0 {
			t.Fatal("extraneous IDs")
		}
	}
}

func TestAuditCatchesSameCountWrongIDs(t *testing.T) {
	w := New()
	a, b := Cell{}, Cell{X: 1}
	if w.Seed(a, Layer{"雪", 4}) != nil || w.Seed(b, Layer{"冰", 4}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	first, second := &w.cols[a].layers[0].ids[0], &w.cols[b].layers[0].ids[0]
	*first, *second = *second, *first
	if w.Audit() == nil {
		t.Fatal("swapped materials passed identity audit")
	}
	*first = *second
	if w.Audit() == nil {
		t.Fatal("duplicates passed identity audit")
	}
}

func TestSamplingNeverChangesTheWorld(t *testing.T) {
	w := New()
	c := Cell{}
	if w.Define("霜", 4) != nil || w.Seed(c, Layer{"霜", 13}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	rev := w.Revision()
	before := w.CellIDs(c)
	if got := w.Samples(c, 4, 4); len(got) != 4 || got[3].ID != 13 || got[3].Level != 3 {
		t.Fatal(got)
	}
	if len(w.Samples(c, 1, 7)) != 7 || len(w.Samples(c, 1, 13)) != 13 || len(w.Samples(c, 0, 10)) != 0 {
		t.Fatal("sampling budget ignored")
	}
	if !slices.Equal(before, w.CellIDs(c)) || rev != w.Revision() {
		t.Fatal("observer modified simulation")
	}
	if _, err := w.SetDensity(c, 8); err != nil {
		t.Fatal(err)
	}
	if got := w.Samples(c, 4, 4); got[3].ID != 13 || got[3].Level != 1 || got[3].Slot != 4 {
		t.Fatal(got)
	}
}

func TestCompactionAndSplitAfterRefill(t *testing.T) {
	w := New()
	c := Cell{X: -1}
	if w.Define("沙", 3) != nil || w.Seed(c, Layer{"沙", 13}) != nil || w.Stock("仓", "沙", 5) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	if _, err := w.SetDensity(c, 6); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Drop("仓", "沙", 5, c); err != nil {
		t.Fatal(err)
	}
	if len(w.Profile(c)) != 2 {
		t.Fatal("loose material was silently compressed")
	}
	if _, err := w.SetDensity(c, 6); err != nil {
		t.Fatal(err)
	}
	if got := w.Profile(c); len(got) != 1 || got[0].High != 3 || got[0].Qty != 18 {
		t.Fatal(got)
	}
	if _, err := w.Dig(c, 16, "仓"); err != nil {
		t.Fatal(err)
	}
	if w.Profile(c)[0].High != 1 || w.Stored("仓", "沙") != 16 || w.Audit() != nil {
		t.Fatal("remainder lost")
	}
}
