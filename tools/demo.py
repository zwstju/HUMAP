import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
data={p.stem:json.loads(p.read_text('utf8')) for p in sorted((root/'web/public/fixture').glob('*.json'))}
assert data['manifest']['synthetic']
(root/'五人分工演示.html').write_text(Path(__file__).with_suffix('.html.in').read_text('utf8').replace('__DATA__',json.dumps(data,separators=(',',':'))),'utf8')
