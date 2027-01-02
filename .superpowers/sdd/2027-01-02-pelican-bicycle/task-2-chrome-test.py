import base64
import json
import os
import socket
import subprocess
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
PAGE = Path.cwd() / 'pelican-bicycle.html'
PORT = 9223
PROFILE = Path.cwd() / '.superpowers' / 'sdd' / '2027-01-02-pelican-bicycle' / 'chrome-profile'
PROFILE.mkdir(parents=True, exist_ok=True)

proc = subprocess.Popen([
    CHROME, '--headless=new', '--disable-gpu', '--no-sandbox',
    f'--remote-debugging-port={PORT}', f'--user-data-dir={PROFILE}',
    f'file:///{PAGE.as_posix()}'
], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

sock = None
try:
    endpoint = None
    for _ in range(50):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json', timeout=1) as response:
                tabs = json.load(response)
            if tabs:
                endpoint = tabs[0]['webSocketDebuggerUrl']
                break
        except Exception:
            time.sleep(.1)
    if not endpoint:
        raise RuntimeError('Chrome DevTools endpoint did not appear')

    parsed = urlparse(endpoint)
    sock = socket.create_connection((parsed.hostname, parsed.port), timeout=5)
    key = base64.b64encode(os.urandom(16)).decode()
    request = (
        f'GET {parsed.path} HTTP/1.1\r\n'
        f'Host: {parsed.hostname}:{parsed.port}\r\n'
        'Upgrade: websocket\r\n'
        'Connection: Upgrade\r\n'
        f'Sec-WebSocket-Key: {key}\r\n'
        'Sec-WebSocket-Version: 13\r\n\r\n'
    ).encode()
    sock.sendall(request)
    header = b''
    while b'\r\n\r\n' not in header:
        header += sock.recv(4096)
    if b' 101 ' not in header:
        raise RuntimeError(f'WebSocket handshake failed: {header[:200]!r}')

    sequence = [0]

    def recv_frame():
        first = sock.recv(2)
        if not first:
            raise RuntimeError('WebSocket closed')
        opcode = first[0] & 0x0f
        length = first[1] & 0x7f
        if length == 126:
            length = int.from_bytes(sock.recv(2), 'big')
        elif length == 127:
            length = int.from_bytes(sock.recv(8), 'big')
        mask = first[1] & 0x80
        masking_key = sock.recv(4) if mask else b''
        payload = b''
        while len(payload) < length:
            payload += sock.recv(length - len(payload))
        if mask:
            payload = bytes(value ^ masking_key[i % 4] for i, value in enumerate(payload))
        if opcode == 9:
            send_frame(payload, opcode=10)
            return recv_frame()
        if opcode == 8:
            raise RuntimeError('WebSocket close frame received')
        return payload

    def send_frame(payload, opcode=1):
        if isinstance(payload, str):
            payload = payload.encode()
        header = bytearray([0x80 | opcode])
        length = len(payload)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header.extend(length.to_bytes(2, 'big'))
        else:
            header.append(0x80 | 127)
            header.extend(length.to_bytes(8, 'big'))
        mask = os.urandom(4)
        header.extend(mask)
        header.extend(value ^ mask[i % 4] for i, value in enumerate(payload))
        sock.sendall(header)

    def command(method, params=None):
        sequence[0] += 1
        send_frame(json.dumps({'id': sequence[0], 'method': method, 'params': params or {}}))
        while True:
            message = json.loads(recv_frame())
            if message.get('id') == sequence[0]:
                if 'error' in message:
                    raise RuntimeError(message['error'])
                return message.get('result', {})

    def evaluate(expression):
        result = command('Runtime.evaluate', {
            'expression': expression,
            'returnByValue': True,
            'awaitPromise': True,
        })
        if 'exceptionDetails' in result:
            raise RuntimeError(result['exceptionDetails'])
        return result['result'].get('value')

    command('Page.enable')
    command('Runtime.enable')
    time.sleep(.5)
    structural = evaluate('''(() => ({
      title: document.title,
      svg: document.querySelectorAll('svg').length,
      wheelAnimations: document.querySelectorAll('.wheel').length,
      initialPressed: document.querySelector('#toggleMotion').getAttribute('aria-pressed')
    }))()''')
    if structural['svg'] != 1 or structural['wheelAnimations'] != 2 or structural['initialPressed'] != 'false':
        raise AssertionError(structural)

    paused_state = evaluate('''(() => {
      const toggle = document.querySelector('#toggleMotion');
      toggle.click();
      return { pressed: toggle.getAttribute('aria-pressed'), text: document.querySelector('#motionStatus').textContent, className: document.querySelector('#scene').className.baseVal };
    })()''')
    if paused_state['pressed'] != 'true' or '暂停' not in paused_state['text']:
        raise AssertionError(paused_state)
    command('Input.dispatchKeyEvent', {'type': 'keyDown', 'key': ' ', 'code': 'Space', 'windowsVirtualKeyCode': 32, 'nativeVirtualKeyCode': 32})
    command('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': ' ', 'code': 'Space', 'windowsVirtualKeyCode': 32, 'nativeVirtualKeyCode': 32})
    resumed = evaluate("document.querySelector('#toggleMotion').getAttribute('aria-pressed')")
    replay_state = evaluate('''(() => {
      document.querySelector('#replayMotion').click();
      return { replayPressed: document.querySelector('#toggleMotion').getAttribute('aria-pressed'), animationCount: document.querySelector('.wheel').getAnimations().length };
    })()''')
    interaction = {'paused': paused_state, 'resumed': resumed, **replay_state}
    if resumed != 'false' or replay_state['replayPressed'] != 'false':
        raise AssertionError(interaction)

    command('Emulation.setDeviceMetricsOverride', {'width': 1440, 'height': 900, 'deviceScaleFactor': 1, 'mobile': False})
    desktop_overflow = evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    command('Emulation.setDeviceMetricsOverride', {'width': 390, 'height': 844, 'deviceScaleFactor': 1, 'mobile': True})
    mobile_overflow = evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    if desktop_overflow != 0 or mobile_overflow != 0:
        raise AssertionError({'desktop_overflow': desktop_overflow, 'mobile_overflow': mobile_overflow})

    command('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'reduce'}]})
    command('Page.reload', {'ignoreCache': True})
    time.sleep(1.0)
    reduced = evaluate('''(() => ({
      status: document.querySelector('#motionStatus').textContent,
      playState: getComputedStyle(document.querySelector('.wheel')).animationPlayState
    }))()''')
    if '减弱动效' not in reduced['status'] or reduced['playState'] != 'paused':
        raise AssertionError(reduced)
    reduced_manual = evaluate('''(() => {
      document.querySelector('#toggleMotion').click();
      return { status: document.querySelector('#motionStatus').textContent, playState: getComputedStyle(document.querySelector('.wheel')).animationPlayState };
    })()''')
    if '手动播放中' not in reduced_manual['status'] or reduced_manual['playState'] != 'running':
        raise AssertionError(reduced_manual)
    command('Emulation.setEmulatedMedia', {'features': [{'name': 'prefers-reduced-motion', 'value': 'no-preference'}]})
    time.sleep(.2)
    normal_after_reduce = evaluate('''(() => ({
      pressed: document.querySelector('#toggleMotion').getAttribute('aria-pressed'),
      text: document.querySelector('#motionStatus').textContent
    }))()''')
    if normal_after_reduce['pressed'] != 'false' or '正在巡航' not in normal_after_reduce['text']:
        raise AssertionError(normal_after_reduce)

    print(json.dumps({'structural': structural, 'interaction': interaction, 'desktopOverflow': desktop_overflow, 'mobileOverflow': mobile_overflow, 'reduced': reduced, 'reducedManual': reduced_manual, 'normalAfterReduce': normal_after_reduce}, ensure_ascii=False))
finally:
    if sock:
        sock.close()
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
