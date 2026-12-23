package engine_test

import (
	"bytes"
	"reflect"
	"slices"
	"testing"

	"matter"
	"matter/engine"
)

func TestFrameFollowsVisibleChangesAndIsDisposable(t *testing.T) {
	scene := factoryScene(t)
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	a, b, c := matter.Cell{}, matter.Cell{X: 4}, matter.Cell{X: 8}
	before, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	if f := s.Frame([]matter.Cell{a, b, a}); len(f.Update) != 2 || len(f.Mesh.Faces) == 0 {
		t.Fatal(f)
	}
	if f := s.Frame([]matter.Cell{b, a}); len(f.Update)+len(f.Remove)+len(f.Mesh.Faces) != 0 {
		t.Fatal("rebuilt idle frame")
	}
	now, err := s.Save()
	if err != nil || !bytes.Equal(now, before) {
		t.Fatal("observer leaked into snapshot", err)
	}
	if _, err := s.Apply(scene.Steps[1]); err != nil {
		t.Fatal(err)
	}
	if f := s.Frame([]matter.Cell{a, b}); !slices.Equal(f.Update, []matter.Cell{a}) || !reflect.DeepEqual(f.Mesh, s.World().Mesh([]matter.Cell{a})) {
		t.Fatal("did not isolate local edit", f)
	}
	r := s.Request([]byte(`{"动作":"视野","范围":[]}`))
	if r.Error != "" || len(r.Result.(engine.FrameDelta).Remove) != 2 {
		t.Fatal(r)
	}
	if _, err := s.Advance(5); err != nil {
		t.Fatal(err)
	}
	if f := s.Frame(nil); len(f.Update)+len(f.Mesh.Faces) != 0 {
		t.Fatal("created hidden meshes")
	}
	if f := s.Frame([]matter.Cell{c, b}); len(f.Update) != 2 || !reflect.DeepEqual(f.Mesh, s.World().Mesh([]matter.Cell{c, b})) {
		t.Fatal("observer missed a hidden edit", f)
	}
	if _, err := s.World().Dig(c, 1, "箱"); err != nil {
		t.Fatal(err)
	}
	if f := s.Frame([]matter.Cell{c}); !slices.Equal(f.Remove, []matter.Cell{b}) || len(f.Update) != 1 {
		t.Fatal("external edit not noticed", f)
	}
}

func TestFrameUncoversNeighborWhenCellEmpties(t *testing.T) {
	w := matter.New()
	a, b := matter.Cell{}, matter.Cell{X: 1}
	for _, cell := range []matter.Cell{a, b} {
		if err := w.Seed(cell, matter.Layer{Material: "土", Qty: 1}); err != nil {
			t.Fatal(err)
		}
	}
	s, err := engine.NewSession("切面", w, nil)
	if err != nil {
		t.Fatal(err)
	}
	s.Frame([]matter.Cell{a, b})
	if _, err := s.Apply(engine.Command{Action: "挖掘", At: engine.Coordinates{0, 0}, Store: "箱", Qty: 1}); err != nil {
		t.Fatal(err)
	}
	f := s.Frame([]matter.Cell{a, b})
	if len(f.Update) != 2 || len(f.Mesh.Faces) != 5 {
		t.Fatal("neighbor side failed to refresh", f)
	}
	for _, face := range f.Mesh.Faces {
		if face.Cell != b {
			t.Fatal("empty cell retained geometry")
		}
	}
}

// Emulate a renderer that keeps the most recent rectangles for each cell.
// Unchanged faces retain their original pick revision, so compare geometry
// without treating that historical authorization as a new hit.
type visibleQuad struct {
	face     matter.Face
	vertices [4]matter.Vec3
}
type cameraCache map[matter.Cell][]visibleQuad

