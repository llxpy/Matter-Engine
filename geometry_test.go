package matter

import (
	"errors"
	"math"
	"slices"
	"testing"
)

func TestMeshLocalVisibility(t *testing.T) {
	w := New()
	a, b := Cell{-3, 5}, Cell{-2, 5}
	for _, c := range []Cell{a, b, {47, 9}} {
		if err := w.Seed(c, Layer{"stone", 2}); err != nil {
			t.Fatal(err)
		}
	}
	m := w.Mesh([]Cell{b, a, b, {99, 7}})
	if len(m.Faces) != 8 || len(m.Vertices) != 32 || len(m.Indices) != 48 || !slices.Equal(m.Faces, append(w.Surface(b), w.Surface(a)...)) {
		t.Fatalf("unexpected geometry or face order: %+v", m.Faces)
	}
	for _, face := range w.Mesh([]Cell{a}).Faces {
		if face.Side == "+x" {
			t.Fatal("a neighbor outside the mesh request should still occlude the shared side")
		}
	}
	// Far cell first: stops a first-hit implementation from passing.
	hit, ok := m.Raycast(Vec3{-5, 1, 5.5}, Vec3{8, 0, 0})
	if !ok || hit.Face.Cell != a || hit.Face.Side != "-x" || hit.Point != (Vec3{-3, 1, 5.5}) || hit.Distance != 2 {
		t.Fatalf("unexpected closest hit: %+v", hit)
	}
}

func TestMeshOrientationAndOcclusion(t *testing.T) {
	w := New()
	if err := w.Seed(Cell{0, 0}, Layer{"ice", 3}); err != nil {
		t.Fatal(err)
	}
	if err := w.Place(Body{Name: "bridge", Width: 2, Depth: 1, Height: 2}); err != nil {
		t.Fatal(err)
	}
	c := Cell{1, 0}
	m := w.Mesh([]Cell{c})
	// The body continues into the left cell, hiding only the -x face here.
	if len(m.Faces) != 5 {
		t.Fatalf("expected five exposed faces, got %+v", m.Faces)
	}
	for _, tc := range []struct {
		mesh                     Mesh
		origin, direction, point Vec3
		side                     string
	}{
		{m, Vec3{1.5, 7, .5}, Vec3{0, -4, 0}, Vec3{1.5, 5, .5}, "top"},
		{m, Vec3{1.5, 1, .5}, Vec3{0, 4, 0}, Vec3{1.5, 3, .5}, "bottom"},
		{m, Vec3{4, 4, .5}, Vec3{-4, 0, 0}, Vec3{2, 4, .5}, "+x"},
		{w.Mesh([]Cell{{0, 0}}), Vec3{-2, 4, .5}, Vec3{4, 0, 0}, Vec3{0, 4, .5}, "-x"},
		{m, Vec3{1.5, 4, 3}, Vec3{0, 0, -4}, Vec3{1.5, 4, 1}, "+z"},
		{m, Vec3{1.5, 4, -2}, Vec3{0, 0, 4}, Vec3{1.5, 4, 0}, "-z"},
	} {
		h, ok := tc.mesh.Raycast(tc.origin, tc.direction)
		if !ok || h.Face.Side != tc.side || h.Face.Body != "bridge" || h.Distance != 2 || h.Point != tc.point {
			t.Fatalf("%s: wrong body hit %+v", tc.side, h)
		}
		if _, err := w.DigFace(h.Face, 1, "box"); !errors.Is(err, ErrInvalidFace) {
			t.Fatalf("dug through a rigid body: %v", err)
		}
		idx := slices.Index(tc.mesh.Faces, h.Face)
		for j := 0; j < 6; j += 3 {
			tri := tc.mesh.Indices[6*idx+j : 6*idx+j+3]
			a, b, d := tc.mesh.Vertices[tri[0]], tc.mesh.Vertices[tri[1]], tc.mesh.Vertices[tri[2]]
			for axis, v := range tc.direction {
				if v == 0 {
					continue
				}
				x, y := (axis+1)%3, (axis+2)%3
				n := (b[x]-a[x])*(d[y]-a[y]) - (b[y]-a[y])*(d[x]-a[x])
				if n*v >= 0 {
					t.Fatalf("%s: triangle %v is not outward CCW", tc.side, tri)
				}
			}
		}
	}
}

func TestRaycastTransferAndStaleHit(t *testing.T) {
	w := New()
	if err := w.Seed(Cell{}, Layer{"ice", 3}, Layer{"snow", 1}); err != nil {
		t.Fatal(err)
	}
	if err := w.Seal(); err != nil {
		t.Fatal(err)
	}
	m := w.Mesh([]Cell{{}})
	for _, d := range []Vec3{{}, {1, 0, 0}, {0, 0, 2}, {0, math.NaN(), 1}, {0, 1, math.Inf(1)}} {
		if _, ok := m.Raycast(Vec3{2, 2, .5}, d); ok {
			t.Fatalf("unexpected hit for ray %v", d)
		}
	}
	h, ok := m.Raycast(Vec3{4, 1, .5}, Vec3{-6, 2, 0})
	if !ok || h.Face.Material != "ice" || h.Point != (Vec3{1, 2, .5}) || math.Abs(h.Distance-math.Sqrt(10)) > 1e-12 {
		t.Fatalf("oblique hit: %+v", h)
	}
	if _, err := w.DigFace(h.Face, 1, "box"); err != nil || w.Stored("box", "ice") != 1 {
		t.Fatalf("material transfer: %v", err)
	}
	if _, err := w.DigFace(h.Face, 1, "box"); !errors.Is(err, ErrInvalidFace) {
		t.Fatalf("stale hit accepted: %v", err)
	}
	fresh, ok := w.Mesh([]Cell{{}}).Raycast(Vec3{.5, 10, .5}, Vec3{0, -1, 0})
	if !ok || fresh.Face.Material != "snow" || fresh.Point[1] != 3 {
		t.Fatalf("upper layer did not settle: %+v", fresh)
	}
}
