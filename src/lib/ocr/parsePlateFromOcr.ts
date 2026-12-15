import { normalizeLicensePlate } from '#lib/validation/formSchema.ts';

// Ziffern, die die Texterkennung anstelle eines Buchstabens liefert (und umgekehrt). Welche Seite
// gilt, ergibt sich aus der Position im Kennzeichen.
const LETTER_FOR_DIGIT: Readonly<Record<string, string>> = {
	'0': 'O',
	'1': 'I',
	'2': 'Z',
	'4': 'A',
	'5': 'S',
	'6': 'G',
	'8': 'B'
};
const DIGIT_FOR_LETTER: Readonly<Record<string, string>> = {
	O: '0',
	Q: '0',
	D: '0',
	I: '1',
	L: '1',
	Z: '2',
	S: '5',
	G: '6',
	B: '8'
};

const MAX_DISTRICT_LETTERS = 3;
const MAX_IDENTIFIER_LETTERS = 2;
const MAX_DIGITS = 4;
const MIN_COMPACT_LENGTH = 4;
const MAX_COMPACT_LENGTH = MAX_DISTRICT_LETTERS + MAX_IDENTIFIER_LETTERS + MAX_DIGITS + 1;
// Unterscheidungszeichen, Erkennungsbuchstaben, Zahl und Suffix ergeben höchstens vier Wörter.
const MAX_TOKENS_PER_CANDIDATE = 4;

interface Candidate {
	plate: string;
	/** Anzahl der Zeichen, die nach der Positionsregel umgedeutet werden mussten. */
	corrections: number;
	/** Anzahl der abgeschnittenen Zeichen hinter dem Kennzeichen. */
	trimmed: number;
	length: number;
}

interface Corrected {
	text: string;
	corrections: number;
}

const isLetter = (character: string): boolean => /^[A-ZÄÖÜ]$/.test(character);
const isDigit = (character: string): boolean => /^\d$/.test(character);

const correctLetters = (characters: string): Corrected | null => {
	let corrections = 0;
	let text = '';
	for (const character of characters) {
		if (isLetter(character)) {
			text += character;
			continue;
		}
		const letter = LETTER_FOR_DIGIT[character];
		if (!letter) return null;
		text += letter;
		corrections += 1;
	}
	return { text, corrections };
};

const correctDigits = (characters: string): Corrected | null => {
	let corrections = 0;
	let text = '';
	for (const character of characters) {
		if (isDigit(character)) {
			text += character;
			continue;
		}
		const digit = DIGIT_FOR_LETTER[character];
		if (!digit) return null;
		text += digit;
		corrections += 1;
	}
	// Eine Kennzeichenzahl beginnt nie mit 0 und besteht nicht nur aus umgedeuteten Buchstaben
	// („Hallo“ ist kein Kennzeichen).
	if (text.startsWith('0') || corrections === text.length) return null;
	return { text, corrections };
};

/**
 * Deutet `compact` (ohne Trennzeichen) als Kennzeichen. Probiert alle Aufteilungen in
 * Unterscheidungszeichen, Erkennungsbuchstaben, Zahl und optionales E/H und gibt die
 * am besten bewertete zurück. `separatorOffsets` sind die Stellen, an denen die Erkennung ein
 * Leerzeichen oder einen Bindestrich geliefert hat; sie müssen auf Gruppengrenzen oder in die
 * Zahl fallen.
 */
const interpretCompact = (
	compact: string,
	separatorOffsets: readonly number[],
	trimmedCharacters: number
): Candidate | null => {
	let best: Candidate | null = null;
	for (let districtLength = 1; districtLength <= MAX_DISTRICT_LETTERS; districtLength++) {
		for (let identifierLength = 1; identifierLength <= MAX_IDENTIFIER_LETTERS; identifierLength++) {
			for (let suffixLength = 0; suffixLength <= 1; suffixLength++) {
				const digitsLength = compact.length - districtLength - identifierLength - suffixLength;
				if (digitsLength < 1 || digitsLength > MAX_DIGITS) continue;

				const identifierEnd = districtLength + identifierLength;
				const digitsEnd = identifierEnd + digitsLength;
				const boundaries = [districtLength, identifierEnd, digitsEnd];
				// Innerhalb der Zahl trennt die Erkennung oft fälschlich („12 34“), zwischen den
				// Buchstabengruppen nicht.
				const isAlignedWithGroups = separatorOffsets.every(
					(offset) => boundaries.includes(offset) || (offset > identifierEnd && offset < digitsEnd)
				);
				if (!isAlignedWithGroups) continue;

				const suffix = compact.slice(digitsEnd);
				if (suffix && suffix !== 'E' && suffix !== 'H') continue;

				const district = correctLetters(compact.slice(0, districtLength));
				const identifier = correctLetters(compact.slice(districtLength, identifierEnd));
				const digits = correctDigits(compact.slice(identifierEnd, digitsEnd));
				if (!district || !identifier || !digits) continue;
				// Reine Zahlenreihen sind kein Kennzeichen, auch wenn jede Ziffer als Buchstabe taugt.
				if (district.corrections + identifier.corrections === districtLength + identifierLength) {
					continue;
				}

				const plate = normalizeLicensePlate(
					`${district.text}-${identifier.text}${digits.text}${suffix}`,
					'D'
				);
				const corrections = district.corrections + identifier.corrections + digits.corrections;
				if (corrections > MAX_CORRECTIONS) continue;
				const candidate = {
					plate,
					corrections,
					trimmed: trimmedCharacters,
					length: compact.length
				};
				if (!best || compareCandidates(candidate, best) < 0) best = candidate;
			}
		}
	}
	return best;
};

