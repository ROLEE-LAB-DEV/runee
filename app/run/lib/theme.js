const game = {
  "name": "어두운 테마",
  "bg_top": [12, 16, 36],
  "bg_bottom": [34, 22, 62],
  "bg_glow": [70, 60, 160],
  "text": [255, 255, 255],
  "sub": [160, 176, 210],
  "accent": [255, 210, 70],
  "accent2": [90, 220, 255],
  "panel_fill": [255, 255, 255, 16],
  "panel_line": [90, 220, 255, 90],
  "chip_fill": [255, 210, 70, 255],
  "chip_text": [30, 22, 50],

  "map_bg": [32, 35, 63],
  "map_bg2": [27, 29, 52],
  "grid": [51, 55, 89],
  "grid_dot": [75, 83, 126],
  "frame_outer": [6, 8, 18],
  "frame": [110, 118, 161],
  "frame_inner": [30, 60, 90],
  "frame_px": 8,
  "radius": 44,

  "route_future": [150, 170, 205],
  "route_future_alpha": 0.55,
  "route_done": [255, 107, 61],
  "route_core": [255, 223, 204],
  "route_glow": [255, 140, 40],
  "trail": [255, 236, 150],
  "player_ring": [255, 126, 77],

  "km_fill": [18, 24, 44],
  "km_line": [255, 107, 61],
  "km_text": [255, 255, 255],
  "km_dim_line": [110, 130, 160],
  "km_dim_text": [150, 165, 195],
  "start": [70, 230, 140],
  "finish": [255, 84, 110],
  "pole": [235, 240, 250],

  "compass_fill": [10, 16, 30, 220],
  "compass_ring": [110, 118, 161],
  "needle_n": [255, 84, 110],
  "needle_s": [200, 210, 230],
  "scale_fill": [255, 255, 255],
  "scale_alt": [20, 28, 48],

  "osm": {
    "land": [32, 35, 63],
    "water": [45, 58, 96],
    "water_edge": [66, 83, 124],
    "park": [42, 65, 76],
    "park_edge": [53, 79, 87],
    "building": [59, 57, 94],
    "building_top": [73, 72, 110],
    "building_shadow": [12, 15, 32],
    "road_major": [116, 119, 152],
    "road_minor": [77, 82, 119],
    "road_casing": [8, 12, 24],
    "path": [64, 96, 120],
    "credit": [190, 200, 220]
  }
};

const light = {
  "name": "밝은 테마",
  "bg_top": [255, 247, 234],
  "bg_bottom": [255, 222, 204],
  "bg_glow": [255, 255, 255],
  "text": [44, 34, 66],
  "sub": [120, 104, 136],
  "accent": [255, 106, 60],
  "accent2": [40, 150, 220],
  "panel_fill": [255, 255, 255, 150],
  "panel_line": [255, 106, 60, 90],
  "chip_fill": [44, 34, 66, 255],
  "chip_text": [255, 255, 255],

  "map_bg": [248, 240, 225],
  "map_bg2": [239, 229, 213],
  "grid": [224, 214, 192],
  "grid_dot": [205, 192, 168],
  "frame_outer": [70, 54, 96],
  "frame": [255, 255, 255],
  "frame_inner": [255, 196, 160],
  "frame_px": 9,
  "radius": 44,

  "route_future": [150, 136, 160],
  "route_future_alpha": 0.6,
  "route_done": [237, 88, 45],
  "route_core": [255, 236, 200],
  "route_glow": [255, 170, 80],
  "trail": [255, 190, 90],
  "player_ring": [237, 88, 45],

  "km_fill": [255, 255, 255],
  "km_line": [237, 88, 45],
  "km_text": [44, 34, 66],
  "km_dim_line": [190, 176, 190],
  "km_dim_text": [150, 136, 160],
  "start": [30, 180, 110],
  "finish": [235, 60, 90],
  "pole": [70, 54, 96],

  "compass_fill": [255, 255, 255, 235],
  "compass_ring": [70, 54, 96],
  "needle_n": [235, 60, 90],
  "needle_s": [150, 136, 160],
  "scale_fill": [70, 54, 96],
  "scale_alt": [255, 255, 255],

  "osm": {
    "land": [248, 240, 225],
    "water": [189, 205, 210],
    "water_edge": [166, 190, 196],
    "park": [217, 223, 193],
    "park_edge": [195, 205, 175],
    "building": [185, 162, 136],
    "building_top": [202, 181, 155],
    "building_shadow": [163, 139, 113],
    "road_major": [255, 255, 255],
    "road_minor": [255, 252, 244],
    "road_casing": [214, 200, 180],
    "path": [214, 196, 170],
    "credit": [110, 96, 120]
  }
};


