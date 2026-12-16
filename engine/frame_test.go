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
