package engine

import "matter"

// WorldView is a live read capability, not a copy of the world. Hand this to
// renderers instead of a Session. Calls must be serialized with simulation.
// Returned data belongs to the caller; face handles still expire on edits.
type WorldView struct{ session *Session }

func (s *Session) View() WorldView { return WorldView{session: s} }

func (v WorldView) Revision() uint64                  { return v.session.world.Revision() }
func (v WorldView) Audit() error                      { return v.session.world.Audit() }
func (v WorldView) Stats() matter.Stats               { return v.session.world.Stats() }
func (v WorldView) Totals() map[string]int            { return v.session.world.Totals() }
func (v WorldView) Bodies() []matter.Body             { return v.session.world.Bodies() }
func (v WorldView) Stored(store, material string) int { return v.session.world.Stored(store, material) }
func (v WorldView) Stock(store, material string) StockView {
	return StockView{Qty: v.Stored(store, material), IDs: v.session.world.StoreIDs(store, material)}
}
func (v WorldView) Locate(id int) (matter.Location, bool) { return v.session.world.Locate(id) }
func (v WorldView) Top(c matter.Cell) (matter.Band, bool) { return v.session.world.Top(c) }
func (v WorldView) Inspect(c matter.Cell) Inspection {
	w := v.session.world
	return Inspection{Profile: w.Profile(c), IDs: w.CellIDs(c), Faces: w.Surface(c)}
}
func (v WorldView) Samples(c matter.Cell, stride, limit int) []matter.Sample {
	return v.session.world.Samples(c, stride, limit)
}
func (v WorldView) Structures() []matter.Structure       { return v.session.world.Structures() }
func (v WorldView) Bonds(c matter.Cell) []matter.Bond    { return v.session.world.Bonds(c) }
func (v WorldView) Mesh(cells []matter.Cell) matter.Mesh { return v.session.world.Mesh(cells) }
func (v WorldView) LocalMesh(cells []matter.Cell) matter.Mesh {
	return v.session.world.LocalMesh(cells)
}
func (v WorldView) MotionEnabled() bool         { return v.session.world.MotionEnabled() }
func (v WorldView) Awake() bool                 { return v.session.world.Awake() }
func (v WorldView) Motion() *matter.MotionState { return v.session.world.Motion() }

// ReadMotion advances only the supplied reader. Reuse dst across frames.
func (v WorldView) ReadMotion(cursor *matter.MotionCursor, dst *matter.MotionState) (total int, full bool) {
	return cursor.Read(v.session.world, dst)
}
