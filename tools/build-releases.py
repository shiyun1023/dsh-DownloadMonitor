#!/usr/bin/env python3
"""Build the four release zips (AI-generated helper).

Outputs:
  dist/dsh-download-monitor-arch-full-v<ver>.zip
  dist/dsh-download-monitor-windows-full-v<ver>.zip
  dist/dsh-download-monitor-arch-lite-v<ver>.zip
  dist/dsh-download-monitor-windows-lite-v<ver>.zip
"""
import json, os, shutil, zipfile, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
VER = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
LITE = ROOT / 'lite'
COMMON = ['package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'LICENSE']

def trim_index(out: Path, target: str) -> None:
    """Keep only the sampler for the target OS in the shipped index.js/lib."""
    index = out / 'index.js'
    source = index.read_text(encoding='utf-8')
    if target == 'arch':
        source = source.replace("import { createSampler as createWindowsSampler } from './lib/windows.js'\n", '')
        source = source.replace("  if (process.platform === 'win32') return createWindowsSampler()\n", '')
        (out / 'lib' / 'windows.js').unlink(missing_ok=True)
    else:
        source = source.replace("import { createSampler as createLinuxSampler } from './lib/linux.js'\n", '')
        source = source.replace("  if (process.platform === 'linux') return createLinuxSampler()\n", '')
        (out / 'lib' / 'linux.js').unlink(missing_ok=True)
    index.write_text(source, encoding='utf-8')


def stage_full(target: str) -> Path:
    out = DIST / f'full-{target}'
    if out.exists(): shutil.rmtree(out)
    out.mkdir(parents=True)
    for name in COMMON:
        shutil.copy2(ROOT / name, out / name)
    shutil.copytree(ROOT / 'lib', out / 'lib')
    shutil.copytree(ROOT / 'locale', out / 'locale')
    trim_index(out, target)
    (out / 'TARGET.txt').write_text(
        f'Target OS: {target}\nVariant: full\nVersion: {VER}\nAI-GENERATED bundle.\n', encoding='utf-8')
    return out

def stage_lite(target: str) -> Path:
    out = DIST / f'lite-{target}'
    if out.exists(): shutil.rmtree(out)
    out.mkdir(parents=True)
    for name in COMMON:
        shutil.copy2(LITE / name, out / name)
    # Always package the canonical samplers from the full bundle so the lite
    # release cannot drift from the tested Windows/Linux implementation.
    shutil.copytree(ROOT / 'lib', out / 'lib')
    shutil.copytree(LITE / 'locale', out / 'locale')
    trim_index(out, target)
    (out / 'TARGET.txt').write_text(
        f'Target OS: {target}\nVariant: lite (floating card only)\nVersion: {VER}\nAI-GENERATED bundle.\n', encoding='utf-8')
    return out

def zip_dir(src: Path, target: str, kind: str) -> Path:
    name = f'dsh-download-monitor-{target}-{kind}-v{VER}.zip'
    path = DIST / name
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        for file in sorted(src.rglob('*')):
            if file.is_file():
                archive.write(file, Path('dsh-download-monitor') / file.relative_to(src))
    print(f'{path}  {path.stat().st_size / 1024:.1f} KiB')
    return path

if __name__ == '__main__':
    if DIST.exists(): shutil.rmtree(DIST)
    DIST.mkdir()
    for target in ('arch', 'windows'):
        zip_dir(stage_full(target), target, 'full')
        zip_dir(stage_lite(target), target, 'lite')
