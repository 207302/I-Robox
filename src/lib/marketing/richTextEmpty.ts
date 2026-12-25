/**
 * True when rich-text (TinyMCE) HTML has nothing a visitor would see:
 * e.g. "", "<p></p>", "<p>&nbsp;</p>", "<p><br></p>". Media tags count as content.
 */
export function isRichTextEmpty(html: string | null | undefined): boolean {
  if (!html) return true;
  if (/<(img|video|iframe|svg|picture)\b/i.test(html)) return false;
  const text = html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#160;| /gi, "")
    .trim();
  return text.length === 0;
}
