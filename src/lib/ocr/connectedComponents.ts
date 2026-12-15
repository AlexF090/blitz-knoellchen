/** Zusammenhängende Fläche: umschließendes Rechteck (Ränder inklusive) und Anzahl der Bildpunkte. */
export interface Component {
	left: number;
	top: number;
	right: number;
	bottom: number;
	area: number;
}

/**
 * Findet alle zusammenhängenden Flächen der Maske `mask` (ungleich 0 = gesetzt) über die
 * 4er-Nachbarschaft, in der Reihenfolge ihres ersten Bildpunkts (zeilenweise).
 */
export const findConnectedComponents = (
	mask: ArrayLike<number>,
	width: number,
	height: number
): Component[] => {
	const visited = new Uint8Array(mask.length);
	const stack = new Int32Array(mask.length);
	const components: Component[] = [];
	const visit = (index: number, size: number): number => {
		if (!mask[index] || visited[index]) return size;
		visited[index] = 1;
		stack[size] = index;
		return size + 1;
	};
	for (let start = 0; start < mask.length; start++) {
		if (!mask[start] || visited[start]) continue;
		const component: Component = { left: width, top: height, right: 0, bottom: 0, area: 0 };
		let size = visit(start, 0);
		while (size > 0) {
			const index = stack[--size];
			const x = index % width;
			const y = (index - x) / width;
			component.area++;
			component.left = Math.min(component.left, x);
			component.right = Math.max(component.right, x);
			component.top = Math.min(component.top, y);
			component.bottom = Math.max(component.bottom, y);
			if (x > 0) size = visit(index - 1, size);
			if (x < width - 1) size = visit(index + 1, size);
			if (y > 0) size = visit(index - width, size);
			if (y < height - 1) size = visit(index + width, size);
		}
		components.push(component);
	}
	return components;
};
