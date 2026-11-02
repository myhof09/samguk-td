// PixelFX sheet importer (Unity 2021.2+ / Unity 6, needs the 2D Sprite package: com.unity.2d.sprite).
// Tools > PixelFX > Import Sheet: pick a pixelfx sheet JSON (Aseprite-style, from pixelfx `tools/render.mjs --sheet`
// or samguk-td `npm run fx:render`; its PNG next to it). It copies both into Assets/PixelFX/<name>/ (unless they are
// already under Assets), imports the PNG as a pixel-art sprite sheet (point filter, no compression, no mipmaps) sliced
// into the JSON's frames with the effect's pivot, and makes <name>.anim: a SpriteRenderer clip with every frame's own
// duration, looping if the effect loops, and an "OnPixelFxImpact" event on the impact frame (PixelFxImpact receives it).
// Copy the whole PixelFX folder (Editor + Runtime) into any Unity project's Assets.

using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.U2D.Sprites;
using UnityEngine;

namespace PixelFx.Editor
{
    public static class PixelFxSheetImporter
    {
        const string Root = "Assets/PixelFX";
        const float PixelsPerUnit = 16f; // change to your project's pixel-art PPU

        [System.Serializable] class Rect { public int x, y, w, h; }
        [System.Serializable] class Frame { public string filename; public Rect frame; public int duration; }
        [System.Serializable] class Size { public int w, h; }
        [System.Serializable] class Hit { public float t, freeze; }
        [System.Serializable] class Act { public Hit[] hits; }
        [System.Serializable] class Info { public string id, name; public float fps; public bool loop; public int frames, columns; public int[] frameSize, pivot; public Act act; }
        [System.Serializable] class Play { public int impactFrame = -1, impactMs, freezeMs; public string blend; }
        [System.Serializable] class Meta { public string image; public Size size; public Info pixelfx; public Play play; }
        [System.Serializable] class Sheet { public Frame[] frames; public Meta meta; }

        [MenuItem("Tools/PixelFX/Import Sheet")]
        static void ImportMenu()
        {
            var json = EditorUtility.OpenFilePanel("PixelFX sheet JSON", "", "json");
            if (string.IsNullOrEmpty(json)) return;
            var clip = Import(json);
            if (clip != null)
            {
                Selection.activeObject = clip;
                EditorGUIUtility.PingObject(clip);
            }
        }

