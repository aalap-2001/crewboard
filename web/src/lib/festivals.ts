import { matchThemes } from "./celebrations/names";
import { THEME_EMOJI } from "./celebrations/emoji";

/** Pictures for holidays that have no banner look (the festivals themselves are in celebrations/emoji.ts). */
const FESTIVALS: [RegExp, string][] = [
  [/christmas|xmas/i, "\u{1F384}"], // tree
  [/pongal/i, "\u{1F372}"], // pot of food
  [/bhogi/i, "\u{1F525}"], // fire
  [/kanuma|kanumu|sankranti|sankranthi|uttarayan/i, "\u{1FA81}"], // kite
  [/diwali|deepavali|dipavali/i, "\u{1FA94}"], // lamp
  [/holi\b/i, "\u{1F3A8}"], // colours
  [/dussehra|dasara|dasera|vijayadashami/i, "\u{1F3F9}"], // bow and arrow
  [/navratri|navaratri|durga/i, "\u{1F531}"], // trident
  [/ganesh|vinayaka|chaturthi/i, "\u{1F418}"], // elephant
  [/ugadi|gudi padwa|yugadi/i, "\u{1F33F}"], // leaves
  [/eid|ramzan|ramadan|bakrid|bakri|muharram/i, "\u{1F319}"], // crescent
  [/republic day|independence day/i, "\u{1F1EE}\u{1F1F3}"], // flag
  [/gandhi/i, "\u{1F54A}\uFE0F"], // dove
  [/new year/i, "\u{1F386}"], // fireworks
  [/good friday|easter/i, "\u271D\uFE0F"], // cross
  [/onam/i, "\u{1F33C}"], // flower
  [/shivaratri|shivratri/i, "\u{1F549}\uFE0F"], // om
  [/janmashtami|krishna/i, "\u{1F99A}"], // peacock
  [/raksha|rakhi/i, "\u{1F9F5}"], // thread
  [/labour day|may day/i, "\u{1F6E0}\uFE0F"], // tools
  [/buddha|vesak/i, "\u{1FAB7}"], // lotus
  [/guru nanak|gurpurab|baisakhi|vaisakhi/i, "\u{1F33E}"], // grain
];

/**
 * The festival's picture, or a party popper when we don't know the festival. A festival the banner recognises uses the
 * picture of its banner look, so the calendar and the animation always match.
 */
export function festivalEmoji(name: string): string {
  const found = matchThemes(name)[0];
  if (found && found.confidence >= 0.6 && THEME_EMOJI[found.theme.id]) return THEME_EMOJI[found.theme.id];
  return FESTIVALS.find(([re]) => re.test(name))?.[1] ?? "\u{1F389}";
}

export const BIRTHDAY_LEFT = "\u{1F382}"; // cake
export const BIRTHDAY_RIGHT = "\u{1F389}"; // party popper
