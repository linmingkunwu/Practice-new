#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""English Vocabulary Lab —— 真实 Gemini 视觉识别测试（第二阶段 / 第三阶段验收取证）

对用户提供的真实《华研外语 专四词汇 8000》扫描页发出**真实** Gemini API 请求。
- 提示词从 src/textbook-engine.js 的 TB_OCR_PROMPT 常量提取，保证与应用使用的完全一致。
- API Key 从用户凭证文件读取，不硬编码、不写入任何输出文件（只记录前缀与长度）。
- 不使用 Mock / Stub / 固定文本 / 模拟响应。请求失败时如实记录真实错误并标 BLOCKED。
- 完整原始模型返回逐页落盘，供人工核对与验收指标复算。

用法：
  python tools/gemini_real_test.py
  python tools/gemini_real_test.py --endpoint https://your-proxy/v1beta --model gemini-2.5-flash
  python tools/gemini_real_test.py --split-columns --pages 6,10
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE = os.path.join(ROOT, 'src', 'textbook-engine.js')
PAGES_DIR = os.path.join(ROOT, 'test-shots', 'real-book')
OUT_DIR = os.path.join(ROOT, 'test-shots', 'gemini-raw')

DEFAULT_KEY_FILE = r"C:\Users\琳珉琨珸\Desktop\重要\google dictation.txt"
DEFAULT_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta'
DEFAULT_MODEL = 'gemini-2.5-flash'
DEFAULT_PAGES = [4, 5, 6, 10, 20, 50]


def load_prompt():
    """从应用源码提取提示词；提取失败或内容不完整则拒绝运行。"""
    with open(ENGINE, encoding='utf-8') as f:
        src = f.read()
    m = re.search(r'const TB_OCR_PROMPT = `([\s\S]*?)`;', src)
    if not m:
        raise SystemExit('BLOCKED: 无法从 src/textbook-engine.js 提取 TB_OCR_PROMPT')
    p = m.group(1)
    needed = ['pageType', 'originalOrder', 'partOfSpeech', 'chineseMeaning',
              'englishDefinition', 'needsReview', 'continuesToNextPage', 'vocabulary_lesson']
    if len(p) < 1200 or any(k not in p for k in needed):
        raise SystemExit('BLOCKED: 提取到的提示词不完整，拒绝继续（避免测试与应用使用不同提示词）')
    return p


def load_key(path):
    with open(path, encoding='utf-8') as f:
        k = f.read().strip()
    if not k:
        raise SystemExit('BLOCKED: 凭证文件为空')
    return k


def prep_images(page_no, split_columns, maxdim):
    """按应用内 IMG.downscale(dataUrl, 2600) 的等价方式准备 JPEG；可选左右栏裁切。"""
    from PIL import Image
    fp = os.path.join(PAGES_DIR, 'p%03d.jpg' % page_no)
    if not os.path.exists(fp):
        raise FileNotFoundError('缺少真实扫描页图像: ' + fp)
    im = Image.open(fp).convert('RGB')
    w, h = im.size
    if split_columns:
        mid, ov = w // 2, int(w * 0.03)
        parts = [('left', im.crop((0, 0, mid + ov, h))), ('right', im.crop((mid - ov, 0, w, h)))]
    else:
        parts = [('full', im)]
    out = []
    for tag, part in parts:
        pw, ph = part.size
        sc = min(1.0, maxdim / max(pw, ph))
        if sc < 1.0:
            part = part.resize((int(pw * sc), int(ph * sc)), Image.LANCZOS)
        buf = io.BytesIO()
        part.save(buf, format='JPEG', quality=90)
        out.append({
            'tag': tag,
            'b64': base64.b64encode(buf.getvalue()).decode('ascii'),
            'bytes': len(buf.getvalue()),
            'size': list(part.size),
            'original_size': [w, h],
        })
    return out


