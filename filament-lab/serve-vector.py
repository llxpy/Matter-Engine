from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import webbrowser,os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
s=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
url=f'http://127.0.0.1:{s.server_port}/vector.html'
print(url,flush=True)
webbrowser.open(url)
s.serve_forever()
