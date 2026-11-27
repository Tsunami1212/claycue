"""Reviewed, non-evaluating Blender operation interpreter.

No bpy import is needed for validation. Only build_program_mesh imports bmesh;
there is no exec/eval, script, external file, URL, modifier or plugin authority.
All coordinates and the resulting GLB remain director Y-up metres.
"""
import math


def _keys(value, required, optional=()):
    if not isinstance(value, dict) or not set(required) <= set(value) <= set(required) | set(optional):
        raise ValueError("BLENDER_PROGRAM_INVALID")


def _number(value, low, high):
    return type(value) in (float, int) and math.isfinite(value) and low <= value <= high


def _integer(value, low, high):
    return type(value) is int and low <= value <= high


def _vector(value, low, high, length=3):
    return isinstance(value, list) and len(value) == length and all(_number(n, low, high) for n in value)


def _polygon(points):
    if not isinstance(points, list) or not 3 <= len(points) <= 32 or not all(_vector(p, -100, 100, 2) for p in points):
        return False
    def cross(a, b, c):
        return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
    def on(a, b, c):
        return abs(cross(a, b, c)) < 1e-8 and min(a[0], b[0])-1e-8 <= c[0] <= max(a[0], b[0])+1e-8 and min(a[1], b[1])-1e-8 <= c[1] <= max(a[1], b[1])+1e-8
    area = 0
    for i, a in enumerate(points):
        b = points[(i+1) % len(points)]
        if any(j != i and math.hypot(c[0]-a[0], c[1]-a[1]) < 1e-6 for j, c in enumerate(points)): return False
        area += a[0]*b[1]-b[0]*a[1]
        for j in range(i+1, len(points)):
            if j == i+1 or i == 0 and j == len(points)-1: continue
            c, d = points[j], points[(j+1) % len(points)]
            if on(a, b, c) or on(a, b, d) or on(c, d, a) or on(c, d, b) or cross(a, b, c)*cross(a, b, d) < 0 and cross(c, d, a)*cross(c, d, b) < 0:
                return False
    return abs(area) > 1e-6


def validate_program(program):
    """Conservative expansion bounds, repeated again in actual bmesh output."""
    import re
    _keys(program, ("version", "steps"))
    if type(program["version"]) is not int or program["version"] != 1 or not isinstance(program["steps"], list) or not 1 <= len(program["steps"]) <= 96:
        raise ValueError("BLENDER_PROGRAM_INVALID")
    vertices, triangles, instances, ids = 0, 0, 0, set()
    for step in program["steps"]:
        _keys(step, ("id", "shape", "transform"), ("repeat",))
        if not isinstance(step["id"], str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,120}", step["id"]) or step["id"] in ids:
            raise ValueError("BLENDER_PROGRAM_INVALID")
        ids.add(step["id"])
        transform = step["transform"]
        _keys(transform, ("position", "rotation", "scale"))
        if not (_vector(transform["position"], -1000, 1000) and _vector(transform["rotation"], -2*math.pi, 2*math.pi) and _vector(transform["scale"], .05, 20)):
            raise ValueError("BLENDER_PROGRAM_INVALID")
        repeat = step.get("repeat", {"count": 1, "offset": [0, 0, 0]})
        _keys(repeat, ("count", "offset"))
        if not _integer(repeat["count"], 1, 64) or not _vector(repeat["offset"], -100, 100) or any(abs(p+(repeat["count"]-1)*repeat["offset"][axis]) > 1000 for axis, p in enumerate(transform["position"])):
            raise ValueError("BLENDER_PROGRAM_INVALID")
        s = step["shape"]
        if not isinstance(s, dict): raise ValueError("BLENDER_PROGRAM_INVALID")
        op = s.get("op")
        if op == "box":
            _keys(s, ("op", "size"))
            if not _vector(s["size"], .05, 100): raise ValueError("BLENDER_PROGRAM_INVALID")
            v, t = 8, 12
        elif op == "cone":
            _keys(s, ("op", "radiusBottom", "radiusTop", "depth", "segments"))
            if not _number(s["radiusBottom"], 0, 30) or not _number(s["radiusTop"], 0, 30) or s["radiusBottom"]+s["radiusTop"] < .05 or not _number(s["depth"], .05, 100) or not _integer(s["segments"], 3, 32): raise ValueError("BLENDER_PROGRAM_INVALID")
            v, t = 2*s["segments"]+2, 4*s["segments"]
        elif op == "sphere":
            _keys(s, ("op", "radius", "segments", "rings"))
            if not _number(s["radius"], .025, 30) or not _integer(s["segments"], 4, 32) or not _integer(s["rings"], 3, 16): raise ValueError("BLENDER_PROGRAM_INVALID")
            v, t = s["segments"]*(s["rings"]+1)+2, 2*s["segments"]*s["rings"]
        elif op == "extrude":
            _keys(s, ("op", "polygon", "offset"))
            if not _polygon(s["polygon"]) or not _vector(s["offset"], -100, 100) or abs(s["offset"][1]) < .025: raise ValueError("BLENDER_PROGRAM_INVALID")
            v, t = 2*len(s["polygon"]), 4*len(s["polygon"])-4
        elif op == "sweep":
            _keys(s, ("op", "section", "path"))
            if not _polygon(s["section"]) or not isinstance(s["path"], list) or not 2 <= len(s["path"]) <= 32 or not all(_vector(p, -100, 100) for p in s["path"]): raise ValueError("BLENDER_PROGRAM_INVALID")
            if any(math.dist(p, s["path"][i-1]) < .025 for i, p in enumerate(s["path"]) if i): raise ValueError("BLENDER_PROGRAM_INVALID")
            if any(math.dist(s["path"][i-1], s["path"][i+1]) < .025 for i in range(1, len(s["path"])-1)): raise ValueError("BLENDER_PROGRAM_INVALID")
            v = len(s["section"])*len(s["path"])
            t = 2*len(s["section"])*(len(s["path"])-1)+2*(len(s["section"])-2)
        else: raise ValueError("BLENDER_PROGRAM_INVALID")
        vertices += v*repeat["count"]
        triangles += t*repeat["count"]
        instances += repeat["count"]
    if vertices > 12000 or triangles > 16000 or instances > 256:
        raise ValueError("BLENDER_PROGRAM_BUDGET_EXCEEDED")
    return {"vertices": vertices, "triangles": triangles, "instances": instances}