        /// <summary>Imports a pixelfx sheet (JSON path, absolute or under Assets) and returns its AnimationClip.</summary>
        public static AnimationClip Import(string jsonPath)
        {
            var sheet = JsonUtility.FromJson<Sheet>(File.ReadAllText(jsonPath));
            if (sheet?.frames == null || sheet.frames.Length == 0 || sheet.meta?.pixelfx == null)
            {
                EditorUtility.DisplayDialog("PixelFX", "Not a pixelfx sheet (no frames or meta.pixelfx).", "OK");
                return null;
            }
            var info = sheet.meta.pixelfx;
            var name = Path.GetFileNameWithoutExtension(jsonPath);
            var srcPng = Path.Combine(Path.GetDirectoryName(jsonPath), string.IsNullOrEmpty(sheet.meta.image) ? name + ".png" : sheet.meta.image);
            if (!File.Exists(srcPng))
            {
                EditorUtility.DisplayDialog("PixelFX", "The sheet PNG is missing: " + srcPng, "OK");
                return null;
            }

            // into the project
            var dir = AssetPath(Path.GetDirectoryName(Path.GetFullPath(srcPng)));
            if (dir == null)
            {
                dir = Root + "/" + name;
                Directory.CreateDirectory(dir);
                File.Copy(srcPng, dir + "/" + Path.GetFileName(srcPng), true);
                File.Copy(jsonPath, dir + "/" + Path.GetFileName(jsonPath), true);
                AssetDatabase.Refresh();
            }
            var pngAsset = dir + "/" + Path.GetFileName(srcPng);

            // the texture: pixel art, sliced into the frames
            var ti = (TextureImporter)AssetImporter.GetAtPath(pngAsset);
            ti.textureType = TextureImporterType.Sprite;
            ti.spriteImportMode = SpriteImportMode.Multiple;
            ti.filterMode = FilterMode.Point;
            ti.textureCompression = TextureImporterCompression.Uncompressed;
            ti.mipmapEnabled = false;
            ti.alphaIsTransparency = true;
            ti.spritePixelsPerUnit = PixelsPerUnit;
            ti.maxTextureSize = Mathf.Max(2048, Mathf.NextPowerOfTwo(Mathf.Max(sheet.meta.size.w, sheet.meta.size.h)));

            var factory = new SpriteDataProviderFactories();
            factory.Init();
            var provider = factory.GetSpriteEditorDataProviderFromObject(ti);
            provider.InitSpriteEditorDataProvider();
            var texH = sheet.meta.size.h;
            var fw = info.frameSize[0];
            var fh = info.frameSize[1];
            var pivot = new Vector2((float)info.pivot[0] / fw, 1f - (float)info.pivot[1] / fh); // (JSON y is top-down)
            var rects = sheet.frames.Select((f, i) => new SpriteRect
            {
                name = name + "_" + i,
                spriteID = GUID.Generate(),
                rect = new UnityEngine.Rect(f.frame.x, texH - f.frame.y - f.frame.h, f.frame.w, f.frame.h),
                alignment = SpriteAlignment.Custom,
                pivot = pivot,
            }).ToArray();
            provider.SetSpriteRects(rects);
            var names = provider.GetDataProvider<ISpriteNameFileIdDataProvider>();
            names?.SetNameFileIdPairs(rects.Select(r => new SpriteNameFileIdPair(r.name, r.spriteID)));
            provider.Apply();
            ti.SaveAndReimport();

            var sprites = AssetDatabase.LoadAllAssetsAtPath(pngAsset).OfType<Sprite>()
                .ToDictionary(s => s.name);

            // the clip: each frame at its own duration
            var clip = new AnimationClip { frameRate = info.fps > 0 ? info.fps : 30f };
            var keys = new List<ObjectReferenceKeyframe>();
            var t = 0f;
            for (var i = 0; i < sheet.frames.Length; i++)
            {
                keys.Add(new ObjectReferenceKeyframe { time = t, value = sprites[name + "_" + i] });
                t += (sheet.frames[i].duration > 0 ? sheet.frames[i].duration : 1000f / clip.frameRate) / 1000f;
            }
            keys.Add(new ObjectReferenceKeyframe { time = t, value = sprites[name + "_" + (sheet.frames.Length - 1)] }); // (holds the last frame its full duration)
            var binding = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
            AnimationUtility.SetObjectReferenceCurve(clip, binding, keys.ToArray());
            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime = info.loop;
            AnimationUtility.SetAnimationClipSettings(clip, settings);

            // impact: meta.play (samguk-td fx:render), else the act's first hit
            var hit = info.act?.hits != null && info.act.hits.Length > 0 ? info.act.hits[0] : null;
            var impact = sheet.meta.play != null && sheet.meta.play.impactFrame >= 0 ? sheet.meta.play.impactFrame
                : hit != null ? Mathf.RoundToInt(hit.t * clip.frameRate) : -1;
            if (impact >= 0 && !info.loop)
            {
                impact = Mathf.Clamp(impact, 0, sheet.frames.Length - 1);
                var freeze = sheet.meta.play != null && sheet.meta.play.freezeMs > 0 ? sheet.meta.play.freezeMs / 1000f : hit?.freeze ?? 0f;
                AnimationUtility.SetAnimationEvents(clip, new[]
                {
                    new AnimationEvent { time = keys[impact].time, functionName = "OnPixelFxImpact", floatParameter = freeze },
                });
            }

            var clipPath = dir + "/" + name + ".anim";
            AssetDatabase.DeleteAsset(clipPath);
            AssetDatabase.CreateAsset(clip, clipPath);
            AssetDatabase.SaveAssets();
            var blend = sheet.meta.play?.blend ?? "add";
            Debug.Log($"PixelFX: {info.id} -> {clipPath} ({sheet.frames.Length} frames, {(info.loop ? "loop" : "one-shot")}, " +
                      $"impact frame {impact}, blend {blend}{(blend == "add" ? ": use an additive sprite material" : "")})");
            return clip;
        }

        /// <summary>"Assets/..." for a folder inside this project, else null.</summary>
        static string AssetPath(string full)
        {
            var assets = Path.GetFullPath(Application.dataPath).Replace('\\', '/');
            full = full.Replace('\\', '/');
            return full == assets || full.StartsWith(assets + "/") ? "Assets" + full.Substring(assets.Length) : null;
        }
    }
}
