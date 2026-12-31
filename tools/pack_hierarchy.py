"""Make a portable local copy after npm run build. Never publish this HTML."""
import argparse
import base64
import gzip
import json
from pathlib import Path
import re


def pack(file):
    dist = Path(__file__).resolve().parents[1] / "web/dist"
    page = (dist / "index.html").read_text(encoding="utf8")
    def asset(match):
        return (dist / match[1].lstrip("/")).read_text(encoding="utf8")
    def script(match):
        return '<script type="module">' + asset(match).replace('</script', '<\\/script') + '</script>'
    page = re.sub(r'<script[^>]+src="([^"]+\.js)"[^>]*></script>', script, page)
    page = re.sub(r'<link[^>]+href="([^"]+\.css)"[^>]*>', lambda m: '<style>'+asset(m)+'</style>', page)
    tables = {}
    for sub in ("fixture", "real"):
        for src in sorted((dist / sub).rglob("*.json")):
            if not re.fullmatch(r'representatives|samples|levels|hierarchy|manifest|thumbnails|umap|tsne|humap-batches|(?:neighbors|quality)-(?:humap|tsne|umap)', src.stem):
                continue
            block = gzip.compress(src.read_bytes(), compresslevel=4, mtime=0)
            tables["/" + src.relative_to(dist).as_posix()] = base64.b64encode(block).decode()
    if not tables or 'src="/assets/' in page or 'href="/assets/' in page:
        raise ValueError("Expected a single-chunk Vite build and JSON data")
    payload = json.dumps(tables, separators=(",", ":")).replace('<', '\\u003c')
    page = page.replace('</head>', '<script>window.humapAssets='+payload+'</script></head>')
    file.parent.mkdir(exist_ok=True,parents=True)
    file.write_text(page,encoding="utf8")
    print(len(tables),"tables in",file)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    pack(parser.parse_args().output)
