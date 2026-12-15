/**
 * Schwelle nach Otsu für ein Histogramm mit 256 Stufen: Werte bis einschließlich der Schwelle
 * bilden die dunkle, alle darüber die helle Gruppe, so dass die Streuung innerhalb der beiden
 * Gruppen minimal ist. Bei nur einer Stufe ist die Schwelle diese Stufe.
 */
export const otsuThreshold = (histogram: ArrayLike<number>): number => {
	let pixelCount = 0;
	let totalSum = 0;
	for (let level = 0; level < 256; level++) {
		pixelCount += histogram[level];
		totalSum += level * histogram[level];
	}
	let darkWeight = 0;
	let darkSum = 0;
	let bestVariance = -1;
	let threshold = 0;
	for (let level = 0; level < 256; level++) {
		darkWeight += histogram[level];
		darkSum += level * histogram[level];
		if (darkWeight === 0) continue;
		const brightWeight = pixelCount - darkWeight;
		if (brightWeight === 0) {
			// Nur eine Gruppe: Die Schwelle liegt auf dem hellsten vorkommenden Wert.
			if (bestVariance < 0) threshold = level;
			break;
		}
		const darkMean = darkSum / darkWeight;
		const brightMean = (totalSum - darkSum) / brightWeight;
		const variance = darkWeight * brightWeight * (darkMean - brightMean) ** 2;
		if (variance > bestVariance) {
			bestVariance = variance;
			threshold = level;
		}
	}
	return threshold;
};

/** Histogramm mit 256 Stufen über die Werte `values`. */
export const histogramOf = (values: ArrayLike<number>): Uint32Array => {
	const histogram = new Uint32Array(256);
	for (let index = 0; index < values.length; index++) histogram[values[index]]++;
	return histogram;
};