def make_opener():
    proxy = os.environ.get('https_proxy') or os.environ.get('HTTPS_PROXY')
    if proxy:
        return urllib.request.build_opener(
            urllib.request.ProxyHandler({'http': proxy, 'https': proxy})), proxy
    return urllib.request.build_opener(), None


def build_body(prompt, b64, extra_instruction=''):
    text = prompt + (('\n\n【补充】' + extra_instruction) if extra_instruction else '')
    return {
        'contents': [{
            'role': 'user',
            'parts': [
                {'text': text},
                {'inline_data': {'mime_type': 'image/jpeg', 'data': b64}},
            ],
        }],
        'generationConfig': {
            'temperature': 0,
            'responseMimeType': 'application/json',
            'maxOutputTokens': 16384,
        },
    }


def one_call(opener, url, key, body, timeout, max_retries):
    payload = json.dumps(body, ensure_ascii=False).encode('utf-8')
    last = None
    for attempt in range(1, max_retries + 1):
        req = urllib.request.Request(
            url, data=payload, method='POST',
            headers={'Content-Type': 'application/json', 'x-goog-api-key': key},
        )
        t0 = time.time()
        try:
            with opener.open(req, timeout=timeout) as r:
                raw = r.read().decode('utf-8', 'replace')
                return {
                    'ok': True, 'http': r.status, 'raw': raw,
                    'attempts': attempt, 'elapsedMs': int((time.time() - t0) * 1000),
                }
        except urllib.error.HTTPError as e:
            detail = e.read().decode('utf-8', 'replace')[:1500]
            last = {'ok': False, 'http': e.code, 'error': 'HTTP %s: %s' % (e.code, detail),
                    'attempts': attempt, 'elapsedMs': int((time.time() - t0) * 1000)}
            if (e.code == 429 or e.code >= 500) and attempt < max_retries:
                time.sleep(min(6, 1.5 * attempt))
                continue
            return last
        except Exception as e:
            last = {'ok': False, 'http': None,
                    'error': '%s: %s' % (type(e).__name__, str(e)[:500]),
                    'attempts': attempt, 'elapsedMs': int((time.time() - t0) * 1000)}
            if attempt < max_retries:
                time.sleep(min(6, 1.5 * attempt))
                continue
            return last
    return last or {'ok': False, 'error': 'unknown'}


