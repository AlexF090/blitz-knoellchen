// Anteil der dunkelsten und hellsten Bildpunkte, der beim Strecken ignoriert wird, damit einzelne
// Ausreißer (Reflexe, Schrauben) den Kontrast nicht begrenzen.
const CLIPPED_FRACTION = 0.01;
// Unterhalb dieser Spreizung gibt es keinen Kontrast zu verstärken (einfarbige Fläche).
const MINIMUM_SPREAD = 8;

const luminance = (red: number, green: number, blue: number): number =>
	0.299 * red + 0.587 * green + 0.114 * blue;

/**
 * Wandelt RGBA-Bildpunkte in Graustufen um und streckt den Kontrast linear auf den vollen
 * Wertebereich (Perzentile statt Minimum/Maximum). Verändert `pixels` direkt. Gemessen am
 * Testfoto: Farbe kostet die Erkennung die Trennung zwischen blauem Euro-Streifen und
 * Kennzeichen; in Graustufen mit gestrecktem Kontrast liest dasselbe Foto in jeder
 * Skalierung gleich.
 */
export const stretchGrayscaleContrast = (pixels: Uint8ClampedArray): void => {
	const histogram = new Uint32Array(256);
	const pixelCount = pixels.length / 4;
	for (let index = 0; index < pixels.length; index += 4) {
		const gray = Math.round(luminance(pixels[index], pixels[index + 1], pixels[index + 2]));
		pixels[index] = pixels[index + 1] = pixels[index + 2] = gray;
		histogram[gray]++;
	}

	const clipped = pixelCount * CLIPPED_FRACTION;
	let low = 0;
	for (let cumulative = histogram[0]; cumulative <= clipped && low < 255;) {
		cumulative += histogram[++low];
	}
	let high = 255;
	for (let cumulative = histogram[255]; cumulative <= clipped && high > 0;) {
		cumulative += histogram[--high];
	}
	if (high - low < MINIMUM_SPREAD) return;

	const scale = 255 / (high - low);
	for (let index = 0; index < pixels.length; index += 4) {
		const stretched = Math.max(0, Math.min(255, Math.round((pixels[index] - low) * scale)));
		pixels[index] = pixels[index + 1] = pixels[index + 2] = stretched;
	}
};
