package engine

import (
	"math/rand"
	"slices"
	"strconv"
	"testing"
	"time"
)

func TestMotionIndex(t *testing.T) {
	build := func() *ObjectScene {
		s := &ObjectScene{Nodes: map[string]ObjectNode{}}
		solid := true
		for i := 0; i < 10000; i++ {
			id := strconv.Itoa(i)
			s.Nodes[id] = ObjectNode{ID: id, XYZ: RayVector{float64(i%100) * 3, 0, float64(i/100) * 3}, Half: RayVector{.5, .5, .5}, Scale: 1, Solid: &solid}
		}
		return s
	}
	ref, s := build(), build()
	idx := NewMotionIndex(s)
	id := "5050"
	step := [3]float64{4, 0, 0}
	idx.Move(id, [3]float64{})
	start := time.Now()
	_, hit := idx.Move(id, step)
	elapsed := time.Since(start)
	if !hit || idx.Checked > 20 {
		t.Fatal(hit, idx.Checked)
	}
	t.Log("neighbors", idx.Checked, "vs", len(ref.Nodes), "warm move", elapsed)
	ref.Move(id, step)
	rng := rand.New(rand.NewSource(42))
	for i := 0; i < 100; i++ {
		if i == 50 {
			id = "5051"
		}
		d := [3]float64{rng.NormFloat64() * 8, rng.NormFloat64(), rng.NormFloat64() * 8}
		if i == 99 {
			d[0] = -9999
		}
		a, x := idx.Move(id, d)
		b, y := ref.Move(id, d)
		if !slices.Equal(a, b) || x != y {
			t.Fatal(i, a, b, x, y)
		}
	}
}
