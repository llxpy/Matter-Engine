package main

import (
	"encoding/json"
	"log"
	"matter/engine"
	"os"
)

func main() {
	if len(os.Args) != 2 {
		log.Fatal("scenecheck <Matter.scene.json>")
	}
	b, e := os.ReadFile(os.Args[1])
	if e != nil {
		log.Fatal(e)
	}
	s, e := engine.ReadObjectScene(b)
	if e != nil {
		log.Fatal(e)
	}
	out := map[string]any{}
	for id, n := range s.Nodes {
		out[id] = map[string]any{"asset": n.Asset, "name": s.Assets[n.Asset].Name, "xyz": n.XYZ, "contacts": s.Contacts(id)}
	}
	if e = json.NewEncoder(os.Stdout).Encode(out); e != nil {
		log.Fatal(e)
	}
}
