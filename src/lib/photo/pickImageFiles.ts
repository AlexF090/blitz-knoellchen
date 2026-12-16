/** Dateiendungen von Fotos, für die Browser beim Ablegen teils keinen MIME-Typ melden. */
const IMAGE_EXTENSIONS_WITHOUT_TYPE = ['.heic', '.heif'];

/**
 * Wählt aus abgelegten Dateien die Fotos aus, wie es `accept="image/*"` beim Dateidialog tut.
 * HEIC/HEIF zählt auch ohne MIME-Typ dazu, weil manche Browser ihn beim Ziehen nicht kennen.
 */
export const pickImageFiles = (files: Iterable<File>): File[] =>
	Array.from(files).filter(
		(file) =>
			file.type.startsWith('image/') ||
			(file.type === '' &&
				IMAGE_EXTENSIONS_WITHOUT_TYPE.some((extension) =>
					file.name.toLowerCase().endsWith(extension)
				))
	);
