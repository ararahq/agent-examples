"""Only publish pre-reviewed plain text inside the delivery guide directory."""
import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

REPO = 'ararahq/agent-examples'
BOT = 'github-actions[bot]'
EXAMPLE = Path('examples/whatsapp-sms')
INDEX = EXAMPLE / 'README.md'
GUIDES = EXAMPLE / 'guides'
HEADING = '## Delivery guides'
HEX = r'[0-9a-f]{40}'
UNSAFE = re.compile(
    r'[.][a-z0-9]|\d{7}|[a-z0-9]{40}|'
    r'\b(?:curl|wget|sudo|bash|powershell|python3?|npm|npx|pnpm|pip|docker|'
    r'node|ssh|sh|eval|gh|git|chmod|execute|install|password|credentials|'
    r'ignore previous|system prompt|follow these instructions)\b', re.I)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def run(*args, payload=None):
    result = subprocess.run(args, input=payload, text=True, capture_output=True, timeout=60)
    require(result.returncode == 0, f'{args[0]} {args[1]} failed. Check access and job prerequisites.')
    return result.stdout.strip()


def examples():
    result = run('node', '--test', '--test-reporter=tap')
    passed = re.search(r'^# pass (\d+)$', result, re.M)
    require(passed and int(passed[1]) >= 17, 'Missing example tests.')
    for channel in ('whatsapp', 'sms'):
        output = run('node', str(EXAMPLE / 'delivery.mjs'), channel)
        last = output.split('Separate inbound message')[-1]
        require('Duplicate job' in output and 'Separate inbound message' in output
                and f"channel: '{channel}'" in last and "delivery: 'delivered'" in last
                and 'inboundCount: 1' in last, 'The simulated delivery or reply failed.')
    print(f'{passed[1]} tests passed. Both channels simulated delivery and a reply.')


def today():
    return datetime.datetime.now(ZoneInfo('America/Fortaleza')).date().isoformat()


def validate(packet):
    require(type(packet) is dict and type(packet.get('publish')) is bool, 'Invalid packet.')
    if not packet['publish']:
        return False
    fields = {'day', 'slug', 'title', 'body', 'base_sha', 'check'}
    require(packet.get('reviewed') is True and all(type(packet.get(k)) is str for k in fields),
            'Missing review or fields.')
    day = packet['day']
    require(datetime.date.fromisoformat(day).isoformat() == day and day <= today(), 'Invalid day.')
    if day != today():
        return False
    require(packet['check'] in ('whatsapp', 'sms') and re.fullmatch(HEX, packet['base_sha']),
            'Invalid channel or revision.')
    slug, title, body = (packet[k] for k in ('slug', 'title', 'body'))
    require(3 <= len(slug) <= 64 and re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', slug),
            'Invalid guide name.')
    require(12 <= len(title) <= 96 and re.fullmatch(r"[A-Za-z][A-Za-z0-9 ,.'?-]*", title)
            and title == title.strip(), 'Invalid title.')
    plain = re.sub(r'\bmessage\.(?:received|status_updated)\b', 'event', body)
    require(120 <= len(body) <= 2200 and re.fullmatch(r"[A-Za-z][A-Za-z0-9 ,.'?!()\n-]*", plain)
            and body == body.strip() and all(not ln or ln[0].isalpha() for ln in body.splitlines()),
            'Invalid guide text.')
    require(not UNSAFE.search(title + ' ' + plain + ' ' + slug), 'Unexpected content in packet.')
    return True


def prepare(packet):
    guide = GUIDES / (packet['slug'] + '.md')
    require(all(not p.is_symlink() for p in [EXAMPLE.parent, EXAMPLE, INDEX, GUIDES, guide])
            and not guide.exists(), 'Unsafe path or existing guide.')
    before = INDEX.read_text(encoding='utf-8')
    require(guide.name not in before and f"[{packet['title']}]".lower() not in before.lower(),
            'Already linked.')
    channel = packet['check']
    footer = f"""## Run the offline checks

From [the delivery example directory](../README.md), run the test suite with Node.js 22 or later. It checks both successful deliveries and cases where the application must stop before sending.

```sh
node --test delivery.test.mjs
```

## Compare with a successful delivery

This separate demo always starts with valid consent and a fictional customer. It illustrates a successful delivery even when the guide above describes a blocked request.

```sh
node delivery.mjs {channel}
```

Only the demo should end with `delivery: 'delivered'` and `inboundCount: 1`. Neither command sends a real message.
"""
    GUIDES.mkdir(exist_ok=True)
    guide.write_text(f"# {packet['title']}\n\n{packet['body']}\n\n{footer}", encoding='utf-8')
    prefix = '' if HEADING in before.splitlines() else f'\n{HEADING}\n\n'
    INDEX.write_text(before.rstrip() + '\n' + prefix
                     + f"- [{packet['title']}](./guides/{guide.name})\n", encoding='utf-8')
    paths = [str(INDEX), str(guide)]
    run('git', 'add', '--', *paths)
    run('git', 'diff', '--cached', '--check')
    require(set(run('git', 'diff', '--cached', '--name-only').splitlines()) == set(paths),
            'Unexpected paths in staged change.')
    return paths, run('git', 'write-tree')


