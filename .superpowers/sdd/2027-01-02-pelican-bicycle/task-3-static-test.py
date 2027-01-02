from pathlib import Path
import re
from html.parser import HTMLParser

path = Path('pelican-bicycle.html')
html = path.read_text(encoding='utf-8')
assert not re.search(r'(?:src|href)=["\']https?://', html), 'external URL dependency found'
assert '<script src=' not in html and '<link ' not in html, 'external dependency tag found'
assert html.count('<svg') == 1 and html.count('</svg>') == 1
for value in ['background', 'road', 'bicycle', 'pelican', 'controls', 'toggleMotion', 'replayMotion', 'motionStatus']:
    assert value in html, f'missing required identifier: {value}'
for animation in ['wheel-spin', 'pedal-cycle', 'pelican-bob', 'wing-flap', 'road-loop']:
    assert f'@keyframes {animation}' in html, f'missing keyframes: {animation}'
assert '@media (prefers-reduced-motion: reduce)' in html

class BalanceParser(HTMLParser):
    void = {'meta', 'link', 'img', 'input', 'br', 'hr', 'source'}
    def __init__(self):
        super().__init__()
        self.stack = []
    def handle_starttag(self, tag, attrs):
        if tag not in self.void:
            self.stack.append(tag)
    def handle_startendtag(self, tag, attrs):
        pass
    def handle_endtag(self, tag):
        assert self.stack and self.stack[-1] == tag, f'unbalanced closing tag: {tag}'
        self.stack.pop()

parser = BalanceParser()
parser.feed(html)
parser.close()
assert not parser.stack, f'unclosed tags: {parser.stack}'
print(f'static checks passed: {path.stat().st_size} bytes, no external dependencies')
