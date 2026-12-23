package engine_test

import (
	"bytes"
	"encoding/json"
	"matter"
	"matter/engine"
	"testing"
)

func TestModelBindingSurvivesDetachmentAndCheckpoint(t *testing.T) {
	scene, err := engine.Parse([]byte(`{"名称":"测试","材料":[{"名称":"缝","粒子密度":2,"物理":{"单粒质量":2,"断裂阈值":3,"回弹千分比":75}}],"模型":[{"名称":"板","物理":{"单粒质量":7,"断裂阈值":20,"回弹千分比":125},"地格":[{"位置":[-1,0],"各层":[{"材料":"木","数量":2}]},{"位置":[0,0],"各层":[{"材料":"缝","数量":2}]},{"位置":[1,0],"各层":[{"材料":"木","数量":2}]}]}],"实例":[{"名称":"甲","模型":"板","起点":[0,0]},{"名称":"乙","模型":"板","起点":[2,0],"旋转":1}]}`))
	if err != nil {
		t.Fatal(err)
	}
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	w := s.World()
	a, ok := w.Locate(1)
	if !ok || !a.Attached || a.Template != "板" || a.Instance != "甲" || a.Physics.Mass != 7 || a.Physics.Rebound != 125 {
		t.Fatal(a)
	}
	if got := w.Structures(); len(got) != 2 || len(got[0].Parts) != 1 || got[0].Parts[0].Mass != 32 || len(got[1].Parts) != 1 {
		t.Fatal(got)
	}
	before, _ := s.Save()
	for _, cmd := range []string{`{"动作":"撕裂","位置":[0,0],"载荷":5,"数量":2,"容器":"碎片"}`, `{"动作":"撕裂","位置":[-1,0],"载荷":6,"数量":2,"容器":"碎片"}`, `{"动作":"撕裂","位置":[0,0],"载荷":6,"数量":2,"容器":"碎片","版本":0}`} {
		if s.Request([]byte(cmd)).Error == "" {
			t.Fatal("invalid edit accepted", cmd)
		}
		after, _ := s.Save()
		if !bytes.Equal(before, after) {
			t.Fatal("failed tear mutated world")
		}
	}
	if r := s.Request([]byte(`{"动作":"撕裂","位置":[0,0],"载荷":6,"数量":2,"容器":"碎片"}`)); r.Error != "" {
		t.Fatal(r.Error)
	}
	got := w.Structures()
	if len(got[0].Parts) != 2 || got[0].Parts[1].First != 5 || got[0].Parts[0].Mass != 14 || got[0].Attached != 4 || len(got[1].Parts) != 1 {
		t.Fatal(got)
	}
	if err := w.Transfer("碎片", "回收", "缝", 1); err != nil {
		t.Fatal(err)
	}
	if _, err = w.Drop("回收", "缝", 1, matter.Cell{}); err != nil {
		t.Fatal(err)
	}
	saved, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	restored, err := engine.Load(saved)
	if err != nil {
		t.Fatal(err)
	}
	if again, _ := restored.Save(); !bytes.Equal(saved, again) {
		t.Fatal("checkpoint not canonical")
	}
	for _, id := range []int{3, 4} {
		l, ok := restored.World().Locate(id)
		if !ok || l.Attached || l.Instance != "甲" || l.Physics.Strength != 3 || l.Physics.Mass != 2 || l.Physics.Rebound != 75 || (l.Store == "碎片") != (id == 3) {
			t.Fatal(l)
		}
	}
	if len(restored.World().Structures()[0].Parts) != 2 || restored.World().Stats().Particles != 12 || restored.World().Audit() != nil {
		t.Fatal("bad identity or automatic welding")
	}
	if r := restored.Request([]byte(`{"动作":"结构"}`)); r.Error != "" {
		t.Fatal(r.Error)
	}
	var corrupt map[string]any
	json.Unmarshal(saved, &corrupt)
	raw := corrupt["World"].(map[string]any)
	raw["Bindings"].([]any)[1].(map[string]any)["First"] = 1
	bad, _ := json.Marshal(corrupt)
	if _, err := engine.Load(bad); err == nil {
		t.Fatal("overlapping binding")
	}
}

func TestMixedModelParticlesAndCompressedPhysics(t *testing.T) {
	w := matter.New()
	const count = 100_000_000
	for i, name := range []string{"A", "B"} {
		p := matter.Physics{Mass: i + 1, Strength: 10 + i}
		m := matter.Model{Template: "wall", Physics: p, Cells: []matter.ModelCell{{Layers: []matter.Layer{{Material: "ice", Qty: count}}}}}
		if err := w.Instantiate(m, name, matter.Cell{X: i}, 0); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Seal(); err != nil {
		t.Fatal(err)
	}
	for i := range 2 {
		if _, err := w.Tear(matter.Cell{X: i}, count, "bag", int64(count)*11); err != nil {
			t.Fatal(err)
		}
	}
	if len(w.StoreIDs("bag", "ice")) != 1 {
		t.Fatal("merge lost compression")
	}
	raw, err := w.Save()
	if err != nil || len(raw) > 2048 {
		t.Fatal(len(raw), err)
	}
	w, err = matter.Load(raw)
	if err != nil {
		t.Fatal(err)
	}
	a, _ := w.Locate(count)
	b, _ := w.Locate(count + 1)
	if a.Instance != "A" || b.Instance != "B" || a.Physics.Mass != 1 || b.Physics.Mass != 2 || a.Attached || b.Attached {
		t.Fatal(a, b)
	}
}
