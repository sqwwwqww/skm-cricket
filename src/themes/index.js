import { emeraldNavyTheme } from './emeraldNavy.js';
import { royalLimeTheme } from './royalLime.js';
import { burgundyGoldTheme } from './burgundyGold.js';
import { charcoalOrangeTheme } from './charcoalOrange.js';

export const DEFAULT_COLOR_THEME_ID = 'emerald-navy';

export const COLOR_THEMES = [
  emeraldNavyTheme,
  royalLimeTheme,
  burgundyGoldTheme,
  charcoalOrangeTheme,
];

export function getColorTheme(id) {
  return COLOR_THEMES.find((t) => t.id === id) || emeraldNavyTheme;
}

export {
  emeraldNavyTheme,
  royalLimeTheme,
  burgundyGoldTheme,
  charcoalOrangeTheme,
};