// 야경 미니맵 테마(상점 "야경 미니맵 테마", 2026-11-19): 더 어두운 밤 지도에 길이 형광처럼 빛난다.
const night = {
  ...game,
  "name": "야경",
  "map_bg": [10, 13, 30],
  "map_bg2": [7, 9, 22],
  "grid": [24, 30, 60],
  "grid_dot": [52, 64, 112],
  "frame_outer": [3, 4, 12],
  "frame": [70, 90, 150],
  "frame_inner": [20, 60, 100],
  "route_future": [110, 130, 190],
  "route_done": [70, 235, 255],
  "route_core": [225, 255, 255],
  "route_glow": [20, 160, 255],
  "trail": [170, 245, 255],
  "player_ring": [70, 235, 255],
  "km_line": [255, 214, 90],
  "start": [90, 240, 160],
  "finish": [255, 110, 150],
  "osm": {
    "land": [10, 13, 30],
    "water": [14, 32, 74],
    "water_edge": [28, 58, 110],
    "park": [14, 42, 50],
    "park_edge": [24, 62, 70],
    "building": [40, 41, 65],
    "building_top": [86, 76, 62],
    "building_shadow": [5, 7, 16],
    "road_major": [150, 162, 214],
    "road_minor": [88, 100, 160],
    "road_casing": [3, 4, 12],
    "path": [60, 100, 130],
    "credit": [190, 200, 220]
  }
};

// 스포츠 인증 지도(2026-11-22 화면 스타일): 남색·보라 기운을 뺀 흑연 지도에 주황 길 하나.
const sport = {
  ...game,
  "name": "스포츠",
  "bg_top": [12, 14, 17],
  "bg_bottom": [22, 25, 30],
  "bg_glow": [60, 64, 72],
  "sub": [170, 176, 188],
  "accent": [255, 106, 26],
  "accent2": [255, 255, 255],
  "panel_line": [255, 255, 255, 60],
  "chip_fill": [255, 106, 26, 255],
  "chip_text": [12, 14, 17],
  "map_bg": [26, 29, 34],
  "map_bg2": [19, 21, 25],
  "grid": [40, 44, 51],
  "grid_dot": [62, 67, 76],
  "frame_outer": [6, 7, 9],
  "frame": [90, 96, 108],
  "frame_inner": [40, 44, 51],
  "route_future": [150, 156, 168],
  "route_done": [255, 106, 26],
  "route_core": [255, 226, 205],
  "route_glow": [255, 120, 40],
  "trail": [255, 200, 160],
  "player_ring": [255, 106, 26],
  "km_fill": [14, 16, 19],
  "km_line": [255, 106, 26],
  "km_dim_line": [100, 106, 118],
  "km_dim_text": [150, 156, 168],
  "start": [70, 220, 150],
  "finish": [255, 255, 255],
  "compass_fill": [12, 14, 17, 220],
  "compass_ring": [90, 96, 108],
  "needle_n": [255, 106, 26],
  "scale_alt": [14, 16, 19],
  "osm": {
    "land": [26, 29, 34],
    "water": [34, 44, 58],
    "water_edge": [50, 62, 80],
    "park": [30, 42, 38],
    "park_edge": [40, 54, 48],
    "building": [50, 54, 60],
    "building_top": [61, 65, 71],
    "building_shadow": [12, 13, 16],
    "road_major": [112, 118, 130],
    "road_minor": [70, 75, 85],
    "road_casing": [8, 9, 11],
    "path": [80, 92, 100],
    "credit": [190, 196, 206]
  }
};

