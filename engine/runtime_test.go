package engine_test

import (
	"os"
	"reflect"
	"slices"
	"testing"

	"matter"
	"matter/engine"
)

func factoryScene(t *testing.T) engine.Scene {
	t.Helper()
	data, err := os.ReadFile("../factory.json")
	if err != nil {
		t.Fatal(err)
	}
	scene, err := engine.Parse(data)
	if err != nil {
		t.Fatal(err)
	}
	return scene
}

func TestFactoryDelayedChain(t *testing.T) {
	scene := factoryScene(t)
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	w := s.World()
	var events []engine.Event
	for _, cmd := range scene.Steps {
		out, err := s.Do(cmd)
		if err != nil {
			t.Fatal(cmd, err)
		}
		switch result := out.(type) {
		case engine.Event:
			events = append(events, result)
		case []engine.Event:
			events = append(events, result...)
			if s.Tick() == 1 && (len(result) != 0 || s.Pending() != 1 || w.Stored("料仓", "砂") != 6 || w.Bodies()[1].Bottom != 4) {
				t.Fatal("first rule affected the world before its deadline")
			}
		}
	}
	if len(events) != 3 || s.Tick() != 5 || s.Pending() != 0 {
		t.Fatal("incomplete chain", events)
	}
	for i, want := range []struct {
		tick      uint64
		cause     string
		move      matter.Change
		scheduled int
	}{
		{0, "", matter.Change{Name: "甲台/托板", From: 4, To: 2}, 1},
		{2, scene.Rules[0].Name, matter.Change{Name: "乙台/托板", From: 4, To: 6}, 1},
		{5, scene.Rules[1].Name, matter.Change{Name: "丙台/托板", From: 4, To: 5}, 0},
	} {
		e := events[i]
		if e.Tick != want.tick || e.Cause != want.cause || e.Scheduled != want.scheduled || e.Failure != "" || !slices.Equal(e.Changes, []matter.Change{want.move}) {
			t.Fatalf("event %d: %+v", i, e)
		}
	}
	if w.Stored("料仓", "砂") != 0 || w.Totals()["砂"] != 30 || w.Audit() != nil {
		t.Fatal("stock was lost or created")
	}

	// Replay only the initiating edit and jump across both deadlines, with no observations.
	silent, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := silent.Apply(events[0].Op); err != nil {
		t.Fatal(err)
	}
	got, err := silent.Advance(5)
	if err != nil || !reflect.DeepEqual(got, events[1:]) || !slices.Equal(w.Bodies(), silent.World().Bodies()) {
		t.Fatal("observation or time slicing changed the outcome", got, err)
	}
}

func TestSameTickRulesCompeteForStock(t *testing.T) {
	scene := factoryScene(t)
	scene.Stores[0].Qty = 5
	first := scene.Rules[0]
	first.Name = "Z"
	second := first
	second.Name = "A"
	second.Then = scene.Rules[1].Then
	last := first
	last.Name = "B"
	last.Then = engine.Command{Action: "转存", Store: "料仓", Target: "余料", Material: "砂", Qty: 1}
	scene.Rules = []engine.Rule{first, second, last}
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(scene.Steps[1]); err != nil {
		t.Fatal(err)
	}
	events, err := s.Advance(first.Delay)
	if err != nil || len(events) != 3 {
		t.Fatal(events, err)
	}
	// Four go to the second platform. Two cannot be supplied, but the final one can.
	a, b, c := events[0], events[1], events[2]
	if a.Cause != "Z" || b.Cause != "A" || c.Cause != "B" || a.Failure != "" || b.Failure == "" || c.Failure != "" ||
		a.Tick != b.Tick || b.Tick != c.Tick || a.Revision != b.Revision || c.Revision != b.Revision+1 {
		t.Fatalf("incorrect order or failure handling: %+v", events)
	}
	w := s.World()
	if w.Stored("余料", "砂") != 1 || w.Bodies()[2].Bottom != 4 || w.Totals()["砂"] != 29 || w.Audit() != nil || s.Pending() != 0 {
		t.Fatal("failed rule consumed or created material")
	}
}

func TestRuleCycleCanResumeAtBudgetBoundary(t *testing.T) {
	scene := factoryScene(t)
	compress := scene.Steps[1]
	release := compress
	loose := 2
	release.Density = &loose
	scene.Rules = []engine.Rule{
		{Name: "松开", Body: "甲台/托板", Motion: "下降", Delay: 1, Then: release},
		{Name: "压实", Body: "甲台/托板", Motion: "升高", Delay: 1, Then: compress},
	}
	s, err := scene.Build()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Apply(compress); err != nil {
		t.Fatal(err)
	}
	events, err := s.Advance(engine.MaxEvents + 1)
	if err == nil || len(events) != engine.MaxEvents || s.Tick() != engine.MaxEvents || s.Pending() != 1 {
		t.Fatalf("unbounded or dropped cycle: tick=%d, pending=%d, events=%d, error=%v", s.Tick(), s.Pending(), len(events), err)
	}
	next, err := s.Advance(1)
	if err != nil || len(next) != 1 || next[0].Tick != engine.MaxEvents+1 || next[0].Failure != "" || s.Pending() != 1 {
		t.Fatal("could not resume queued work", next, err)
	}
}
