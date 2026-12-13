#!/usr/bin/env python3
"""Serve one signed APK on an explicit local update channel, without an orchestrator."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
from urllib.parse import parse_qs, urlsplit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk', type=Path, required=True)
    parser.add_argument('--version-code', type=int, required=True)
    parser.add_argument('--version-name', required=True)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=8788)
    parser.add_argument('--token-file', type=Path)
    args = parser.parse_args()
    if args.host not in ('127.0.0.1', 'localhost', '::1') and args.token_file is None:
        parser.error('LAN serving requires --token-file pointing to a private channel token')
    token = None
    if args.token_file:
        args.token_file.parent.mkdir(parents=True, exist_ok=True)
        if not args.token_file.exists():
            args.token_file.write_text(secrets.token_urlsafe(32))
            args.token_file.chmod(0o600)
        token = args.token_file.read_text().strip()
        if len(token) < 24:
            parser.error('Channel token is too short')
    apk = args.apk.resolve()
    digest = hashlib.sha256(apk.read_bytes()).hexdigest()
    size = apk.stat().st_size
    suffix = '?token=' + token if token else ''
    manifest = json.dumps({'version_code': args.version_code, 'version_name': args.version_name,
        'size': size, 'sha256': digest, 'url': '/Neural.apk' + suffix}).encode()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            url = urlsplit(self.path)
            if token and not secrets.compare_digest(parse_qs(url.query).get('token', [''])[0], token):
                self.send_error(403)
                return
            if url.path == '/channel.json':
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(manifest)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(manifest)
            elif url.path == '/Neural.apk':
                self.send_response(200)
                self.send_header('Content-Type', 'application/vnd.android.package-archive')
                self.send_header('Content-Length', str(size))
                self.end_headers()
                try:
                    with apk.open('rb') as source:
                        while chunk := source.read(65536):
                            self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    pass
            else:
                self.send_error(404)

        def log_message(self, fmt, *values):
            # URLs may contain a private channel token.
            pass

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f'Update channel listening on {args.host}:{args.port} · version {args.version_name}', flush=True)
    print('No orchestrator connection required.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
