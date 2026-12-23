package engine

import (
	"math"
	"sort"
)

const supportEpsilon = 1e-5

func height(n ObjectNode) float64 { return n.Half[1] * n.Scale }
func footprint(a, b ObjectNode) bool {
	for _, i := range []int{0, 2} {
		if math.Abs(a.XYZ[i]-b.XYZ[i]) >= a.Half[i]*a.Scale+b.Half[i]*b.Scale-supportEpsilon {
			return false
		}
	}
	return true
}

// DropObjects returns only changed center heights. An empty removed ID settles the whole layout.
// Otherwise only a lost contact propagates upward, in original bottom-to-top order.
func (s *ObjectScene) DropObjects(removed string, floor float64) map[string]float64 {
	changed := map[string]float64{}
	lost := map[string]ObjectNode{}
	var order []ObjectNode
	for id, n := range s.Nodes {
		if !*n.Solid {
			continue
		}
		if id == removed {
			lost[id] = n
		} else {
			order = append(order, n)
		}
	}
	bottom := func(a ObjectNode) float64 { return a.XYZ[1] - height(a) }
	sort.Slice(order, func(i, j int) bool {
		a, b := order[i], order[j]
		if bottom(a) == bottom(b) {
			return a.ID < b.ID
		}
		return bottom(a) < bottom(b)
	})
	for i, n := range order {
		affected := removed == ""
		if !affected {
			for _, b := range lost {
				if math.Abs(bottom(n)-b.XYZ[1]-height(b)) <= supportEpsilon && footprint(n, b) {
					affected = true
					break
				}
			}
		}
		if !affected {
			continue
		}
		y := floor
		for _, b := range order[:i] {
			if footprint(n, b) {
				y = math.Max(y, b.XYZ[1]+height(b))
			}
		}
		if removed != "" && y >= bottom(n)-supportEpsilon {
			continue
		}
		if math.Abs(y-bottom(n)) <= supportEpsilon {
			continue
		}
		lost[n.ID] = n
		changed[n.ID] = y + height(n)
		order[i].XYZ = RayVector{n.XYZ[0], changed[n.ID], n.XYZ[2]}
	}
	return changed
}
