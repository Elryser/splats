"""addstr.apply({key: [fr,en,de,es,it,nl,ja,ko,ru,zh-CN,zh-TW]}, remove=[...]) : same keys in the 11 dictionaries."""
import json
ROOT = "/home/claude/splats/app/ui/i18n/"
LANGS = ["fr", "en", "de", "es", "it", "nl", "ja", "ko", "ru", "zh-CN", "zh-TW"]
def apply(T, remove=()):
    for i, l in enumerate(LANGS):
        p = f"{ROOT}{l}.json"; d = json.load(open(p))
        for k, vals in T.items():
            assert len(vals) == 11, (k, len(vals))
            *path, leaf = k.split("."); o = d
            for q in path: o = o.setdefault(q, {})
            o[leaf] = vals[i]
        for k in remove:
            *path, leaf = k.split("."); o = d
            for q in path: o = o.get(q, {})
            o.pop(leaf, None)
        open(p, "w").write(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
    print("ok", len(T), "keys", len(remove), "removed")
