"""Validate Worldcraft RU/EN catalogs without compiling or starting the game."""

import json
import re
from collections import Counter
from pathlib import Path


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate translation key: {key}")
        result[key] = value
    return result


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)


def main():
    repo = Path(__file__).resolve().parents[1]
    root = repo / "mods/worldcraft"
    manifest = read_json(root / "manifest.json")
    if manifest["strings"] != "strings.en.json" or manifest["version"] != "0.5.1":
        raise ValueError("Expected the upstream catalog format and Worldcraft version 0.5.1")
    catalogs = {lang: read_json(root / f"strings.{lang}.json") for lang in ("ru", "en")}
    ru, en = catalogs["ru"], catalogs["en"]
    if ru.keys() != en.keys():
        raise ValueError(f"Catalog keys differ: {ru.keys() ^ en.keys()}")

    source = (repo / "src/core/Worldcraft.cpp").read_text(encoding="utf-8-sig")
    required_block = source.split('for (const auto* key : {', 1)[1].split('})', 1)[0]
    required = set(re.findall(r'"([a-z_.]+)"', required_block))
    if required != ru.keys():
        raise ValueError(f"Runtime keys differ from catalogs: {required ^ ru.keys()}")

    token_pattern = re.compile(r"\{[a-z_]+\}")
    for key in ru:
        for lang, words in catalogs.items():
            value = words[key]
            if not isinstance(value, str) or not value or len(value.encode("utf-8")) > 4096:
                raise ValueError(f"Invalid {lang} translation: {key}")
        if Counter(token_pattern.findall(ru[key])) != Counter(token_pattern.findall(en[key])):
            raise ValueError(f"Template placeholders differ: {key}")
        if re.search(r"[А-Яа-яЁё]", en[key]):
            raise ValueError(f"Untranslated Russian text in English catalog: {key}")

    for name, group in (("Treeman", "treeman"), ("Gorynych", "gorynych"), ("TrojanHorse", "transport")):
        data = read_json(root / group / "unit.json")
        if any(isinstance(value, str) for value in data.values()):
            raise ValueError(f"Presentation text remains in {group}/unit.json")
        source = (repo / "src/core" / f"{name}.cpp").read_text(encoding="utf-8-sig")
        keys = re.findall(r'worldcraft::text\("([a-z_.]+)"\)', source)
        if not keys or any(key not in ru for key in keys):
            raise ValueError(f"Unknown unit translation key in {name}.cpp")

    setup = (repo / "src/screens/Setup.cpp").read_text(encoding="utf-8-sig")
    for key in re.findall(r'"(setup_[a-z_]+)"', setup):
        if key not in ru:
            raise ValueError(f"Unknown setup translation key: {key}")
    for line in setup.splitlines():
        if '"' in line and re.search(r"[А-Яа-яЁё]", line.split("//", 1)[0]):
            raise ValueError("Hardcoded Russian text remains in game setup")

    identity = (repo / "src/core/ContentIdentity.cpp").read_text(encoding="utf-8-sig")
    packaging = (repo / "windows/installer/Build-Installer.py").read_text(encoding="utf-8-sig")
    for lang in catalogs:
        filename = f"strings.{lang}.json"
        if filename not in identity or filename not in packaging:
            raise ValueError(f"Catalog missing from content identity or installer validation: {filename}")
    cmake = (repo / "CMakeLists.txt").read_text(encoding="utf-8-sig")
    if "VERSION 0.5.1" not in cmake or 'manifest.at("version") != "0.5.1"' not in (
        repo / "src/core/Worldcraft.cpp"
    ).read_text(encoding="utf-8-sig"):
        raise ValueError("Engine, package and runtime versions differ")
    print(f"worldcraft_localization=ok; languages=ru,en; keys={len(ru)}; placeholders=matched")


if __name__ == "__main__":
    main()
