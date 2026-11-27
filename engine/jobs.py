"""Local jobs, in-memory receipts and expiring temporary output. No main-site dependencies."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import threading
import time
import uuid

from .planner import check, compile_plan, model_plan, settings

ROOT = Path(__file__).resolve().parents[1]


def tool(name):
    if name == "blender":
        if os.environ.get("CLAYCUE_BLENDER"):
            candidate = shutil.which(os.environ["CLAYCUE_BLENDER"])
            return candidate
        for candidate in (shutil.which("blender"), "/Applications/Blender.app/Contents/MacOS/Blender", str(Path.home() / "Applications/Blender-4.5.15.app/Contents/MacOS/Blender")):
            if candidate and os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return candidate
        return None
    return shutil.which(name)


def runtime_env():
    return {k: os.environ[k] for k in ("PATH", "HOME", "TMPDIR", "SYSTEMROOT", "LANG", "LC_ALL") if k in os.environ}


def ident(value):
    try:
        check(str(uuid.UUID(value)) == value, "任务编号无效。")
    except (ValueError, TypeError, AttributeError):
        raise ValueError("任务编号无效。") from None
    return value


def signature(item):
    return hashlib.sha256(json.dumps(item, sort_keys=True, allow_nan=False, separators=(",", ":")).encode()).hexdigest()


class Busy(ValueError):
    pass


class Jobs:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.lock = threading.RLock()
        self.plans, self.exports = {}, {}
        self.blender, self.encoder = threading.Lock(), threading.Lock()
        self.planner = threading.Lock()

    def prune(self, table, cap):
        # Called while holding lock. Active jobs remain available; old terminal results expire.
        for key, v in list(table.items()):
            if time.monotonic() - v["at"] > 3600 and not v.get("busy"):
                if table is self.exports:
                    self.media(key).unlink(missing_ok=True)
                del table[key]
        if len(table) >= cap:
            raise Busy("本机临时任务已满。稍后再试或先保存项目，再重启本机服务。")

    def status(self):
        base, model, key = settings()
        return {"blender": bool(tool("blender")), "exporter": all(tool(t) for t in ("ffmpeg", "ffprobe", "node")), "model": model if base and model and key else None}

    def plan(self, body):
        jid = ident(body.get("requestId"))
        source = body.get("source")
        check(isinstance(source, str) and re.fullmatch(r"[0-9a-f]{64}", source), "场景指纹无效。")
        mode = body.get("mode")
        check(mode in ("model", "sample"), "请选择示例或模型。")
        sig = signature(body)
        with self.lock:
            if jid in self.plans:
                old = self.plans[jid]
                check(sig == old["sig"], "该编号对应其他请求。")
                if old.get("error"):
                    raise ValueError(old["error"])
                if old.get("summary"):
                    return old["summary"]
                raise Busy("同一提案已在处理，不会重新提交。")
            self.prune(self.plans, 32)
            if not self.planner.acquire(blocking=False):
                raise Busy("另一份提案正在处理，不会同时提交。")
            rec = self.plans[jid] = {"at": time.monotonic(), "busy": True, "sig": sig}
        try:
            if mode == "sample":
                check(not body.get("reference"), "固定示例不接收参考图。")
                plan = compile_plan(json.loads((ROOT / "examples/inspection-plan.json").read_text("utf-8")))
            else:
                plan = model_plan(body.get("prompt"), body.get("scene"), body.get("reference"), body.get("consent"))
            summary = {"id": jid, "source": source, "mode": mode, "title": plan["title"], "notes": plan["notes"],
                       "groups": [o["name"] for o in plan["objects"]], "instances": plan["instances"]}
            with self.lock:
                rec.update(plan=plan, summary=summary)
            return summary
        except Exception as ex:
            with self.lock:
                rec["error"] = str(ex) if isinstance(ex, ValueError) else "未能取得提案。"
            raise
        finally:
            with self.lock:
                rec["busy"] = False
            self.planner.release()

    def build(self, body):
        jid = ident(body.get("id"))
        with self.lock:
            rec = self.plans.get(jid)
            check(rec and rec.get("summary") and rec["summary"]["source"] == body.get("source"), "提案已过期或不属于这个场景。")
            if rec.get("result"):
                return rec["result"]
            binary = tool("blender")
            check(binary, "找不到 Blender。可用 CLAYCUE_BLENDER 指定可执行文件，然后重启。")
            if not self.blender.acquire(blocking=False):
                raise Busy("本机 Blender 正在搭景。")
            rec.update(busy=True, at=time.monotonic())
        import tempfile
        try:
            with tempfile.TemporaryDirectory(prefix="mesh-", dir=self.directory) as folder:
                p = Path(folder)
                inputs = {"version": 2, "objects": rec["plan"]["objects"], "requestId": jid, "inputHash": rec["sig"], "source": {"fingerprint": body["source"]}, "scope": {"workbench": "claycue"}}
                (p / "input.json").write_text(json.dumps(inputs, ensure_ascii=False, allow_nan=False), encoding="utf-8")
                cp = subprocess.run([binary, "-b", "--factory-startup", "--disable-autoexec", "--python-exit-code", "1", "--python", str(ROOT / "engine/build_meshes.py"), "--", str(p / "input.json"), str(p / "out")], cwd=p, env=runtime_env(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
                check(cp.returncode == 0, "Blender 未能完成搭景，原场景未改变。请检查几何或 Blender 版本。")
                manifest = json.loads((p / "out/manifest.json").read_bytes())
                objects = manifest["objects"]
                check(manifest["requestId"] == jid and manifest["inputHash"] == rec["sig"] and len(objects) == len(inputs["objects"]), "Blender 输出与提案不符。")
                parts = []
                for out, obj in zip(objects, inputs["objects"]):
                    name = obj["id"] + ".glb"
                    check(out["id"] == obj["id"] and out["fileName"] == name, "Blender 构件不符。")
                    file = p / "out" / name
                    check(28 < file.stat().st_size == out["byteSize"] <= 1600000, "Blender 构件大小不符。")
                    data = file.read_bytes()
                    check(data[:8] == b"glTF\x02\x00\x00\x00" and int.from_bytes(data[8:12], "little") == len(data) and hashlib.sha256(data).hexdigest() == out["checksum"], "Blender 构件校验失败。")
                    parts.append({"id": "mesh-" + jid + "-" + obj["id"], "name": obj["name"], "position": obj["transform"]["position"], "yaw": 0, "color": obj["color"], "glb": base64.b64encode(data).decode("ascii")})
                result = {"source": body["source"], "sets": parts}
                with self.lock:
                    rec["result"] = result
                return result
        except subprocess.TimeoutExpired:
            raise ValueError("本机 Blender 超时，原场景未改变。") from None
        finally:
            with self.lock:
                rec["busy"] = False
            self.blender.release()

    def media(self, jid):
        return self.directory / (ident(jid) + ".mp4")

    def export(self, body):
        jid = ident(body.get("id"))
        scene = body.get("scene")
        check(isinstance(scene, dict) and scene.get("format") == "claycue/1" and scene.get("fps") == 24 and type(scene.get("frames")) is int and 24 <= scene["frames"] <= 480, "场景版本或时长不支持。")
        sig = signature(scene)
        with self.lock:
            if jid in self.exports:
                check(self.exports[jid]["sig"] == sig, "该编号对应其他场景。")
                return self.progress(jid)
            self.prune(self.exports, 16)
            check(self.status()["exporter"], "导出需要 Node、FFmpeg 与 ffprobe。")
            if not self.encoder.acquire(blocking=False):
                raise Busy("本机已有视频在导出。")
            self.exports[jid] = {"sig": sig, "at": time.monotonic(), "busy": True, "phase": "queued", "frame": 0, "total": scene["frames"]}
        threading.Thread(target=self._encode, args=(jid, scene), daemon=True).start()
        return self.progress(jid)

    def progress(self, jid):
        with self.lock:
            row = self.exports.get(ident(jid))
            if not row:
                raise KeyError("任务不存在或已过期。")
            return dict(id=jid, **{k: row[k] for k in ("phase", "frame", "total", "error") if k in row})

    def _encode(self, jid, scene):
        src = self.directory / (jid + ".json")
        proc = timer = None
        row = self.exports[jid]
        try:
            src.write_text(json.dumps(scene, ensure_ascii=False, allow_nan=False), encoding="utf-8")
            proc = subprocess.Popen([tool("node"), str(ROOT / "scripts/export.mjs"), str(src), str(self.media(jid))], cwd=self.directory, env=runtime_env(), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            timer = threading.Timer(300, proc.kill)
            timer.daemon = True
            timer.start()
            for line in proc.stdout:
                with self.lock:
                    if line.startswith("frame ") and line[6:].strip().isdigit():
                        row.update(phase="encoding", frame=min(row["total"], int(line[6:])))
                    elif line.strip() == "verify":
                        row["phase"] = "verifying"
            check(proc.wait() == 0, "导出失败：场景超出限制，或本机编码器未能完成视频。")
            with self.lock:
                row.update(phase="ready", frame=row["total"])
        except Exception:
            self.media(jid).unlink(missing_ok=True)
            with self.lock:
                row.update(phase="failed", error="未能生成可校验的 MP4；请检查场景和本机 FFmpeg 的 libx264 编码器。")
        finally:
            if timer:
                timer.cancel()
            if proc and proc.stdout:
                proc.stdout.close()
            src.unlink(missing_ok=True)
            with self.lock:
                row.update(busy=False, at=time.monotonic())
            self.encoder.release()
