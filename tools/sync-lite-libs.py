#!/usr/bin/env python3
"""Keep the lite bundle's sampler copies in sync with the full bundle."""
from pathlib import Path
import shutil, sys

ROOT = Path(__file__).resolve().parent.parent
for name in ('linux.js', 'windows.js'):
    shutil.copy2(ROOT / 'lib' / name, ROOT / 'lite' / 'lib' / name)
    print(f'synced lite/lib/{name}')
