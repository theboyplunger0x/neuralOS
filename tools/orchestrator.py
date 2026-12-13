#!/usr/bin/env python3
"""Minimal local connection/report contract for the Android vision node."""
import argparse
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import secrets
import threading
import time

nodes = {}
reports = deque(maxlen=200)
lock = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def respond(self, status, data):
        body = json.dumps(data, allow_nan=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == '/v1/health':
            return self.respond(200, {'orchestrator': 'neuralOS', 'protocol': 1})
        self.respond(404, {'error': 'Not found'})

    def do_POST(self):
        try:
            size = int(self.headers.get('Content-Length', 0))
            if not 0 < size <= 65536:
                return self.respond(413, {'error': 'Invalid request size'})
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError('Expected object')
            node_id = body.get('node_id')
            if not isinstance(node_id, str) or not 1 <= len(node_id) <= 128:
                raise ValueError('Invalid node ID')
            with lock:
                if self.path == '/v1/nodes/register':
                    if not isinstance(body.get('name'), str) or len(body['name']) > 200:
                        raise ValueError('Invalid name')
                    if body.get('capabilities') != ['object_detection']:
                        raise ValueError('Unsupported capabilities')
                    if node_id not in nodes and len(nodes) >= 32:
                        return self.respond(503, {'error': 'Node limit reached'})
                    token = secrets.token_urlsafe(32)
                    nodes[node_id] = {'token': token, 'name': body['name'], 'seen': time.time(), 'observing': False}
                    print('Connected:', body['name'], node_id, flush=True)
                    return self.respond(200, {'node_id': node_id, 'session_token': token, 'orchestrator': 'neuralOS'})
                node = nodes.get(node_id)
                supplied = self.headers.get('Authorization', '')
                if node is None or not secrets.compare_digest(supplied, 'Bearer ' + node['token']):
                    return self.respond(401, {'error': 'Register first'})
                node['seen'] = time.time()
                if self.path == '/v1/nodes/heartbeat':
                    node['observing'] = body.get('observing') is True
                    return self.respond(200, {'ok': True})
                if self.path == '/v1/reports':
                    objects = body.get('objects')
                    if not isinstance(objects, list) or len(objects) > 6:
                        raise ValueError('Invalid detections')
                    reports.append(body)
                    print(json.dumps({'device': node['name'], 'report': body}), flush=True)
                    return self.respond(200, {'ok': True})
            self.respond(404, {'error': 'Not found'})
        except (ValueError, TypeError, KeyError, UnicodeError):
            self.respond(400, {'error': 'Invalid request'})

    def log_message(self, fmt, *args):
        if args and str(args[1]) != '200':
            super().log_message(fmt, *args)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8787)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f'Orchestrator listening on http://{args.host}:{args.port}', flush=True)
    print('Local prototype: use only on a trusted network. Registration has no pairing authentication.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