// 지도 테마 3종(2026-11-24 밤샘 그림의 제안 팔레트: 길·블록·강·공원·경로선). 밝은 지도(light) 위에 색만 바꾼다. 상점 "새벽·노을·눈길 지도 테마".
const dawn = {
  ...light,
  "name": "새벽",
  "map_bg": [251, 238, 232],
  "map_bg2": [243, 228, 222],
  "grid": [236, 218, 214],
  "grid_dot": [220, 200, 200],
  "route_future": [150, 136, 160],
  "route_done": [255, 122, 89],
  "route_core": [255, 232, 214],
  "route_glow": [255, 150, 110],
  "trail": [255, 150, 110],
  "player_ring": [255, 122, 89],
  "osm": {
    "land": [251, 238, 232],
    "water": [143, 184, 232],
    "water_edge": [118, 160, 214],
    "park": [217, 210, 166],
    "park_edge": [196, 190, 146],
    "building": [170, 144, 194],
    "building_top": [190, 165, 212],
    "building_shadow": [173, 145, 153],
    "road_major": [246, 220, 203],
    "road_minor": [250, 232, 222],
    "road_casing": [214, 190, 180],
    "path": [246, 220, 203],
    "credit": [110, 96, 120]
  }
};
const sunset = {
  ...light,
  "name": "노을",
  "map_bg": [250, 224, 194],
  "map_bg2": [241, 210, 178],
  "grid": [232, 196, 160],
  "grid_dot": [214, 170, 130],
  "route_future": [150, 136, 160],
  "route_done": [245, 197, 66],
  "route_core": [255, 244, 200],
  "route_glow": [255, 214, 110],
  "trail": [255, 214, 110],
  "player_ring": [245, 197, 66],
  "osm": {
    "land": [250, 224, 194],
    "water": [232, 116, 59],
    "water_edge": [200, 92, 40],
    "park": [227, 195, 143],
    "park_edge": [204, 172, 118],
    "building": [196, 122, 128],
    "building_top": [214, 145, 150],
    "building_shadow": [164, 104, 78],
    "road_major": [244, 185, 138],
    "road_minor": [248, 202, 160],
    "road_casing": [200, 140, 100],
    "path": [244, 185, 138],
    "credit": [110, 96, 120]
  }
};
const snow = {
  ...light,
  "name": "눈길",
  "map_bg": [238, 243, 249],
  "map_bg2": [226, 234, 243],
  "grid": [212, 222, 234],
  "grid_dot": [190, 203, 220],
  "route_future": [150, 136, 160],
  "route_done": [255, 122, 89],
  "route_core": [255, 232, 214],
  "route_glow": [255, 150, 110],
  "trail": [255, 150, 110],
  "player_ring": [255, 122, 89],
  "osm": {
    "land": [238, 243, 249],
    "water": [111, 143, 168],
    "water_edge": [88, 120, 146],
    "park": [214, 211, 184],
    "park_edge": [192, 190, 160],
    "building": [156, 178, 200],
    "building_top": [176, 197, 219],
    "building_shadow": [146, 166, 187],
    "road_major": [247, 249, 252],
    "road_minor": [240, 244, 249],
    "road_casing": [190, 204, 220],
    "path": [247, 249, 252],
    "credit": [110, 96, 120]
  }
};

// 미니어처 마을(상점 지도 테마 "훈련 지도 · 미니어처 마을", 2026-12-11): 밝은 테마의 글자·km 표시·나침반 색을 그대로 쓰고,
// 지도는 mapstyle.js의 diorama 그림 방식과 그 고유 색(밝은 낮 지도)으로 그린다. mapStyle이 붙은 테마는 drawScene이 그 그림 방식을 탄다.
const diorama = {
  ...light,
  "name": "미니어처 마을",
  "mapStyle": "diorama",
  "map_bg": [232, 224, 200],
  "map_bg2": [220, 210, 186],
  "osm": { ...light.osm, "land": [232, 224, 200], "credit": [90, 80, 80] }
};

export const themes = { game, light, night, sport, dawn, sunset, snow, diorama };

// Color channels in the theme arrays use the same 0?255 range as the templates.
export function css([r, g, b, a = 255], alphaMul = 1) {
  const alpha = Math.max(0, Math.min(1, a / 255 * alphaMul));
  if (alpha === 1) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
