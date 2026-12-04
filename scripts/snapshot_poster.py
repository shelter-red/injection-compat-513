"""Fetch and validate the merged poster before atomically replacing the snapshot."""
import http.client
import os
import re
import tempfile
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

SNAPSHOT = Path(__file__).resolve().parents[1] / 'snapshots' / 'injection_compat.html'
MIN_BYTES = 128 * 1024
MAX_BYTES = 16 * 1024 * 1024
CLINICAL_COLUMNS = (14, 21, 21, 20, 20, 18)


class PosterStructure(HTMLParser):
    def __init__(self):
        super().__init__()
        self.poster_count = 0
        self.in_poster = False
        self.matrix_count = 0
        self.tables = []
        self.table = None
        self.drug_rows = []
        self.clinical_cells = Counter()
        self.closed_html = False

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        classes = (attrs.get('class') or '').split()
        if tag in {'script', 'iframe', 'object', 'embed', 'base'} or any(k.startswith('on') for k in attrs):
            raise ValueError('响应包含静态海报以外的活动内容')
        if tag == 'main' and 'poster' in classes:
            self.in_poster = True
            self.poster_count += 1
        if not self.in_poster:
            return
        if tag == 'svg' and 'matrix' in classes:
            self.matrix_count += 1
        if tag == 'table':
            kind = 'left' if 'pt-left' in classes else 'clinical' if 'pt-clin' in classes else 'unknown'
            self.table = (kind, int(attrs.get('data-table', 0)))
            self.tables.append(self.table)
        if self.table and self.table[0] == 'left' and tag == 'tr' and 'data-seq' in attrs:
            self.drug_rows.append(int(attrs['data-seq']))
        if self.table and self.table[0] == 'clinical' and tag == 'td' and 'data-column' in attrs:
            self.clinical_cells[(self.table[1], int(attrs['data-column']))] += 1

    def handle_endtag(self, tag):
        if tag == 'table':
            self.table = None
        elif tag == 'main':
            self.in_poster = False
        elif tag == 'html':
            self.closed_html = True

    def validate(self):
        tables = [('left', n) for n in range(1, 5)] + [('clinical', n) for n in range(1, 7)]
        cells = {(n, c): 6 for n, count in enumerate(CLINICAL_COLUMNS, 1) for c in range(1, count + 1)}
        if (self.poster_count != 1 or self.matrix_count != 1 or not self.closed_html
                or sorted(self.tables) != sorted(tables) or self.drug_rows != list(range(198, 401))
                or self.clinical_cells != cells):
            raise ValueError('海报结构不完整，预期一个矩阵、203 个清单行和 114 个临床药品列')


def fetch(site):
    url = urlsplit(site)
    if (url.scheme != 'https' or not url.hostname or url.username is not None or url.password is not None
            or url.path not in ('', '/', '/ic513', '/ic513/') or url.query or url.fragment or any(ord(c) < 33 for c in site)):
        raise ValueError('POSTER_SITE_URL 应为 HTTPS 站点根地址或 /ic513 地址')
    connection = http.client.HTTPSConnection(url.hostname, url.port, timeout=20)
    try:
        connection.request('GET', url.path.rstrip('/') + '/export.html', headers={'Accept': 'text/html', 'Accept-Encoding': 'identity'})
        with connection.getresponse() as response:
            if response.status != 200:
                raise ValueError(f'导出返回 HTTP {response.status}')
            if response.headers.get_content_type() != 'text/html' or 'Content-Type' not in response.headers:
                raise ValueError('导出 MIME 应为 text/html')
            if response.headers.get_all('X-Poster-Export') != ['merged-html-v1']:
                raise ValueError('响应缺少正确的 X-Poster-Export 标记')
            length = response.getheader('Content-Length')
            if length is not None and not MIN_BYTES <= int(length) <= MAX_BYTES:
                raise ValueError('Content-Length 超出快照大小范围')
            body = response.read(MAX_BYTES + 1)
            if not MIN_BYTES <= len(body) <= MAX_BYTES or (length is not None and len(body) != int(length)):
                raise ValueError('快照大小异常或传输不完整')
            return body
    finally:
        connection.close()


def validated_bytes(body):
    text = body.decode('utf-8-sig').replace('\r\n', '\n').replace('\r', '\n').rstrip('\n') + '\n'
    if not re.match(r'\s*<!doctype\s+html\s*>', text, re.I) or not text.rstrip().lower().endswith('</html>'):
        raise ValueError('响应并非完整的 HTML5 文档')
    parser = PosterStructure()
    parser.feed(text)
    parser.close()
    parser.validate()
    return text.encode('utf-8')


def save(content, path=SNAPSHOT):
    if path.parent.is_symlink() or path.is_symlink():
        raise ValueError('快照路径必须是仓库内的普通文件路径')
    if path.exists() and path.read_bytes() == content:
        return False
    path.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        pending = Path(temp.name)
        try:
            temp.write(content)
            temp.flush()
            os.chmod(pending, 0o644)
            os.replace(pending, path)
        finally:
            pending.unlink(missing_ok=True)
    return True


if __name__ == '__main__':
    site = os.environ.get('POSTER_SITE_URL', '').strip()
    if site:
        updated = save(validated_bytes(fetch(site)))
        print('快照已更新。' if updated else '快照与导出内容一致。')
    else:
        print('未配置 POSTER_SITE_URL，跳过。')
