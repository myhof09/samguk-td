"""Draft text with DeepSeek (API) or Qwen (local, free). Output goes to drafts/, never straight into the game.

    python tools/deepseek_gen.py tools/jobs/idle_banter.json [--provider qwen] [--model NAME] [--dry-run]

Job file (JSON):
    name        output file prefix
    provider    "deepseek" (default) or "qwen"
    model       optional; else DEEPSEEK_MODEL / QWEN_MODEL
    system      who the writer is: game, tone, rules
    task        what one batch writes; {n} is the batch's item count, {inputs} its input slice
    item        what one item is, e.g. "a string" or '{"hero": str, "line": str}'
    count       generate mode: how many items in all
    inputs      transform mode instead of count: one output item per input (translations, rewrites)
    batch_size  items per request (default 10)
    temperature default 1.0

Settings come from the environment or the repo's .env (gitignored; the key is never printed):
    DEEPSEEK_API_KEY, DEEPSEEK_MODEL (deepseek-flash), DEEPSEEK_BASE_URL (https://api.deepseek.com),
    DEEPSEEK_PRICE_HIT, DEEPSEEK_PRICE_MISS, DEEPSEEK_PRICE_OUT (USD per 1M tokens; unset = cost not computed),
    QWEN_BASE_URL (http://localhost:11434/v1, Ollama), QWEN_MODEL (qwen3:8b)

Every run appends tokens and cost to drafts/cost_log.jsonl.
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DRAFTS = ROOT / 'drafts'
RETRY_HTTP = {408, 409, 429, 500, 502, 503, 504}
TRIES = 5


def load_env():
    """The repo's .env fills what the environment doesn't already set."""
    env = ROOT / '.env'
    if not env.exists():
        return
    for line in env.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def provider_config(name, model):
    if name == 'deepseek':
        key = os.environ.get('DEEPSEEK_API_KEY')
        if not key:
            sys.exit('DEEPSEEK_API_KEY is not set (put it in .env)')
        price = [os.environ.get(f'DEEPSEEK_PRICE_{p}') for p in ('HIT', 'MISS', 'OUT')]
        return {
            'url': os.environ.get('DEEPSEEK_BASE_URL', 'https://api.deepseek.com').rstrip('/') + '/chat/completions',
            'key': key,
            'model': model or os.environ.get('DEEPSEEK_MODEL', 'deepseek-flash'),
            'price': [float(p) for p in price] if all(price) else None,
        }
    if name == 'qwen':
        return {
            'url': os.environ.get('QWEN_BASE_URL', 'http://localhost:11434/v1').rstrip('/') + '/chat/completions',
            'key': None,
            'model': model or os.environ.get('QWEN_MODEL', 'qwen3:8b'),
            'price': [0.0, 0.0, 0.0],
        }
    sys.exit(f'unknown provider: {name}')


def post(cfg, body):
    headers = {'Content-Type': 'application/json'}
    if cfg['key']:
        headers['Authorization'] = 'Bearer ' + cfg['key']
    req = urllib.request.Request(cfg['url'], json.dumps(body).encode('utf-8'), headers)
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read().decode('utf-8'))


def parse_items(text, want):
    """The reply is {"items": [...]}; models sometimes wrap it in prose or a code fence."""
    a, b = text.find('{'), text.rfind('}')
    if a < 0 or b < a:
        raise ValueError('no JSON object in reply')
    items = json.loads(text[a:b + 1]).get('items')
    if not isinstance(items, list):
        raise ValueError('reply has no "items" list')
    if want is not None and len(items) != want:
        raise ValueError(f'expected {want} items, got {len(items)}')
    return items


def ask(cfg, job, messages, want, usage):
    """One batch with retries: network errors, busy servers and malformed replies try again."""
    body = {'model': cfg['model'], 'messages': messages, 'temperature': job.get('temperature', 1.0)}
    if cfg['key']:
        body['response_format'] = {'type': 'json_object'}
    for attempt in range(1, TRIES + 1):
        try:
            reply = post(cfg, body)
            u = reply.get('usage') or {}
            hit = u.get('prompt_cache_hit_tokens', 0)
            usage['hit'] += hit
            usage['miss'] += u.get('prompt_cache_miss_tokens', u.get('prompt_tokens', 0) - hit)
            usage['out'] += u.get('completion_tokens', 0)
            usage['requests'] += 1
            return parse_items(reply['choices'][0]['message']['content'], want)
        except urllib.error.HTTPError as e:
            if e.code not in RETRY_HTTP:
                raise SystemExit(f'HTTP {e.code}: {e.read().decode("utf-8", "replace")[:300]}')
            why = f'HTTP {e.code}'
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            why = f'network: {getattr(e, "reason", e)}'
        except (ValueError, KeyError, IndexError) as e:
            why = f'bad reply: {e}'
        if attempt == TRIES:
            raise SystemExit(f'gave up after {TRIES} tries ({why})')
        wait = 2 ** attempt
        print(f'  retry {attempt}/{TRIES - 1} in {wait}s ({why})', file=sys.stderr)
        time.sleep(wait)


def batches(job):
    size = job.get('batch_size', 10)
    if 'inputs' in job:
        xs = job['inputs']
        for i in range(0, len(xs), size):
            yield xs[i:i + size]
    else:
        left = job['count']
        while left > 0:
            yield min(size, left)
            left -= size


def run(job, cfg, dry):
    system = job['system'] + (
        f'\n\nReply with JSON only, no prose: {{"items": [...]}}, where each item is {job.get("item", "a string")}.')
    items, usage = [], {'requests': 0, 'hit': 0, 'miss': 0, 'out': 0}
    for k, batch in enumerate(batches(job), 1):
        if isinstance(batch, list):
            n, task = len(batch), job['task'].replace('{inputs}', json.dumps(batch, ensure_ascii=False))
        else:
            n, task = batch, job['task']
            if items:  # later batches see what exists, so they don't repeat it
                task += '\n\nAlready written, do not repeat or paraphrase:\n' + '\n'.join(
                    json.dumps(x, ensure_ascii=False) for x in items)
        task = task.replace('{n}', str(n))
        messages = [{'role': 'system', 'content': system}, {'role': 'user', 'content': task}]
        if dry:
            print(json.dumps(messages, ensure_ascii=False, indent=1))
            continue
        print(f'  batch {k}: {n} items', file=sys.stderr)
        items += ask(cfg, job, messages, n, usage)
    return items, usage


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('job')
    ap.add_argument('--provider')
    ap.add_argument('--model')
    ap.add_argument('--dry-run', action='store_true', help='print the requests, send nothing')
    a = ap.parse_args()
    job = json.loads(Path(a.job).read_text(encoding='utf-8'))
    if ('count' in job) == ('inputs' in job):
        sys.exit('job needs exactly one of "count" or "inputs"')
    load_env()
    provider = a.provider or job.get('provider', 'deepseek')
    if a.dry_run:
        run(job, {'key': None, 'model': a.model or job.get('model') or provider}, True)
        return
    cfg = provider_config(provider, a.model or job.get('model'))

    start = time.time()
    items, usage = run(job, cfg, False)
    p = cfg['price']
    usd = None if p is None else round((usage['hit'] * p[0] + usage['miss'] * p[1] + usage['out'] * p[2]) / 1e6, 6)

    DRAFTS.mkdir(exist_ok=True)
    stamp = datetime.now().strftime('%Y%m%d-%H%M%S')
    out = DRAFTS / f'{job["name"]}_{stamp}.json'
    out.write_text(json.dumps({'job': job['name'], 'provider': provider, 'model': cfg['model'], 'created': stamp,
                               'items': items}, ensure_ascii=False, indent=1), encoding='utf-8')
    with (DRAFTS / 'cost_log.jsonl').open('a', encoding='utf-8') as f:
        f.write(json.dumps({'time': stamp, 'job': job['name'], 'provider': provider, 'model': cfg['model'],
                            **usage, 'usd': usd, 'seconds': round(time.time() - start, 1)}) + '\n')
    print(f'{len(items)} items -> {out.relative_to(ROOT)}  ({usage["requests"]} requests, '
          f'{usage["hit"]}+{usage["miss"]} in, {usage["out"]} out, '
          f'{"$" + format(usd, ".4f") if usd is not None else "cost: set DEEPSEEK_PRICE_*"})')


if __name__ == '__main__':
    main()
