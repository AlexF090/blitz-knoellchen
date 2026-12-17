// Netzsperre für Unit-Tests im Node-Projekt: Ein Test, der `fetch` nicht selbst per
// `vi.stubGlobal` ersetzt, scheitert hier, statt echte Anfragen abzusetzen. So kann kein Test eine
// Mail über die echte Brevo-API an eine Bußgeldstelle schicken. `vi.unstubAllGlobals` stellt
// diesen Stand wieder her, weil er vor dem ersten Stub gesetzt ist.
globalThis.fetch = async (input) => {
	const url = input instanceof Request ? input.url : String(input);
	throw new Error(`Unit-Test ohne gestubbtes fetch wollte ins Netz: ${url}`);
};
