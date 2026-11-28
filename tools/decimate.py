# Blender headless: import a glTF, decimate the big meshes so the whole model lands near a triangle budget, export GLB.
# usage: Blender -b --factory-startup --python decimate.py -- in.gltf out.glb targetTris [web]
#   web: Draco-compress geometry and shrink textures to <=1024 px (much smaller downloads; three r128 can't read WebP)
import bpy, sys

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst, target = argv[0], argv[1], int(argv[2])
mode = argv[3] if len(argv) > 3 else ''
web = mode in ('web', 'tex')   # tex: shrink textures only (for loaders without Draco)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

def tris(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)

objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
seen = {}
for o in objs:                      # shared meshes would block modifier_apply
    if o.data.users > 1:
        o.data = o.data.copy()
counts = {o.name: tris(o.data) for o in objs}
total = sum(counts.values())
small = sum(c for c in counts.values() if c <= 800)
big = total - small
ratio = max(0.06, min(1.0, (target - small) / big)) if big else 1.0
print('DECIMATE total', total, 'big', big, 'ratio', round(ratio, 3))

if ratio < 0.98:
    for o in objs:
        if counts[o.name] <= 800:
            continue
        m = o.modifiers.new('dec', 'DECIMATE')
        m.decimate_type = 'COLLAPSE'
        m.ratio = ratio
        m.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = o
        for s in bpy.context.selected_objects:
            s.select_set(False)
        o.select_set(True)
        bpy.ops.object.modifier_apply(modifier=m.name)

after = sum(tris(o.data) for o in bpy.context.scene.objects if o.type == 'MESH')
print('DECIMATE after', after)
opts = dict(filepath=dst, export_format='GLB', export_yup=True, export_apply=True)
if web:
    for img in bpy.data.images:
        w, h = img.size
        if max(w, h) > 1024:
            k = 1024 / max(w, h); img.scale(max(1, int(w * k)), max(1, int(h * k)))
    opts.update(export_image_format='AUTO', export_jpeg_quality=85)
    if mode == 'web':
        opts.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
bpy.ops.export_scene.gltf(**opts)
print('DECIMATE wrote', dst)
