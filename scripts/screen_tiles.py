"""Bake screen-resolution tiles for ordinary solid dots; keep vector print/zoom paths."""
from pathlib import Path
import base64, math, re, struct, sys, zlib
from collections import defaultdict


def png(rows, width, height):
    def chunk(kind, payload):
        return struct.pack('>I',len(payload)) + kind + payload + struct.pack('>I',zlib.crc32(kind+payload))
    # Sub filter repeated RGBA samples before DEFLATE.
    scanlines=bytearray()
    for row in rows:
        scanlines.append(1)
        scanlines.extend((v-(row[i-4] if i>=4 else 0))&255 for i,v in enumerate(row))
    header=struct.pack('>IIBBBBB',width,height,8,6,0,0,0)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(scanlines,9))+chunk(b'IEND',b'')


def add_tiles(page):
    if 'data-static-band=' in page:return page
    scale=2
    bands=defaultdict(list)
    def collect(m):
        band,color,points=m.groups()
        bands[int(band)].extend((float(x),float(y),bytes.fromhex(color)) for x,y in re.findall(r'M([\d.]+) ([\d.]+)h0',points))
        return m.group().replace(' d="',' data-blit="1" d="',1)
    page=re.sub(r'<path data-dot-band="(\d+)" data-ink="\w+" fill="none" stroke="#([\da-fA-F]{6})"[^>]*? d="([^"]+)"/>',collect,page)
    if not bands:raise ValueError('run compact-matrix.mjs before generating tiles')
    tiles=[]
    for band,points in bands.items():
        top=math.floor(min(y for x,y,rgb in points)-3);width=math.ceil(max(x for x,y,rgb in points)+3);height=math.ceil(max(y for x,y,rgb in points)+3)-top
        rows=[bytearray(width*scale*4) for y in range(height*scale)]
        for x,y,rgb in points:
            x*=scale;y=(y-top)*scale;radius=2.14*scale
            for j in range(int(y-radius-.5),math.ceil(y+radius+.5)):
                for i in range(int(x-radius-.5),math.ceil(x+radius+.5)):
                    alpha=round(255*min(1,max(0,radius+.5-math.hypot(i+.5-x,j+.5-y))))
                    if alpha:rows[j][4*i:4*i+4]=rgb+bytes([alpha])
        image=base64.b64encode(png(rows,width*scale,height*scale)).decode('ascii')
        tiles.append(f'<image data-static-band="{band}" x="0" y="{top}" width="{width}" height="{height}" href="data:image/png;base64,{image}"/>')
    css='[data-static-band]{display:none}@media screen{@container (max-width:6440px){[data-static-band]{display:block}[data-blit]{display:none}}}'
    return page.replace('<path data-dot-band=', ''.join(tiles)+'<path data-dot-band=',1).replace('</style>',css+'</style>',1).replace("default-src 'none';", "default-src 'none'; img-src data:;",1)

if __name__=='__main__':
    path=Path(sys.argv[1]);path.write_text(add_tiles(path.read_text()))
