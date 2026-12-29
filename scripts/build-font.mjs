import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

// Regenerate the day glyphs, the weekly mark, the status bar's progress bars and the tooltip variants
// of the provider marks in the Fontello configuration, and rebuild the icon font from it. The
// provider marks themselves are hand-drawn and are carried through untouched; everything else is
// generated here, because its whole purpose is a set of exact sizes and offsets that a drawing tool
// cannot hold by hand.
//
// Run with `npm run font` after changing any number below. The font is a committed asset, so this is
// a maintenance step and never part of a build.

const CONFIG_PATH = "assets/fontello-config.json";
const MANIFEST_PATH = "package.json";
const FONT_NAME = "agent-usage-bar";
const FONT_PATH = `assets/${FONT_NAME}.woff`;
const FONTELLO = "https://fontello.com";

/** Fontello reads SVG coordinates and writes `ascent - y`, so this row is the baseline. */
const ASCENT = 970;

/**
 * The tooltip variant of each provider mark, drawn from the status-bar one. The tooltip has no way
 * to size or place a codicon, so the outline itself is scaled about the mark's centre and lifted:
 * larger, because a title reads better behind a mark bigger than its type, and lifted because
 * baseline alignment sets the mark about a pixel too low beside the title, and 39 units is about
 * half a pixel at 13px, which grid fitting turns into one. The advance grows with the scale and the
 * gap is added after the mark, so the title stands clear of it.
 */
const HOVER = { scale: 1.5, lift: 39, gap: 150 };

/** The hand-drawn marks are centred in their em, so this is the point they are scaled about. */
const MARK_CENTRE = 500;

const HOVERS = {
  claude: "claude-hover",
  openai: "openai-hover",
  antigravity: "antigravity-hover",
};

/**
 * One glyph is one day. The advance width carries the gap to the next day, so a row of them needs no
 * spacing of its own, and thirty of them reach the width the usage bars occupy.
 *
 * The bars are 314 space cells shrunk by six `<small>` elements, so matching them means knowing how
 * wide a space is in the theme's UI font. That was first assumed and came out a fifth short; the
 * advance is measured instead, against a rendered tooltip. Ink and radius are scaled with it, so the
 * shape of a day and the gap beside it stay in the proportion they were drawn in.
 */
const ADVANCE = 959;

const INK = 702;

const RADIUS = 129;

/**
 * The floor mark for a day with no activity, then the five steps. A step is not proportional to the
 * day it stands for: the shortest must stay visible, so the ramp starts well above nothing.
 *
 * The tallest stands well above the 970 the font calls its ascent, so it rises past the line box and
 * towards the title. That is deliberate and it is also the ceiling: taller than this and a busy day
 * starts touching the text above it.
 */
const HEIGHTS = [263, 527, 747, 965, 1185, 1404];

/**
 * Steps are named, never numbered. VS Code registers an icon whose id contains a digit, and draws
 * its CSS rule, but the Markdown sanitizer keeps a codicon class only when it matches
 * `/^codicon codicon-[a-z-]+( codicon-modifier-[a-z-]+)?$/`. A digit fails that, the class is
 * stripped, and the glyph renders as an empty element with nothing reported anywhere.
 */
const STEPS = ["none", "one", "two", "three", "four", "five"];

/**
 * The elapsed-time mark on a weekly bar. The hover draws a codicon at the surrounding font size and
 * aligns it `middle`, so this glyph is set in the same four-pixel type as the bar's cells and one em
 * here is one em of the cell. A cell is a space of the UI font, 274 units in Segoe UI, and the mark
 * replaces three of them. Middle alignment puts the glyph baseline about a pixel under the text
 * baseline, which the reach above and below already allows for; both are calibrated in a rendered
 * tooltip, like the day advance above. The ink is centred on the advance and may reach past it.
 */
const MARK = {
  cells: 3,
  advance: 822,
  ink: 690,
  radius: 345,
  above: 1400,
  below: 605,
};

