package engine_test

import (
	"bytes"
	"encoding/json"
	"math"
	"matter"
	"matter/engine"
	"os"
	"reflect"
	"testing"
)

func motionLab(t *testing.T) *engine.Session {
	t.Helper()
	data, err := os.ReadFile("../motion.json")
	if err != nil {
		t.Fatal(err)
	}
	sc, err := engine.Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	s, err := sc.Build()
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func TestMotionFracturePickingAndResume(t *testing.T) {
	s := motionLab(t)
	w := s.World()
	before := w.Totals()
	initial := w.Motion().Parts[0]
	if initial.Mass != 700 || !initial.Sleeping {
		t.Fatal(initial)
	}
	cells := []matter.Cell{{X: 6, Z: 3}, {X: 1, Z: -3}}
	s.Frame(cells)
	if _, err := s.Apply(force(0, 0, 240)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Advance(3); err != nil {
		t.Fatal(err)
	}
	parts := w.Motion().Parts
	if len(parts) != 2 || parts[0].Mass != 364 || parts[1].Mass != 336 || parts[1].ID != 29 || parts[1].Sleeping || parts[0].Sleeping {
		t.Fatal(parts)
	}
	if d := s.Frame(cells); len(d.Update) != 2 || d.Mesh.Faces[0].Part != 29 {
		t.Fatal(d)
	}
	for _, k := range []int{0, 2} {
		weighted := func(x, y float64) float64 { return (x*364 + y*336) / 700 }
		if math.Abs(weighted(parts[0].Center[k], parts[1].Center[k])-initial.Center[k]) > 1e-9 || math.Abs(weighted(parts[0].Velocity[k], parts[1].Velocity[k])) > 1e-9 {
			t.Fatal(parts)
		}
	}
	if _, err := s.Advance(10); err != nil {
		t.Fatal(err)
	}
	p := w.Motion().Parts[1]
	if p.Angle == 0 || p.Center[1] <= .5 || p.Center[0] <= p.Pivot[0] {
		t.Fatal(p)
	}
	loc, ok := w.Locate(29)
	if !ok || loc.Position == nil || loc.Part != 29 || loc.Cell != cells[1] || !loc.Attached {
		t.Fatal(loc)
	}
	x := *loc.Position
	x[1] += 4
	hit, ok := w.Mesh(cells).Raycast(x, matter.Vec3{0, -1, 0})
	if !ok || hit.Face.Part != loc.Part || hit.Face.Cell != loc.Cell || hit.Face.Side != "top" {
		t.Fatal(hit, loc)
	}
	if _, err := w.Repair(matter.Cell{}, matter.Cell{X: 1}); err == nil {
		t.Fatal("welded separate fragments")
	}
	data, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	other, err := engine.Load(data)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range []*engine.Session{s, other} {
		if _, err := r.Advance(400); err != nil {
			t.Fatal(err)
		}
	}
	a, _ := s.Save()
	b, _ := other.Save()
	if !bytes.Equal(a, b) || w.Awake() || w.Motion().Landings < 2 || !reflect.DeepEqual(before, w.Totals()) || w.Audit() != nil {
		t.Fatal(w.Motion())
	}
	version := w.Revision()
	if ev, err := s.Advance(1000000); err != nil || len(ev) != 0 || w.Revision() != version {
		t.Fatal(ev, err)
	}
	var ck map[string]any
	if err := json.Unmarshal(data, &ck); err != nil {
		t.Fatal(err)
	}
	ck["World"].(map[string]any)["Motion"].(map[string]any)["分块"].([]any)[0].(map[string]any)["质量"] = 42
	bad, _ := json.Marshal(ck)
	if _, err := engine.Load(bad); err == nil {
		t.Fatal("accepted forged mass")
	}
}
func TestMotionWakeAndImpulse(t *testing.T) {
	w := matter.New()
	if err := w.Define("a", 1); err != nil {
		t.Fatal(err)
	}
	m := matter.Model{Template: "pair", Physics: matter.Physics{Mass: 1, Strength: 4, Rebound: 400}}
	for _, x := range []int{0, 2} {
		m.Cells = append(m.Cells, matter.ModelCell{Cell: matter.Cell{X: x}, Layers: []matter.Layer{{Material: "a", Qty: 1}}})
	}
	if err := w.Instantiate(m, "p", matter.Cell{}, 0); err != nil {
		t.Fatal(err)
	}
	s, err := engine.NewSession("pair", w, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err = w.EnableMotion(); err != nil {
		t.Fatal(err)
	}
	if _, err = w.Dig(matter.Cell{}, 1, "bag"); err == nil {
		t.Fatal("removed rigid material")
	}
	if r := s.Request([]byte(`{"动作":"推动","位置":[0,0],"冲量":[6,0,0]}`)); r.Error != "" {
		t.Fatal(r)
	}
	if !w.Motion().Parts[1].Sleeping {
		t.Fatal("unrelated plate woke")
	}
	if _, err = s.Advance(24); err != nil {
		t.Fatal(err)
	}
	st := w.Motion()
	if st.Hits != 1 || st.Parts[1].Sleeping || st.Parts[1].Center[0] <= 2.5 || st.Parts[1].Spin != 0 || st.Parts[1].Center[0]-st.Parts[0].Center[0] < 1 {
		t.Fatal(st)
	}
	if err := bondPlate(t).World().EnableMotion(); err == nil {
		t.Fatal("multiple instances accepted")
	}
	lab := motionLab(t)
	if err := lab.World().Push(matter.Cell{X: 3, Z: -2}, matter.Vec3{700, 0, 0}); err != nil {
		t.Fatal(err)
	}
	p := lab.World().Motion().Parts[0]
	if p.Velocity[0] != 1 || p.Spin <= 0 || math.Abs(p.Inertia*p.Spin-1400) > 1e-7 {
		t.Fatal(p)
	}
}

// Repeated vertical pushes used to lift one plate entirely above the planar
// collision layer, making even the engine's own checkpoints unrecoverable.
func TestMotionRepeatedLaunchAndSplitInFlight(t *testing.T) {
	s := motionLab(t)
	w := s.World()
	for i := 0; i < 36; i++ {
		if err := w.Push(matter.Cell{X: 4, Z: 2}, matter.Vec3{15, 8000, 10}); err != nil {
			t.Fatal(err)
		}
		if _, err := s.Advance(1); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.Apply(force(0, 0, 240)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Advance(3); err != nil {
		t.Fatal(err)
	}
	a := w.Motion().Parts
	if len(a) != 2 || a[0].Angle == 0 || a[0].Angle != a[1].Angle || a[0].Center[1] <= .5 || a[0].Center[1] >= 1.5 {
		t.Fatal(a)
	}
	for _, steps := range []uint64{1, 10, 60, 300} {
		data, err := s.Save()
		if err != nil {
			t.Fatal(err)
		}
		other, err := engine.Load(data)
		if err != nil {
			t.Fatal(w.Motion(), err)
		}
		for _, r := range []*engine.Session{s, other} {
			if _, err = r.Advance(steps); err != nil {
				t.Fatal(err)
			}
		}
		if !reflect.DeepEqual(w.Motion(), other.World().Motion()) {
			t.Fatal("divergence after launch")
		}
	}
	if w.Awake() {
		t.Fatal(w.Motion())
	}
}

// A row of far-away and sleeping fragments must not hide a real contact
// later along the sweep axis. Saving between impacts preserves ordering.
func TestMotionSparseContactChain(t *testing.T) {
	w := matter.New()
	if err := w.Define("clay", 1); err != nil {
		t.Fatal(err)
	}
	m := matter.Model{Template: "tiles", Physics: matter.Physics{Mass: 1, Strength: 1, Rebound: 1000}}
	for i := range 32 {
		z := 0
		if i%2 != 0 {
			z = 20
		}
		m.Cells = append(m.Cells, matter.ModelCell{Cell: matter.Cell{X: i / 2, Z: z}, Layers: []matter.Layer{{Material: "clay", Qty: 1}}})
	}
	if err := w.Instantiate(m, "row", matter.Cell{}, 0); err != nil {
		t.Fatal(err)
	}
	s, err := engine.NewSession("row", w, nil)
	if err != nil {
		t.Fatal(err)
	}
	// Sever the neighbors while the material is still in static mode.
	for x := range 15 {
		for _, z := range []int{0, 20} {
			if _, _, err := w.Stress(matter.Cell{X: x, Z: z}, matter.Cell{X: x + 1, Z: z}, 1); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := w.EnableMotion(); err != nil {
		t.Fatal(err)
	}
	if err := w.Push(matter.Cell{X: 15}, matter.Vec3{-5, 0, 0}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Advance(1); err != nil {
		t.Fatal(err)
	}
	raw, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	other, err := engine.Load(raw)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range []*engine.Session{s, other} {
		if _, err := r.Advance(12); err != nil {
			t.Fatal(err)
		}
	}
	if !reflect.DeepEqual(w.Motion(), other.World().Motion()) {
		t.Fatal("contact order changed on load")
	}
	state := w.Motion()
	if state.Hits < 15 || state.Parts[0].Center[0] >= .5 {
		t.Fatal(state.Hits, state.Parts[0])
	}
	for i, p := range state.Parts {
		if i%2 == 1 && (!p.Sleeping || p.Center != p.Pivot) {
			t.Fatal("woke distant tile", p)
		}
	}
}

// The mesh observer and any number of pose readers can advance independently.
func TestMotionReadersSkipSleepingCells(t *testing.T) {
	data, err := os.ReadFile("../relay.json")
	if err != nil {
		t.Fatal(err)
	}
	scene, err := engine.Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	w := s.World()
	var slow, fast matter.MotionCursor
	var poses matter.MotionState
	cells := []matter.Cell{{X: -16, Z: -16}, {X: -14, Z: -16}, {X: 14, Z: 14}, {X: 0, Z: 0}}
	s.Frame(cells)
	for _, r := range []*matter.MotionCursor{&slow, &fast} {
		if total, full := r.Read(w, &poses); !full || total != 241 || len(poses.Parts) != 241 {
			t.Fatal("missing initial poses")
		}
	}
	for _, c := range scene.Steps {
		if _, err := s.Apply(c); err != nil {
			t.Fatal(err)
		}
	}
	if f := s.Frame(cells); len(f.Update) != 0 {
		t.Fatal("velocity-only edit replaced surfaces", f.Update)
	}
	fast.Read(w, &poses)
	if len(poses.Parts) != 2 {
		t.Fatal("push", len(poses.Parts))
	}
	if _, err := s.Advance(1); err != nil {
		t.Fatal(err)
	}
	f := s.Frame(cells)
	if !reflect.DeepEqual(f.Update, []matter.Cell{cells[0], cells[2]}) || !reflect.DeepEqual(f.Mesh, w.Mesh(f.Update)) {
		t.Fatal("non-local motion update", f.Update)
	}
	fast.Read(w, &poses)
	if len(poses.Parts) != 2 {
		t.Fatal("unexpected motion batch", poses)
	}
	if _, err := s.Advance(250); err != nil {
		t.Fatal(err)
	}
	if w.Awake() || w.Motion().Hits < 2 {
		t.Fatal("chain did not settle")
	}
	if f = s.Frame(cells); !reflect.DeepEqual(f.Update, cells[:3]) {
		t.Fatal("missed a collision or rebuilt an idle plate", f.Update)
	}
	slow.Read(w, &poses)
	if len(poses.Parts) <= 2 || len(poses.Parts) >= 241 {
		t.Fatal("missing accumulated collision updates", len(poses.Parts))
	}
	for _, p := range poses.Parts {
		if !p.Sleeping {
			t.Fatal("lost last update", p)
		}
	}
	fast.Read(w, &poses)
	fast.Read(w, &poses)
	if len(poses.Parts) != 0 {
		t.Fatal("repeated unchanged data")
	}
	// A mutation outside Session must still invalidate observer state before a tick.
	if err = w.Push(cells[0], matter.Vec3{0, 3, 0}); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Advance(1); err != nil {
		t.Fatal(err)
	}
	if f = s.Frame(cells); len(f.Update) != len(cells) {
		t.Fatal("missed direct edit", f.Update)
	}
}
