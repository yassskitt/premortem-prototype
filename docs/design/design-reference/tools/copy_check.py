#!/usr/bin/env python3
"""Pass 1: find prototype copy that is missing from the app.

Usage: python3 design-reference/tools/copy_check.py --app src [--app app] [--out design-reference/copy-report.md]

Reads design-reference/copy.json (every user-facing string per prototype screen),
searches the app's source files for each one, and writes a report of the strings
it could not find. Quotes, apostrophes, dashes and whitespace are normalised, and a
string with … (a value filled from data) matches when each fixed part is found.
"""
import argparse, json, os, re, sys

EXT = ('.ts', '.tsx', '.js', '.jsx', '.vue', '.svelte', '.html', '.md', '.mdx', '.json', '.astro', '.css')
SKIP = {'node_modules', '.git', 'dist', 'build', '.next', '.wrangler', 'design-reference', 'design-system', 'coverage'}

SAMPLE = re.compile(r"\b(Dana|Priya|Marcus|Sam|Ade|Jo|Kitt|Chris|Ortiz|Raman|Bell|Okafor|Tanaka|Lee|pricing|invoice|metering|billing|flat[- ]plan|usage-based|top[- ]20|Jan 15|Apr 1|Dec \d|PM-4F2K|churn|renewal|rollback|credits?)\b", re.I)

def norm(s):
    s = s.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    s = s.replace('—', '-').replace('–', '-').replace(' ', ' ').replace('&nbsp;', ' ')
    s = s.replace('&rsquo;', "'").replace('&apos;', "'").replace('&#39;', "'").replace('&quot;', '"').replace('&amp;', '&')
    s = s.replace("\\'", "'").replace('\\"', '"')
    return re.sub(r'\s+', ' ', s).strip().lower()

def main():
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap = argparse.ArgumentParser()
    ap.add_argument('--app', action='append', required=True, help='app source folder (repeatable)')
    ap.add_argument('--copy', default=os.path.join(here, 'copy.json'))
    ap.add_argument('--out', default=os.path.join(here, 'copy-report.md'))
    ap.add_argument('--screens', help='comma-separated screen names to check (default: all)')
    a = ap.parse_args()
    corpus = []
    for root in a.app:
        for d, dirs, files in os.walk(root):
            dirs[:] = [x for x in dirs if x not in SKIP]
            for f in files:
                if f.endswith(EXT):
                    try:
                        corpus.append(norm(open(os.path.join(d, f), encoding='utf-8', errors='ignore').read()))
                    except OSError:
                        pass
    text = '\n'.join(corpus)
    copy = json.load(open(a.copy, encoding='utf-8'))
    only = set(a.screens.split(',')) if a.screens else None
    lines = ['# Copy report', '', 'Strings from the prototype that were not found in the app source. A missing string usually means the element around it is missing too.', '']
    total = missing_total = 0
    for screen, strings in copy.items():
        if only and screen not in only:
            continue
        if screen.startswith('00-'):
            continue
        missing = []
        for s in strings:
            total += 1
            parts = [p for p in (norm(x) for x in s.split('…')) if len(p) >= 4]
            if not parts:
                continue
            if not all(p in text for p in parts):
                missing.append(s)
        ui = [m for m in missing if not SAMPLE.search(m)]
        sample = [m for m in missing if SAMPLE.search(m)]
        missing_total += len(ui)
        if ui or sample:
            lines += [f'## {screen} — {len(ui)} UI strings missing', ''] + [f'- [ ] {m}' for m in ui] + ['']
            if sample:
                lines += ['<details><summary>%d more look like sample data (names, the pricing example): expected to differ unless fixtures reuse it</summary>' % len(sample), ''] + [f'- {m}' for m in sample] + ['', '</details>', '']
    lines.insert(3, f'**{missing_total} UI strings missing** (of {total} checked, sample data counted separately).\n')
    open(a.out, 'w', encoding='utf-8').write('\n'.join(lines))
    print(f'{missing_total} UI strings missing of {total} checked -> {a.out}')

if __name__ == '__main__':
    main()