/**
 * A halo drawn under the mark, in the hover's own background color, to cut it out of whatever it
 * stands on. It is set before the mark with an advance of a single unit, so the mark's glyph
 * lands on top of it, and its ink reaches this far past the mark's on every side. Both are centred
 * on the mark's advance, so the halo's path starts left of its origin.
 */
const HALO = 345;

/**
 * A progress bar for the status bar, one glyph per whole percentage, with the number inside it. A
 * status item has one text color, so a number over the fill is a hole in the fill.
 *
 * The status bar draws an icon at 16px, which makes a pixel 62.5 units, and rounds the baseline to a
 * whole pixel. `top`, `bottom` and `digitTop` are whole pixels from the baseline, so the horizontal
 * edges stay sharp at 100% display scale.
 */
const PIXEL = 62.5;
const METER = {
  width: 44 * PIXEL,
  top: ASCENT - 15 * PIXEL,
  bottom: ASCENT - PIXEL,
  digitTop: ASCENT - 12 * PIXEL,
};

/**
 * Drawn by hand for this font, because the README promises that it holds no third-party font files.
 * Each is 500 units high. The outlines run against the direction of `rect` and never overlap
 * themselves, which is what turns a number over the fill into a hole.
 */
const FIGURES = {
  0: "M150 0C60 0 0 75 0 250C0 425 60 500 150 500C240 500 300 425 300 250C300 75 240 0 150 0ZM150 74C195 74 220 125 220 250C220 375 195 426 150 426C105 426 80 375 80 250C80 125 105 74 150 74Z",
  1: "M140 0L36 64L36 150L136 94L136 500L218 500L218 0Z",
  2: "M18 44L18 126C50 92 88 72 130 72C176 72 204 98 204 140C204 190 176 226 110 290L0 398L0 500L300 500L300 426L108 426L178 360C252 290 288 232 288 142C288 54 232 0 142 0C92 0 50 16 18 44Z",
  3: "M22 22L22 100C50 80 85 70 120 70C172 70 200 92 200 135C200 182 165 205 100 205L62 205L62 275L102 275C176 275 216 300 216 352C216 402 180 430 120 430C75 430 35 417 4 394L4 474C36 491 75 500 122 500C232 500 300 444 300 360C300 296 262 252 192 240C250 224 284 182 284 122C284 46 228 0 134 0C90 0 52 8 22 22Z",
  4: "M178 0L0 306L0 384L184 384L184 500L262 500L262 384L312 384L312 312L262 312L262 0ZM184 108L184 312L70 312Z",
  5: "M38 0L24 264C52 254 82 248 112 248C180 248 216 280 216 338C216 396 178 430 116 430C74 430 36 418 4 398L4 476C34 492 72 500 120 500C230 500 300 438 300 334C300 236 236 180 134 180C122 180 112 181 102 182L108 74L272 74L272 0Z",
  6: "M265 12C245 4 222 0 198 0C70 0 0 100 0 270C0 420 55 500 155 500C243 500 300 430 300 338C300 245 248 188 170 188C130 188 98 204 78 234C82 130 125 72 200 72C222 72 244 77 265 87ZM152 258C196 258 220 292 220 342C220 394 196 428 155 428C110 428 82 392 82 340C82 292 110 258 152 258Z",
  7: "M0 0L0 74L212 74L48 500L136 500L300 66L300 0Z",
  8: "M150 0C70 0 18 48 18 126C18 175 42 212 82 236C32 260 0 302 0 360C0 446 60 500 150 500C240 500 300 446 300 360C300 302 268 260 218 236C258 212 282 175 282 126C282 48 230 0 150 0ZM150 70C184 70 204 94 204 132C204 170 182 194 150 206C118 194 96 170 96 132C96 94 116 70 150 70ZM150 272C194 290 220 316 220 358C220 402 192 430 150 430C108 430 80 402 80 358C80 316 106 290 150 272Z",
  9: "M35 488C55 496 78 500 102 500C230 500 300 400 300 230C300 80 245 0 145 0C57 0 0 70 0 162C0 255 52 312 130 312C170 312 202 296 222 266C218 370 175 428 100 428C78 428 56 423 35 413ZM148 242C104 242 80 208 80 158C80 106 104 72 145 72C190 72 218 108 218 160C218 208 190 242 148 242Z",
  "%": "M105 0C47 0 0 56 0 125C0 194 47 250 105 250C163 250 210 194 210 125C210 56 163 0 105 0ZM105 59C128 59 147 89 147 125C147 161 128 191 105 191C82 191 63 161 63 125C63 89 82 59 105 59ZM355 250C297 250 250 306 250 375C250 444 297 500 355 500C413 500 460 444 460 375C460 306 413 250 355 250ZM355 309C378 309 397 339 397 375C397 411 378 441 355 441C332 441 313 411 313 375C313 339 332 309 355 309ZM322 0L62 500L138 500L398 0Z",
};
const FIGURE_ADVANCE = 362;
const PERCENT_SIGN_WIDTH = 460;

