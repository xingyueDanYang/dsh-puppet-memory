# -*- coding: utf-8 -*-
# 2026-12-29: 图片比对的 dHash 助手（Pillow）。stdin: {"paths": [...]} → stdout: {"results":[{ok,path,width,height,dhash,error?}]}
import sys, json
try:
    from PIL import Image
    _LANCZOS = getattr(getattr(Image, 'Resampling', Image), 'LANCZOS')
except Exception as e:
    sys.stdout.buffer.write(json.dumps({'error': str(e)[:200], 'results': []}, ensure_ascii=False).encode('utf-8')); sys.exit(0)

def dhash(im):
    g = im.convert('L').resize((9, 8), _LANCZOS)
    px = g.tobytes()
    bits = 0
    for y in range(8):
        row = px[y * 9:(y + 1) * 9]
        for x in range(8):
            bits = (bits << 1) | (1 if row[x] > row[x + 1] else 0)
    return bits

def main():
    try:
        req = json.loads(sys.stdin.buffer.read().decode('utf-8', 'replace'))
    except Exception as e:
        sys.stdout.buffer.write(json.dumps({'error': 'bad request: ' + str(e)[:120], 'results': []}, ensure_ascii=False).encode('utf-8')); return
    out = []
    for p in (req.get('paths') or []):
        try:
            with Image.open(p) as im:
                im.seek(0)
                w, h = im.size
                dv = dhash(im)
            out.append({'ok': True, 'path': p, 'width': int(w), 'height': int(h), 'dhash': format(dv, '016x')})
        except Exception as e:
            out.append({'ok': False, 'path': p, 'error': str(e)[:120]})
    sys.stdout.buffer.write(json.dumps({'results': out}, ensure_ascii=False).encode('utf-8'))

if __name__ == '__main__':
    main()
