// Electric / neon highlight colours, grouped by colour family (they stand out on BHW's dark and light themes)
export const COLOR_GROUPS = [
  ["Yellow", [["Electric Yellow", "#FFFF33"], ["Yellow", "#FFFF00"], ["Lemon", "#FFF700"], ["Golden Yellow", "#FFDF00"], ["Gold", "#FFD700"], ["Amber", "#FFBF00"], ["Electric Lime", "#CCFF00"]]],
  ["Orange", [["Orange", "#FF8C00"], ["Tangerine", "#F28500"], ["Safety Orange", "#FF6700"], ["Neon Orange", "#FF5F1F"], ["Electric Orange", "#FF3503"]]],
  ["Red", [["Pastel Red", "#FF6961"], ["Scarlet", "#FF2400"], ["Ferrari Red", "#FF2800"], ["Red", "#FF0000"], ["Neon Red", "#FF073A"], ["Electric Crimson", "#FF003F"]]],
  ["Pink & magenta", [["Hot Pink", "#FF69B4"], ["Neon Pink", "#FF10F0"], ["Shocking Pink", "#FC0FC0"], ["UA Red", "#D900AC"], ["Deep Magenta", "#CD00CD"], ["Fuchsia/Magenta", "#FF00FF"], ["Psychedelic Purple", "#DD00FF"]]],
  ["Purple", [["Electric Purple", "#BF00FF"], ["Electric Violet", "#8F00FF"], ["Medium Slate Purple", "#7F00FF"], ["Blue-Violet", "#8A2BE2"], ["Electric Indigo", "#6F00FF"], ["Blue Safe", "#6600FF"], ["Han Purple", "#5218FA"]]],
  ["Blue", [["Electric Ultramarine", "#3F00FF"], ["Cornflower", "#3300FF"], ["Blue", "#0000FF"], ["Brandeis Blue", "#0070FF"], ["Azure", "#007FFF"], ["Dodger Blue", "#1E90FF"], ["Electric Blue", "#7DF9FF"]]],
  ["Cyan", [["Vivid Sky Blue", "#00CCFF"], ["Bright Turquoise", "#08E8DE"], ["Electric Cyan", "#00FFFF"]]],
  ["Green", [["Spring Green", "#00FF7F"], ["Malachite", "#0BDA51"], ["Electric Green", "#00FF00"], ["Neon Green", "#39FF14"], ["Harlequin", "#3FFF00"], ["Bright Green", "#66FF00"], ["Chartreuse", "#7FFF00"]]]
];
export const HIGHLIGHT_COLORS = COLOR_GROUPS.flatMap(([, list]) => list);

// Emoji and symbols that display on BHW (tested on the forum). Most are classic Unicode symbols,
// which BHW shows reliably; newer emoji outside this set may not show for everyone.
// Symbols that also have a colour emoji form get the emoji marker (U+FE0F), as getemoji.com copies them,
// so they show in full colour instead of taking the text colour.
export function emojiForm(ch) {
  return /\p{Extended_Pictographic}/u.test(ch) && !/\p{Emoji_Presentation}/u.test(ch) && !/[\uFE0F\u20E3]/.test(ch) ? ch + "\uFE0F" : ch;
}
const g = s => [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)].map(x => x.segment).filter(x => x.trim()).map(emojiForm);
export const EMOJI_GROUPS = [
  ["Faces & hands", g("☺☹☠✋✌☝✊✍♀♂⚕⚧")],
  ["Nature & weather", g("❄☘⭐✨⚡☄☀⛅☁⛈☃☂☔⛱")],
  ["Activities & travel", g("✈⛷⛹⚽⚾⛳⛸⛵⛴⚓⛽⛲⛰⛺⛪⛩")],
  ["Objects", g("❤❣☕⌚⌨☎⏱⏲⏰⌛⏳⚖⚒⛏⚙⛓⚔⚰⚱⚗✉✂✒✏")],
  ["Signs", g("☮✝☪☸✡☯☦⛎♈♉♊♋♌♍♎♏♐♑♒♓⚛☢☣✴㊙㊗❌⭕⛔♨❗❓❕❔‼⁉〽⚠⚜♻✅❇✳❎Ⓜ♿ℹ™©®〰➰➿✔☑")],
  ["Numbers & buttons", g("0️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣9️⃣#️⃣*️⃣⏏▶⏸⏯⏹⏺⏭⏮⏩⏪⏫⏬◀")],
  ["Arrows", g("➡⬅⬆⬇↗↘↙↖↕↔↪↩⤴⤵→⇒⟹⇨➞⇛⇢☛☞➜➔➙➛➝")],
  ["Maths & shapes", g("➕➖➗✖♾⚫⚪▪▫◾◽◼◻⬛⬜")],
  ["Cards & stars", g("♠♣♥♦♤♧♡♢✛✜✢✣✦✧★☆✯✩✪✫✬✭✮✶✷✸✹")],
  ["Chess & dice", g("♔♕♖♗♘♙♚♛♜♝♞♟⚀⚁⚂⚃⚄⚅⚆⚇⚈⚉")]
];
export const ALL_EMOJI = EMOJI_GROUPS.flatMap(([, list]) => list);