/** Digits by name, for the reason `STEPS` gives. `formatting.ts` spells the same ids. */
const DIGIT_NAMES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];

const PERCENTAGES = Array.from({ length: 101 }, (_, percent) => percent);

function meterName(percent) {
  return `meter-${String(percent)
    .split("")
    .map((digit) => DIGIT_NAMES[digit])
    .join("-")}`;
}

function meterCode(percent) {
  return 0xe900 + percent;
}

/** The glyphs this script generates; the provider marks are hand-drawn and carried through. */
function generated(css) {
  return generatedIcon(css) || css.endsWith("-hover");
}

/** The icons this script writes; the provider marks and their tooltip variants keep their entries. */
function generatedIcon(id) {
  return id.startsWith("day-") || id.startsWith("mark") || id.startsWith("meter-");
}

const KAPPA = 0.5522847498307936;

function round(value) {
  return Number(value.toFixed(1));
}

/**
 * A rectangle rounded on all four corners. Corners are cubic curves rather than arcs because every
 * consumer of this path renders those identically.
 */
function roundedRect(left, right, top, bottom, radius) {
  const pull = radius * KAPPA;
  const at = (x, y) => `${round(x)} ${round(y)}`;
  return [
    `M${at(left + radius, top)}`,
    `L${at(right - radius, top)}`,
    `C${at(right - radius + pull, top)} ${at(right, top + radius - pull)} ${at(right, top + radius)}`,
    `L${at(right, bottom - radius)}`,
    `C${at(right, bottom - radius + pull)} ${at(right - radius + pull, bottom)} ${at(right - radius, bottom)}`,
    `L${at(left + radius, bottom)}`,
    `C${at(left + radius - pull, bottom)} ${at(left, bottom - radius + pull)} ${at(left, bottom - radius)}`,
    `L${at(left, top + radius)}`,
    `C${at(left, top + radius - pull)} ${at(left + radius - pull, top)} ${at(left + radius, top)}`,
    "Z",
  ].join("");
}

/** A bar standing on the baseline. */
function barPath(height) {
  const left = (ADVANCE - INK) / 2;
  const radius = Math.min(RADIUS, INK / 2, height / 2);
  return roundedRect(left, left + INK, ASCENT - height, ASCENT, radius);
}

/** The mark straddles the baseline, so it is placed by its reach above and below it. */
function markPath(halo = 0) {
  const left = (MARK.advance - MARK.ink) / 2 - halo;
  const radius = Math.min(MARK.radius, MARK.ink / 2, (MARK.above + MARK.below) / 2) + halo;
  return roundedRect(
    left,
    left + MARK.ink + 2 * halo,
    ASCENT - MARK.above - halo,
    ASCENT + MARK.below + halo,
    radius,
  );
}

function rect(left, right, top, bottom) {
  return `M${left} ${top}L${right} ${top}L${right} ${bottom}L${left} ${bottom}Z`;
}

/** The same rectangle in the other direction, which cuts it out of the one around it. */
function hole(left, right, top, bottom) {
  return `M${left} ${top}L${left} ${bottom}L${right} ${bottom}L${right} ${top}Z`;
}