func (cache cameraCache) add(m matter.Mesh) {
	for i, f := range m.Faces {
		f.Revision = 0
		cache[f.Cell] = append(cache[f.Cell], visibleQuad{f, [4]matter.Vec3(m.Vertices[i*4 : i*4+4])})
	}
}
func (cache cameraCache) verify(t *testing.T, v engine.WorldView, id int, cells []matter.Cell) engine.FrameDelta {
	t.Helper()
	d, err := v.Frame(engine.ObserverID(id), cells)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range d.Remove {
		delete(cache, c)
	}
	for _, c := range d.Update {
		delete(cache, c)
	}
	cache.add(d.Mesh)
	full := cameraCache{}
	full.add(v.Mesh(cells))
	if !reflect.DeepEqual(cache, full) {
		t.Fatalf("observer %d differs from complete mesh at revision %d, updated %v, removed %v", id, v.Revision(), d.Update, d.Remove)
	}
	return d
}

func TestKernelObserversMergeAcrossFractureAndSleep(t *testing.T) {
	s := motionLab(t)
	v := s.View()
	before := checkpointBytes(t, s)
	a, b := cameraCache{}, cameraCache{}
	left, seam, right, far := matter.Cell{X: -5, Z: -2}, matter.Cell{}, matter.Cell{X: 1}, matter.Cell{X: 6, Z: 3}
	front := []matter.Cell{left, seam, right}
	side := []matter.Cell{right, seam, far}
	a.verify(t, v, 0, front)
	b.verify(t, v, 1, side)
	if d := s.Frame(front); len(d.Update) != 0 {
		t.Fatal("default frame did not use slot zero")
	}
	if !bytes.Equal(before, checkpointBytes(t, s)) {
		t.Fatal("view creation changed checkpoint")
	}
	if _, err := s.Apply(force(0, 0, 240)); err != nil {
		t.Fatal(err)
	}
	if d := a.verify(t, v, 0, front); !slices.Equal(d.Update, front[1:]) {
		t.Fatal("non-local update", d.Update)
	}
	for i := 0; i < 16; i++ {
		if _, err := s.Advance(1); err != nil {
			t.Fatal(err)
		}
		a.verify(t, v, 0, front)
		if i == 8 {
			b.verify(t, v, 1, side)
		}
	}
	if len(v.Motion().Parts) != 2 || !v.Awake() {
		t.Fatal("expected moving fragments")
	}
	b.verify(t, v, 1, []matter.Cell{far, right, left})
	if d := a.verify(t, v, 0, nil); len(d.Remove) != 3 {
		t.Fatal("withdrawing a camera missed cells")
	}
	if _, err := s.Advance(400); err != nil || v.Awake() {
		t.Fatal("expected sleep", err)
	}
	side = []matter.Cell{right, far}
	b.verify(t, v, 1, side)
	before = checkpointBytes(t, s)
	if d := a.verify(t, v, 0, front); len(d.Update) != 3 {
		t.Fatal("reopened camera missed surfaces")
	}
	if d := b.verify(t, v, 1, side); len(d.Update)+len(d.Remove) != 0 {
		t.Fatal("camera reset leaked to peer")
	}
	b.verify(t, v, 1, nil)
	a.verify(t, v, 0, nil)
	if !bytes.Equal(before, checkpointBytes(t, s)) {
		t.Fatal("view disposal changed checkpoint")
	}
}

func TestKernelLegacyEditInvalidatesEveryCamera(t *testing.T) {
	scene := factoryScene(t)
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	v := s.View()
	cells := []matter.Cell{{}, {X: 4}, {X: 8}}
	caches := []cameraCache{{}, {}}
	for i, cache := range caches {
		cache.verify(t, v, i, cells)
	}
	if _, err := s.World().Dig(cells[2], 1, "箱"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(scene.Steps[1]); err != nil {
		t.Fatal(err)
	}
	for i, cache := range caches {
		if d := cache.verify(t, v, i, cells); len(d.Update) != len(cells) {
			t.Fatal("missed external edit", i, d.Update)
		}
	}
}
