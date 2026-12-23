package engine

import (
	"encoding/binary"
	"errors"
	"math"
	"sort"
)

type ObjectAsset struct {
	ID, Name string
	Data     []byte
}
type ObjectNode struct {
	ID, Asset string
	Parent    string `json:"parent,omitempty"`
	XYZ, Half RayVector
	Scale     float64
	Solid     *bool
}
type ObjectScene struct {
	Nodes  map[string]ObjectNode
	Assets map[string]ObjectAsset
}

func ReadObjectScene(data []byte) (*ObjectScene, error) {
	var p struct {
		Player  string `json:"player,omitempty"`
		Version int
		Nodes   []ObjectNode
		Assets  []ObjectAsset
	}
	if err := decode(data, &p); err != nil {
		return nil, err
	}
	if p.Version != 2 || p.Nodes == nil || p.Assets == nil {
		return nil, errors.New("expected Matter scene v2")
	}
	s := &ObjectScene{map[string]ObjectNode{}, map[string]ObjectAsset{}}
	for _, a := range p.Assets {
		b := a.Data
		if a.ID == "" || s.Assets[a.ID].ID != "" || len(b) < 20 || string(b[:4]) != "glTF" || binary.LittleEndian.Uint32(b[4:]) != 2 || int(binary.LittleEndian.Uint32(b[8:])) != len(b) {
			return nil, errors.New("invalid or duplicate GLB asset")
		}
		s.Assets[a.ID] = a
	}
	return s.validateNodes(p.Nodes)
}

// ReadPhysics accepts only compact editor metadata; file import still requires full GLB validation.
func ReadPhysics(data []byte) (*ObjectScene, error) {
	var p struct {
		Nodes    []ObjectNode
		Bindings []string
	}
	if err := decode(data, &p); err != nil {
		return nil, err
	}
	if p.Nodes == nil {
		return nil, errors.New("missing nodes")
	}
	s := &ObjectScene{Nodes: map[string]ObjectNode{}, Assets: map[string]ObjectAsset{}}
	for _, id := range p.Bindings {
		if id == "" || s.Assets[id].ID != "" {
			return nil, errors.New("invalid binding")
		}
		s.Assets[id] = ObjectAsset{ID: id}
	}
	return s.validateNodes(p.Nodes)
}
func (s *ObjectScene) validateNodes(nodes []ObjectNode) (*ObjectScene, error) {
	for _, n := range nodes {
		if n.ID == "" || s.Nodes[n.ID].ID != "" || s.Assets[n.Asset].ID == "" || n.Solid == nil || len(n.XYZ) != 3 || n.Scale <= 0 || n.Scale > 1000 {
			return nil, errors.New("invalid object binding or transform")
		}
		if len(n.Half) != 3 {
			return nil, errors.New("missing collider bounds: reopen and save in Matter editor")
		}
		for i, v := range n.Half {
			if v < 0 || v > 1.001 || math.Abs(n.XYZ[i]) > 10000 {
				return nil, errors.New("invalid bounds")
			}
		}
		s.Nodes[n.ID] = n
	}
	return s, nil
}

// Contacts queries normalized, axis-aligned colliders independently of visibility.
func (s *ObjectScene) Contacts(id string) []string {
	hits := []string{}
	a, ok := s.Nodes[id]
	if !ok || !*a.Solid {
		return hits
	}
	for key, b := range s.Nodes {
		if key == id || !*b.Solid {
			continue
		}
		hit := true
		for i, x := range a.XYZ {
			if math.Abs(x-b.XYZ[i]) > a.Half[i]*a.Scale+b.Half[i]*b.Scale {
				hit = false
				break
			}
		}
		if hit {
			hits = append(hits, key)
		}
	}
	sort.Strings(hits)
	return hits
}
