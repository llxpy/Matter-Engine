package engine

import (
	"bytes"
	"encoding/json"
	"reflect"
	"testing"

	"matter"
)

func pendingCheckpoint(t *testing.T) *Session {
	t.Helper()
	w := matter.New()
	if w.Seed(matter.Cell{}, matter.Layer{Material: "雪", Qty: 4}) != nil || w.Place(matter.Body{Name: "岩", Width: 1, Depth: 1, Height: 1}) != nil {
		t.Fatal("setup")
	}
	var rules []Rule
	for i, name := range []string{"第一份", "第二份"} {
		rules = append(rules, Rule{Name: name, Body: "岩", Motion: "下降", Delay: 3, Then: Command{Action: "放置", At: Coordinates{1, i}, Material: "雪", Store: "箱", Qty: 1}})
	}
	s, err := NewSession("延迟落雪", w, rules)
	if err != nil {
		t.Fatal(err)
	}
	e, err := s.Apply(Command{Action: "挖掘", At: Coordinates{0, 0}, Store: "箱", Qty: 2})
	if err != nil || e.Scheduled != 2 {
		t.Fatal(e, err)
	}
	if _, err := s.Advance(2); err != nil {
		t.Fatal(err)
	}
	return s
}

func TestCheckpointContinuesDelayedRules(t *testing.T) {
	s := pendingCheckpoint(t)
	raw, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	r, err := Load(raw)
	if err != nil {
		t.Fatal(err)
	}
	if r.Name() != s.Name() || r.Tick() != 2 || r.Pending() != 2 {
		t.Fatal("incomplete checkpoint")
	}
	fresh, err := r.Save()
	if err != nil || !bytes.Equal(fresh, raw) {
		t.Fatal("unstable checkpoint", err)
	}
	a, err := s.Advance(1)
	if err != nil {
		t.Fatal(err)
	}
	b, err := r.Advance(1)
	if err != nil || len(b) != 2 || b[0].Cause != "第一份" || b[1].Cause != "第二份" || !reflect.DeepEqual(a, b) || r.Pending() != 0 || r.World().Stored("箱", "雪") != 0 || r.World().Audit() != nil {
		t.Fatal(a, b, err)
	}
}

func TestCheckpointQueueValidation(t *testing.T) {
	s := pendingCheckpoint(t)
	raw, err := s.Save()
	if err != nil {
		t.Fatal(err)
	}
	var c checkpoint
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	c.Tick = 3
	atLimit, err := json.Marshal(c)
	if err != nil {
		t.Fatal(err)
	}
	r, err := Load(atLimit)
	if err != nil {
		t.Fatal(err)
	}
	if events, err := r.Advance(0); err != nil || len(events) != 2 {
		t.Fatal("same-tick jobs lost", err)
	}
	for _, bad := range []job{{Due: 3}, {Due: 3, Order: 2}, {Due: 3, Order: 3}, {Due: 2, Order: 1}, {Due: 7, Order: 1}, {Due: 3, Order: 1, Rule: -1}, {Due: 3, Order: 1, Rule: 2}, {Due: maxTime + 1, Order: 1}} {
		c.Queue[0] = bad
		data, err := json.Marshal(c)
		if err != nil {
			t.Fatal(err)
		}
		if restored, err := Load(data); err == nil || restored != nil {
			t.Fatalf("accepted bad job: %+v", bad)
		}
	}
}
