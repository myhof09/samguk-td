"""Game music from the picked candidates (art/audio/candidates, the user's picks; see docs/overnight-log.md):
trim quiet heads / tails, shorten long silent gaps inside a track, make boss / final loops seamless, repeat very
short loops to a playable length, normalise loudness, then encode src/assets/music/<id>.ogg (Opus) + .mp3 and
src/assets/music/music.json (tracks with title / author / license, playlists per game state).
    python build_music.py            (ComfyUI's embedded python: PyAV + numpy)
Swapping a song = editing one line of PICKS / PLAYLISTS.
"""
import json, os, sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from audiolib import encode, load  # noqa: E402

SR = 48000
C = os.path.join(HERE, "candidates")
ARC = "D:/ai-game/_archive/samguk-td/audio"  # (candidates kept outside the repo; an absolute path in PICKS wins over C)
OUT = os.path.join(HERE, "..", "..", "src", "assets", "music")
TARGET_DB = -17.0  # gated RMS of every track (dBFS)
LIMIT = 0.89  # soft limiter threshold

# id: (file under candidates/, title, author, license, kind)  kind: track (plays to the end), loop (seamless),
# loop! (the file is already a seamless loop: keep its exact length), sting (plays once), rep (short loop: repeat)
PICKS = {
    # lobby (the user's five)
    "lobby_asianoriental1": ("lobby/asianoriental1/asianoriental1.ogg", "AsianOriental1", "Tozan", "CC0", "track"),
    "lobby_liyan": ("lobby/liyan/liyan.mp3", "Liyan", "elerya", "CC-BY 3.0", "track"),
    "lobby_orien": ("lobby/orien/orien_1.ogg", "Orien", "Tozan", "CC0", "track"),
    "lobby_peace_valley": ("lobby/orient-peace-valley/orien1.ogg", "Orient Peace Valley", "Tozan", "CC0", "track"),
    "lobby_misty_mountains": ("lobby/rpg-misty-mountains/RPG_-_Misty_Mountains.ogg", "RPG - Misty Mountains", "Hitctrl", "CC-BY 3.0", "track"),
    # rounds 1-10
    "b1_ace1": ("block1/acestep/block1_1.flac", "행군 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b1_ace2": ("block1/acestep/block1_2.flac", "행군 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b1_asianoriental2": ("block1/asianoriental2/asianoriental2.ogg", "AsianOriental2", "Tozan", "CC0", "track"),
    "b1_elephants": ("block1/kingdom-of-a-million-elephants-under-a-white-parasol/kingdom of a million elephants under a white parasol_3.ogg", "Kingdom of a Million Elephants under a White Parasol", "Spring Spring", "CC0", "track"),
    "b1_orient17": ("block1/rpg-orient-17/rpgorient17_0.ogg", "RPG Orient 17", "Tozan", "CC0", "track"),
    "b1_sunrise": ("block1/sunrise-in-the-dynasty/Sunrise_in_the_Dynasty.mp3", "Sunrise in the Dynasty", "Yottabyte1024", "CC-BY 3.0", "track"),
    "b1_jade_throne": ("block1/views-from-atop-the-jade-kings-throne/Views From Atop the Jade Kings Throne.ogg", "Views From Atop the Jade King's Throne", "Hitctrl", "CC-BY 3.0", "track"),
    # 11-20
    "b2_ace1": ("block2/acestep/block2_1.flac", "질주 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b2_ace2": ("block2/acestep/block2_2.flac", "질주 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b2_drums_of_dawn": ("block2/drums-of-dawn/magorynet-tkucza-drumsofdawn.mp3", "Drums of Dawn", "Magnesus", "CC-BY 3.0", "track"),
    "b2_light_battle": ("block2/light-battle-theme/Light battle_1.ogg", "Light Battle Theme", "Alexandr Zhelanov", "CC-BY 4.0", "track"),
    "b2_ritual": ("block2/ritual/ritual-norm_0.ogg", "Ritual", "brainiac256", "CC-BY 3.0", "track"),
    "b2_samurai_nights": ("block2/samurai-nights/Samurai-Nights-Demo.mp3", "Samurai Nights", "Majadroid", "CC-BY 3.0", "track"),
    # 21-30
    "b3_ace2": ("block3/acestep/block3_2.flac", "전면전 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b3_massive": ("block3/massive-battle/massive_hunt.wav", "Massive Battle", "Eldritch Grim", "CC0", "rep"),
    "b3_revenge": ("block3/revenge/Revenge.mp3", "Revenge", "TAD", "CC-BY 4.0", "track"),
    "b3_samurai": ("block3/samurai/Samurai.wav", "Samurai", "TAD", "CC-BY 4.0", "track"),
    "b3_taiko": ("block3/taiko-drums-seamless-loop/taiko-drums_0.ogg", "Taiko Drums (seamless loop)", "congusbongus (from jobro)", "CC-BY 3.0", "track"),
    # 31-40
    "b4_ace1": ("block4/acestep/block4_1.flac", "고조 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b4_ace2": ("block4/acestep/block4_2.flac", "고조 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b4_pursuit": ("block4/determined-pursuit-epic-orchestra-loop/determined_pursuit_loop.wav", "Determined Pursuit", "Emma_MA", "CC0", "track"),
    "b4_chaos": ("block4/invasion-of-chaos/Invasion of Chaos.ogg", "Invasion of Chaos", "Alexandr Zhelanov", "CC-BY 3.0", "track"),
    "b4_militarism": ("block4/never-ceasing-militarism/never-ceasing militarism.ogg", "Never-ceasing Militarism", "Spring Spring", "CC-BY 3.0", "track"),
    "b4_war_theme": ("block4/war-theme/war theme ver 2.ogg", "War Theme (ver 2)", "Spring Spring", "CC0", "track"),
    # 41-50
    "b5_ace1": ("block5/acestep/block5_1.flac", "위기 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b5_battle_march": ("block5/battle-march-epic-orchestral-music-loop/POL-battle-march-short_0.wav", "Battle March (loop)", "PlayOnLoop.com", "CC-BY 3.0", "rep"),
    "b5_percussion": ("block5/cinematic-percussion-loop/Cinematic percussion loop 2.wav", "Cinematic Percussion Loop 2", "Marwan Antonios", "CC0", "rep"),
    "b5_fantasy_armies": ("block5/fantasy-armies/Fantasy Armies.ogg", "Fantasy Armies", "Alexandr Zhelanov", "CC-BY 3.0", "track"),
    "b5_fallen_samurai": ("block5/the-last-samurai/The fallen Samurai.wav", "The Fallen Samurai", "Pro Sensory", "CC0", "track"),
    # 51-59 (the user's five)
    "b6_ace2": ("block6/acestep/block6_2.flac", "대전 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "b6_endgame": ("block6/epic-endgame-cinematic/ChoirChordsBassMaster.wav", "Epic Endgame Cinematic", "cynicmusic", "CC0", "track"),
    "b6_our_battle": ("block6/its-our-battle/It's our battle.ogg", "It's Our Battle", "Alexandr Zhelanov", "CC-BY 3.0", "track"),
    "b6_lament": ("block6/laments-of-the-war/Lament of the War - Lossless FLAC.flac", "Lament of the War", "Cethiel", "CC0", "track"),
    "b6_rise_of_spirit": ("block6/rise-of-spirit/Rise of spirit.ogg", "Rise of Spirit", "Alexandr Zhelanov", "CC-BY 3.0", "track"),
    # bosses: one track per boss round (the user's picks, folders 보스10..보스50)
    "boss10": ("boss/보스10/boss_1.flac", "장각 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "boss20": ("boss/보스20/boss_koto.mp3", "Boss Koto", "G_P", "CC0", "loop"),
    "boss30": ("boss/보스30/Heavy Concept A Bass Master.wav", "Dramatic Boss Encounter", "cynicmusic", "CC0", "loop"),
    "boss40": ("boss/보스40/little_war_march_or_to_death_with_a_smile.ogg", "Little War March or To Death with a Smile", "Alexandr Zhelanov", "CC-BY 4.0", "loop"),
    "boss50": ("boss/보스50/Juhani Junkala - Epic Boss Battle [Seamlessly Looping].wav", "Epic Boss Battle", "Juhani Junkala (SubspaceAudio)", "CC0", "loop!"),
    # round 60: 추악
    "final": ("final/colossal-boss-battle-theme/Blackmoor Colossus Loop.wav", "Blackmoor Colossus (loop, vocals)", "Matthew Pablo", "CC-BY 3.0", "loop!"),
    # late game (every candidate, random rotation): 몽고군 61-69, 징기스칸 70, 병마용 71-79, 진시황 80
    "mg_ace1": ("mongol/acestep/mongol_1.flac", "초원의 기마대 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "mg_ace2": ("mongol/acestep/mongol_2.flac", "초원의 기마대 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "mg_ace3": ("mongol/acestep/mongol_3.flac", "초원의 기마대 III (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "mg_endless": ("mongol/tribal-music/endless_expanse_3.ogg", "Tribal Music: Endless Expanse", "Alexandr Zhelanov", "CC-BY 4.0", "track"),
    "mg_green": ("mongol/tribal-music/green_forests_1.ogg", "Tribal Music: Green Forests", "Alexandr Zhelanov", "CC-BY 4.0", "track"),
    "mg_tribe": ("mongol/tribal-music/life_of_the_tribe_4.ogg", "Tribal Music: Life of the Tribe", "Alexandr Zhelanov", "CC-BY 4.0", "track"),
    "mg_oasis": ("mongol/tribal-music/the_great_oasis_2.ogg", "Tribal Music: The Great Oasis", "Alexandr Zhelanov", "CC-BY 4.0", "track"),
    "mg_agrual": ("mongol/theme-of-agrual/Theme of Agrual.mp3", "Theme of Agrual", "Matthew Pablo", "CC-BY 3.0", "track"),
    "mg_asian": ("mongol/generic-2-minute-asian-arrangement/Generic Asian Arrangement.ogg", "Generic 2-Minute Asian Arrangement", "Spring Spring", "CC-BY 3.0", "track"),
    "mg_cartoon": ("mongol/incompetech-cartoon-battle/Cartoon Battle.mp3", "Cartoon Battle", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "track"),
    "mg_five_armies": ("mongol/incompetech-five-armies/Five Armies.mp3", "Five Armies", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "track"),
    "gk_ace1": ("genghis/acestep/genghis_1.flac", "징기스칸 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "gk_ace2": ("genghis/acestep/genghis_2.flac", "징기스칸 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "gk_ace3": ("genghis/acestep/genghis_3.flac", "징기스칸 III (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "gk_slave": ("genghis/a-slave-to-no-one-rpg-orchestral-essentials-boss-music/A Slave To No One MP3.mp3", "A Slave To No One", "InspectorJ", "CC-BY 3.0", "loop"),
    "gk_winter": ("genghis/winter-legion/thewinterlegion.mp3", "Winter Legion", "Kemono", "CC-BY 3.0", "loop"),
    "gk_stronghold": ("genghis/stronghold-0/stronghold.mp3", "Stronghold", "Tausdei", "CC-BY 4.0", "loop"),
    "gk_dark_wizards": ("genghis/incompetech-final-battle-of-the-dark-wizards/Final Battle of the Dark Wizards.mp3", "Final Battle of the Dark Wizards", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    "gk_hitman": ("genghis/incompetech-hitman/Hitman.mp3", "Hitman", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    "tc_ace1": ("terracotta/acestep/terracotta_1.flac", "병마용 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "tc_ace2": ("terracotta/acestep/terracotta_2.flac", "병마용 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "tc_ace3": ("terracotta/acestep/terracotta_3.flac", "병마용 III (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "tc_temple": ("terracotta/ancient-temple/Ancient Temple.ogg", "Ancient Temple", "Alexandr Zhelanov", "CC-BY 4.0", "track"),
    "tc_shrine": ("terracotta/dark-shrine-loop/qubodup-yd-DarkShrineLoop-OpenGameArt.flac", "Dark Shrine Loop", "qubodup", "CC0", "rep"),
    "tc_desecrated": ("terracotta/the-descecrated-temple/The Desecrated Temple_1.mp3", "The Desecrated Temple", "Insydnis", "CC-BY 3.0", "track"),
    "tc_gloom": ("terracotta/incompetech-oppressive-gloom/Oppressive Gloom.mp3", "Oppressive Gloom", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "track"),
    "tc_emperor": ("terracotta/incompetech-mountain-emperor/Mountain Emperor.mp3", "Mountain Emperor", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "track"),
    "qs_ace1": ("qinshihuang/acestep/qinshihuang_1.flac", "시황제 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "qs_ace2": ("qinshihuang/acestep/qinshihuang_2.flac", "시황제 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "qs_ace3": ("qinshihuang/acestep/qinshihuang_3.flac", "시황제 III (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "qs_dream1": ("qinshihuang/dream-raid-cinematic-action-soundtrack/Dream Raid Part I.mp3", "Dream Raid: Part I", "Matthew Pablo", "CC-BY 3.0", "loop"),
    "qs_dream2": ("qinshihuang/dream-raid-cinematic-action-soundtrack/Dream Raid Part II.mp3", "Dream Raid: Part II", "Matthew Pablo", "CC-BY 3.0", "loop"),
    "qs_dream3": ("qinshihuang/dream-raid-cinematic-action-soundtrack/Dream Raid Part III.mp3", "Dream Raid: Part III", "Matthew Pablo", "CC-BY 3.0", "loop"),
    "qs_leap": ("qinshihuang/leap-into-eternity-live-orchestra/Leap into Eternity (Live Orchestra).mp3", "Leap Into Eternity (Live Orchestra)", "Matthew Pablo", "CC-BY 3.0", "loop"),
    "qs_crusade": ("qinshihuang/incompetech-crusade/Crusade.mp3", "Crusade", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    "qs_rising": ("qinshihuang/incompetech-rising-game/Rising Game.mp3", "Rising Game", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    "qs_truth": ("qinshihuang/incompetech-truth-of-the-legend/Truth of the Legend.mp3", "Truth of the Legend", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    # 제천대성 (2026-10-30, the user's 12 picks; candidates kept outside the repo in ARC): 81-89 random tracks,
    # 90 손오공 one random loop
    "wk_ace5": (ARC + "/wukong/acestep/wukong_5.flac", "제천대성 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "wk_ace4": (ARC + "/wukong/acestep/wukong_4.flac", "제천대성 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "wk_ace6": (ARC + "/wukong/acestep/wukong_6.flac", "제천대성 III (ACE-Step)", "ACE-Step 1.5 (local)", "own", "track"),
    "wk_imperial": (ARC + "/found/wukong/silverman-imperial-china-cinematic/Imperial China Cinematic.mp3", "Imperial China Cinematic", "Shane Ivers (silvermansound.com)", "CC-BY 4.0", "track"),
    "wk_big_mojo": (ARC + "/found/wukong/incompetech-big-mojo/Big Mojo.mp3", "Big Mojo", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "track"),
    "wk_tabuk": (ARC + "/found/wukong/incompetech-tabuk/Tabuk.mp3", "Tabuk", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "track"),
    "wb_ace1": (ARC + "/wukong_boss/acestep/wukong_boss_1.flac", "齊天大聖 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "wb_ace4": (ARC + "/wukong_boss/acestep/wukong_boss_4.flac", "齊天大聖 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "wb_ace5": (ARC + "/wukong_boss/acestep/wukong_boss_5.flac", "제천대성 손오공 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop"),
    "wb_killers": (ARC + "/found/wukong_boss/incompetech-killers/Killers.mp3", "Killers", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    "wb_magistar": (ARC + "/found/wukong_boss/incompetech-magistar/Magistar.mp3", "Magistar", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop"),
    "wb_fantasy_choir": (ARC + "/found/wukong_boss/fantasy-choir-3-orchestral-pieces/Fantasy Choir 2.mp3", "Fantasy Choir 2", "cesisco", "CC0", "loop"),
    # 산해경 (91-99) / 치우천왕 (100): the user's pools (2-minute seamless loops made from the candidates, art/audio/candidates/shanhai|chiyou/list.md)
    "sh_ace1": (ARC + "/shanhai/loops/shanhai_1.ogg", "산해경 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "sh_ace2": (ARC + "/shanhai/loops/shanhai_2.ogg", "산해경 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "sh_ace3": (ARC + "/shanhai/loops/shanhai_3.ogg", "산해경 III (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "sh_eastminster": (ARC + "/shanhai/loops/eastminster.ogg", "Eastminster", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop!"),
    "sh_asian_drums": (ARC + "/shanhai/loops/asian_drums.ogg", "Asian Drums", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop!"),
    "cy_ace1": (ARC + "/chiyou/loops/chiyou_1.ogg", "치우천왕 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "cy_ace2": (ARC + "/chiyou/loops/chiyou_2.ogg", "치우천왕 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "cy_ace3": (ARC + "/chiyou/loops/chiyou_3.ogg", "蚩尤 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "cy_ace4": (ARC + "/chiyou/loops/chiyou_4.ogg", "蚩尤 II (ACE-Step)", "ACE-Step 1.5 (local)", "own", "loop!"),
    "cy_corruption": (ARC + "/chiyou/loops/corruption.ogg", "Corruption", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop!"),
    "cy_final_count": (ARC + "/chiyou/loops/final_count.ogg", "Final Count", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop!"),
    "cy_halls_undead": (ARC + "/chiyou/loops/halls_of_the_undead.ogg", "Halls of the Undead", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "loop!"),
    # stingers
    "victory": ("victory/acestep/victory_2.flac", "승전 (ACE-Step)", "ACE-Step 1.5 (local)", "own", "sting"),
    "defeat": ("defeat/death-of-a-ninja-game-over/Death of a Ninja (Game Over).mp3", "Death of a Ninja (Game Over)", "Joth", "CC0", "sting"),
    # round 100 cleared: the last ~60 s (the triumphant part) of Long Road Ahead, faded (the user's pick of art/audio/candidates/victory100)
    "final_win": (ARC + "/victory/long_road_ahead_full.ogg", "Long Road Ahead", "Kevin MacLeod (incompetech.com)", "CC-BY 4.0", "sting"),
}
SOURCES = {  # OpenGameArt pages (credits)
    "lobby_asianoriental1": "opengameart.org/content/asianoriental1",
    "lobby_liyan": "opengameart.org/content/liyan",
    "lobby_orien": "opengameart.org/content/orien",
    "lobby_peace_valley": "opengameart.org/content/orient-peace-valley",
    "lobby_misty_mountains": "opengameart.org/content/rpg-misty-mountains",
    "b1_asianoriental2": "opengameart.org/content/asianoriental2",
    "b1_elephants": "opengameart.org/content/kingdom-of-a-million-elephants-under-a-white-parasol",
    "b1_orient17": "opengameart.org/content/rpg-orient-17",
    "b1_sunrise": "opengameart.org/content/sunrise-in-the-dynasty",
    "b1_jade_throne": "opengameart.org/content/views-from-atop-the-jade-kings-throne",
    "b2_drums_of_dawn": "opengameart.org/content/drums-of-dawn",
    "b2_light_battle": "opengameart.org/content/light-battle-theme",
    "b2_ritual": "opengameart.org/content/ritual",
    "b2_samurai_nights": "opengameart.org/content/samurai-nights",
    "b3_massive": "opengameart.org/content/massive-battle",
    "b3_revenge": "opengameart.org/content/revenge",
    "b3_samurai": "opengameart.org/content/samurai",
    "b3_taiko": "opengameart.org/content/taiko-drums-seamless-loop",
    "b4_pursuit": "opengameart.org/content/determined-pursuit-epic-orchestra-loop",
    "b4_chaos": "opengameart.org/content/invasion-of-chaos",
    "b4_militarism": "opengameart.org/content/never-ceasing-militarism",
    "b4_war_theme": "opengameart.org/content/war-theme",
    "b5_battle_march": "opengameart.org/content/battle-march-epic-orchestral-music-loop",
    "b5_percussion": "opengameart.org/content/cinematic-percussion-loop",
    "b5_fantasy_armies": "opengameart.org/content/fantasy-armies",
    "b5_fallen_samurai": "opengameart.org/content/the-last-samurai",
    "b6_endgame": "opengameart.org/content/epic-endgame-cinematic",
    "b6_our_battle": "opengameart.org/content/its-our-battle",
    "b6_lament": "opengameart.org/content/laments-of-the-war",
    "b6_rise_of_spirit": "opengameart.org/content/rise-of-spirit",
    "boss20": "opengameart.org/content/bosskoto",
    "boss30": "opengameart.org/content/dramatic-boss-encounter",
    "boss40": "opengameart.org/content/little-war-march-or-to-death-with-a-smile",
    "boss50": "opengameart.org/content/boss-battle-music",
    "final": "opengameart.org/content/colossal-boss-battle-theme",
    "defeat": "opengameart.org/content/death-of-a-ninja-game-over",
    "mg_endless": "opengameart.org/content/tribal-music",
    "mg_green": "opengameart.org/content/tribal-music",
    "mg_tribe": "opengameart.org/content/tribal-music",
    "mg_oasis": "opengameart.org/content/tribal-music",
    "mg_agrual": "opengameart.org/content/theme-of-agrual",
    "mg_asian": "opengameart.org/content/generic-2-minute-asian-arrangement",
    "gk_slave": "opengameart.org/content/a-slave-to-no-one-rpg-orchestral-essentials-boss-music",
    "gk_winter": "opengameart.org/content/winter-legion",
    "gk_stronghold": "opengameart.org/content/stronghold-0",
    "tc_temple": "opengameart.org/content/ancient-temple",
    "tc_shrine": "opengameart.org/content/dark-shrine-loop",
    "tc_desecrated": "opengameart.org/content/the-descecrated-temple",
    "qs_dream1": "opengameart.org/content/dream-raid-cinematic-action-soundtrack",
    "qs_dream2": "opengameart.org/content/dream-raid-cinematic-action-soundtrack",
    "qs_dream3": "opengameart.org/content/dream-raid-cinematic-action-soundtrack",
    "qs_leap": "opengameart.org/content/leap-into-eternity-live-orchestra",
    "mg_cartoon": "incompetech.com/music/royalty-free/music.html",
    "mg_five_armies": "incompetech.com/music/royalty-free/music.html",
    "gk_dark_wizards": "incompetech.com/music/royalty-free/music.html",
    "gk_hitman": "incompetech.com/music/royalty-free/music.html",
    "tc_gloom": "incompetech.com/music/royalty-free/music.html",
    "tc_emperor": "incompetech.com/music/royalty-free/music.html",
    "qs_crusade": "incompetech.com/music/royalty-free/music.html",
    "qs_rising": "incompetech.com/music/royalty-free/music.html",
    "qs_truth": "incompetech.com/music/royalty-free/music.html",
    "wk_imperial": "silvermansound.com/free-music/imperial-china-cinematic",
    "wk_big_mojo": "incompetech.com/music/royalty-free/music.html",
    "wk_tabuk": "incompetech.com/music/royalty-free/music.html",
    "wb_killers": "incompetech.com/music/royalty-free/music.html",
    "wb_magistar": "incompetech.com/music/royalty-free/music.html",
    "wb_fantasy_choir": "opengameart.org/content/fantasy-choir-3-orchestral-pieces",
    "final_win": "incompetech.com/music/royalty-free/music.html",
    "sh_eastminster": "incompetech.com/music/royalty-free/music.html",
    "sh_asian_drums": "incompetech.com/music/royalty-free/music.html",
    "cy_corruption": "incompetech.com/music/royalty-free/music.html",
    "cy_final_count": "incompetech.com/music/royalty-free/music.html",
    "cy_halls_undead": "incompetech.com/music/royalty-free/music.html",
}
PLAYLISTS = {
    "lobby": ["lobby_asianoriental1", "lobby_liyan", "lobby_orien", "lobby_peace_valley", "lobby_misty_mountains"],
    "block1": ["b1_ace1", "b1_ace2", "b1_asianoriental2", "b1_elephants", "b1_orient17", "b1_sunrise", "b1_jade_throne"],
    "block2": ["b2_ace1", "b2_ace2", "b2_drums_of_dawn", "b2_light_battle", "b2_ritual", "b2_samurai_nights"],
    "block3": ["b3_ace2", "b3_massive", "b3_revenge", "b3_samurai", "b3_taiko"],
    "block4": ["b4_ace1", "b4_ace2", "b4_pursuit", "b4_chaos", "b4_militarism", "b4_war_theme"],
    "block5": ["b5_ace1", "b5_battle_march", "b5_percussion", "b5_fantasy_armies", "b5_fallen_samurai"],
    "block6": ["b6_ace2", "b6_endgame", "b6_our_battle", "b6_lament", "b6_rise_of_spirit"],
    "boss10": ["boss10"],
    "boss20": ["boss20"],
    "boss30": ["boss30"],
    "boss40": ["boss40"],
    "boss50": ["boss50"],
    "final": ["final"],
    "mongol": ["mg_ace1", "mg_ace2", "mg_ace3", "mg_endless", "mg_green", "mg_tribe", "mg_oasis", "mg_agrual", "mg_asian", "mg_cartoon", "mg_five_armies"],
    "genghis": ["gk_ace1", "gk_ace2", "gk_ace3", "gk_slave", "gk_winter", "gk_stronghold", "gk_dark_wizards", "gk_hitman"],
    "terracotta": ["tc_ace1", "tc_ace2", "tc_ace3", "tc_temple", "tc_shrine", "tc_desecrated", "tc_gloom", "tc_emperor"],
    "qinshihuang": ["qs_ace1", "qs_ace2", "qs_ace3", "qs_dream1", "qs_dream2", "qs_dream3", "qs_leap", "qs_crusade", "qs_rising", "qs_truth"],
    "victory": ["victory"],
    "defeat": ["defeat"],
    "final_win": ["final_win"],
    "wukong": ["wk_ace5", "wk_ace4", "wk_ace6", "wk_imperial", "wk_big_mojo", "wk_tabuk"],
    "wukong_boss": ["wb_ace1", "wb_ace4", "wb_ace5", "wb_killers", "wb_magistar", "wb_fantasy_choir"],
    "shanhai": ["sh_ace1", "sh_ace2", "sh_ace3", "sh_eastminster", "sh_asian_drums"],
    "chiyou": ["cy_ace1", "cy_ace2", "cy_ace3", "cy_ace4", "cy_corruption", "cy_final_count", "cy_halls_undead"]
}


def load_stereo(path):
    import av

    c = av.open(path)
    rs = av.AudioResampler(format="fltp", layout="stereo", rate=SR)
    out = []
    for fr in c.decode(audio=0):
        for f in rs.resample(fr):
            out.append(f.to_ndarray())
    for f in rs.resample(None):
        out.append(f.to_ndarray())
    c.close()
    return np.concatenate(out, axis=1).astype(np.float32)


def frames_db(a, w):
    n = a.shape[1] // w
    m = (a[:, : n * w] ** 2).mean(axis=0).reshape(n, w).mean(axis=1)
    return 10 * np.log10(m + 1e-12)


def trim(a, thr=-50.0):
    """Cut quiet head / tail (keep 50 ms)."""
    w = SR // 50
    db = frames_db(a, w)
    loud = np.nonzero(db > thr)[0]
    if not len(loud):
        return a
    s = max(0, loud[0] * w - SR // 20)
    e = min(a.shape[1], (loud[-1] + 1) * w + SR // 20)
    return a[:, s:e]


def squeeze_gaps(a, thr=-45.0, longest=3.0, keep=1.0):
    """Silent stretches longer than `longest` s inside a track are shortened to `keep` s (with short fades)."""
    w = SR // 10
    db = frames_db(a, w)
    quiet = db < thr
    out, pos, i = [], 0, 0
    n = len(quiet)
    while i < n:
        if quiet[i]:
            j = i
            while j < n and quiet[j]:
                j += 1
            if (j - i) * w / SR > longest and i > 0 and j < n:
                cut0 = i * w + int(keep / 2 * SR)
                cut1 = j * w - int(keep / 2 * SR)
                out.append(a[:, pos:cut0])
                pos = cut1
            i = j
        else:
            i += 1
    out.append(a[:, pos:])
    if len(out) == 1:
        return a
    f = SR // 20
    for k in range(len(out) - 1):  # tiny fades at the joins
        out[k][:, -f:] *= np.linspace(1, 0, f)
        out[k + 1][:, :f] *= np.linspace(0, 1, f)
    return np.concatenate(out, axis=1)


def loopify(a, xf=2.0):
    """Seamless loop: the last `xf` s cross-fade (equal power) into the first `xf` s; playing the result looped
    has no jump."""
    n = int(xf * SR)
    if a.shape[1] < 4 * n:
        n = a.shape[1] // 4
    t = np.linspace(0, np.pi / 2, n)
    head = a[:, :n] * np.sin(t) + a[:, -n:] * np.cos(t)
    return np.concatenate([head, a[:, n:-n]], axis=1)


def repeat_to(a, seconds, xf=0.03):
    """A short loop repeated to at least `seconds` (tiny cross-fades at the seams), ending with a 2 s fade."""
    reps = max(1, int(np.ceil(seconds * SR / a.shape[1])))
    out = np.concatenate([a] * reps, axis=1)
    f = 2 * SR
    out[:, -f:] *= np.linspace(1, 0, f)
    return out


def normalise(a):
    w = SR // 10
    db = frames_db(a, w)
    act = db[db > -40]
    rms = 10 * np.log10(np.mean(10 ** (act / 10))) if len(act) else -40
    a = a * (10 ** ((TARGET_DB - rms) / 20))
    x = np.abs(a)
    over = x > LIMIT
    a[over] = np.sign(a[over]) * (LIMIT + (1 - LIMIT) * np.tanh((x[over] - LIMIT) / (1 - LIMIT)))
    return a, rms


LATE = ("mg_", "gk_", "tc_", "qs_", "wk_", "wb_")  # the late-game tracks: silent gaps over ~4 s inside are cut


def build(tid):
    rel, title, author, lic, kind = PICKS[tid]
    a = load_stereo(os.path.join(C, rel))
    if kind != "loop!":
        a = trim(a)
        a = squeeze_gaps(a, longest=4.0 if tid.startswith(LATE) else 3.0)
    if kind == "loop":
        a = loopify(a)
    elif kind == "rep":
        a = repeat_to(a, 90)
    elif kind in ("track", "sting"):
        f = int((0.6 if kind == "sting" else 1.0) * SR)
        a[:, -f:] *= np.linspace(1, 0, f) ** 2
    a, rms = normalise(a)
    # (2026-12-11: mp3 only - every browser plays it, iOS too; streamed from the site: vite.config.ts musicFiles)
    encode(a, os.path.join(OUT, f"{tid}.mp3"), "libmp3lame", 64000, channels=2)
    dur = a.shape[1] / SR
    print(f"{tid:22s} {kind:6s} {dur:6.1f}s  in {rms:6.1f} dB  mp3 {os.path.getsize(os.path.join(OUT, f'{tid}.mp3')) // 1024:5d} KB")
    return {"title": title, "author": author, "license": lic, "source": SOURCES.get(tid, ""), "dur": round(dur, 2), "loop": kind.startswith("loop")}


def main():
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]
    meta_path = os.path.join(OUT, "music.json")
    old = json.load(open(meta_path, encoding="utf-8"))["tracks"] if os.path.exists(meta_path) else {}
    tracks = {}
    for tid in PICKS:
        tracks[tid] = build(tid) if (not only or tid in only or tid not in old) else old[tid]
    json.dump({"tracks": tracks, "playlists": PLAYLISTS}, open(meta_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith(".ogg"))
    tot3 = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.endswith(".mp3"))
    print(f"total ogg {tot / 1e6:.1f} MB, mp3 {tot3 / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
