from pathlib import Path
import re

path = Path('pelican-bicycle.html')
assert path.exists(), 'pelican-bicycle.html must exist'
html = path.read_text(encoding='utf-8')
assert html.count('<svg') == 1, 'one inline SVG root expected'
for scene_id in ['background', 'road', 'bicycle', 'pelican', 'controls']:
    assert f'id="{scene_id}"' in html, f'missing scene group: {scene_id}'
for needle in ['wheel-spin', 'pedal-cycle', 'pelican-bob', 'wing-flap', 'road-loop']:
    assert needle in html, f'missing animation: {needle}'
assert html.count('<circle') >= 2, 'two wheel circles expected'
assert 'prefers-reduced-motion' in html, 'reduced motion support expected'
assert not re.search(r'(?:href|src)=["\']https?://', html), 'external resources are forbidden'
print('task 1 structural checks passed')
