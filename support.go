package matter

import (
	"container/heap"
	"errors"
)

type foot struct {
	at    Cell
	below int // -1 means the terrain column, otherwise a body index
}
type node struct {
	body  Body
	feet  []foot
	above []int // all potential dependents, including those above a gap
}

func (w *World) restingHeight(n *node) int {
	y := 0
	for _, f := range n.feet {
		if f.below < 0 {
			y = max(y, w.cols[f.at].height)
		} else {
			b := w.bodies[f.below].body
			y = max(y, b.Bottom+b.Height)
		}
	}
	return y
}

// Place puts a body on top of every existing stack its footprint intersects.
// One point of contact suffices in this vertical-only constraint model.
func (w *World) Place(b Body) error {
	if w.sealed {
		return ErrSealed
	}
	if !named(b.Name) || w.names[b.Name] || b.Width <= 0 || b.Depth <= 0 || b.Width > maxFootprint/b.Depth ||
		b.Height <= 0 || b.Height > maxUnits-w.capacityUsed || !valid(b.Origin) ||
		!valid(Cell{b.Origin.X + b.Width - 1, b.Origin.Z + b.Depth - 1}) {
		return errors.New("invalid or duplicate body")
	}
	id := len(w.bodies)
	n := node{body: b, feet: make([]foot, 0, b.Width*b.Depth)}
	seen := map[int]bool{}
	w.dirty = nil
	for z := 0; z < b.Depth; z++ {
		for x := 0; x < b.Width; x++ {
			c := Cell{b.Origin.X + x, b.Origin.Z + z}
			col := w.columnAt(c)
			below := -1
			if size := len(col.stack); size > 0 {
				below = col.stack[size-1]
				if !seen[below] {
					p := &w.bodies[below]
					p.above = append(p.above, id)
					seen[below] = true
				}
			}
			n.feet = append(n.feet, foot{c, below})
			col.stack = append(col.stack, id)
			w.dirty = append(w.dirty, c)
		}
	}
	n.body.Bottom = w.restingHeight(&n)
	w.bodies = append(w.bodies, n)
	w.names[b.Name] = true
	w.capacityUsed += b.Height
	w.revision++
	return nil
}

// Placement order is a topological order. A min-heap processes converging paths
// only after all lower supports have resolved, independently of map order.
type pending []int

func (p pending) Len() int           { return len(p) }
func (p pending) Less(i, j int) bool { return p[i] < p[j] }
func (p pending) Swap(i, j int)      { p[i], p[j] = p[j], p[i] }
func (p *pending) Push(x any)        { *p = append(*p, x.(int)) }
func (p *pending) Pop() any          { a := *p; x := a[len(a)-1]; *p = a[:len(a)-1]; return x }

func (w *World) settle(c Cell) []Change {
	w.revision++
 w.refreshBonds(c)
	w.dirty = []Cell{c}
	col := w.cols[c]
	if len(col.stack) == 0 {
		return nil
	}
	q := pending{col.stack[0]}
	seen := map[int]bool{col.stack[0]: true}
	var changes []Change
	for len(q) > 0 {
		id := heap.Pop(&q).(int)
		n := &w.bodies[id]
		y := w.restingHeight(n)
		if y == n.body.Bottom {
			continue
		}
		changes = append(changes, Change{n.body.Name, n.body.Bottom, y})
		n.body.Bottom = y
		for _, f := range n.feet {
			w.dirty = append(w.dirty, f.at)
		}
		for _, child := range n.above {
			if !seen[child] {
				heap.Push(&q, child)
				seen[child] = true
			}
		}
	}
	return changes
}

// DirtyCells returns the last successful edit's footprint and the neighboring
// cells whose side exposure may have changed. Consume after each edit, or union
// the results before rendering a batch. It does not build any surfaces.
func (w *World) DirtyCells() []Cell {
	out := make([]Cell, 0, len(w.dirty))
	seen := map[Cell]bool{}
	add := func(c Cell) {
		if !seen[c] && valid(c) {
			out = append(out, c)
			seen[c] = true
		}
	}
	for _, c := range w.dirty {
		add(c)
		for _, d := range directions {
			add(Cell{c.X + d.dx, c.Z + d.dz})
		}
	}
	return out
}
