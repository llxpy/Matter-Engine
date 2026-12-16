package engine

import (
	"slices"

	"matter"
)

// FrameDelta holds replacement geometry only. Discard cached meshes for every
// Remove and Update cell before installing Mesh; an emptied cell has no faces.
// Rendering metadata is disposable, never serialized into the simulation.
type FrameDelta struct {
	Remove []matter.Cell `json:"移出"`
	Update []matter.Cell `json:"重建"`
	Mesh   matter.Mesh   `json:"网格"`
}

type visibility uint8

const (
	clean visibility = iota
	stale
	visited
)

// Direct low-level world edits can bypass session notifications. Rebuild the
// current view conservatively on the next request in that case.
func (s *Session) checkObserver() {
	if s.tracked == s.world.Revision() {
		return
	}
	for c := range s.visible {
		s.visible[c] = stale
	}
	s.tracked = s.world.Revision()
}

// Frame follows a single observer. The host chooses potentially visible cells.
// A second independent viewer can use World.Mesh directly. No triangles are
// retained here; a repeated request for a stationary scene emits no geometry.
func (s *Session) Frame(cells []matter.Cell) FrameDelta {
	s.checkObserver()
	var diff FrameDelta
	// Reuse the membership map on stationary frames. Keep no map at all
	// when the observer withdraws, even after a very large field of view.
	if s.visible == nil && len(cells) > 0 {
		s.visible = make(map[matter.Cell]visibility, len(cells))
	}
	previous := len(s.visible)
	for _, c := range cells {
		state, exists := s.visible[c]
		if state == visited || !matter.ValidCell(c) {
			continue
		}
		if !exists || state == stale {
			diff.Update = append(diff.Update, c)
		}
		s.visible[c] = visited
	}
	for c, state := range s.visible {
		if state != visited {
			diff.Remove = append(diff.Remove, c)
			delete(s.visible, c)
		} else {
			s.visible[c] = clean
		}
	}
	slices.SortFunc(diff.Remove, func(a, b matter.Cell) int {
		if a.Z != b.Z {
			return a.Z - b.Z
		}
		return a.X - b.X
	})
	if len(s.visible) == 0 {
		s.visible = nil
	} else if previous > 1024 && len(s.visible) < previous/4 {
		compact := make(map[matter.Cell]visibility, len(s.visible))
		for c := range s.visible {
			compact[c] = clean
		}
		s.visible = compact
	}
	if len(diff.Update) > 0 {
		diff.Mesh = s.world.Mesh(diff.Update)
	}
	return diff
}
