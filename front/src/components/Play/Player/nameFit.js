// Player names on the chart: shrunk a little where they are only just too long for their
// column, then swapped for a shorter label where there is one. One that still doesn't fit is
// cut off with a fade rather than "…", which would take up a letter or two of the column.
export const NAME_FONT = { size: 10.5, min: 9.5 };
// Short names on narrower charts.
export const COMPACT_NAME_FONT = { size: 9.5, min: 8 };
// Names go bold on hover, which makes them wider.
export const NAME_WEIGHT = 500;
export const NAME_EMPHASIS_WEIGHT = 700;

// Leaves a little room, since text doesn't shrink exactly in proportion to its size.
const FIT_SLACK_PX = 0.5;

// widths: each label's width at font.size, normal and bold, in order of preference.
// Returns the first label that fits, or the last one cut off.
export function fitName({ widths, maxWidth, font }) {
  if (!widths?.length || !widths.every(({ width }) => width > 0) || !(maxWidth > 0)) return null;
  const target = maxWidth - FIT_SLACK_PX;
  const fits = widths.map(({ width, emphasisWidth }, index) => {
    const fontSize =
      width <= maxWidth
        ? font.size
        : Math.max(font.min, Math.floor(((font.size * target) / width) * 10) / 10);
    const scale = fontSize / font.size;
    return {
      index,
      fontSize,
      isClipped: width * scale > maxWidth,
      isEmphasisClipped: (emphasisWidth || width) * scale > maxWidth,
    };
  });
  return fits.find(({ isClipped }) => !isClipped) || fits.at(-1);
}

// Measures each label as rendered, in both weights, at the starting size.
export function measureNames(textElement, labels, font) {
  const { style, firstChild: textNode } = textElement;
  if (!textNode) return [];
  const shown = textNode.data;
  style.fontSize = `${font.size}px`;
  const widths = labels.map((label) => {
    textNode.data = label;
    style.fontWeight = String(NAME_WEIGHT);
    const width = textElement.getBoundingClientRect().width;
    style.fontWeight = String(NAME_EMPHASIS_WEIGHT);
    return { width, emphasisWidth: textElement.getBoundingClientRect().width };
  });
  textNode.data = shown;
  style.fontSize = '';
  style.fontWeight = '';
  return widths;
}
