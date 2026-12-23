"""Loopback-only editor gateway. No credentials in files or player builds."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError
from pathlib import Path
import json, webbrowser, sys

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

class Editor(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kw):
        super().__init__(*args,directory=str(Path(__file__).parent),**kw)

    def reply(self,status,value):
        body=json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        host=f'127.0.0.1:{self.server.server_port}'
        if (self.path!='/api/chat' or self.headers.get('Host')!=host or
            self.headers.get('Origin')!='http://'+host or self.headers.get_content_type()!='application/json'):
            return self.reply(403,'请从本地启动器打开编辑器')
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=32768: raise ValueError()
            data=json.loads(self.rfile.read(size))
            base=data['base'].strip().rstrip('/')
            url=urlsplit(base)
            if (not url.hostname or url.username is not None or url.query or url.fragment or '\\' in base or
                not (url.scheme=='https' or (url.scheme=='http' and url.hostname in ('127.0.0.1','localhost','::1')))):
                return self.reply(400,'请填写 HTTPS 服务地址或本机 HTTP 地址，不能含密钥或查询参数')
            endpoint=base if url.path.endswith('/chat/completions') else base+'/chat/completions'
            key=data['key'].strip()
            headers={'Content-Type':'application/json'}
            if key: headers['Authorization']='Bearer '+key
            body=json.dumps({'model':data['model'],'messages':data['messages'],'stream':False}).encode()
            req=Request(endpoint,data=body,headers=headers)
            with build_opener(NoRedirect()).open(req,timeout=35) as response:
                result=json.loads(response.read(262144))['choices'][0]['message']['content']
                if not isinstance(result,str): raise ValueError()
        except HTTPError as exc:
            return self.reply(502,{401:'密钥无效',403:'访问被拒绝',404:'请检查服务路径和模型名',429:'调用限流或额度不足'}.get(exc.code,f'模型服务返回 HTTP {exc.code}'))
        except OSError:
            return self.reply(502,'模型服务连接失败，请检查地址、证书或网络')
        except (KeyError,TypeError,ValueError,IndexError,AttributeError):
            return self.reply(400,'接口配置或模型响应格式不正确')
        self.reply(200,result)

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Editor) as server:
        page='import.html' if sys.argv[1:]==['import'] else 'scene.html'
        address=f'http://127.0.0.1:{server.server_port}/{page}'
        print(address,flush=True)
        webbrowser.open(address)
        server.serve_forever()
