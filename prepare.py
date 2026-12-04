"""Build site assets from the current poster. Run before wrangler deploy."""
from pathlib import Path
import json

site = Path(__file__).resolve().parent
source = site.parent
public = site / 'public'
public.mkdir(exist_ok=True)
data = json.loads((source/'injection_compat.json').read_text())
keys = ('meta','legend','supplemental_legend','categories','notes','special_notice','drugs','clinical','pairs','stats')
base = {k:data[k] for k in keys}
base['pending_index'] = {k:data['quality'][k] for k in ('diagonal_fields_for_review','list_rows_for_review','clinical_text_for_review')}
(public/'base.json').write_text(json.dumps(base,ensure_ascii=False,separators=(',',':')))
(public/'injection_compat.html').write_bytes((source/'injection_compat.html').read_bytes())
(public/'literature_sources.html').write_bytes((source/'literature_sources.html').read_bytes())
print(f'Prepared {len(base["drugs"])} drugs, {sum(len(t["items"]) for t in base["clinical"]["tables"])} clinical columns.')
