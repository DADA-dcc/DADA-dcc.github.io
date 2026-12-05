#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
blender_park_assets.py — 为 3D 游乐园生成「星门」拱架资产（Blender 4.x）

用法（无头模式，无需打开界面）：
    blender -b -P tools/blender_park_assets.py -- --out assets/arch.json
    blender -b -P tools/blender_park_assets.py -- --out assets/arch.json --render preview.png

本机已验证（Blender 4.2.9 LTS 便携版，解压在仓库外的 tools/ 目录）：
    tools/blender-4.2.9-windows-x64/blender.exe -b -P tools/blender_park_assets.py -- --out assets/arch.json

输出格式（与 three.js 侧 ext/attractions.js 的加载器对应）：
    { "name": "star-gate", "positions": [...], "indices": [...] }

说明：
  * 只导出顶点位置与三角面索引，法线交给 three.js 的 computeVertexNormals() 生成。
    这样脚本不依赖 Blender 各版本之间反复变动的法线 API（calc_normals / vertex_normals
    在 3.x → 4.x 期间换过实现），跨版本更稳。
  * 全部部件先 join 成一个 mesh，再统一导出，避免多次 draw call。
  * 尺寸与 ext/attractions.js 里程序化版本的星门一致（半宽 2.8、柱高 5.4），可直接替换。
  * Blender 是 Z-up、three.js 是 Y-up，导出时按 glTF 惯例做了 (x, y, z) -> (x, z, -y)。

已验证：Blender 4.2.9 LTS 无头模式实测通过，输出 2674 顶点 / 5304 三角面。
"""

import bpy
import bmesh
import json
import math
import os
import sys
import argparse


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="assets/arch.json")
    p.add_argument("--render", default=None, help="可选：渲染一张预览图到该路径")
    p.add_argument("--segments", type=int, default=48, help="圆环细分")
    return p.parse_args(argv)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    # 清掉残留数据块，避免重复运行时累加
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.curves):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def add_cylinder(name, radius, depth, location, rotation=(0, 0, 0), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=radius, depth=depth,
        location=location, rotation=rotation
    )
    obj = bpy.context.active_object
    obj.name = name
    return obj


def add_torus(name, major, minor, location, rotation=(0, 0, 0), major_seg=48, minor_seg=12):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor,
        major_segments=major_seg, minor_segments=minor_seg,
        location=location, rotation=rotation
    )
    obj = bpy.context.active_object
    obj.name = name
    return obj


def add_ico(name, radius, location):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius, location=location)
    obj = bpy.context.active_object
    obj.name = name
    return obj


def build_gate(segments=48):
    """构建星门：两根柱 + 顶部整环拱 + 柱身装饰环 + 中央悬浮晶体。"""
    W, H = 2.8, 5.4          # 与 ext/attractions.js 的 GATE_W / GATE_H 对齐
    parts = []

    # 两根立柱（上细下粗）
    for s in (-1, 1):
        parts.append(add_cylinder(f"pillar_{s}", 0.40, H, (s * W, 0, H / 2), verts=24))
        parts.append(add_cylinder(f"pillar_cap_{s}", 0.46, 0.34, (s * W, 0, H + 0.05), verts=24))
        parts.append(add_cylinder(f"pillar_base_{s}", 0.52, 0.5, (s * W, 0, 0.25), verts=24))
        # 柱身两道装饰环（水平环绕，Blender 默认 torus 就在 XY 平面 = 水平）
        for i, z in enumerate((1.4, 3.4)):
            parts.append(add_torus(f"ring_{s}_{i}", 0.44, 0.045, (s * W, 0, z),
                                   major_seg=32, minor_seg=8))

    # 顶部整环：外径略大于柱距，形成"星门"轮廓
    parts.append(add_torus("arch", W, 0.18, (0, 0, H),
                           rotation=(math.radians(90), 0, 0),
                           major_seg=segments, minor_seg=14))
    # 内圈细环
    parts.append(add_torus("arch_inner", W - 0.55, 0.06, (0, 0, H),
                           rotation=(math.radians(90), 0, 0),
                           major_seg=segments, minor_seg=10))
    # 环上四个节点球
    for i in range(4):
        a = math.radians(45 + i * 90)
        parts.append(add_ico(f"node_{i}", 0.26,
                             (math.cos(a) * W, 0, H + math.sin(a) * W)))
    # 中央悬浮晶体
    parts.append(add_ico("gem", 0.42, (0, 0, H - 0.9)))

    return parts


def join_all(parts):
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = "StarGate"
    return obj


def export_json(obj, path, name="star-gate"):
    """三角化后导出 positions + indices。"""
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.quads_convert_to_tris(quad_method="BEAUTY", ngon_method="BEAUTY")
    bpy.ops.object.mode_set(mode="OBJECT")

    me = obj.data
    positions = []
    for v in me.vertices:
        co = obj.matrix_world @ v.co
        # Blender 是 Z-up，three.js 是 Y-up：按 glTF 惯例转换 (x, y, z) -> (x, z, -y)
        positions.extend([round(co.x, 4), round(co.z, 4), round(-co.y, 4)])
    indices = []
    for poly in me.polygons:
        vs = list(poly.vertices)
        if len(vs) == 3:
            indices.extend(vs)
        elif len(vs) == 4:
            indices.extend([vs[0], vs[1], vs[2], vs[0], vs[2], vs[3]])

    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"name": name, "positions": positions, "indices": indices}, f)

    print(f"[ok] {path}: {len(me.vertices)} 顶点 / {len(indices)//3} 三角面")


def setup_render(obj):
    """给可选预览图配一点灯光和材质。"""
    mat = bpy.data.materials.new("gate_mat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.16, 0.12, 0.31, 1)
        bsdf.inputs["Metallic"].default_value = 0.8
        bsdf.inputs["Roughness"].default_value = 0.28
    obj.data.materials.append(mat)

    bpy.ops.object.light_add(type="AREA", location=(6, -10, 10))
    bpy.context.active_object.data.energy = 1500
    bpy.ops.object.camera_add(location=(14, -16, 9), rotation=(math.radians(75), 0, math.radians(41)))
    bpy.context.scene.camera = bpy.context.active_object
    bpy.context.scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in \
        [e.bl_idname for e in bpy.types.RenderEngine.__subclasses__()] else "BLENDER_EEVEE"
    bpy.context.scene.render.resolution_x = 960
    bpy.context.scene.render.resolution_y = 720


def main():
    args = parse_args()
    clear_scene()
    parts = build_gate(args.segments)
    obj = join_all(parts)

    if args.render:
        setup_render(obj)
        bpy.context.scene.render.filepath = os.path.abspath(args.render)
        bpy.ops.render.render(write_still=True)
        print(f"[ok] 预览图 {args.render}")

    export_json(obj, args.out)


if __name__ == "__main__":
    main()
