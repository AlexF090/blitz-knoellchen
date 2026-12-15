import { describe, expect, it } from 'vitest';
import { parsePlateFromOcr } from './parsePlateFromOcr';

describe('parsePlateFromOcr', () => {
	it.each([
		['K-AB 1234', 'K-AB1234'],
		['K AB 1234', 'K-AB1234'],
		['KAB1234', 'K-AB1234'],
		['K-AB1234', 'K-AB1234'],
		['k-ab 1234', 'K-AB1234'],
		['M-AB 1', 'M-AB1'],
		['KÖ-AB 12', 'KÖ-AB12'],
		['GL-AB 123', 'GL-AB123'],
		['BIR-X 99', 'BIR-X99'],
		['K-AB 1234E', 'K-AB1234E'],
		['K-AB 1234 H', 'K-AB1234H']
	])('liest „%s“ als %s', (rawText, expected) => {
		expect(parsePlateFromOcr(rawText)).toBe(expected);
	});

	it('übergeht das D der Euro-Plakette', () => {
		expect(parsePlateFromOcr('D K-AB 1234')).toBe('K-AB1234');
		expect(parsePlateFromOcr('D\nK-AB 1234')).toBe('K-AB1234');
		expect(parsePlateFromOcr('D K AB 1234')).toBe('K-AB1234');
		expect(parsePlateFromOcr('D KAB1234')).toBe('K-AB1234');
	});

	it('ignoriert Rauschen vor und hinter dem Kennzeichen', () => {
		expect(parsePlateFromOcr('| «K-AB 1234» ~')).toBe('K-AB1234');
		expect(parsePlateFromOcr('ABC\n\nK-AB 1234\n--')).toBe('K-AB1234');
		expect(parsePlateFromOcr('K · AB 1234')).toBe('K-AB1234');
		expect(parsePlateFromOcr('K.AB.1234')).toBe('K-AB1234');
	});

	describe('Verwechslungen nach Position', () => {
		it.each([
			['K-AB 12O4', 'K-AB1204'],
			['K-AB I234', 'K-AB1234'],
			['K-AB l234', 'K-AB1234'],
			['K-AB 12B4', 'K-AB1284'],
			['K-AB 5678', 'K-AB5678'],
			['K-AB S678', 'K-AB5678'],
			['K-AB 1Z34', 'K-AB1234'],
			['K-A8 1234', 'K-AB1234'],
			['K-4B 1234', 'K-AB1234'],
			['K-0B 1234', 'K-OB1234'],
			['1-AB 1234', 'I-AB1234'],
			['5-AB 1234', 'S-AB1234']
		])('korrigiert „%s“ zu %s', (rawText, expected) => {
			expect(parsePlateFromOcr(rawText)).toBe(expected);
		});
	});

	it('deutet Wörter nicht in Kennzeichen um', () => {
		expect(parsePlateFromOcr('Hallo')).toBeNull();
		expect(parsePlateFromOcr('BOSCH')).toBeNull();
	});

	it('lehnt Text ab, der nur durch Umdeutung aller Buchstaben passt', () => {
		expect(parsePlateFromOcr('5-88 1234')).toBeNull();
	});

	it('wählt bei mehreren Kandidaten den mit den wenigsten Korrekturen', () => {
		expect(parsePlateFromOcr('M-XY 99\nK-AB 1234')).toBe('K-AB1234');
		expect(parsePlateFromOcr('K-AB 1234\nK-AB 1Z34')).toBe('K-AB1234');
		expect(parsePlateFromOcr('K-AB 1Z34\nK-AB 1234')).toBe('K-AB1234');
	});

	it('bevorzugt den längeren Kandidaten', () => {
		expect(parsePlateFromOcr('M-AB 1\nK-AB 1234')).toBe('K-AB1234');
	});

	it('setzt ein zweizeiliges Kennzeichen zusammen', () => {
		expect(parsePlateFromOcr('K-AB\n1234')).toBe('K-AB1234');
	});

	it('findet das Kennzeichen auch bei fremden Trennstellen innerhalb der Zahl', () => {
		expect(parsePlateFromOcr('K AB 12 34')).toBe('K-AB1234');
		expect(parsePlateFromOcr('D KAB 12 34')).toBe('K-AB1234');
	});

	it('findet kein Kennzeichen in leerem oder bedeutungslosem Text', () => {
		expect(parsePlateFromOcr('')).toBeNull();
		expect(parsePlateFromOcr('   \n \n')).toBeNull();
		expect(parsePlateFromOcr('---')).toBeNull();
		expect(parsePlateFromOcr('12345')).toBeNull();
		expect(parsePlateFromOcr('A1')).toBeNull();
		expect(parsePlateFromOcr('ABCDEFGHIJKL')).toBeNull();
	});

	it('schneidet Reste der Umgebung hinter dem Kennzeichen ab', () => {
		expect(parsePlateFromOcr('K-AB12348 8')).toBe('K-AB1234');
		expect(parsePlateFromOcr('K-AB 1234 88')).toBe('K-AB1234');
		expect(parsePlateFromOcr('BN K-AB 12348')).toBe('K-AB1234');
	});

	it('nimmt keine Lesart an, die mehr als zwei Zeichen umdeuten muss', () => {
		expect(parsePlateFromOcr('K-88 1O34')).not.toBe('K-BB1034');
	});

	it('verarbeitet Windows-Zeilenumbrüche', () => {
		expect(parsePlateFromOcr('D\r\nK-AB 1234\r\n')).toBe('K-AB1234');
	});
});
