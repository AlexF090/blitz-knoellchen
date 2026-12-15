import { describe, expect, it } from 'vitest';
import { decideByMajority } from './decideByMajority';

describe('decideByMajority', () => {
	it('entscheidet früh, wenn die ausstehenden Lesungen nichts mehr ändern', () => {
		expect(decideByMajority(['K-AB1', 'K-AB1'], 1, 2)).toEqual({
			settled: true,
			winner: 'K-AB1'
		});
	});

	it('bleibt offen, solange ein Gleichstand noch möglich ist', () => {
		expect(decideByMajority(['K-AB1', 'K-AB1', 'K-AB7'], 1, 2)).toEqual({
			settled: false,
			winner: null
		});
	});

	it('bleibt offen, solange die Mindestzahl noch erreichbar ist', () => {
		expect(decideByMajority(['K-AB1', null], 1, 2)).toEqual({ settled: false, winner: null });
	});

	it('entscheidet ohne Sieger, wenn niemand mehr die Mindestzahl erreicht', () => {
		expect(decideByMajority([null, null], 1, 2)).toEqual({ settled: true, winner: null });
		expect(decideByMajority(['K-AB1', 'M-XY2'], 0, 2)).toEqual({ settled: true, winner: null });
	});

	it('entscheidet am Ende ohne Sieger bei Gleichstand', () => {
		expect(decideByMajority(['K-AB1', 'K-AB1', 'M-XY2', 'M-XY2'], 0, 2)).toEqual({
			settled: true,
			winner: null
		});
	});

	it('entscheidet am Ende für die strikte Mehrheit', () => {
		expect(decideByMajority(['K-AB1', 'M-XY2', 'K-AB1'], 0, 2)).toEqual({
			settled: true,
			winner: 'K-AB1'
		});
	});

	it('zählt null nicht als Stimme', () => {
		expect(decideByMajority([null, null, null], 0, 1)).toEqual({ settled: true, winner: null });
	});
});
