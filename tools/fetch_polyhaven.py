#!/usr/bin/env python3
"""Download Poly Haven assets listed in manifest.json. Stdlib only."""
import argparse, difflib, hashlib, json, sys, urllib.request
from pathlib import Path

API = "https://api.polyhaven.com"
UA = {"User-Agent": "SeasonJourneyGame/1.0"}
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets_raw"
TEX_MAPS = ("Diffuse", "nor_gl", "arm")

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()

def api(path):
    return json.loads(get(API + path))

def search(catalog, words):
    """Rank assets by how many words appear in id/name/tags/categories."""
    def score(item):
        aid, m = item
        text = " ".join([aid, m.get("name", "")] + m.get("tags", []) + m.get("categories", [])).lower()
        return (sum(w.lower() in text for w in words), m.get("download_count", 0))
    ranked = sorted(catalog.items(), key=score, reverse=True)
    return [aid for aid, m in ranked if score((aid, m))[0] > 0]

def pick_res(node, res):
    if res in node:
        return node[res]
    return node[sorted(node, key=lambda k: int(k.rstrip("k")))[0]]

def wanted_files(kind, aid, files, res):
    """Yield (destination, info) pairs."""
    base = OUT / kind / aid
    if kind == "hdris":
        info = pick_res(files["hdri"], res)["hdr"]
        yield base / f"{aid}.hdr", info
    elif kind == "textures":
        for name in TEX_MAPS:
            if name in files:
                formats = pick_res(files[name], res)
                ext = "jpg" if "jpg" in formats else next(iter(formats))
                yield base / f"{name}.{ext}", formats[ext]
    else:
        gltf = pick_res(files["gltf"], res)["gltf"]
        yield base / f"{aid}.gltf", gltf
        for rel, info in gltf.get("include", {}).items():
            yield base / rel, info

def download(dest, info):
    md5 = info.get("md5")
    if dest.exists() and (not md5 or hashlib.md5(dest.read_bytes()).hexdigest() == md5):
        return
    data = get(info["url"])
    if md5 and hashlib.md5(data).hexdigest() != md5:
        raise ValueError(f"checksum mismatch: {dest.name}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    print(f"  {dest.relative_to(OUT)}")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", default="2k")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--search", nargs="+", metavar=("TYPE", "WORD"), help="hdris|textures|models words...")
    args = ap.parse_args()
    if args.search:
        kind, words = args.search[0], args.search[1:]
        print("\n".join(search(api(f"/assets?t={kind}"), words)[:15]) or "no match")
        return
    manifest = json.loads((ROOT / "tools" / "manifest.json").read_text())
    problems, chosen = [], {}
    for kind, entries in manifest.items():
        catalog, taken = api(f"/assets?t={kind}"), []
        for e in entries:
            if isinstance(e, str):
                if e not in catalog:
                    problems.append(f"{kind}/{e}: not found, close: {difflib.get_close_matches(e, catalog, 3)}")
                    continue
                aid = e
            else:
                hits = [h for h in search(catalog, e["query"]) if h not in taken]
                if not hits:
                    problems.append(f"{kind}: no match for {e['query']}")
                    continue
                aid = hits[0]
                print(f"{e['query']} -> {aid}")
            taken.append(aid)
        chosen[kind] = taken
    for kind, ids in chosen.items():
        for aid in ids:
            print(f"[{kind}] {aid}")
            if args.dry_run:
                continue
            try:
                for dest, info in wanted_files(kind, aid, api(f"/files/{aid}"), args.res):
                    download(dest, info)
            except Exception as ex:
                problems.append(f"{kind}/{aid}: {ex}")
    OUT.mkdir(exist_ok=True)
    (OUT / "resolved.json").write_text(json.dumps(chosen, indent=2))
    if problems:
        print("\nPROBLEMS:\n" + "\n".join(problems))
        sys.exit(1)

if __name__ == "__main__":
    main()
