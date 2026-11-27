"""Headless bpy recipe for ClayCue's declarative set pieces.

Coordinates are director/glTF Y-up meters. Blender stores them verbatim; this
static export does not invoke a Z-up conversion or bake editor transforms.
This script is not a general .blend importer and enables no plugins, URLs,
modifiers, materials with textures, external files, animations or scripts.
"""
import hashlib
import json
import math
from pathlib import Path
import runpy
import struct
import sys

# Blender executes this script with its job directory as cwd; do not depend on
# sys.path containing the service directory or import a same-name user module.
PROGRAM_API = runpy.run_path(str(Path(__file__).resolve().with_name("modeling_program.py")))


def encode_static_glb(name, positions, triangles, color):
    """Small static-v1 serializer of the actual bpy mesh output, not input echo.

    Position bounds are measured after float32 conversion, matching the exact
    bytes inspected by the application's existing strict GLB validator.
    """
    position_bytes = b"".join(struct.pack("<3f", *vertex) for vertex in positions)
    rounded = [struct.unpack_from("<3f", position_bytes, index * 12)
               for index in range(len(positions))]
    indices = [index for triangle in triangles for index in triangle]
    index_bytes = struct.pack("<" + "H" * len(indices), *indices)
    index_start = len(position_bytes)
    binary = position_bytes + index_bytes
    binary += b"\0" * (-len(binary) % 4)
    factor = [int(color[index:index + 2], 16) / 255 for index in (1, 3, 5)] + [1]
    document = {
        "asset": {"version": "2.0", "generator": "Deeflow reviewed Blender static-mesh recipe v1"},
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(position_bytes), "target": 34962},
                        {"buffer": 0, "byteOffset": index_start, "byteLength": len(index_bytes), "target": 34963}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": len(positions), "type": "VEC3",
                       "min": [min(v[axis] for v in rounded) for axis in range(3)],
                       "max": [max(v[axis] for v in rounded) for axis in range(3)]},
                      {"bufferView": 1, "componentType": 5123, "count": len(indices), "type": "SCALAR"}],
        "materials": [{"pbrMetallicRoughness": {"baseColorFactor": factor, "metallicFactor": 0, "roughnessFactor": .8}, "alphaMode": "OPAQUE", "doubleSided": True}],
        "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0, "mode": 4}]}],
        "nodes": [{"name": name, "mesh": 0}], "scene": 0, "scenes": [{"nodes": [0]}],
    }
    encoded = json.dumps(document, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")
    encoded += b" " * (-len(encoded) % 4)
    length = 12 + 8 + len(encoded) + 8 + len(binary)
    return struct.pack("<III", 0x46546c67, 2, length) + struct.pack("<II", len(encoded), 0x4e4f534a) + encoded + struct.pack("<II", len(binary), 0x004e4942) + binary


def build(input_path, output_path):
    # This import intentionally happens only during actual Blender execution.
    # Offline serializer/contract tests require no Blender installation.
    import bpy

    request = json.loads(input_path.read_text(encoding="utf-8"))
    if request["version"] not in (1, 2) or len(request["objects"]) > 8:
        raise ValueError("BLENDER_REQUEST_INVALID")
    output_path.mkdir(mode=0o700)  # An existing directory is not a fresh output.
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    entries = []
    for item in request["objects"]:
        if request["version"] == 2:
            mesh = PROGRAM_API["build_program_mesh"](item["program"], item["id"])
        else:
            mesh = bpy.data.meshes.new(item["id"])
            mesh.from_pydata(item["geometry"]["vertices"], [], item["geometry"]["triangles"])
        mesh.update()
        if mesh.validate(verbose=False, clean_customdata=True):
            raise ValueError("BLENDER_GEOMETRY_CHANGED_BY_VALIDATION")
        mesh.calc_loop_triangles()
        # The created object is genuinely part of the Blender scene, while
        # transforms remain separate in the manifest for native editing.
        obj = bpy.data.objects.new(item["id"], mesh)
        bpy.context.scene.collection.objects.link(obj)
        positions = [tuple(vertex.co) for vertex in mesh.vertices]
        triangles = [tuple(triangle.vertices) for triangle in mesh.loop_triangles]
        if any(not all(math.isfinite(v) and abs(v) <= 1000 for v in p) for p in positions):
            raise ValueError("BLENDER_GEOMETRY_BUDGET_EXCEEDED")
        if len(positions) > 12000 or not triangles or len(triangles) > 16000:
            raise ValueError("BLENDER_GEOMETRY_BUDGET_EXCEEDED")
        encoded = encode_static_glb(item["name"], positions, triangles, item["color"])
        if len(encoded) > 16 * 1024**2:
            raise ValueError("BLENDER_OUTPUT_TOO_LARGE")
        filename = item["id"] + ".glb"
        with (output_path / filename).open("xb") as handle:
            handle.write(encoded)
        entries.append({"id": item["id"], "name": item["name"], "transform": item["transform"],
                        "fileName": filename, "byteSize": len(encoded), "checksum": hashlib.sha256(encoded).hexdigest()})
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)
    manifest = {"version": 1, "scope": request["scope"], "source": request["source"], "requestId": request["requestId"],
                "inputHash": request["inputHash"], "profileVersion": "director-glb-static-v1", "objects": entries}
    with (output_path / "manifest.json").open("x", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


if __name__ == "__main__":
    arguments = sys.argv[sys.argv.index("--") + 1:]
    if len(arguments) != 2:
        raise ValueError("BLENDER_ARGUMENTS_INVALID")
    build(Path(arguments[0]), Path(arguments[1]))
