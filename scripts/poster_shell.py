"""Upgrade the legacy poster shell, leaving its compressed SVG and tables intact."""
import re
from pathlib import Path


TOOLBAR = '''<header class="poster-toolbar" aria-label="海报工具"><!--poster-actions--><fieldset class="zoom"><legend>海报缩放</legend><label><input type="radio" name="view" id="fit">全图</label><label><input type="radio" name="view" id="native" checked>原尺寸</label><label><input type="radio" name="view" id="large">放大 2 倍</label><!--poster-custom-zoom--></fieldset><a href="literature_sources.html">文献依据</a></header>'''

STYLE = '''
:root{--bar-size:3.25rem;scroll-padding-top:var(--bar-size)}
body{position:relative;margin:0}
.poster-toolbar{position:fixed;inset:0 0 auto;z-index:10;display:flex;align-items:center;gap:.8em;height:var(--bar-size);box-sizing:border-box;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;padding:0 .85rem;border-bottom:1px solid #c4d4c9;background:#fff;box-shadow:0 2px 8px #19362717;color:#233c2e;font:15px/1.35 system-ui,sans-serif;white-space:nowrap}
.poster-toolbar>*{flex:none}.poster-toolbar nav,.zoom,.free-scale{display:flex;align-items:center;gap:.7em}.zoom{min-width:0;margin:0;padding:0;border:0}.zoom legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.zoom label,.zoom button{cursor:pointer}.zoom input{accent-color:#17643c}.poster-toolbar a{display:inline-block;padding:.3em .1em;color:#074e36;text-underline-offset:.16em}.poster-toolbar :focus-visible{outline:2px solid #167e55;outline-offset:1px}.free-scale input{font:inherit;width:5.5em;padding:.15em .3em}.free-scale button{font:inherit;padding:.15em .5em}
/* Anchor the unscaled box in the negative quadrant. Only the visible scaled
   rectangle contributes positive scroll extent, including when shrinking. */
@media screen{body>main.poster{--poster-scale:1;position:absolute;right:100%;bottom:calc(0px - var(--bar-size));width:3220px;padding:70.84px 0 57.96px;transform-origin:0 0;transform:translate(100%,100%) scale(var(--poster-scale))}body:has(#fit:checked)>main.poster{--poster-scale:calc(100vw / 3220px)}body:has(#large:checked)>main.poster{--poster-scale:2}body:has(#free-scale:checked)>main.poster{--poster-scale:calc(var(--poster-percent,100) / 100)}}
@media(max-width:600px){.poster-toolbar{font-size:14px;gap:.65em;padding-inline:.6rem}.poster-toolbar nav,.zoom,.free-scale{gap:.55em}}
@media print{.poster-toolbar{display:none}body>main.poster{position:relative;width:3220px;padding:70.84px 0 57.96px;margin:0;zoom:calc(100vw / 3220px)}}
'''


def balance_columns(page):
    # End the SVG viewport at the bottom edge of the printed category band.
    page = page.replace('class="matrix" viewBox="0 0 1400 1450"',
                        'class="matrix" viewBox="0 0 1400 1440.72"')
    page = page.replace('aspect-ratio:1400/1450;margin-left:-2%',
                        'aspect-ratio:1400/1440.72;margin:.5cqw 0 0')
    # Give the six auto-sized tracks equal shares of the spare column height.
    # Tables still size their own rows from content, including corrected text.
    if '.right-column .pt-clin{height:100%}' not in page:
        page = page.replace('.right-column{display:grid;gap:.45cqw}',
            '.right-column{display:grid;gap:.45cqw;align-self:stretch;align-content:stretch}'
            '.right-top>.pt-clin-frame{align-self:stretch}'
            '.right-column .pt-clin{height:100%}')
    return page


def nest_category_notes(page):
    pattern = (r'<section class="guide two"><p>11　(.*?)</p><p>12　(.*?)</p>'
               r'<ol>(.*?)</ol></section>')
    def render(match):
        note11, note12, categories = match.groups()
        if categories.count('<li>') != 12:
            raise ValueError('Expected twelve drug categories in note 12')
        return (f'<section class="guide two"><ol class="poster-notes" start="11">'
                f'<li>{note11}</li><li>{note12}<ol class="category-subitems">'
                f'{categories}</ol></li></ol></section>')
    page, count = re.subn(pattern, render, page, flags=re.S)
    if not count:
        if '<ol class="category-subitems">' not in page:
            raise ValueError('Unrecognized note 12 layout')
        return page
    css = ('.guide .poster-notes{margin:0;padding-inline-start:2.2em}'
           '.guide .poster-notes>li+li{margin-top:.5em}'
           '.guide .category-subitems{margin:.24em 0 0;padding-inline-start:2.4em;'
           'font-size:.95em;font-weight:inherit}'
           '.category-subitems>li::marker{content:"(" counter(list-item) ") "}')
    return page.replace('</style>', css+'</style>', 1)


def update_shell(page):
    if '<header class="poster-toolbar"' in page:
        return page
    start, end = page.index('<style>')+7, page.index('</style>')
    css = page[start:end]
    css = re.sub(r'\.pending[^{}]*\{[^{}]*\}', '', css)
    old_toolbar = css.index('.zoom{margin:0;')
    end_toolbar = css.index('.poster{aspect-ratio:auto;', old_toolbar)
    css = css[:old_toolbar]+css[end_toolbar:]
    css = css.replace('.zoom{align-items:center}', '')
    body = re.fullmatch(r'<body><fieldset class="zoom">.*?</fieldset><div class="view-window"[^>]*>(<main class="poster">.*?</main>)</div><details class="pending">.*?</details></body></html>\s*',page[page.index('<body>'):],re.S)
    if not body:
        raise ValueError('Unrecognized legacy poster layout')
    return page[:start]+css+STYLE+page[end:page.index('<body>')]+'<body>'+TOOLBAR+body[1]+'</body></html>\n'


def finish_poster(page):
    title_open = '<div class="side-title"><span>《</span>'
    page = page.replace(title_open + '<span>1</span><span>1</span><span>3</span>',
                        title_open + '<span class="side-title-number">113</span>', 1)
    contact = '<a class="toolbar-contact" href="mailto:admin@shelter.red">联系邮箱：admin@shelter.red</a>'
    if contact not in page:
        page = page.replace('</header>', contact + '</header>', 1)
    number_style = '.side-title-number{writing-mode:vertical-rl;text-orientation:sideways;white-space:nowrap;font-variant-numeric:tabular-nums}'
    if number_style not in page:
        page = page.replace('</style>', number_style + '</style>', 1)
    # Keep the original intrinsic grid contribution. Enlarge the glyphs at
    # paint time and share the space the clinical table allocates to this row.
    title_fit = ('.right-top .side-title{align-self:stretch;justify-content:space-around}'
                 '.right-top .side-title>span{transform:scale(1.18)}')
    if title_fit not in page:
        page = page.replace('</style>', title_fit + '</style>', 1)
    page = page.replace('text-decoration:underline;text-decoration-thickness:.045em;text-underline-offset:.08em;',
                        'text-decoration:none;')
    link_style = '.pt-group a{text-decoration:none}'
    if link_style not in page:
        page = page.replace('</style>', link_style + '</style>', 1)
    return page


if __name__ == '__main__':
    import sys
    dest = Path(sys.argv[1])
    dest.write_text(finish_poster(nest_category_notes(balance_columns(update_shell(dest.read_text())))))