/** Every command in a figure is absolute and takes whole pairs, as in `hoverPath`. */
function movePath(path, right, down) {
  let axis = 0;
  return path.replace(/\d+/g, (number) =>
    String(round(Number(number) + (axis++ % 2 === 0 ? right : down))),
  );
}

/**
 * The number is centred in the larger part of the bar, the filled or the empty one. In the middle of
 * the bar, the edge of the fill would run through a digit, and 30% then reads as 80%.
 */
function meterPath(percent) {
  const { width, top, bottom, digitTop } = METER;
  const inner = [PIXEL, width - PIXEL, top + PIXEL, bottom - PIXEL];
  const fill = round(PIXEL + ((width - 2 * PIXEL) * percent) / 100);
  const digits = String(percent).split("");
  const centre = percent < 50 ? (fill + width - PIXEL) / 2 : (PIXEL + fill) / 2;
  const start = centre - (digits.length * FIGURE_ADVANCE + PERCENT_SIGN_WIDTH) / 2;
  return [
    rect(0, width, top, bottom),
    hole(...inner),
    percent === 0 ? "" : rect(PIXEL, fill, top + PIXEL, bottom - PIXEL),
    ...[...digits, "%"].map((figure, index) =>
      movePath(FIGURES[figure], start + index * FIGURE_ADVANCE, digitTop),
    ),
  ].join("");
}

/** Fontello identifies a glyph by uid, so deriving it from the name keeps re-runs stable. */
function uid(name) {
  return createHash("sha256").update(name).digest("hex").slice(0, 32);
}

/**
 * Scales and lifts a hand-drawn mark. Every command in those paths is absolute and takes whole
 * coordinate pairs, so the numbers alternate x, y throughout.
 */
function hoverPath(path) {
  let axis = 0;
  return path.replace(/-?\d+(\.\d+)?/g, (number) => {
    const scaled = MARK_CENTRE + (Number(number) - MARK_CENTRE) * HOVER.scale;
    const shifted =
      axis++ % 2 === 0 ? scaled + (HOVER.scale - 1) * MARK_CENTRE : scaled - HOVER.lift;
    return String(round(shifted));
  });
}

/** The tooltip variants keep the code points and ids the manifest already addresses them by. */
function hoverGlyphs(glyphs) {
  return Object.entries(HOVERS).map(([base, css]) => {
    const source = glyphs.find((glyph) => glyph.css === base);
    const previous = glyphs.find((glyph) => glyph.css === css);
    if (!source || !previous) {
      throw new Error(`The configuration has no ${base} and ${css} pair to derive from`);
    }
    return {
      uid: uid(css),
      css,
      code: previous.code,
      src: "custom_icons",
      selected: true,
      svg: {
        path: hoverPath(source.svg.path),
        width: Math.round(source.svg.width * HOVER.scale + HOVER.gap),
      },
      search: [css],
    };
  });
}

function markGlyphs() {
  return [
    ["mark", 0xe816, markPath(), MARK.advance],
    ["mark-halo", 0xe817, markPath(HALO), 1],
  ].map(([css, code, path, width]) => ({
    uid: uid(css),
    css,
    code,
    src: "custom_icons",
    selected: true,
    svg: { path, width },
    search: [css],
  }));
}

function dayGlyphs() {
  return HEIGHTS.map((height, level) => {
    const css = `day-${STEPS[level]}`;
    return {
      uid: uid(css),
      css,
      code: 0xe810 + level,
      src: "custom_icons",
      selected: true,
      svg: { path: barPath(height), width: ADVANCE },
      search: [css],
    };
  });
}

function meterGlyphs() {
  return PERCENTAGES.map((percent) => {
    const css = meterName(percent);
    return {
      uid: uid(css),
      css,
      code: meterCode(percent),
      src: "custom_icons",
      selected: true,
      svg: { path: meterPath(percent), width: METER.width },
      search: [css],
    };
  });
}

