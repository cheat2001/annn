export class Overlayer {
  static highlight(rects: DOMRectList, options?: { color?: string }): SVGElement;
  static underline(
    rects: DOMRectList,
    options?: { color?: string; width?: number },
  ): SVGElement;
}
