package engine

import (
	"fmt"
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

// MaxObservers bounds retained camera state per session, including slot zero.
const MaxObservers = 8

// ObserverID identifies one camera cache in a session. Its zero value is the
// default camera used by Session.Frame.
type ObserverID int

type visibleSet map[matter.Cell]visibility

type observers struct {
	tracked uint64
	views   map[ObserverID]visibleSet
}

// A legacy caller may still write through World. Detect that even when a
// regular session edit or physics step follows before the next frame.
func (s *Session) checkObservers() {
	o := &s.observers
	if o.tracked == s.world.Revision() {
		return
	}
	for _, visible := range o.views {
		for c := range visible {
			visible[c] = stale
		}
	}
	o.tracked = s.world.Revision()
}

func (o *observers) invalidate(c matter.Cell) {
	for _, visible := range o.views {
		if _, ok := visible[c]; ok {
			visible[c] = stale
		}
	}
}

func (o *observers) edit(revision uint64, dirty []matter.Cell) {
	o.tracked = revision
	if len(o.views) == 0 {
		return
	}
	for _, c := range dirty {
		o.invalidate(c)
	}
}

func (o *observers) motion(w *matter.World) {
	o.tracked = w.Revision()
	// Rigid transforms leave neighboring local faces unchanged.
	if len(o.views) > 0 {
		w.VisitMotionCells(o.invalidate)
	}
}

// Frame is the original single-camera API. It shares slot zero with the
// default JSON request and WorldView.Frame(0, cells).
func (s *Session) Frame(cells []matter.Cell) FrameDelta {
	return s.frame(0, cells)
}

// Frame replaces one observer's complete visible set. Identifiers are local
// to this session. An empty set releases the slot; reuse starts with a full
// frame. Neither geometry nor a per-tick backlog is kept for slow readers.
func (v WorldView) Frame(observer ObserverID, cells []matter.Cell) (FrameDelta, error) {
	if observer < 0 || observer >= MaxObservers {
		return FrameDelta{}, fmt.Errorf("观察者编号须在 0 至 %d 之间", MaxObservers-1)
	}
	return v.session.frame(observer, cells), nil
}

func (s *Session) frame(observer ObserverID, cells []matter.Cell) FrameDelta {
	s.checkObservers()
	o := &s.observers
	visible := o.views[observer]
	var diff FrameDelta
	// Reuse the membership map on stationary frames. Keep no map at all
	// when the observer withdraws, even after a very large field of view.
	if visible == nil && len(cells) > 0 {
		visible = make(visibleSet, len(cells))
	}
	previous := len(visible)
	for _, c := range cells {
		state, exists := visible[c]
		if state == visited || !matter.ValidCell(c) {
			continue
		}
		if !exists || state == stale {
			diff.Update = append(diff.Update, c)
		}
		visible[c] = visited
	}
	for c, state := range visible {
		if state != visited {
			diff.Remove = append(diff.Remove, c)
			delete(visible, c)
		} else {
			visible[c] = clean
		}
	}
	slices.SortFunc(diff.Remove, func(a, b matter.Cell) int {
		if a.Z != b.Z {
			return a.Z - b.Z
		}
		return a.X - b.X
	})
	if len(visible) == 0 {
		delete(o.views, observer)
		if len(o.views) == 0 {
			o.views = nil
		}
		return diff
	}
	if previous > 1024 && len(visible) < previous/4 {
		compact := make(visibleSet, len(visible))
		for c := range visible {
			compact[c] = clean
		}
		visible = compact
	}
	if o.views == nil {
		o.views = make(map[ObserverID]visibleSet)
	}
	o.views[observer] = visible
	if len(diff.Update) > 0 {
		diff.Mesh = s.View().Mesh(diff.Update)
	}
	return diff
}
