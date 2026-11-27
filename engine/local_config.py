"""Only read the four local settings documented in .env.example. Never evaluate shell code."""
import os


def load_local_config(file):
    if not file.is_file():
        return
    allowed = {"CLAYCUE_MODEL_URL", "CLAYCUE_MODEL_ID", "CLAYCUE_API_KEY", "CLAYCUE_BLENDER"}
    for line in file.read_text(encoding="utf-8-sig").splitlines():
        if not line.strip() or line.lstrip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key, value = key.strip(), value.strip()
        if key not in allowed or not value:
            continue
        if len(value) > 1 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        os.environ.setdefault(key, value)
