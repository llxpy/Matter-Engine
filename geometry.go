package matter

import "math"

// Vec3 uses world coordinates [X, Y, Z], with Y up. Cell (X,Z) spans
// [X,X+1] by [Z,Z+1] horizontally, even for negative coordinates.
type Vec3 [3]float64

// Mesh is a snapshot. Rectangle i owns vertices 4*i..4*i+3 and six indices
// starting at 6*i. Both triangles wind counterclockwise from outside.
type Mesh struct {
	Vertices []Vec3
	Indices  []int
	Faces    []Face
}

// Mesh visits requested cells in first-occurrence order. Surface accounts for
// neighboring occluders even when those cells are outside the requested set.
func (w *World) Mesh(cells []Cell) Mesh {
	var m Mesh
	seen := make(map[Cell]bool)
	for _, c := range cells {
		if seen[c] {
			continue
		}
		seen[c] = true
		for _, f := range w.Surface(c) {
			v := corners(f)
			i := len(m.Vertices)
			m.Vertices = append(m.Vertices, v[:]...)
			m.Indices = append(m.Indices, i, i+1, i+2, i, i+2, i+3)
			m.Faces = append(m.Faces, f)
		}
	}
	return m
}

func corners(f Face) [4]Vec3 {
	x, z := float64(f.Cell.X), float64(f.Cell.Z)
	l, h := float64(f.Low), float64(f.High)
	switch f.Side {
	case "top":
		return [4]Vec3{{x, h, z}, {x, h, z + 1}, {x + 1, h, z + 1}, {x + 1, h, z}}
	case "bottom":
		return [4]Vec3{{x, l, z}, {x + 1, l, z}, {x + 1, l, z + 1}, {x, l, z + 1}}
	case "+x":
		return [4]Vec3{{x + 1, l, z}, {x + 1, h, z}, {x + 1, h, z + 1}, {x + 1, l, z + 1}}
	case "-x":
		return [4]Vec3{{x, l, z}, {x, l, z + 1}, {x, h, z + 1}, {x, h, z}}
	case "+z":
		return [4]Vec3{{x, l, z + 1}, {x + 1, l, z + 1}, {x + 1, h, z + 1}, {x, h, z + 1}}
	case "-z":
		return [4]Vec3{{x, l, z}, {x, h, z}, {x + 1, h, z}, {x + 1, l, z}}
	}
	panic("matter: unrecognized surface side")
}

type Hit struct {
	Face     Face
	Point    Vec3
	Distance float64
}

// Raycast returns the nearest nonnegative hit and its Euclidean distance.
// A ray coplanar with a rectangle skips it. Shared-edge ties prefer the first
// face in the snapshot. The returned Face retains its owner and revision.
func (m Mesh) Raycast(origin, direction Vec3) (Hit, bool) {
	var best Hit
	var scale float64
	for i, d := range direction {
		if math.IsNaN(d) || math.IsInf(d, 0) || math.IsNaN(origin[i]) || math.IsInf(origin[i], 0) {
			return Hit{}, false
		}
		scale = max(scale, math.Abs(d))
	}
	if scale == 0 || len(m.Vertices)/4 < len(m.Faces) {
		return Hit{}, false
	}
	// Rescale before measuring the direction to handle very small/large rays.
	for i := range direction {
		direction[i] /= scale
	}
	length := math.Hypot(math.Hypot(direction[0], direction[1]), direction[2])
	nearest := math.Inf(1)
	for i, f := range m.Faces {
		// Each pair of triangles fills an axis-aligned rectangle. Its first
		// and third vertices bound the two tangents and share the plane axis.
		a, b := m.Vertices[4*i], m.Vertices[4*i+2]
		axis := 0
		if a[0] != b[0] {
			axis = 1
			if a[1] != b[1] {
				axis = 2
			}
		}
		if direction[axis] == 0 {
			continue
		}
		t := (a[axis] - origin[axis]) / direction[axis]
		if !(t >= 0 && t < nearest) {
			continue
		}
		u, v := (axis+1)%3, (axis+2)%3
		var p Vec3
		p[axis] = a[axis]
		p[u] = origin[u] + t*direction[u]
		p[v] = origin[v] + t*direction[v]
		if p[u] < a[u] || p[u] > b[u] || p[v] < a[v] || p[v] > b[v] {
			continue
		}
		nearest = t
		best = Hit{Face: f, Point: p, Distance: t * length}
	}
	return best, !math.IsInf(nearest, 1)
}
