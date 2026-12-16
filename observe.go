package matter

// Sample is an observer's reference to a real particle. Slot is a local index
// within one height step, not a permanently simulated 3D position.
type Sample struct {
	ID, Band, Level, Slot int
}

// Samples produces a bounded cutaway for inspection. It jumps directly to the
// chosen IDs in each interval; it never iterates an entire hidden population.
// A stride of four shows IDs 1,5,9,..., regardless of the order of transfers.
// Callers rendering just the skin should request Surface instead.
func (w *World) Samples(c Cell, stride, limit int) []Sample {
	col := w.cols[c]
	if col == nil || stride < 1 || stride > maxUnits || limit < 1 {
		return nil
	}
	var samples []Sample
	y := 0
	for b, l := range col.layers {
		offset := 0
		for _, r := range l.ids {
			start := (stride - (r.First-1)%stride) % stride
			if r.Reverse {
				start = (r.at(0) - 1) % stride
			}
			for i := start; i < r.Count; i += stride {
				pos := offset + i
				samples = append(samples, Sample{r.at(i), b, y + pos/l.Density, pos % l.Density})
				if len(samples) >= limit {
					return samples
				}
			}
			offset += r.Count
		}
		y += l.thickness()
	}
	return samples
}
