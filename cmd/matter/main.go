// Command matter runs a scene or hosts a long-lived session over JSON lines.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"sort"

	"matter"
	"matter/engine"
)

const usage = `Matter 0.2  |  粒子世界引擎
  matter new world.json                      新建空白世界文件
  matter run [-save 存档] 场景.json            执行步骤，校验世界
  matter live [-save 存档] 场景.json           从初态接收 JSON 行指令
  matter live -resume 存档 [-save 新存档]       恢复世界、时钟与待执行规则
  matter 场景.json                            等同于 run

live 每个请求一行、每个回复一行，关闭输入时保存；不自动执行场景步骤。`
const blank = `{
  "名称": "新世界",
  "材料": [],
  "模型": [],
  "实例": [],
  "地格": [],
  "容器": [],
  "刚体": [],
  "规则": [],
  "步骤": []
}
`

func positions(out io.Writer, phase string, w engine.WorldView) {
	for _, b := range w.Bodies() {
		fmt.Fprintf(out, "%s：%s 起点 (%d,%d)，底面高度 %d\n", phase, b.Name, b.Origin.X, b.Origin.Z, b.Bottom)
	}
}
func printMoves(out io.Writer, e engine.Event) {
	if e.Op.Action == "物理步" {
		return
	}
	if e.Cause != "" {
		fmt.Fprintf(out, "   时刻 %d · 规则 %s：%s\n", e.Tick, e.Cause, e.Op.Action)
	}
	if e.Failure != "" {
		fmt.Fprintln(out, "   执行失败：", e.Failure)
		return
	}
	if b := e.Bond; b != nil {
		fmt.Fprintf(out, "   %s %v ↔ %v 损伤 %d/%d，断开 %t\n", b.Instance, b.A, b.B, b.Damage, b.Capacity, b.Broken)
	} else if len(e.Changes) == 0 {
		fmt.Fprintln(out, "   刚体位置不变")
	}
	for _, m := range e.Changes {
		fmt.Fprintf(out, "   %s 底面高度 %d → %d\n", m.Name, m.From, m.To)
	}
	if e.Scheduled != 0 || e.Rejected != 0 {
		fmt.Fprintf(out, "   已安排 %d 项，调度超限 %d 项\n", e.Scheduled, e.Rejected)
	}
}
func describe(out io.Writer, w engine.WorldView, c engine.Command, before matter.Band, result any) error {
	at, _ := c.At.Cell()
	switch v := result.(type) {
	case engine.Inspection:
		fmt.Fprintf(out, "观察 (%d,%d)：%d 个外露面，世界版本 %d\n", at.X, at.Z, len(v.Faces), w.Revision())
		if len(v.Profile) == 0 {
			fmt.Fprintln(out, "   地格无粒子层")
		}
		for _, b := range v.Profile {
			fmt.Fprintf(out, "   %s %d 个粒子，密度 %d，厚度 %d（高度 %d → %d）\n", b.Material, b.Qty, b.Density, b.High-b.Low, b.Low, b.High)
		}
	case engine.Event:
		cmd := v.Op
		switch cmd.Action {
		case "推动":
			fmt.Fprintf(out, "推动 %v · 冲量 %v\n", cmd.At, cmd.Impulse)
		case "施力", "修复":
			fmt.Fprintln(out, cmd.Action)
		case "调密度":
			top := before
			fmt.Fprintf(out, "调密度 (%d,%d)：%s %d 个粒子，密度 %d → %d\n", at.X, at.Z, top.Material, top.Qty, top.Density, *cmd.Density)
		case "转存":
			fmt.Fprintf(out, "转存 %s → %s：%s %d 份\n", cmd.Store, cmd.Target, cmd.Material, cmd.Qty)
		default:
			at, _ = cmd.At.Cell()
			fmt.Fprintf(out, "%s (%d,%d)：%s %d 份；%s现存%s %d 份\n", cmd.Action, at.X, at.Z, cmd.Material, cmd.Qty, cmd.Store, cmd.Material, w.Stored(cmd.Store, cmd.Material))
		}
		printMoves(out, v)
	case []engine.Event:
		fmt.Fprintf(out, "推进 %d 个时刻，执行 %d 项\n", c.Ticks, len(v))
		for _, e := range v {
			printMoves(out, e)
		}
	default:
		return json.NewEncoder(out).Encode(result)
	}
	return nil
}

