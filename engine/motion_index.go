package engine

import "math"

// MotionIndex owns one moving actor; all other colliders stay static until restart.
type MotionIndex struct {
	world   *ObjectScene
	cells   map[[3]int][]string
	large   []string
	actor   string
	Checked int
}

func NewMotionIndex(s *ObjectScene) *MotionIndex { return &MotionIndex{world: s} }
func visit(n ObjectNode, axis int, end float64, f func([3]int)) bool {
	var lo, hi [3]int
	count := 1
	for i, x := range n.XYZ {
		y := x
		if i == axis {
			y = end
		}
		r := n.Scale * n.Half[i]
		lo[i] = int(math.Floor((math.Min(x, y) - r) / 4))
		hi[i] = int(math.Floor((math.Max(x, y) + r) / 4))
		count *= hi[i] - lo[i] + 1
		if count > 512 {
			return false
		}
	}
	for x := lo[0]; x <= hi[0]; x++ {
		for y := lo[1]; y <= hi[1]; y++ {
			for z := lo[2]; z <= hi[2]; z++ {
				f([3]int{x, y, z})
			}
		}
	}
	return true
}
func (m *MotionIndex) Move(id string, d [3]float64) (RayVector, bool) {
	m.Checked = 0
	if m.cells == nil || m.actor != id {
		m.cells = map[[3]int][]string{}
		m.actor = id
		m.large = nil
		for key, n := range m.world.Nodes {
			if key == id || !*n.Solid {
				continue
			}
			if !visit(n, -1, 0, func(c [3]int) { m.cells[c] = append(m.cells[c], key) }) {
				m.large = append(m.large, key)
			}
		}
	}
	return m.world.sweep(id, d, m)
}
func (m *MotionIndex) query(a ObjectNode, i int, end float64) map[string]ObjectNode {
	out := map[string]ObjectNode{}
	if !visit(a, i, end, func(c [3]int) {
		for _, id := range m.cells[c] {
			out[id] = m.world.Nodes[id]
		}
	}) {
		return m.world.Nodes
	}
	for _, id := range m.large {
		out[id] = m.world.Nodes[id]
	}
	return out
}
