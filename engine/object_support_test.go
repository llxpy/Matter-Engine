package engine

import "testing"

func TestDropObjects(t *testing.T) {
	solid := true
	s := ObjectScene{Nodes: map[string]ObjectNode{}}
	add := func(id string, x, y, width float64) {
		s.Nodes[id] = ObjectNode{ID: id, XYZ: RayVector{x, y, 0}, Half: RayVector{width, .5, .5}, Scale: 1, Solid: &solid}
	}
	add("left", -.5, -.5, .5)
	add("right", .5, -.5, .5)
	add("bridge", 0, .5, 1)
	add("top", 0, 1.5, .5)
	add("remote", 10, 5, .5)
	if d := s.DropObjects("left", -1); len(d) != 0 {
		t.Fatal(d)
	}
	delete(s.Nodes, "right")
	d := s.DropObjects("left", -1)
	if len(d) != 2 || d["bridge"] != -.5 || d["top"] != .5 || s.Nodes["top"].XYZ[1] != 1.5 {
		t.Fatal(d)
	}
}
