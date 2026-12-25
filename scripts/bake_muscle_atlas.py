"""
Blender 5.x headless script to bake triangle-exact anatomical muscle IDs and
deep muscle projections from public/models/ecorche.meshopt.glb onto
public/models/human-body.glb using BVHTree raycasting + nearest-surface queries.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python scripts/bake_muscle_atlas.py
"""

import json
import math
import os
import re
import struct
import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
HUMAN_BODY_PATH = os.path.join(ROOT_DIR, "public/models/human-body.glb")
ECORCHE_PATH = os.path.join(ROOT_DIR, "public/models/ecorche.meshopt.glb")
MANIFEST_PATH = os.path.join(ROOT_DIR, "src/data/anatomyManifest.ts")
OUT_BIN_PATH = os.path.join(ROOT_DIR, "public/models/muscle-atlas.bin")
OUT_META_PATH = os.path.join(ROOT_DIR, "public/models/muscle-atlas.json")
OUT_BLEND_PATH = os.path.join(ROOT_DIR, "scripts/muscle-map.blend")

SUBDIVISION_IDS = [
    # 1..4 Chest
    "pec_major_clavicular",
    "pec_major_sternocostal",
    "pec_major_abdominal",
    "pec_minor",
    # 5..7 Shoulders
    "deltoid_anterior",
    "deltoid_lateral",
    "deltoid_posterior",
    # 8..10 Biceps
    "biceps_long_head",
    "biceps_short_head",
    "brachialis",
    # 11..13 Triceps
    "triceps_long_head",
    "triceps_lateral_head",
    "triceps_medial_head",
    # 14..16 Forearms
    "brachioradialis",
    "forearm_flexors",
    "forearm_extensors",
    # 17..23 Back
    "trapezius_upper",
    "trapezius_middle",
    "trapezius_lower",
    "latissimus_dorsi",
    "rhomboids",
    "teres_major_minor",
    "erector_spinae",
    # 24..27 Core
    "rectus_abdominis",
    "external_oblique",
    "internal_oblique",
    "transversus_abdominis",
    # 28..31 Quads
    "rectus_femoris",
    "vastus_lateralis",
    "vastus_medialis",
    "vastus_intermedius",
    # 32..34 Hamstrings
    "biceps_femoris",
    "semitendinosus",
    "semimembranosus",
    # 35..37 Glutes
    "gluteus_maximus",
    "gluteus_medius",
    "gluteus_minimus",
    # 38..40 Calves
    "gastrocnemius_medial",
    "gastrocnemius_lateral",
    "soleus",
    # 41..42 Lower leg & Adductors
    "tibialis_anterior",
    "adductor_group",
]

