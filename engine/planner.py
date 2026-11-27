"""Translate a user's brief into bounded, declarative geometry. No model code runs."""
import base64
import json
import math
import os
import re
from urllib import error, parse, request

from .modeling_program import validate_program

ZERO = [0, 0, 0]
ONE = [1, 1, 1]


def check(ok, message):
    if not ok:
        raise ValueError(message)


def fields(obj, required, optional=()):
    check(isinstance(obj, dict) and set(required) <= obj.keys() <= set(required) | set(optional), "提案字段与约定不符。")


def label(value, limit):
    check(isinstance(value, str) and 0 < len(value.strip()) <= limit, "名称或说明无效。")
    return value.strip()


def vector(value, n=3):
    check(isinstance(value, list) and len(value) == n and all(type(x) in (int, float) and math.isfinite(x) and abs(x) <= 1000 for x in value), "模型返回了无效坐标。")
    return value


def compile_plan(plan):
    fields(plan, ("title", "groups"), ("notes",))
    title = label(plan["title"], 100)
    notes = label(plan["notes"], 800) if plan.get("notes") else ""
    groups = plan["groups"]
    check(isinstance(groups, list) and 1 <= len(groups) <= 8, "每份提案需包含 1 至 8 组道具。")
    objects, total, triangles = [], 0, 0
    for i, g in enumerate(groups):
        fields(g, ("name", "position", "parts"), ("color",))
        color = g.get("color", "#aeb6b0")
        check(isinstance(color, str) and re.fullmatch(r"#[a-fA-F0-9]{6}", color), "颜色无效。")
        check(isinstance(g["parts"], list) and 1 <= len(g["parts"]) <= 96, "每组需要 1 至 96 个构件。")
        steps = []
        for j, part in enumerate(g["parts"]):
            fields(part, ("shape", "at"), ("rotate", "scale", "repeat"))
            step = {"id": "p%d" % (j + 1), "shape": part["shape"], "transform": {"position": part["at"], "rotation": part.get("rotate", ZERO), "scale": part.get("scale", ONE)}}
            if "repeat" in part:
                step["repeat"] = part["repeat"]
            steps.append(step)
        program = {"version": 1, "steps": steps}
        budget = validate_program(program)
        total += budget["instances"]
        triangles += budget["triangles"]
        objects.append({"id": "g%d" % (i + 1), "name": label(g["name"], 80), "color": color,
                        "transform": {"position": vector(g["position"]), "rotation": ZERO, "scale": ONE}, "program": program})
    check(total <= 512 and triangles <= 100000, "整份提案超出几何预算，请缩小搭景范围。")
    return {"title": title, "notes": notes, "objects": objects, "instances": total, "triangleLimit": triangles}


SYSTEM = """You build editable clay props for film blocking. Return one JSON object, no Markdown.
Never change actors, paths, camera cuts or existing props. Prefer concrete objects that read in silhouette.
Y points up; metres. Group.position is world XYZ. Part.at is local XYZ at the centre; place on the ground, not under it.
Use concise names and notes in the user's language. Up to 8 independently movable groups. No URLs, commands or scripts.
Example syntax, not a proposal to copy: {"title":"Bench","notes":"Beside the doorway","groups":[{"name":"Bench","position":[2,0,-1],"color":"#adb4ad","parts":[{"at":[0,0.48,0],"shape":{"op":"box","size":[1.6,0.09,0.48]}},{"at":[-0.55,0.22,0],"shape":{"op":"box","size":[0.12,0.44,0.36]},"repeat":{"count":2,"offset":[1.1,0,0]}}]}]}.
Shapes: box(size XYZ); cone(radiusBottom,radiusTop,depth,segments 3..32); sphere(radius,segments 4..32,rings 3..16);
extrude(polygon list of XZ pairs,offset XYZ with nonzero Y); sweep(section list of 2D pairs,path list of XYZ).
Parts can have rotate (XYZ radians), scale (XYZ positive), repeat (count 1..64, offset XYZ)."""


