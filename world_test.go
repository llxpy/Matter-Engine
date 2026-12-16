package matter_test

import (
	"errors"
	"maps"
	"slices"
	"testing"

	"matter"
)

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func TestSupportPropagationAndSleep(t *testing.T) {
	w := matter.New()
	left, right, far := matter.Cell{X: -9, Z: 11}, matter.Cell{X: -7, Z: 11}, matter.Cell{X: 900}
	for _, c := range []matter.Cell{left, right, far} {
		must(t, w.Seed(c, matter.Layer{Material: "软木", Qty: 3}))
	}
	for _, b := range []matter.Body{
		{Name: "底板", Origin: left, Width: 3, Height: 1, Depth: 1},
		{Name: "甲", Origin: left, Width: 1, Depth: 1, Height: 1},
		{Name: "乙", Origin: right, Width: 1, Depth: 1, Height: 1},
		{Name: "盖板", Origin: left, Width: 3, Depth: 1, Height: 1},
		{Name: "远处物体", Origin: far, Width: 1, Depth: 1, Height: 1},
	} {
		must(t, w.Place(b))
	}
	before := w.Totals()
	moves, err := w.Dig(left, 2, "仓")
	must(t, err)
	if len(moves) != 0 {
		t.Fatalf("other support still stands: %v", moves)
	}
	moves, err = w.Dig(right, 2, "仓")
	must(t, err)
	want := []matter.Change{{Name: "底板", From: 3, To: 1}, {Name: "甲", From: 4, To: 2}, {Name: "乙", From: 4, To: 2}, {Name: "盖板", From: 5, To: 3}}
	if !slices.Equal(moves, want) {
		t.Fatalf("support cascade: %v", moves)
	}
	if slices.Contains(w.DirtyCells(), far) || w.Bodies()[4].Bottom != 3 {
		t.Fatal("unrelated object disturbed")
	}
	moves, err = w.Drop("仓", "软木", 2, left)
	must(t, err)
	if len(moves) != 4 || moves[3].To != 5 || !maps.Equal(w.Totals(), before) {
		t.Fatal("refill did not lift the stack or conserve material")
	}
}

func TestBuriedLayerSideHitAndStaleFace(t *testing.T) {
	w := matter.New()
	left, right := matter.Cell{}, matter.Cell{X: 1}
	for _, c := range []matter.Cell{left, right} {
		must(t, w.Seed(c, matter.Layer{Material: "冰", Qty: 3}, matter.Layer{Material: "雪", Qty: 2}))
	}
	for _, f := range w.Surface(right) {
		if f.Side == "-x" || f.Side == "top" && f.Material != "雪" {
			t.Fatalf("internal face: %v", f)
		}
	}
	_, err := w.Dig(left, 2, "箱")
	must(t, err)
	_, err = w.Dig(left, 2, "箱")
	must(t, err)
	var ice matter.Face
	var snow bool
	for _, f := range w.Surface(right) {
		if f.Side != "-x" {
			continue
		}
		if f.Material == "冰" && f.Low == 1 && f.High == 3 {
			ice = f
		}
		if f.Material == "雪" && f.Low == 3 && f.High == 5 {
			snow = true
		}
	}
	if !snow || ice.Material != "冰" {
		t.Fatal("missing layer or wrong exposed interval")
	}
	_, err = w.DigFace(ice, 2, "箱")
	must(t, err)
	if !slices.Equal(w.Layers(right), []matter.Layer{{Material: "冰", Qty: 1}, {Material: "雪", Qty: 2}}) {
		t.Fatal("side hit damaged covering")
	}
	rev := w.Revision()
	if _, err = w.DigFace(ice, 1, "箱"); !errors.Is(err, matter.ErrInvalidFace) || w.Revision() != rev {
		t.Fatal("stale face changed state")
	}
}

func TestCoverRevealAtomicity(t *testing.T) {
	w := matter.New()
	c := matter.Cell{X: 1, Z: -2}
	must(t, w.Seed(c, matter.Layer{Material: "冰", Qty: 4}, matter.Layer{Material: "雪", Qty: 3}))
	must(t, w.Stock("树冠", "雪", 7))
	before := w.Totals()
	_, err := w.Drop("树冠", "雪", 2, c)
	must(t, err)
	if w.Stored("树冠", "雪") != 5 || w.Layers(c)[1].Qty != 5 {
		t.Fatal("run did not merge")
	}
	rev := w.Revision()
	layers := w.Layers(c)
	if _, err := w.Dig(c, 6, "袋"); err == nil {
		t.Fatal("overdraw accepted")
	}
	if _, err := w.Drop("树冠", "雪", 6, c); err == nil || w.Revision() != rev || !slices.Equal(w.Layers(c), layers) || !maps.Equal(w.Totals(), before) {
		t.Fatal("rejected transaction wrote state")
	}
	_, err = w.Dig(c, 5, "袋")
	must(t, err)
	var exposed matter.Face
	for _, f := range w.Surface(c) {
		if f.Side == "top" {
			exposed = f
		}
	}
	if exposed.Material != "冰" || exposed.High != 4 {
		t.Fatal("ice not exposed")
	}
	_, err = w.DigFace(exposed, 1, "袋")
	must(t, err)
	if !maps.Equal(before, w.Totals()) || w.Stored("袋", "冰") != 1 {
		t.Fatal("lost material")
	}
}

func TestObservationIsOptional(t *testing.T) {
	replay := func(observe bool) ([]matter.Body, []matter.Change, []string) {
		w := matter.New()
		c := matter.Cell{}
		must(t, w.Seed(c, matter.Layer{Material: "沙", Qty: 6}))
		must(t, w.Place(matter.Body{Name: "箱", Origin: c, Width: 2, Depth: 1, Height: 1}))
		var events []matter.Change
		for i := 0; i < 4; i++ {
			if observe {
				_ = w.Surface(c)
				_ = w.Surface(matter.Cell{X: 1})
			}
			e, err := w.Dig(c, 1, "斗")
			must(t, err)
			events = append(events, e...)
		}
		rev := w.Revision()
		gap := matter.Cell{X: 1}
		faces := w.Surface(gap)
		var sides []string
		for _, f := range faces {
			sides = append(sides, f.Side)
		}
		if !slices.Contains(sides, "bottom") || !slices.Equal(faces, w.Surface(gap)) || w.Revision() != rev {
			t.Fatal("invalid overhang or side effects")
		}
		return w.Bodies(), events, sides
	}
	a, b, c := replay(false)
	x, y, z := replay(true)
	if !slices.Equal(a, x) || !slices.Equal(b, y) || !slices.Equal(c, z) {
		t.Fatal("observation changed outcome")
	}
}
