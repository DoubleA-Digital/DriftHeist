# Blender headless: drop every face whose material name starts with one of the given prefixes, then export (textures <=1024 px).
# usage: Blender -b --factory-startup --python strip_materials.py -- in.gltf out.glb Prefix1,Prefix2
import bpy, bmesh, sys
argv = sys.argv[sys.argv.index('--') + 1:]
src, dst, drop = argv[0], argv[1], tuple(argv[2].split(','))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    kill = [f for f in bm.faces if f.material_index < len(o.material_slots) and o.material_slots[f.material_index].material and o.material_slots[f.material_index].material.name.startswith(drop)]
    bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(me); bm.free()
for img in bpy.data.images:
    w, h = img.size
    if max(w, h) > 1024:
        k = 1024 / max(w, h); img.scale(max(1, int(w * k)), max(1, int(h * k)))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_yup=True, export_apply=True, export_image_format='AUTO', export_jpeg_quality=85)
