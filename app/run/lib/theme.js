const game = {
  "name": "어두운 게임 화면풍",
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
    "building": [48, 48, 79],
    "building_top": [56, 58, 91],
    "building_shadow": [8, 12, 24],
    "road_major": [116, 119, 152],
    "road_minor": [77, 82, 119],
    "road_casing": [8, 12, 24],
    "path": [64, 96, 120],
    "credit": [190, 200, 220]
  }
};

const light = {
  "name": "밝은 풍",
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
    "building": [232, 222, 206],
    "building_top": [242, 234, 220],
    "building_shadow": [200, 186, 166],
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
    "building": [26, 30, 58],
    "building_top": [70, 62, 48],
    "building_shadow": [3, 4, 12],
    "road_major": [150, 162, 214],
    "road_minor": [88, 100, 160],
    "road_casing": [3, 4, 12],
    "path": [60, 100, 130],
    "credit": [190, 200, 220]
  }
};

export const themes = { game, light, night };

// Color channels in the theme arrays use the same 0?255 range as the templates.
export function css([r, g, b, a = 255], alphaMul = 1) {
  const alpha = Math.max(0, Math.min(1, a / 255 * alphaMul));
  if (alpha === 1) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
