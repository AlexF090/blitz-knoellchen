/** Stand einer Abstimmung. */
export interface MajorityDecision {
	/** Weitere Lesungen ändern das Ergebnis nicht mehr. */
	settled: boolean;
	/** Der Sieger; `null`, solange die Abstimmung offen ist oder niemand gewinnt. */
	winner: string | null;
}

/**
 * Entscheidet über Lesungen per Mehrheit. Sieger ist der Wert, den mindestens `minimumVotes`
 * Lesungen nennen und der strikt häufiger vorkommt als jeder andere, auch wenn alle
 * `remainingVotes` noch ausstehenden Lesungen auf den Zweitplatzierten fielen. Kann kein Wert
 * mehr gewinnen, ist die Abstimmung ohne Sieger entschieden: Ein unsicheres Kennzeichen ist
 * schlimmer als keines. `null` (nichts erkannt) zählt nicht als Stimme.
 */
export const decideByMajority = (
	votes: readonly (string | null)[],
	remainingVotes: number,
	minimumVotes: number
): MajorityDecision => {
	const counts = new Map<string, number>();
	for (const vote of votes) {
		if (vote !== null) counts.set(vote, (counts.get(vote) ?? 0) + 1);
	}
	const [leader, runnerUp] = [...counts.entries()].sort((first, second) => second[1] - first[1]);
	const leaderVotes = leader?.[1] ?? 0;
	const runnerUpVotes = runnerUp?.[1] ?? 0;
	if (leader && leaderVotes >= minimumVotes && leaderVotes > runnerUpVotes + remainingVotes) {
		return { settled: true, winner: leader[0] };
	}
	// Niemand kann mehr die Mindestzahl erreichen oder den Vorsprung herstellen.
	const canStillWin =
		leaderVotes + remainingVotes >= minimumVotes &&
		(remainingVotes > 0 || leaderVotes > runnerUpVotes);
	return { settled: !canStillWin, winner: null };
};
