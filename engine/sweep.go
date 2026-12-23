package engine

import "math"

// Move sweeps the selected box against static neighbors, sliding along faces.
// Existing penetrations permit retreat. Axis order is deterministic.
func (s *ObjectScene) Move(id string, delta [3]float64) (RayVector, bool) {
	return s.sweep(id, delta, nil)
}
func (s *ObjectScene) sweep(id string, delta [3]float64, index *MotionIndex) (RayVector, bool) {
	a, ok := s.Nodes[id]
	if !ok {
		return nil, false
	}
	blocked := false
	for i, d := range delta {
		if d == 0 || math.IsNaN(d) || math.IsInf(d, 0) {
			continue
		}
		start := a.XYZ[i]
		end := math.Max(-10000, math.Min(10000, start+d))
		if *a.Solid {
			candidates := s.Nodes
			if index != nil {
				candidates = index.query(a, i, end)
				index.Checked += len(candidates)
			}
			for key, b := range candidates {
				if key == id || !*b.Solid {
					continue
				}
				overlap := true
				for j := 0; j < 3; j++ {
					if i != j && math.Abs(a.XYZ[j]-b.XYZ[j]) >= a.Half[j]*a.Scale+b.Half[j]*b.Scale-1e-9 {
						overlap = false
						break
					}
				}
				if !overlap {
					continue
				}
				gap := b.XYZ[i] - start
				radius := a.Half[i]*a.Scale + b.Half[i]*b.Scale
				if d > 0 && gap > 0 {
					end = math.Min(end, start+math.Max(0, gap-radius))
				}
				if d < 0 && gap < 0 {
					end = math.Max(end, start+math.Min(0, gap+radius))
				}
			}
		}
		blocked = blocked || math.Abs(end-start-d) > 1e-9
		a.XYZ[i] = end
	}
	return a.XYZ, blocked
}
