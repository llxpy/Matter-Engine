package matter

import (
	"bytes"
	"encoding/json"
	"errors"
	"slices"
	"testing"
)

func TestSnapshotResume(t *testing.T) {
	w := New()
	c := Cell{X: -2, Z: 9}
	if _, err := w.Save(); err == nil {
		t.Fatal("saved unsealed world")
	}
	if w.Define("雪", 2) != nil || w.Seed(c, Layer{"冰", 100_000_000}, Layer{"雪", 9}) != nil || w.Place(Body{Name: "岩", Origin: c, Width: 2, Depth: 1, Height: 3}) != nil || w.Place(Body{Name: "顶", Origin: c, Width: 1, Depth: 1, Height: 1}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	if _, err := w.SetDensity(c, 4); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Dig(c, 3, "箱"); err != nil {
		t.Fatal(err)
	}
	var old Face
	for _, f := range w.Surface(c) {
		if f.Material == "雪" {
			old = f
			break
		}
	}
	if old.Material == "" {
		t.Fatal("no exposed snow")
	}
	raw, err := w.Save()
	if err != nil || len(raw) > 2048 {
		t.Fatal(len(raw), err)
	}
	r, err := Load(raw)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.DigFace(old, 1, "箱"); !errors.Is(err, ErrInvalidFace) {
		t.Fatal("pre-load face accepted", err)
	}
	if r.Stock("箱", "雪", 1) != ErrSealed || len(r.DirtyCells()) != 0 {
		t.Fatal("loaded world is not clean and sealed")
	}
	next, err := r.Save()
	if err != nil || !bytes.Equal(raw, next) {
		t.Fatal("non-deterministic checkpoint", err)
	}
	if !slices.Equal(r.CellIDs(c), w.CellIDs(c)) || !slices.Equal(r.StoreIDs("箱", "雪"), w.StoreIDs("箱", "雪")) {
		t.Fatal("particle order changed")
	}
	a, err := w.Drop("箱", "雪", 3, c)
	if err != nil {
		t.Fatal(err)
	}
	b, err := r.Drop("箱", "雪", 3, c)
	if err != nil || len(b) != 2 || !slices.Equal(a, b) || !slices.Equal(r.Profile(c), w.Profile(c)) || r.Audit() != nil {
		t.Fatal(a, b, err)
	}
}

func TestSnapshotRejectCorruption(t *testing.T) {
	w := New()
	if w.Seed(Cell{}, Layer{"雪", 3}, Layer{"冰", 2}) != nil || w.Stock("箱", "冰", 2) != nil || w.Place(Body{Name: "石", Width: 1, Depth: 1, Height: 1}) != nil || w.Seal() != nil {
		t.Fatal("setup")
	}
	raw, err := w.Save()
	if err != nil {
		t.Fatal(err)
	}
	for label, corrupt := range map[string]func(*snapshot){
		"density":   func(s *snapshot) { s.Columns[0].Layers[0].Density = 0 },
		"duplicate": func(s *snapshot) { s.Stores["箱"]["冰"][0].First = 4 },
		"ledger":    func(s *snapshot) { s.Origins[1].First = 3 },
		"material":  func(s *snapshot) { s.Columns[0].Layers[0].Material = "冰" },
		"quantity":  func(s *snapshot) { s.Columns[0].Layers[0].IDs[0].Count = maxUnits },
		"location":  func(s *snapshot) { s.Columns[0].Cell.X = boundary + 1 },
		"store":     func(s *snapshot) { s.Stores[" "] = s.Stores["箱"]; delete(s.Stores, "箱") },
		"capacity":  func(s *snapshot) { s.Bodies[0].Height = maxUnits },
		"floating":  func(s *snapshot) { s.Bodies[0].Bottom++ },
	} {
		var s snapshot
		if err := json.Unmarshal(raw, &s); err != nil {
			t.Fatal(err)
		}
		corrupt(&s)
		bad, err := json.Marshal(s)
		if err != nil {
			t.Fatal(err)
		}
		if r, err := Load(bad); err == nil || r != nil {
			t.Errorf("accepted %s", label)
		}
	}
}