def build_program_mesh(program, name):
    """Actual Blender operations; local meshes never enter the saved main scene.

    Named export parts remain independently transformable in the Director. An
    operation's array is one editable part, not 64 additional dependency pins.
    """
    validate_program(program)
    import bpy
    import bmesh
    from mathutils import Matrix, Vector, Euler

    combined = bmesh.new()
    try:
        for step in program["steps"]:
            bm = bmesh.new()
            try:
                s = step["shape"]
                if s["op"] == "box":
                    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*s["size"], 1)))
                elif s["op"] == "cone":
                    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=s["segments"],
                        radius1=s["radiusBottom"], radius2=s["radiusTop"], depth=s["depth"],
                        matrix=Matrix.Rotation(-math.pi/2, 4, 'X'))
                elif s["op"] == "sphere":
                    bmesh.ops.create_uvsphere(bm, u_segments=s["segments"], v_segments=s["rings"], radius=s["radius"])
                elif s["op"] == "extrude":
                    face = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in s["polygon"]])
                    # Keep the bottom cap and include boundary edges, so the
                    # duplicate region produces side walls as well as a top.
                    result = bmesh.ops.extrude_face_region(bm, geom=[face, *face.edges], use_keep_orig=True)
                    bmesh.ops.translate(bm, verts=[v for v in result["geom"] if isinstance(v, bmesh.types.BMVert)], vec=Vector(s["offset"]))
                else:
                    path = [Vector(p) for p in s["path"]]
                    rows = []
                    for i, p in enumerate(path):
                        tangent = (path[min(i+1, len(path)-1)]-path[max(i-1, 0)]).normalized()
                        if tangent.length < 1e-6: raise ValueError("BLENDER_PROGRAM_DEGENERATE_PATH")
                        reference = Vector((0, 1, 0)) if abs(tangent.y) < .95 else Vector((1, 0, 0))
                        right = tangent.cross(reference).normalized()
                        up = right.cross(tangent).normalized()
                        rows.append([bm.verts.new(p+right*x+up*y) for x, y in s["section"]])
                    bm.faces.new(list(reversed(rows[0])))
                    bm.faces.new(rows[-1])
                    for a, b in zip(rows, rows[1:]):
                        for j in range(len(a)):
                            n = (j+1) % len(a)
                            bm.faces.new([a[j], a[n], b[n], b[j]])
                bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
                bmesh.ops.triangulate(bm, faces=list(bm.faces))
                bm.verts.ensure_lookup_table()
                bm.verts.index_update()
                repeat = step.get("repeat", {"count": 1, "offset": [0, 0, 0]})
                tr = step["transform"]
                rotation = Euler(tr["rotation"], 'XYZ').to_matrix().to_4x4()
                scale = Matrix.Diagonal((*tr["scale"], 1))
                for index in range(repeat["count"]):
                    position = Vector(tr["position"])+Vector(repeat["offset"])*index
                    matrix = Matrix.Translation(position) @ rotation @ scale
                    vertices = [combined.verts.new(matrix @ v.co) for v in bm.verts]
                    for face in bm.faces:
                        combined.faces.new([vertices[v.index] for v in face.verts])
                    if len(combined.verts) > 12000 or len(combined.faces) > 16000:
                        raise ValueError("BLENDER_GEOMETRY_BUDGET_EXCEEDED")
            finally:
                bm.free()
        bmesh.ops.recalc_face_normals(combined, faces=list(combined.faces))
        mesh = bpy.data.meshes.new(name)
        try:
            combined.to_mesh(mesh)
        except BaseException:
            bpy.data.meshes.remove(mesh)
            raise
        return mesh
    finally:
        combined.free()
