"""Apply the reviewed single-hop inference manifest to the site's export baseline."""
import json
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]


def regroup(groups, partner, color):
    groups['dark_pending'].remove(partner)
    if not groups['dark_pending']:
        del groups['dark_pending']
    values = groups.setdefault(color, [])
    assert partner not in values
    values.append(partner)
    values.sort()


def apply(base, decisions):
    pairs = {(p['a'], p['b']): p for p in base['pairs'] if p['color'] == 'dark_pending' or p.get('basis') == 'print_group_inference'}
    anchors = {(p['a'], p['b']): p for p in base['pairs'] if p.get('basis') == 'literature'}
    conflicts = {tuple(k) for k in decisions['conflicts']}
    drugs = {d['seq']:d for d in base['drugs']}
    seen = set()
    for candidate in decisions['candidates']:
        a,b = candidate['pair']
        pair = (a,b)
        rows = candidate['supporting_rows']
        n = candidate['possible_printed_legend']
        assert a < b and pair not in conflicts and pair not in anchors and pair not in seen
        assert n in (5,6) and rows and all(r in pair and r >= 198 for r in rows)
        seen.add(pair)
        anchor_pairs = set()
        for row in rows:
            members = set(drugs[row]['printed_dark_partners'])
            assert (b if row==a else a) in members
            for ref in decisions['anchor_ids_by_row'][str(row)]:
                anchor = tuple(sorted((row,ref)))
                assert ref in members and anchors[anchor]['legend_id'] == n
                anchor_pairs.add(anchor)
        assert anchor_pairs
        p = pairs[pair]
        if p.get('basis') == 'print_group_inference':
            assert p['legend_id']==n and p['supporting_rows']==rows
            continue
        legend = next(e for e in base['legend'] if e['id']==n)
        color = legend['color']
        for who,partner in ((a,b),(b,a)):
            drug = drugs[who]
            regroup(drug['compat'],partner,color)
            if partner in drug['declared'].get('dark_pending',[]):
                regroup(drug['declared'],partner,color)
            drug.setdefault('group_inference',{})[str(partner)] = n
        p.update(color=color, legend_id=n, label=legend['name'], basis='print_group_inference',
                 poster_legend_id=None, supporting_rows=rows, anchor_pairs=sorted(map(list,anchor_pairs)),
                 source_anchor=f'literature_sources.html#g{a}-{b}')
    for row, members in decisions.get('single_marker_review', {}).items():
        r = int(row)
        assert sorted(drugs[r]['printed_dark_partners']) == sorted(members)
        assert sorted(drugs[r]['declared']['dark_pending']) == sorted(members)
    assert len(seen)==283
    assert all(pairs[k]['color']=='dark_pending' for k in conflicts)
    return base


if __name__ == '__main__':
    path = SITE/'public/base.json'
    base = json.loads(path.read_text())
    decisions = json.loads((SITE/'scripts/print-group-decisions.json').read_text())
    apply(base, decisions)
    path.write_text(json.dumps(base,ensure_ascii=False,separators=(',',':')))
