#!/usr/bin/env python3
"""核对 hotkey.rs / screen.rs / win.rs 里 import 的每个 Windows 名字。

Linux 上 cfg(windows) 那半边根本不编译，写错模块（比如把常量放进 Gdi）也不会报。
这个脚本拿 ~/.cargo/registry 里 windows-sys 0.59 的真实源码核对三件事：
  1. 名字确实定义在 import 写的那个模块里（常量、类型、link! 声明的函数都算）；
  2. 该模块对应的 feature 已在 Cargo.toml 里打开；
  3. 父模块里那条 `#[cfg(feature = "…")] pub mod X;` 要求的 feature 也打开了。

用法：python3 scripts/check-windows-imports.py
"""
import re, pathlib, sys

HERE = pathlib.Path(__file__).resolve().parent.parent          # shell/src-tauri
SRC = HERE / "src"
CARGO = (HERE / "Cargo.toml").read_text()

# windows-sys 的实际源码（Linux 上也编不到 Windows 分支，就拿它的 mod.rs 核对每个名字）
cands = sorted(pathlib.Path.home().glob(".cargo/registry/src/*/windows-sys-0.59.0"))
if not cands:
    raise SystemExit("找不到 windows-sys-0.59.0 源码，先 cargo fetch")
ROOT = cands[-1]

m = re.search(r'windows-sys\s*=\s*\{[^}]*features\s*=\s*\[(.*?)\]', CARGO, re.S)
FEATURES = set(re.findall(r'"([^"]+)"', m.group(1)))
print("features:", sorted(FEATURES), "\n")

imports = []
for f in ["hotkey.rs", "screen.rs", "win.rs"]:
    text = (SRC / f).read_text()
    text = re.sub(r'//.*', '', text)                      # 去掉行尾注释
    used_spans = []
    for mm in re.finditer(r'use\s+windows_sys::([A-Za-z0-9_:]+)::\{([^}]*)\};', text, re.S):
        used_spans.append(mm.span())
        imports.append((f, tuple(mm.group(1).split("::")),
                        [n.strip() for n in mm.group(2).split(",") if n.strip()]))
    for mm in re.finditer(r'use\s+windows_sys::([A-Za-z0-9_:]+)::([A-Za-z0-9_]+);', text):
        used_spans.append(mm.span())
        imports.append((f, tuple(mm.group(1).split("::")), [mm.group(2)]))
    rest = "".join(text[s:e] for s, e in [(0, 0)])  # 占位
    for mm in re.finditer(r'windows_sys::([A-Za-z0-9_:]+)::([A-Za-z0-9_]+)', text):
        if any(a <= mm.start() < b for a, b in used_spans):
            continue
        imports.append((f + "!", tuple(mm.group(1).split("::")), [mm.group(2)]))

def mod_file(path):
    return ROOT / "src" / "Windows" / pathlib.Path(*path) / "mod.rs"

def defined(body, name):
    return (re.search(rf'^\s*pub (const|type|struct|union|enum) {re.escape(name)}\b', body, re.M)
            or re.search(rf'\bfn {re.escape(name)}\s*\(', body))

bad, seen = [], set()
for f, path, names in imports:
    mf = mod_file(path)
    if not mf.exists():
        bad.append((f, "::".join(path), names, f"没有这个模块 {mf}")); continue
    body = mf.read_text()
    for n in names:
        if (path, n) in seen:
            continue
        seen.add((path, n))
        if not defined(body, n):
            bad.append((f, "::".join(path), n, "名字不在这个模块里"))
    feat = "_".join(path)
    if feat not in FEATURES:
        bad.append((f, "::".join(path), names, f"Cargo.toml 没打开 {feat}"))
    parent = ROOT / "src" / "Windows" / pathlib.Path(*path[:-1]) / "mod.rs"
    if parent.exists():
        decl = re.search(rf'#\[cfg\(feature = "([^"]+)"\)\]\s*pub mod {re.escape(path[-1])};',
                         parent.read_text())
        if not decl or decl.group(1) not in FEATURES:
            bad.append((f, "::".join(path), names,
                        f"父模块声明的 feature 没开：{decl.group(1) if decl else '找不到声明'}"))

for path in sorted({p for _, p, _ in imports}):
    names = sorted({n for _, p2, ns in imports if p2 == path for n in ns})
    print(f"ok  {'::'.join(path):42s} {' '.join(names)}")

print()
if bad:
    print("问题：")
    for b in bad:
        print("  ", b)
    sys.exit(1)
print(f"全部对上：{len(seen)} 个名字")