// Länge zählt mehr als eine einzelne Korrektur: Ein Treffer, der ein Zeichen weniger umdeutet, aber
// ein führendes Zeichen weglässt, ist schlechter („K-AB I234“ soll nicht zu „AB-I234“ werden).
const CORRECTION_PENALTY = 0.9;
// Abgeschnittene Zeichen kosten weniger als Umdeutungen: Ein Rest hinter dem Kennzeichen ist
// häufiger als eine Verwechslung gleich mehrerer Zeichen („K-AB 12348 8“ ist „K-AB1234“, nicht
// „AB-IZ3488“).
const TRIM_PENALTY = 0.25;
const MAX_CORRECTIONS = 2;

const scoreCandidate = ({ length, corrections, trimmed }: Candidate): number =>
	length - CORRECTION_PENALTY * corrections - TRIM_PENALTY * trimmed;

const compareCandidates = (first: Candidate, second: Candidate): number =>
	scoreCandidate(second) - scoreCandidate(first);

// Hinter dem Kennzeichen liest die Erkennung gern Reste der Umgebung („K-AB 1234 88“). Bis zu zwei
// solcher Zeichen am Ende werden abgeschnitten und wie Korrekturen bewertet.
const MAX_TRAILING_NOISE = 2;

const interpretWithTrailingNoise = (
	compact: string,
	separatorOffsets: readonly number[]
): Candidate | null => {
	let best: Candidate | null = null;
	for (let trimmed = 0; trimmed <= MAX_TRAILING_NOISE; trimmed++) {
		const length = compact.length - trimmed;
		if (length < MIN_COMPACT_LENGTH) break;
		const candidate = interpretCompact(
			compact.slice(0, length),
			separatorOffsets.filter((offset) => offset < length),
			trimmed
		);
		if (candidate && (!best || compareCandidates(candidate, best) < 0)) best = candidate;
	}
	return best;
};

/** Wörter einer Zeile: alles außer Buchstaben und Ziffern trennt (auch Punkte der Plaketten). */
const tokenize = (line: string): string[] =>
	line
		.toUpperCase()
		.replace(/[^A-ZÄÖÜ0-9]+/g, ' ')
		.trim()
		.split(' ')
		.filter(Boolean);

/** Bester Treffer über alle Wortfenster einer Zeile; das „D“ der Euro-Plakette scheidet aus. */
const findBestByTokens = (tokens: readonly string[]): Candidate | null => {
	let best: Candidate | null = null;
	for (let first = 0; first < tokens.length; first++) {
		const last = Math.min(tokens.length, first + MAX_TOKENS_PER_CANDIDATE);
		for (let end = first + 1; end <= last; end++) {
			const window = tokens.slice(first, end);
			const compact = window.join('');
			if (
				compact.length < MIN_COMPACT_LENGTH ||
				compact.length > MAX_COMPACT_LENGTH + MAX_TRAILING_NOISE
			) {
				continue;
			}
			const separatorOffsets: number[] = [];
			let offset = 0;
			for (const token of window.slice(0, -1)) {
				offset += token.length;
				separatorOffsets.push(offset);
			}
			const candidate = interpretWithTrailingNoise(compact, separatorOffsets);
			if (candidate && (!best || compareCandidates(candidate, best) < 0)) best = candidate;
		}
	}
	return best;
};

/**
 * Sucht im Rohtext der Texterkennung das wahrscheinlichste deutsche Kennzeichen und gibt es im
 * kanonischen Format („K-AB1234“) zurück, sonst `null`. Verwechslungen wie O/0 oder B/8 werden
 * nach der Position im Kennzeichen korrigiert: Buchstaben vorn, Ziffern in der Zahl. Das „D“ der
 * Euro-Plakette bleibt außen vor, weil die Suche auch mit einem späteren Wort beginnen kann.
 */
export const parsePlateFromOcr = (rawText: string): string | null => {
	const lines = rawText
		.split(/\r?\n/)
		.map(tokenize)
		.filter((tokens) => tokens.length > 0);
	// Die ganze Seite zusätzlich als eine Zeile: zweizeilige Kennzeichen (Motorräder) stehen so
	// im selben Fenster.
	const searchUnits = lines.length > 0 ? [...lines, lines.flat()] : [];

	// Bei gleichem Wert gewinnt der frühere Eintrag, also eine einzelne Zeile vor der ganzen Seite.
	const [best] = searchUnits
		.map(findBestByTokens)
		.filter((candidate): candidate is Candidate => candidate !== null)
		.sort(compareCandidates);
	return best?.plate ?? null;
};