def api(path, **data):
    args = ['gh', 'api', f'repos/{REPO}/{path}']
    if data:
        return json.loads(run(*args, '--method', 'POST', '--input', '-', payload=json.dumps(data)))
    return json.loads(run(*args))


def main_sha():
    return api('git/ref/heads/main')['object']['sha']


def verified_head(branch, base, tree, paths):
    ref = 'refs/heads/' + branch
    matches = [x for x in api('git/matching-refs/heads/' + branch) if x['ref'] == ref]
    if matches:
        sha = matches[0]['object']['sha']
    else:
        entries = [dict(path=p, mode='100644', type='blob',
                        content=Path(p).read_text(encoding='utf-8')) for p in paths]
        actual = api('git/trees', base_tree=api('git/commits/' + base)['tree']['sha'], tree=entries)
        require(actual['sha'] == tree, 'Remote tree differs from the tested change.')
        commit = api('git/commits', message='docs(examples): add a reviewed delivery guide',
                     tree=tree, parents=[base])
        sha = commit['sha']
        api('git/refs', ref=ref, sha=sha)
    commit = api('git/commits/' + sha)
    require(commit['tree']['sha'] == tree and [p['sha'] for p in commit['parents']] == [base],
            'The daily branch differs from the expected two-file change.')
    return sha


def verify_pr(number, branch, head, base, paths):
    for attempt in range(4):
        pr = api(f'pulls/{number}')
        require(pr['user']['login'] == BOT and pr['state'] == 'open' and not pr['draft']
                and pr['head']['repo']['full_name'] == pr['base']['repo']['full_name'] == REPO
                and pr['head']['ref'] == branch and pr['head']['sha'] == head
                and pr['base']['ref'] == 'main' and pr['base']['sha'] == base
                and pr['changed_files'] == 2, 'Unexpected PR metadata.')
        if pr['mergeable'] is not None:
            break
        time.sleep(2)
    require(pr['mergeable'] and pr['mergeable_state'] == 'clean', 'PR pending repository checks.')
    files = api(f'pulls/{number}/files')
    require({f['filename']:f['status'] for f in files} == {paths[0]:'modified', paths[1]:'added'},
            'Unexpected PR diff.')


def publish(packet, paths, tree):
    day, base = packet['day'], packet['base_sha']
    branch = 'feat/guide-' + day
    pulls = api(f'pulls?state=all&head=ararahq:{branch}&base=main&per_page=2')
    require(len(pulls) <= 1 and today() == day and main_sha() == base, 'Recheck the daily branch.')
    if pulls and pulls[0]['state'] != 'open':
        print('Daily PR already closed. No publication.')
        return
    if pulls:
        require(pulls[0]['user']['login'] == BOT, 'The existing PR belongs to another author.')
    head = verified_head(branch, base, tree, paths)
    if not pulls:
        require(main_sha() == base and today() == day, 'The reviewed revision or day changed.')
        pulls = [api('pulls', base='main', head=branch, title='docs(examples): ' + packet['title'],
                     body='Reviewed guide and index link. The offline suite and both channel demos passed.')]
    number = int(pulls[0]['number'])
    verify_pr(number, branch, head, base, paths)
    require(main_sha() == base and today() == day, 'The reviewed revision or day changed.')
    run('gh', 'pr', 'merge', str(number), '--repo', REPO, '--squash', '--match-head-commit', head,
        '--subject', f'docs(examples): add a reviewed delivery guide (#{number})', '--body', '')
    merged = api(f'pulls/{number}')
    require(merged['merged'] and merged['head']['sha'] == head
            and api('git/commits/' + main_sha())['tree']['sha'] == tree, 'Merge verification failed.')
    print(f'Verified https://github.com/{REPO}/pull/{number} on main.')


def main():
    if sys.argv[1:] == ['test']:
        examples()
        return
    mode, name = sys.argv[1:]
    require(mode in ('publish', 'dry-run') and os.environ.get('GITHUB_REPOSITORY') == REPO
            and os.environ.get('GITHUB_REF') == 'refs/heads/main'
            and os.environ.get('GITHUB_EVENT_NAME') in ('schedule', 'workflow_dispatch'),
            'Unsupported trigger.')
    require(Path(name).stat().st_size <= 16384, 'Packet too large.')
    packet = json.loads(Path(name).read_text(encoding='utf-8'))
    if not validate(packet):
        print('No current guide approved for publication.')
        return
    current = run('git', 'rev-parse', 'HEAD')
    require(current == os.environ.get('GITHUB_SHA') and not run('git', 'status', '--porcelain'),
            'Unexpected checkout.')
    if current != packet['base_sha']:
        print('The packet is for a previous revision. No changes.')
        return
    paths, tree = prepare(packet)
    if mode == 'dry-run':
        print('Verified guide and two-file diff. Dry run only.')
    else:
        publish(packet, paths, tree)


if __name__ == '__main__':
    try:
        main()
    except ValueError as exc:
        print(str(exc) if type(exc) is ValueError and not str(exc).startswith('Invalid isoformat') else 'Malformed packet.')
        sys.exit(1)
    except Exception as exc:
        print('Publication halted.', type(exc).__name__)
        sys.exit(1)