DEEP_SUBDIVISIONS = {
    "pec_minor",
    "rhomboids",
    "internal_oblique",
    "transversus_abdominis",
    "vastus_intermedius",
    "gluteus_minimus",
}


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def smoothstep(edge0, edge1, x):
    t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def parse_manifest_patterns():
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        text = f.read()
    # Match each subdivision block's id and meshPatterns
    pattern_to_sub = {}
    blocks = re.split(r"\{\s*\n\s*id:\s*\"", text)[1:]
    for blk in blocks:
        m_id = re.match(r'([^"]+)"', blk)
        if not m_id:
            continue
        sub_id = m_id.group(1)
        if sub_id not in SUBDIVISION_IDS:
            continue
        m_pats = re.search(r"meshPatterns:\s*\[([^\]]+)\]", blk)
        if not m_pats:
            continue
        for pat in re.findall(r'"([^"]+)"', m_pats.group(1)):
            pattern_to_sub[pat.lower()] = sub_id
    return pattern_to_sub


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import human-body.glb and record the 5 meshes in exact order
    bpy.ops.import_scene.gltf(filepath=HUMAN_BODY_PATH)
    bpy.context.view_layer.update()

    # glTF importer sets up Y-up -> Blender Z-up root transform; convert to Y-up world coords
    # Note: In Blender glTF import, root rotation is +90 deg around X:
    # Three.js (x, y, z) == Blender (x, z, -y)
    human_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    print(f"Loaded {len(human_objs)} human-body meshes")

    hb_world_verts = []  # In Three.js Y-up space: (x, y, z)
    hb_mesh_offsets = []
    offset = 0
    for obj in human_objs:
        mw = obj.matrix_world
        mesh = obj.data
        hb_mesh_offsets.append((obj.name, offset, len(mesh.vertices)))
        for v in mesh.vertices:
            wp = mw @ v.co
            # Convert Blender Z-up -> Three.js Y-up: (x, z, -y)
            hb_world_verts.append([wp.x, wp.z, -wp.y])
        offset += len(mesh.vertices)

    total_hb_verts = len(hb_world_verts)
    print(f"Total human-body vertices: {total_hb_verts}")

    # Compute original bounds in Three.js Y-up space
    min_x = min(v[0] for v in hb_world_verts)
    max_x = max(v[0] for v in hb_world_verts)
    min_y = min(v[1] for v in hb_world_verts)
    max_y = max(v[1] for v in hb_world_verts)
    span_y = max_y - min_y or 1.0
    half_width = max(abs(min_x), abs(max_x)) or 1.0

    # Apply the exact same arm A-pose (-side * 0.40 * blend) as MuscleBodyModel.tsx
    shoulder_x = half_width * 0.28
    shoulder_y = min_y + span_y * 0.79
    for v in hb_world_verts:
        wx, wy, wz = v
        ny = (wy - min_y) / span_y
        side = 1.0 if wx > 0 else (-1.0 if wx < 0 else 0.0)
        arm_dist = abs(wx) - shoulder_x
        if ny > 0.42 and side != 0.0 and arm_dist > 0.0:
            bt = clamp(arm_dist / (half_width - shoulder_x), 0.0, 1.0)
            blend = bt * bt * (3.0 - 2.0 * bt)
            ang = -side * 0.40 * blend
            dx = wx - side * shoulder_x
            dy = wy - shoulder_y
            c, s = math.cos(ang), math.sin(ang)
            v[0] = side * shoulder_x + dx * c - dy * s
            v[1] = shoulder_y + dx * s + dy * c

    # Compute posed bounds & vertex normals in Three.js Y-up space
    p_min_x = min(v[0] for v in hb_world_verts)
    p_max_x = max(v[0] for v in hb_world_verts)
    p_min_y = min(v[1] for v in hb_world_verts)
    p_max_y = max(v[1] for v in hb_world_verts)
    p_min_z = min(v[2] for v in hb_world_verts)
    p_max_z = max(v[2] for v in hb_world_verts)
    p_span_y = p_max_y - p_min_y or 1.0
    p_mid_x = 0.5 * (p_min_x + p_max_x)
    p_mid_z = 0.5 * (p_min_z + p_max_z)
    p_half_w = max(abs(p_min_x), abs(p_max_x)) or 1.0
    p_half_d = max(abs(p_min_z), abs(p_max_z)) or 1.0

    # Compute posed vertex normals from original mesh faces
    hb_normals = [[0.0, 0.0, 0.0] for _ in range(total_hb_verts)]
    for obj, (_, base, _) in zip(human_objs, hb_mesh_offsets):
        for poly in obj.data.polygons:
            if len(poly.vertices) < 3:
                continue
            i0, i1, i2 = poly.vertices[0], poly.vertices[1], poly.vertices[2]
            v0 = Vector(hb_world_verts[base + i0])
            v1 = Vector(hb_world_verts[base + i1])
            v2 = Vector(hb_world_verts[base + i2])
            fn = (v1 - v0).cross(v2 - v0)
            for idx in poly.vertices:
                n = hb_normals[base + idx]
                n[0] += fn.x
                n[1] += fn.y
                n[2] += fn.z

    for n in hb_normals:
        ln = math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) or 1.0
        n[0] /= ln
        n[1] /= ln
        n[2] /= ln

    # 2. Import ecorche.meshopt.glb
    existing_names = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.gltf(filepath=ECORCHE_PATH)
    bpy.context.view_layer.update()
    ecorche_objs = [
        o for o in bpy.data.objects if o.type == "MESH" and o.name not in existing_names
    ]
    print(f"Loaded {len(ecorche_objs)} ecorche meshes")

    pattern_to_sub = parse_manifest_patterns()

    # Compute ecorche bounds in Three.js Y-up space
    ec_min = Vector((1e9, 1e9, 1e9))
    ec_max = Vector((-1e9, -1e9, -1e9))
    matched_objs = []
    for obj in ecorche_objs:
        raw_name = obj.get("name") or obj.name.replace("_", " ")
        sub_id = pattern_to_sub.get(raw_name.lower())
        if not sub_id:
            continue
        matched_objs.append((obj, sub_id))
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wp = mw @ v.co
            p = Vector((wp.x, wp.z, -wp.y))
            ec_min.x = min(ec_min.x, p.x)
            ec_min.y = min(ec_min.y, p.y)
            ec_min.z = min(ec_min.z, p.z)
            ec_max.x = max(ec_max.x, p.x)
            ec_max.y = max(ec_max.y, p.y)
            ec_max.z = max(ec_max.z, p.z)

    print(f"Matched {len(matched_objs)} ecorche muscle meshes to manifest")
    ec_span_y = ec_max.y - ec_min.y or 1.0
    ec_mid_x = 0.5 * (ec_min.x + ec_max.x)
    ec_mid_z = 0.5 * (ec_min.z + ec_max.z)

    # 3. Build aligned Blender BVHTrees in normalized unit-height space
    #    Separate BVHTrees: one combined superficial BVH (via triangle->subId lookup) + per-deep BVHs
    sup_bm = bmesh.new()
    sup_face_sub = []
    deep_bms = {sub_id: bmesh.new() for sub_id in DEEP_SUBDIVISIONS}

    sub_to_idx = {sid: idx + 1 for idx, sid in enumerate(SUBDIVISION_IDS)}

    for obj, sub_id in matched_objs:
        is_deep = sub_id in DEEP_SUBDIVISIONS
        bm_target = deep_bms[sub_id] if is_deep else sup_bm
        mw = obj.matrix_world
        vert_map = {}

        for v in obj.data.vertices:
            wp = mw @ v.co
            # Three.js Y-up normalized into unit-height space
            x = (wp.x - ec_mid_x) / ec_span_y
            y = (wp.z - ec_min.y) / ec_span_y
            # Align ecorche torso/chest slightly lower to match bodybuilder pec fold & costal margin
            if 0.48 < y < 0.86:
                torso_t = smoothstep(0.48, 0.56, y) * (1.0 - smoothstep(0.78, 0.86, y))
                y -= 0.024 * torso_t
            raw_z = (-wp.y - ec_mid_z) / ec_span_y
            z = raw_z * 1.18 if raw_z > 0.01 else raw_z * 1.08

            if abs(x) < 0.14:
                x *= 1.10

            # Rotate ecorche arms outward (+0.21 rad) around shoulder (0.105, 0.805)
            side = 1.0 if x > 0 else (-1.0 if x < 0 else 0.0)
            sh_x, sh_y = 0.105, 0.805
            arm_dist = abs(x) - sh_x
            if y > 0.40 and side != 0.0 and arm_dist > 0.0:
                t = clamp(arm_dist / 0.11, 0.0, 1.0)
                blend = t * t * (3.0 - 2.0 * t)
                ang = side * 0.21 * blend
                dx = x - side * sh_x
                dy = y - sh_y
                c, s = math.cos(ang), math.sin(ang)
                x = side * sh_x + dx * c - dy * s
                y = sh_y + dx * s + dy * c

            vert_map[v.index] = bm_target.verts.new((x, y, z))

        bm_target.verts.ensure_lookup_table()
        for poly in obj.data.polygons:
            if len(poly.vertices) < 3:
                continue
            # Triangulate fan if quad/ngon
            v0 = vert_map[poly.vertices[0]]
            for k in range(1, len(poly.vertices) - 1):
                v1 = vert_map[poly.vertices[k]]
                v2 = vert_map[poly.vertices[k + 1]]
                if v0 == v1 or v1 == v2 or v0 == v2:
                    continue
                try:
                    bm_target.faces.new((v0, v1, v2))
                    if not is_deep:
                        sup_face_sub.append(sub_id)
                except ValueError:
                    pass

    sup_bm.faces.ensure_lookup_table()
    sup_bvh = BVHTree.FromBMesh(sup_bm)

    deep_bvhs = {}
    for sub_id, bm in deep_bms.items():
        bm.faces.ensure_lookup_table()
        deep_bvhs[sub_id] = BVHTree.FromBMesh(bm)

    print(f"Built superficial BVH ({len(sup_face_sub)} tris) and {len(deep_bvhs)} deep BVHs")

    # 4. Query Blender BVHTree for every human-body vertex
    #    Use inward raycast along -normal first (sub-millimeter anatomical hit),
    #    then fallback to find_nearest within max_dist.
    superficial_ids = bytearray(total_hb_verts)
    max_nearest_dist = 0.085
    max_ray_dist = 0.095

    for i in range(total_hb_verts):
        wx, wy, wz = hb_world_verts[i]
        ux = (wx - p_mid_x) / p_span_y
        uy = (wy - p_min_y) / p_span_y
        uz = (wz - p_mid_z) / p_span_y

        bx = abs(wx) / p_half_w
        bz = wz / p_half_d

        # Exclude head, feet, hands
        if uy > 0.855 or uy < 0.048:
            continue
        if uy < 0.485 and bx > 0.78:
            continue

        # Protect private parts & anterior/side shorts
        shorts_top = 0.562 - bx * 0.012 + (0.022 if bz < -0.10 else 0.0)
        shorts_bot = 0.408 + bx * 0.006
        in_shorts = (uy >= shorts_bot) and (uy <= shorts_top) and (bx < 0.46)
        if in_shorts and bz > -0.12:
            continue

        origin = Vector((ux, uy, uz))
        inward_dir = Vector((-hb_normals[i][0], -hb_normals[i][1], -hb_normals[i][2])).normalized()

        # Slightly offset origin outward by 0.005 so surface-touching muscles still ray-hit
        ray_origin = origin - inward_dir * 0.005
        loc, _norm, face_idx, dist = sup_bvh.ray_cast(ray_origin, inward_dir, max_ray_dist)

        sub_id = None
        if loc is not None and face_idx is not None:
            sub_id = sup_face_sub[face_idx]
        else:
            n_loc, _n_norm, n_face_idx, n_dist = sup_bvh.find_nearest(origin, max_nearest_dist)
            if n_loc is not None and n_face_idx is not None:
                sub_id = sup_face_sub[n_face_idx]

        if not sub_id:
            continue

        if in_shorts and not sub_id.startswith("gluteus_"):
            continue

        # Central lower rectus sheath (external oblique aponeurosis) -> rectus_abdominis
        if (
            sub_id == "external_oblique"
            and abs(ux) < 0.058
            and 0.555 <= uy <= 0.712
            and uz > 0.01
        ):
            sub_id = "rectus_abdominis"

        # Prevent deep costal insertion of rectus_abdominis from bleeding onto the pectoral belly
        if sub_id == "rectus_abdominis" and uy > 0.715 and uz > 0.01:
            sub_id = "pec_major_sternocostal" if uy > 0.740 else "pec_major_abdominal"

        superficial_ids[i] = sub_to_idx[sub_id]

    # 4b. 5-pass topological majority-vote cleanup to remove isolated speckles & streaks
    #     Build vertex adjacency across human-body meshes
    adj = [set() for _ in range(total_hb_verts)]
    for obj, (_, base, _) in zip(human_objs, hb_mesh_offsets):
        for edge in obj.data.edges:
            a = base + edge.vertices[0]
            b = base + edge.vertices[1]
            adj[a].add(b)
            adj[b].add(a)

    for _ in range(5):
        next_ids = bytearray(superficial_ids)
        for i in range(total_hb_verts):
            cur = superficial_ids[i]
            if cur == 0 or not adj[i]:
                continue
            counts = {}
            same_count = 0
            for nb in adj[i]:
                nid = superficial_ids[nb]
                if nid == 0:
                    continue
                if nid == cur:
                    same_count += 1
                counts[nid] = counts.get(nid, 0) + 1
            if counts:
                best_id, best_cnt = max(counts.items(), key=lambda kv: kv[1])
                if best_id != cur and best_cnt > same_count and best_cnt >= 3:
                    next_ids[i] = best_id
        superficial_ids = next_ids

    # 5. Compute sparse deep-muscle masks
    deep_sparse = {}
    deep_max_dist = 0.068
    for sub_id, bvh in deep_bvhs.items():
        entries = []
        for i in range(total_hb_verts):
            wx, wy, wz = hb_world_verts[i]
            ux = (wx - p_mid_x) / p_span_y
            uy = (wy - p_min_y) / p_span_y
            uz = (wz - p_mid_z) / p_span_y
            bx = abs(wx) / p_half_w
            bz = wz / p_half_d
            if uy > 0.85 or uy < 0.05:
                continue
            shorts_top = 0.562 - bx * 0.012 + (0.022 if bz < -0.10 else 0.0)
            shorts_bot = 0.408 + bx * 0.006
            in_shorts = (uy >= shorts_bot) and (uy <= shorts_top) and (bx < 0.46)
            if in_shorts and not (sub_id == "gluteus_minimus" and bz < -0.12):
                continue

            loc, _norm, _fidx, dist = bvh.find_nearest(Vector((ux, uy, uz)), deep_max_dist)
            if loc is not None:
                w = 1.0 - smoothstep(0.030, deep_max_dist, dist)
                q = int(round(w * 255.0))
                if q > 4:
                    entries.append((i, q))
        deep_sparse[sub_id] = entries
        print(f"Deep muscle {sub_id}: {len(entries)} mapped vertices")

    # 6. Write compact binary atlas + JSON metadata
    with open(OUT_BIN_PATH, "wb") as f:
        f.write(superficial_ids)
        deep_offsets = {}
        for sub_id in sorted(DEEP_SUBDIVISIONS):
            entries = deep_sparse[sub_id]
            start = f.tell()
            for idx, q in entries:
                f.write(struct.pack("<IB", idx, q))
            deep_offsets[sub_id] = {"offset": start, "count": len(entries)}

    meta = {
        "vertexCount": total_hb_verts,
        "subdivisionIds": SUBDIVISION_IDS,
        "deepOffsets": deep_offsets,
    }
    with open(OUT_META_PATH, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    sup_bm.free()
    for bm in deep_bms.values():
        bm.free()

    # 7. Align & style Blender scene objects so muscle-map.blend matches the website look
    #    Create Studio Clay and Charcoal Compression Shorts materials
    clay_mat = bpy.data.materials.new(name="StudioClay")
    clay_mat.use_nodes = True
    clay_bsdf = clay_mat.node_tree.nodes.get("Principled BSDF")
    if clay_bsdf:
        clay_bsdf.inputs["Base Color"].default_value = (0.20, 0.21, 0.22, 1.0)
        clay_bsdf.inputs["Roughness"].default_value = 0.48

    shorts_mat = bpy.data.materials.new(name="CharcoalShorts")
    shorts_mat.use_nodes = True
    shorts_bsdf = shorts_mat.node_tree.nodes.get("Principled BSDF")
    if shorts_bsdf:
        shorts_bsdf.inputs["Base Color"].default_value = (0.018, 0.019, 0.022, 1.0)
        shorts_bsdf.inputs["Roughness"].default_value = 0.84

    for obj, (_, base, count) in zip(human_objs, hb_mesh_offsets):
        inv_mw = obj.matrix_world.inverted()
        for idx in range(count):
            wx, wy, wz = hb_world_verts[base + idx]
            obj.data.vertices[idx].co = inv_mw @ Vector((wx, -wz, wy))

        obj.data.materials.clear()
        obj.data.materials.append(clay_mat)
        obj.data.materials.append(shorts_mat)

        # Assign shorts material to faces inside the compression shorts region
        for poly in obj.data.polygons:
            poly.use_smooth = True
            cx = sum(hb_world_verts[base + vi][0] for vi in poly.vertices) / len(poly.vertices)
            cy = sum(hb_world_verts[base + vi][1] for vi in poly.vertices) / len(poly.vertices)
            cz = sum(hb_world_verts[base + vi][2] for vi in poly.vertices) / len(poly.vertices)
            bx = abs(cx) / p_half_w
            by = (cy - p_min_y) / p_span_y
            bz = cz / p_half_d
            s_top = 0.562 - bx * 0.012 + (0.022 if bz < -0.10 else 0.0)
            s_bot = 0.408 + bx * 0.006
            if s_bot <= by <= s_top and bx < 0.46:
                poly.material_index = 1
            else:
                poly.material_index = 0
        obj.data.update()

    for obj in ecorche_objs:
        inv_mw = obj.matrix_world.inverted()
        mw = obj.matrix_world
        for v in obj.data.vertices:
            wp = mw @ v.co
            x = (wp.x - ec_mid_x) / ec_span_y
            y = (wp.z - ec_min.y) / ec_span_y
            if 0.48 < y < 0.86:
                torso_t = smoothstep(0.48, 0.56, y) * (1.0 - smoothstep(0.78, 0.86, y))
                y -= 0.014 * torso_t
            raw_z = (-wp.y - ec_mid_z) / ec_span_y
            z = raw_z * 1.18 if raw_z > 0.01 else raw_z * 1.08
            if abs(x) < 0.14:
                x *= 1.10

            side = 1.0 if x > 0 else (-1.0 if x < 0 else 0.0)
            sh_x, sh_y = 0.105, 0.805
            arm_dist = abs(x) - sh_x
            if y > 0.40 and side != 0.0 and arm_dist > 0.0:
                t = clamp(arm_dist / 0.11, 0.0, 1.0)
                blend = t * t * (3.0 - 2.0 * t)
                ang = side * 0.21 * blend
                dx = x - side * sh_x
                dy = y - sh_y
                c, s = math.cos(ang), math.sin(ang)
                x = side * sh_x + dx * c - dy * s
                y = sh_y + dx * s + dy * c

            wx = x * p_span_y + p_mid_x
            wy = y * p_span_y + p_min_y
            wz = z * p_span_y + p_mid_z
            v.co = inv_mw @ Vector((wx, -wz, wy))
        obj.data.update()
        # Keep Ecorche hidden by default in viewport so clean clay body matches website
        obj.hide_set(True)

    # Dark studio background + 3-point studio lighting matching website
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.008, 0.009, 0.011, 1.0)
        bg.inputs["Strength"].default_value = 1.0

    for name, loc, energy in [
        ("KeyLight", (-1.5, -3.4, 4.6), 320.0),
        ("FillLight", (3.4, -2.6, 1.2), 95.0),
        ("RimLight", (0.0, 3.8, 3.2), 210.0),
    ]:
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = 2.5
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        lobj.location = loc
        direction = Vector((0.0, 0.0, 0.0)) - lobj.location
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(lobj)

    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    space.shading.type = "MATERIAL"

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND_PATH)
    print(f"Saved {OUT_BIN_PATH} ({os.path.getsize(OUT_BIN_PATH)} bytes), {OUT_META_PATH}, and {OUT_BLEND_PATH}")


if __name__ == "__main__":
    main()