def extract_model_text(raw):
    try:
        obj = json.loads(raw)
    except Exception:
        return '', None
    parts = ((obj.get('candidates') or [{}])[0].get('content') or {}).get('parts') or []
    text = ''.join(p.get('text', '') for p in parts if isinstance(p, dict))
    return text, obj.get('usageMetadata')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--key-file', default=DEFAULT_KEY_FILE)
    ap.add_argument('--endpoint', default=DEFAULT_ENDPOINT)
    ap.add_argument('--model', default=DEFAULT_MODEL)
    ap.add_argument('--pages', default=','.join(str(x) for x in DEFAULT_PAGES))
    ap.add_argument('--timeout', type=int, default=120)
    ap.add_argument('--retries', type=int, default=3)
    ap.add_argument('--maxdim', type=int, default=2600)
    ap.add_argument('--split-columns', action='store_true', help='按左右栏裁切分别请求（音标优化选项）')
    args = ap.parse_args()

    prompt = load_prompt()
    key = load_key(args.key_file)
    pages = [int(x) for x in args.pages.split(',') if x.strip()]
    opener, proxy = make_opener()
    base = args.endpoint.rstrip('/')
    url = '%s/models/%s:generateContent?key=%s' % (
        base, urllib.parse.quote(args.model, safe=''), urllib.parse.quote(key, safe=''))

    os.makedirs(OUT_DIR, exist_ok=True)
    summary = {
        'runAt': datetime.now(timezone.utc).isoformat(),
        'endpoint': args.endpoint, 'model': args.model,
        'keyFile': os.path.basename(args.key_file),
        'keyFingerprint': {'prefix': key[:3], 'length': len(key),
                           'sha256_8': hashlib.sha256(key.encode()).hexdigest()[:8]},
        'prompt': {'length': len(prompt), 'sha256_12': hashlib.sha256(prompt.encode()).hexdigest()[:12]},
        'pages': pages, 'splitColumns': args.split_columns, 'timeout': args.timeout,
        'proxy': proxy or '(none)',
        'note': '本脚本只发真实请求。失败项标 BLOCKED，绝不填充模拟结果。',
        'results': [],
    }

    for pno in pages:
        print('=== PDF p%03d ===' % pno, flush=True)
        try:
            images = prep_images(pno, args.split_columns, args.maxdim)
        except Exception as e:
            summary['results'].append({'page': pno, 'status': 'BLOCKED', 'error': str(e)})
            print('  BLOCKED: %s' % e, flush=True)
            continue

        for img in images:
            tag = img['tag']
            extra = ''
            if args.split_columns:
                extra = ('这一张是从双栏页面裁出的%s栏图像，只识别这一栏内的词条，'
                         'column 统一填 "%s"；不要识别另一栏内容。'
                         % ('左' if tag == 'left' else '右', tag))
            print('  准备图像: %s %s bytes=%d' % (tag, img['size'], img['bytes']), flush=True)
            print('  正在发送真实请求到 %s ...' % args.model, flush=True)
            r = one_call(opener, url, key, build_body(prompt, img['b64'], extra),
                         args.timeout, args.retries)
            stem = 'p%03d.%s' % (pno, tag) if args.split_columns else 'p%03d' % pno
            meta = {
                'page': pno, 'tag': tag, 'image': {k: img[k] for k in ('size', 'bytes', 'original_size')},
                'ok': r.get('ok'), 'http': r.get('http'), 'attempts': r.get('attempts'),
                'elapsedMs': r.get('elapsedMs'), 'error': r.get('error'),
                'status': 'PASS' if r.get('ok') else 'BLOCKED',
                'endpoint': args.endpoint, 'model': args.model,
            }
            if r.get('ok'):
                text, usage = extract_model_text(r['raw'])
                meta['usage'] = usage
                try:
                    parsed_resp = json.loads(r['raw'])
                    with open(os.path.join(OUT_DIR, stem + '.response.json'), 'w', encoding='utf-8') as f:
                        json.dump(parsed_resp, f, ensure_ascii=False, indent=1)
                except Exception:
                    with open(os.path.join(OUT_DIR, stem + '.response.txt'), 'w', encoding='utf-8') as f:
                        f.write(r['raw'])
                with open(os.path.join(OUT_DIR, stem + '.model-text.txt'), 'w', encoding='utf-8') as f:
                    f.write(text)
                meta['modelTextChars'] = len(text)
                print('  PASS: HTTP %s, 用时 %sms, 模型文本 %d 字符' %
                      (r.get('http'), r.get('elapsedMs'), len(text)), flush=True)
            else:
                print('  BLOCKED: %s' % r.get('error'), flush=True)
            with open(os.path.join(OUT_DIR, stem + '.meta.json'), 'w', encoding='utf-8') as f:
                json.dump(meta, f, ensure_ascii=False, indent=1)
            summary['results'].append(meta)

    with open(os.path.join(OUT_DIR, 'run-summary.json'), 'w', encoding='utf-8') as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)

    ok = sum(1 for x in summary['results'] if x.get('status') == 'PASS')
    bad = sum(1 for x in summary['results'] if x.get('status') == 'BLOCKED')
    print('\n=== SUMMARY === PASS=%d BLOCKED=%d 输出目录=%s' % (ok, bad, OUT_DIR), flush=True)
    if bad:
        errs = {}
        for x in summary['results']:
            if x.get('status') == 'BLOCKED':
                e = str(x.get('error') or '')[:160]
                errs[e] = errs.get(e, 0) + 1
        for e, n in errs.items():
            print('   BLOCKED x%d: %s' % (n, e), flush=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
