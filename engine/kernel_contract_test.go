package engine_test

import (
	"bytes"
	"encoding/json"
	"os"
	"reflect"
	"testing"

	"matter"
	"matter/engine"
)

// Observing the world must never become a causal input. Exercise the public
// session interface with a wave in flight and two moving plates at save time.
func TestKernelObservationDoesNotChangeHistory(t *testing.T) {
	data, err := os.ReadFile("../relay.json")
	if err != nil {
		t.Fatal(err)
	}
	scene, err := engine.Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	cells := []matter.Cell{{X: -16, Z: -16}, {X: -14, Z: -16}, {X: -2, Z: -1}, {X: -1, Z: -1}, {X: 14, Z: 14}}
	run := func(t *testing.T, mode string) ([]engine.Event, []byte) {
		t.Helper()
		s, err := scene.Build()
		if err != nil {
			t.Fatal(err)
		}
		var history []engine.Event
		var reader matter.MotionCursor
		var poses matter.MotionState
		observe := func() {
			switch mode {
			case "visible":
				s.Frame(cells)
				s.View().ReadMotion(&reader, &poses)
			case "away":
				if s.Tick() > 0 && s.Tick() < 120 {
					s.Frame(nil)
					return
				}
				s.Frame(cells)
				s.View().ReadMotion(&reader, &poses)
			}
		}
		advance := func(n uint64) {
			events, err := s.Advance(n)
			if err != nil {
				t.Fatal(err)
			}
			history = append(history, events...)
		}
		save := func() []byte {
			raw, err := s.Save()
			if err != nil {
				t.Fatal(err)
			}
			return raw
		}
		for _, c := range append(scene.Steps, force(-2, -1, 240)) {
			e, err := s.Apply(c)
			if err != nil {
				t.Fatal(err)
			}
			history = append(history, e)
		}
		observe()
		advance(1)
		observe()
		if s.Pending() == 0 || !s.View().Awake() {
			t.Fatal("expected simultaneous motion and pending fracture")
		}
		if mode == "restored" {
			s, err = engine.Load(save())
			if err != nil {
				t.Fatal(err)
			}
		}
		if mode == "headless" {
			advance(299)
		} else {
			for s.Tick() < 300 {
				advance(1)
				observe()
			}
		}
		if err := s.View().Audit(); err != nil {
			t.Fatal(err)
		}
		parts := s.View().Motion()
		if parts.Hits == 0 || len(parts.Parts) != 242 || s.Pending() != 0 {
			t.Fatal("scenario did not exercise collisions and a completed split")
		}
		return history, save()
	}
	events, state := run(t, "headless")
	for _, mode := range []string{"visible", "away", "restored"} {
		t.Run(mode, func(t *testing.T) {
			got, raw := run(t, mode)
			if !reflect.DeepEqual(got, events) {
				t.Fatal("event history changed")
			}
			if !bytes.Equal(raw, state) {
				t.Fatal("final session checkpoint changed")
			}
		})
	}
}

func checkpointBytes(t *testing.T, s *engine.Session) []byte {
	t.Helper()
	data, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	return data
}

// The native writer, batch command dispatcher and live JSON transport must
// commit the same edit once, including its deferred effects and rejections.
func TestKernelCommandPaths(t *testing.T) {
	scene := factoryScene(t)
	build := func() *engine.Session {
		s, err := scene.Build()
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	native, batch, live := build(), build(), build()
	view := native.View()
	revision := view.Revision()
	edit := scene.Steps[1]
	edit.Revision = &revision
	invalid := edit
	invalid.Revision = nil
	invalid.Density = nil
	commands := []engine.Command{edit, edit, invalid, {Action: "推进", Ticks: 2}, {Action: "推进", Ticks: 3}}
	for i, c := range commands {
		before := checkpointBytes(t, native)
		var want any
		var err error
		if c.Action == "推进" {
			want, err = native.Advance(c.Ticks)
		} else {
			want, err = native.Apply(c)
		}
		got, batchErr := batch.Do(c)
		data, encodeErr := json.Marshal(c)
		if encodeErr != nil {
			t.Fatal(encodeErr)
		}
		reply := live.Request(data)
		raw := checkpointBytes(t, native)
		if i == 1 || i == 2 {
			if err == nil || batchErr == nil || reply.Error == "" || !bytes.Equal(raw, before) {
				t.Fatalf("rejection %d changed history: %+v", i, reply)
			}
		} else if err != nil || batchErr != nil || reply.Error != "" || !reflect.DeepEqual(got, want) || !reflect.DeepEqual(reply.Result, want) {
			t.Fatalf("event %d diverged: %v %v %+v", i, err, batchErr, reply)
		}
		if reply.Tick != native.Tick() || reply.Revision != view.Revision() || reply.Pending != native.Pending() || !bytes.Equal(raw, checkpointBytes(t, batch)) || !bytes.Equal(raw, checkpointBytes(t, live)) {
			t.Fatalf("checkpoint diverged at %d", i)
		}
	}
	if view.Revision() != revision+3 || view.Bodies()[2].Bottom != 5 || native.Pending() != 0 {
		t.Fatal("missing delayed effect")
	}
}

func TestKernelViewResultsAreDetached(t *testing.T) {
	s, err := factoryScene(t).Build()
	if err != nil {
		t.Fatal(err)
	}
	before := checkpointBytes(t, s)
	v := s.View()
	v.Totals()["砂"] = 0
	v.Bodies()[0].Bottom = -1
	v.Stock("料仓", "砂").IDs[0].First = 0
	cell := matter.Cell{}
	sample := v.Inspect(cell)
	sample.IDs[0].First = 0
	sample.Profile[0].Qty = 0
	sample.Faces[0].Material = ""
	v.Structures()[0].Parts[0].Mass = 0
	mesh := v.Mesh([]matter.Cell{cell})
	mesh.Vertices[0][0] = 123
	if !bytes.Equal(before, checkpointBytes(t, s)) || v.Totals()["砂"] != 30 || v.Structures()[0].Parts[0].Mass == 0 || v.Mesh([]matter.Cell{cell}).Vertices[0][0] == 123 {
		t.Fatal("query result aliases the world")
	}
	moving := motionLab(t)
	v = moving.View()
	before = checkpointBytes(t, moving)
	loc, ok := v.Locate(29)
	if !ok || loc.Position == nil {
		t.Fatal(loc)
	}
	loc.Position[0] = 123
	v.Motion().Parts[0].Center[0] = 123
	var cursor matter.MotionCursor
	var dst matter.MotionState
	v.ReadMotion(&cursor, &dst)
	dst.Parts[0].Velocity[0] = 123
	if !bytes.Equal(before, checkpointBytes(t, moving)) {
		t.Fatal("motion data aliases the world")
	}
}