func batch(s *engine.Session, steps []engine.Command, out io.Writer) error {
	w := s.View()
	before := w.Totals()
	fmt.Fprintln(out, s.Name())
	fmt.Fprintln(out, "数量单位：1 份 = 1 个粒子。粒子密度为每单位体积可容纳的粒子数。")
	positions(out, "初始", w)
	for i, c := range steps {
		var old matter.Band
		if c.Action == "调密度" {
			at, _ := c.At.Cell()
			old, _ = w.Top(at)
		}
		result, err := s.Do(c)
		if err != nil {
			return fmt.Errorf("第 %d 步：%w", i+1, err)
		}
		fmt.Fprintf(out, "%02d ", i+1)
		if err := describe(out, w, c, old, result); err != nil {
			return err
		}
	}
	positions(out, "最终", w)
	if err := w.Audit(); err != nil {
		return fmt.Errorf("粒子身份校验失败：%w", err)
	}
	fmt.Fprintln(out, "粒子身份校验通过。")
	after := w.Totals()
	if !maps.Equal(before, after) {
		return fmt.Errorf("地格与容器合计不守恒：%v → %v", before, after)
	}
	keys := make([]string, 0, len(before))
	for k := range before {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	fmt.Fprintln(out, "物质守恒（地格与容器合计）：")
	for _, k := range keys {
		fmt.Fprintf(out, "   %s %d → %d\n", k, before[k], after[k])
	}
	fmt.Fprintf(out, "时刻 %d，待执行规则 %d 项。\n", s.Tick(), s.Pending())
	return nil
}

func prepare(data []byte, resume bool) (*engine.Session, []engine.Command, error) {
	if resume {
		s, err := engine.Load(data)
		return s, nil, err
	}
	scene, err := engine.Parse(data)
	if err != nil {
		return nil, nil, err
	}
	s, err := scene.Build()
	return s, scene.Steps, err
}
func run(data []byte, out io.Writer) error {
	s, steps, err := prepare(data, false)
	if err != nil {
		return err
	}
	return batch(s, steps, out)
}
func live(s *engine.Session, in io.Reader, out io.Writer) error {
	scanner := bufio.NewScanner(in)
	scanner.Buffer(make([]byte, 4096), 8<<20)
	enc := json.NewEncoder(out)
	enc.SetEscapeHTML(false)
	for scanner.Scan() {
		if err := enc.Encode(s.Request(scanner.Bytes())); err != nil {
			return err
		}
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	return s.View().Audit()
}

// Write a fully closed file next to the destination before replacing it.
func checkpoint(s *engine.Session, path string) error {
	data, err := s.Save()
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".matter-*.tmp")
	if err != nil {
		return err
	}
	temp := f.Name()
	defer os.Remove(temp)
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(temp, path)
}
func cli(args []string, in io.Reader, out io.Writer) error {
	if len(args) == 0 || args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		fmt.Fprintln(out, usage)
		return nil
	}
	if args[0] == "new" {
		if len(args) != 2 {
			return errors.New("用法：matter new world.json")
		}
		f, err := os.OpenFile(args[1], os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
		if err != nil {
			return err
		}
		_, err = f.WriteString(blank)
		closeErr := f.Close()
		if err != nil {
			return err
		}
		return closeErr
	}
	mode := "run"
	if args[0] == "run" || args[0] == "live" {
		mode = args[0]
		args = args[1:]
	}
	flags := flag.NewFlagSet(mode, flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	resume := flags.String("resume", "", "从存档启动")
	save := flags.String("save", "", "正常结束时写入存档")
	if err := flags.Parse(args); err != nil {
		return err
	}
	path := *resume
	if path == "" && flags.NArg() == 1 {
		path = flags.Arg(0)
	} else if path == "" || flags.NArg() != 0 || mode != "live" {
		return errors.New(usage)
	}
	if *save != "" && *resume == "" {
		src, err := os.Stat(path)
		if err != nil {
			return err
		}
		if dest, err := os.Stat(*save); err == nil && os.SameFile(src, dest) {
			return errors.New("存档路径不能覆盖原场景")
		}
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	s, steps, err := prepare(data, *resume != "")
	if err != nil {
		return fmt.Errorf("%s：%w", path, err)
	}
	if mode == "live" {
		err = live(s, in, out)
	} else {
		err = batch(s, steps, out)
	}
	if err != nil {
		return err
	}
	if *save != "" {
		return checkpoint(s, *save)
	}
	return nil
}
func main() {
	if err := cli(os.Args[1:], os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