/** Generated with the glyphs so the id, the code point and the height cannot drift apart. */
function generatedIcons(fontPath) {
  return {
    ...Object.fromEntries(
      STEPS.map((step, level) => [
        `${FONT_NAME}-day-${step}`,
        {
          description:
            level === 0
              ? "Daily activity bar, a day with no activity"
              : `Daily activity bar, step ${level} of ${STEPS.length - 1}`,
          default: { fontPath, fontCharacter: `\\E81${level}` },
        },
      ]),
    ),
    [`${FONT_NAME}-mark`]: {
      description: "Elapsed-time mark on a weekly usage bar",
      default: { fontPath, fontCharacter: "\\E816" },
    },
    [`${FONT_NAME}-mark-halo`]: {
      description: "Halo drawn under the elapsed-time mark",
      default: { fontPath, fontCharacter: "\\E817" },
    },
    ...Object.fromEntries(
      PERCENTAGES.map((percent) => [
        `${FONT_NAME}-${meterName(percent)}`,
        {
          description: `Status bar progress bar, ${percent}%`,
          default: {
            fontPath,
            fontCharacter: `\\${meterCode(percent).toString(16).toUpperCase()}`,
          },
        },
      ]),
    ),
  };
}

/** Reads one file out of a zip. Only the two methods Fontello returns are handled. */
function unzip(archive, wanted) {
  for (let at = archive.length - 22; at >= 0; at--) {
    if (archive.readUInt32LE(at) !== 0x06054b50) {
      continue;
    }
    let entry = archive.readUInt32LE(at + 16);
    for (let index = archive.readUInt16LE(at + 10); index > 0; index--) {
      const nameLength = archive.readUInt16LE(entry + 28);
      const name = archive.toString("utf8", entry + 46, entry + 46 + nameLength);
      const offset = archive.readUInt32LE(entry + 42);
      if (name.endsWith(wanted)) {
        const method = archive.readUInt16LE(offset + 8);
        const size = archive.readUInt32LE(offset + 18);
        const start =
          offset + 30 + archive.readUInt16LE(offset + 26) + archive.readUInt16LE(offset + 28);
        const body = archive.subarray(start, start + size);
        return method === 0 ? body : inflateRawSync(body);
      }
      entry +=
        46 + nameLength + archive.readUInt16LE(entry + 30) + archive.readUInt16LE(entry + 32);
    }
  }
  throw new Error(`The Fontello archive has no ${wanted}`);
}

async function build(config) {
  const form = new FormData();
  form.append("config", new Blob([JSON.stringify(config)]), "config.json");
  const session = await fetch(FONTELLO, { method: "POST", body: form });
  if (!session.ok) {
    throw new Error(`Fontello refused the configuration: ${session.status}`);
  }
  const id = (await session.text()).trim();
  if (!/^[0-9a-f]+$/.test(id)) {
    throw new Error(`Fontello answered with something other than a session: ${id.slice(0, 80)}`);
  }
  const archive = await fetch(`${FONTELLO}/${id}/get`);
  if (!archive.ok) {
    throw new Error(`Fontello would not return the font: ${archive.status}`);
  }
  return unzip(Buffer.from(await archive.arrayBuffer()), `${config.name}.woff`);
}

/** The provider marks keep their manifest entries; only the generated icons are rewritten. */
async function publish(font) {
  await writeFile(FONT_PATH, font);
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
  const marks = Object.entries(manifest.contributes.icons).filter(
    ([id]) => !generatedIcon(id.slice(FONT_NAME.length + 1)),
  );
  manifest.contributes.icons = {
    ...Object.fromEntries(marks),
    ...generatedIcons(`./${FONT_PATH}`),
  };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

const config = JSON.parse(await readFile(CONFIG_PATH, "utf8"));
const hovers = hoverGlyphs(config.glyphs);
const marks = config.glyphs.filter((glyph) => !generated(glyph.css));
config.glyphs = [...marks, ...hovers, ...dayGlyphs(), ...markGlyphs(), ...meterGlyphs()];

const font = await build(config);
await writeFile(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
await publish(font);

console.log(
  `Rebuilt ${FONT_PATH}: ${marks.length} provider marks and their tooltip variants, ${HEIGHTS.length} day glyphs, a bar mark and its halo, ${PERCENTAGES.length} progress bars, ${font.length} bytes.`,
);
