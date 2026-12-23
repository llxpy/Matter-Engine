package engine_test

import (
	"bytes"
	"encoding/json"
	"matter"
	"matter/engine"
	"reflect"
	"testing"
)

func bondPlate(t *testing.T) *engine.Session {
	t.Helper()
	w := matter.New()
	if err := w.Define("clay", 4); err != nil {
		t.Fatal(err)
	}
	m := matter.Model{Template: "plate", Physics: matter.Physics{Strength: 5, Mass: 2}}
	for z := -2; z <= 2; z++ {
		for x := 0; x < 3; x++ {
			m.Cells = append(m.Cells, matter.ModelCell{Cell: matter.Cell{X: x, Z: z}, Layers: []matter.Layer{{Material: "clay", Qty: 4}}})
		}
	}
	for i, name := range []string{"one", "two"} {
		if err := w.Instantiate(m, name, matter.Cell{X: 3 * i}, 0); err != nil {
			t.Fatal(err)
		}
	}
	s, err := engine.NewSession("plate", w, nil)
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func force(x, z int, load int64) engine.Command {
	return engine.Command{Action: "施力", At: engine.Coordinates{x, z}, Neighbor: engine.Coordinates{x + 1, z}, Load: load}
}
func TestWaveResumesAndOnlyCutsConnectedSeam(t *testing.T) {
	for x := 0; x < 2; x++ {
		s := bondPlate(t)
		w := s.World()
		before := w.Totals()
		cells := []matter.Cell{{X: x}, {X: x + 1}, {X: 4}}
		s.Frame(cells)
		e, err := s.Apply(force(x, 0, 11))
		if err != nil || e.Bond.Broken || e.Bond.Damage != 11 || s.Pending() != 0 {
			t.Fatal(e, err)
		}
		if d := s.Frame(cells); len(d.Update) != 2 || d.Mesh.Faces[0].Stress != 55 {
			t.Fatal(d)
		}
		reverse := force(x, 0, 170)
		reverse.At, reverse.Neighbor = reverse.Neighbor, reverse.At
		e, err = s.Apply(reverse)
		if err != nil || !e.Bond.Broken || e.Scheduled != 2 || w.Structures()[0].Broken != 1 {
			t.Fatal(e, err)
		}
		if _, ok := w.Mesh(cells).Raycast(matter.Vec3{float64(x + 1), 3, .5}, matter.Vec3{0, -1, 0}); ok {
			t.Fatal("ray hit a sealed surface inside crack")
		}
		if ev, err := s.Advance(1); err != nil || len(ev) != 2 || s.Pending() != 2 || w.Structures()[0].Broken != 3 {
			t.Fatal(ev, err)
		}
		snap, err := s.Save()
		if err != nil {
			t.Fatal(err)
		}
		other, err := engine.Load(snap)
		if err != nil {
			t.Fatal(err)
		}
		a, err := s.Advance(9)
		if err != nil {
			t.Fatal(err)
		}
		b, err := other.Advance(9)
		if err != nil || !reflect.DeepEqual(a, b) || len(a) != 2 {
			t.Fatal(a, b, err)
		}
		left, _ := s.Save()
		right, _ := other.Save()
		if !bytes.Equal(left, right) {
			t.Fatal("resume diverged")
		}
		v := w.Structures()
		if v[0].Broken != 5 || len(v[0].Parts) != 2 || v[0].Parts[0].Mass != 40*int64(x+1) || v[1].Broken != 0 || len(v[1].Parts) != 1 || !reflect.DeepEqual(before, w.Totals()) || s.Pending() != 0 || w.Audit() != nil {
			t.Fatal(v)
		}
		version := w.Revision()
		if ev, err := s.Advance(10000000); err != nil || len(ev) != 0 || version != w.Revision() {
			t.Fatal(ev, err)
		}
	}
}
func TestRepairInvalidatesOldWaveAndChecksEdits(t *testing.T) {
	s := bondPlate(t)
	start, _ := s.Save()
	for _, q := range []string{`{"动作":"施力","位置":[2,0],"邻格":[3,0],"载荷":222}`, `{"动作":"施力","位置":[0,0],"邻格":[1,1],"载荷":100}`, `{"动作":"施力","位置":[0,0],"邻格":[1,0],"载荷":100,"版本":0}`, `{"动作":"修复","位置":[0,0],"邻格":[1,0]}`} {
		if s.Request([]byte(q)).Error == "" {
			t.Fatal(q)
		}
		data, _ := s.Save()
		if !bytes.Equal(data, start) {
			t.Fatal("rejection mutated world")
		}
	}
	if _, err := s.Apply(force(1, 0, 200)); err != nil {
		t.Fatal(err)
	}
	repair := force(1, 0, 0)
	repair.Action = "修复"
	if _, err := s.Apply(repair); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(force(1, 0, 20)); err != nil {
		t.Fatal(err)
	}
	raw, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	restored, err := engine.Load(raw)
	if err != nil {
		t.Fatal(err)
	}
	if ev, err := restored.Advance(3); err != nil || len(ev) != 2 || ev[0].Bond != nil || restored.World().Structures()[0].Broken != 1 {
		t.Fatal(ev, err)
	}
	for _, field := range []string{"Damage", "Sign"} {
		var ck map[string]any
		json.Unmarshal(raw, &ck)
		if field == "Damage" {
			ck["World"].(map[string]any)["Scars"].([]any)[0].(map[string]any)[field] = 0
		} else {
			ck["Queue"].([]any)[0].(map[string]any)["Wave"].(map[string]any)[field] = 0
		}
		bad, _ := json.Marshal(ck)
		if _, err := engine.Load(bad); err == nil {
			t.Fatal("accepted", field)
		}
	}
}
func TestBondMaterialRemovalAndNoWelding(t *testing.T) {
	s := bondPlate(t)
	w := s.World()
	a, b := matter.Cell{}, matter.Cell{X: 1}
	if _, err := s.Apply(force(0, 0, 16)); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Dig(a, 1, "bag"); err != nil {
		t.Fatal(err)
	}
	if v, ok := w.Bond(a, b); !ok || !v.Broken || v.Capacity != 15 {
		t.Fatal(v)
	}
	if _, err := w.Drop("bag", "clay", 1, a); err != nil {
		t.Fatal(err)
	}
	if v, ok := w.Bond(a, b); !ok || !v.Broken || v.Capacity != 15 {
		t.Fatal(v)
	}
	if _, err := w.Dig(a, 4, "bag"); err != nil {
		t.Fatal(err)
	}
	if _, ok := w.Bond(a, b); ok || w.Audit() != nil {
		t.Fatal("stale bond after removal")
	}
}
