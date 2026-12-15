/** Ein Rechteck in Bildpunkten eines Bildes. */
export interface PixelRectangle {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Farbbild mit vier Bytes je Bildpunkt (Rot, Grün, Blau, Deckkraft), zeilenweise wie `ImageData`. */
export interface RgbaImage {
	data: Uint8ClampedArray;
	width: number;
	height: number;
}

/** Graustufenbild mit einem Byte je Bildpunkt, zeilenweise. */
export interface GrayImage {
	data: Uint8ClampedArray;
	width: number;
	height: number;
}

/** Helligkeit eines Farbwerts nach ITU-R BT.601. */
export const luminance = (red: number, green: number, blue: number): number =>
	0.299 * red + 0.587 * green + 0.114 * blue;
