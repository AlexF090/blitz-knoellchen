/**
 * Grundfolge für eine Fläche, die über einem Foto schwebt: abgedunkelter, unscharfer Grund mit
 * heller Kontur. Text und Fokus bringen die Varianten darunter mit.
 */
export const onPhotoSurface = 'bg-photo-scrim ring-1 ring-on-photo/40 backdrop-blur-sm';

/** Klassen für eine nicht fokussierbare Plakette über dem Foto (Text und Symbole immer weiß). */
export const onPhotoBadge = `${onPhotoSurface} text-on-photo`;

/** Klassen für ein fokussierbares Bedienelement über dem Foto, mit sichtbarem Fokusring. */
export const onPhotoControl = `${onPhotoBadge} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-photo`;
