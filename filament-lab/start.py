from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import webbrowser

class LabHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('X-Matter-Lab', '1')
        super().end_headers()

with ThreadingHTTPServer(('127.0.0.1', 0), partial(LabHandler, directory=Path(__file__).resolve().parents[1])) as server:
    url = f'http://127.0.0.1:{server.server_port}/filament-lab/workspace.html'
    print(f'Matter / Filament: {url}\nPress Ctrl+C to stop.', flush=True)
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
