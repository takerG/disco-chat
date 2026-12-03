"""Verify the checked-in excerpts against the supplied PDF. Requires pypdf."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path

from pypdf import PdfReader

HERE = Path(__file__).resolve().parent
PDF_SHA256 = "25651e20c7460406a04452e75719d46223301924013d8843780838b9af02ff3e"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def compact(text):
    return "".join(text.split())


def source_slice(lines, bounds):
    start, end = bounds
    require(1 <= start <= end <= len(lines), f"Invalid physical line range {bounds}")
    return "\n".join(lines[start - 1:end])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    args = parser.parse_args()
    with args.pdf.open("rb") as fp:
        digest = hashlib.sha256(fp.read()).hexdigest()
    require(digest == PDF_SHA256, "This dataset references a different PDF revision")
    reader = PdfReader(args.pdf)
    queries = json.loads((HERE / "queries.json").read_text(encoding="utf-8"))
    refs = json.loads((HERE / "references.json").read_text(encoding="utf-8"))
    ids = [q["id"] for q in queries]
    require(all(set(q) == {"id", "query"} for q in queries), "Query contains scoring metadata")
    require(len(set(ids)) == len(ids) and ids == [r["id"] for r in refs], "Unpaired or duplicate IDs")
    require(len({q["query"] for q in queries}) == len(ids), "Duplicate input")

    skills = {}
    for path in (HERE.parents[2] / "personas").glob("*.json"):
        data = json.loads(path.read_text(encoding="utf-8"))
        for skill in data if isinstance(data, list) else [data]:
            skills[skill["displayName"]] = skill["id"]

    pages = {}
    counts = Counter()
    seen_roles = Counter()
    for query, ref in zip(queries, refs):
        key, track, source = ref["id"], ref["track"], ref["source"]
        page = source["page"]
        if page not in pages:
            pages[page] = reader.pages[page - 1].extract_text().splitlines()
        lines = pages[page]
        start, end = source["query_lines"], source["answer_lines"]
        require(start[1] + 1 == end[0], key + " skips source lines between scene and reply")
        require(compact(query["query"]) == compact(source_slice(lines, start)), key + " input differs")
        expected = ref["expected"]
        actual = []
        for voice in expected:
            name = voice["speaker"]
            require(re.split(r"[【(（]", voice["source_label"])[0] == name, key + " label differs")
            require(voice["skill_id"] == skills.get(name), key + " skill ID differs")
            require((track == "object") == (name not in skills), key + " speaker class differs")
            actual.append(voice["source_label"] + " — " + voice["text"])
        if track == "quiet":
            require(not expected, key + " quiet item requests cards")
            actual.append(ref["next_game_reply"])
        require(compact("\n".join(actual)) == compact(source_slice(lines, end)), key + " reference differs")
        require(end[1] < len(lines) and "—" in lines[end[1]], key + " unclear end of source turn")
        if track in ("skill", "chorus", "over-cap"):
            following = re.split(r"[【(（—]", lines[end[1]])[0].strip()
            require(following not in skills, key + " omits a following skill")
            require(all(v["speaker"] not in query["query"] for v in expected), key + " names the target skill")
        sizes = {"skill": 1, "chorus": 2, "over-cap": 4, "object": 1, "quiet": 0}
        require(len(expected) == sizes[track], key + " unexpected reference count")
        if track == "skill":
            seen_roles[expected[0]["skill_id"]] += 1
        counts[track] += 1
    require(seen_roles == Counter({key: 2 for key in skills.values()}), "Unbalanced single-skill coverage")
    require(counts == {"skill": 48, "chorus": 4, "over-cap": 1, "quiet": 4, "object": 2}, "Coverage differs")
    print(f"Verified {len(refs)} adjacent excerpt pairs on {len(pages)} PDF pages, covering {len(skills)} skills.")


if __name__ == "__main__":
    main()