def settings(env=None):
    e = os.environ if env is None else env
    return (e.get("CLAYCUE_MODEL_URL", "").strip().rstrip("/"), e.get("CLAYCUE_MODEL_ID", "").strip(), e.get("CLAYCUE_API_KEY", "").strip())


def endpoint(base):
    u = parse.urlsplit(base)
    check(u.hostname and not u.username and not u.password and not u.query and not u.fragment and
          (u.scheme == "https" or u.scheme == "http" and u.hostname in ("127.0.0.1", "localhost", "::1")), "模型地址须使用 HTTPS；仅本机地址允许 HTTP。")
    return base if u.path.endswith("/chat/completions") else base.rstrip("/") + "/chat/completions"


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def reference_image(value, consent):
    check(consent is True and isinstance(value, str) and len(value) <= 2100000, "请先同意发送参考图，图片不能超过 1.5 MiB。")
    m = re.fullmatch(r"data:image/(jpeg|png);base64,([A-Za-z0-9+/=]+)", value)
    check(m, "只支持 PNG 或 JPEG 图片。")
    raw = base64.b64decode(m[2], validate=True)
    check(8 <= len(raw) <= 1572864 and (raw.startswith(b"\x89PNG\r\n\x1a\n") if m[1] == "png" else raw.startswith(b"\xff\xd8\xff")), "参考图格式或大小不符。")
    return value


def scene_summary(s):
    fields(s, ("title", "seconds", "actors", "sets", "shots", "world"))
    check(isinstance(s["actors"], list) and len(s["actors"]) <= 12 and isinstance(s["sets"], list) and len(s["sets"]) <= 48 and isinstance(s["shots"], list) and len(s["shots"]) <= 32, "场景信息过大。")
    # Deliberately reconstruct the payload: no meshes, attachments or unrecognized fields cross the wire.
    result = {"title": label(s["title"], 100), "seconds": s["seconds"], "actors": [], "sets": [], "shots": []}
    check(type(s["seconds"]) in (int, float) and 1 <= s["seconds"] <= 20, "场景时长无效。")
    for key, coords in [("actors", {"from": 2, "to": 2}), ("sets", {"position": 3}), ("shots", {"eye": 3, "target": 3})]:
        for item in s[key]:
            check(isinstance(item, dict), "场景摘要无效。")
            row = {"name": label(item.get("name"), 80)}
            for name, n in coords.items():
                row[name] = vector(item.get(name), n)
            result[key].append(row)
    return result


def model_plan(prompt, scene, reference=None, consent=False, config=None):
    base, model, key = settings() if config is None else config
    check(base and model and key, "建模 Agent 尚未配置。请在启动终端设置模型地址、模型名和自己的 API Key。")
    url = endpoint(base)
    brief = {"brief": label(prompt, 3500), "stage": scene_summary(scene)}
    content = json.dumps(brief, ensure_ascii=False, allow_nan=False)
    if reference is not None:
        content = [{"type": "text", "text": content}, {"type": "image_url", "image_url": {"url": reference_image(reference, consent)}}]
    body = json.dumps({"model": model, "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": content}]}, allow_nan=False).encode()
    req = request.Request(url, data=body, headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with request.build_opener(NoRedirect()).open(req, timeout=60) as response:
            raw = response.read(512 * 1024 + 1)
    except error.HTTPError as ex:
        raise ValueError("模型服务返回 HTTP %d。请检查模型名、权限或余额；不会自动重试。" % ex.code) from None
    except (OSError, TimeoutError):
        raise ValueError("未收到模型服务回包。请核对供应商记录；不会自动重试。") from None
    check(len(raw) <= 512 * 1024, "模型回包过大。")
    try:
        text = json.loads(raw)["choices"][0]["message"]["content"].strip()
        if text.startswith(("\x60\x60\x60json\n", "\x60\x60\x60\n")) and text.endswith("\x60\x60\x60"):
            text = text.split("\n", 1)[1][:-3].strip()
        return compile_plan(json.loads(text))
    except (ValueError, KeyError, TypeError, IndexError, AttributeError):
        raise ValueError("模型没有返回合法的搭景提案。场景未改变；不会自动重试。") from None
