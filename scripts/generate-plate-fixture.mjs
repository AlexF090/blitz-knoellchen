// Erzeugt die Testfotos für e2e/plate-ocr.e2e.ts: synthetische Fahrzeughecks mit frei erfundenen
// Kennzeichen (kein echtes Foto, keine echte Halterin). Einmaliges Setup-Skript, nicht Teil der
// App. Aufruf: `node scripts/generate-plate-fixture.mjs`
//
// - plate-photo.jpg: Tageslicht, großes Kennzeichen „K-AB 1234“ mitten im Bild.
// - plate-photo-night.jpg: Nachtaufnahme mit kleinem Kennzeichen „K-XZ 4711“ (rund 130 Bildpunkte
//   breit), zwei runden Plaketten zwischen Unterscheidungszeichen und Buchstaben, rotem Streulicht
//   der Rückleuchten, Bildrauschen, leichter Unschärfe und JPEG-Qualität 0,8 wie nach der
//   Kompression in der App.
// - plate-photo-dusk.jpg: Dämmerung mit blauem Himmelslicht über der ganzen Szene, silbernes
//   Fahrzeug und graues Kennzeichen „K-QX 3579“, dessen dunkle Zeichen deutlich mehr Blau als Rot
//   haben. Prüft, dass nur der Euro-Streifen als blau gilt, nicht die bläulichen Zeichen.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIRECTORY = path.join(__dirname, '../e2e/fixtures');

const dayHtml = `<!doctype html>
<html>
<body style="margin:0;width:1600px;height:1200px;background:linear-gradient(#9aa7b1 0 55%, #5d6165 55%);position:relative;overflow:hidden;font-family:'Helvetica Neue',Arial,sans-serif">
	<div style="position:absolute;left:260px;top:300px;width:1080px;height:600px;border-radius:70px 70px 40px 40px;background:#22262b"></div>
	<div style="position:absolute;left:340px;top:360px;width:920px;height:200px;border-radius:30px;background:#4c5964"></div>
	<div style="position:absolute;left:380px;top:620px;width:130px;height:60px;border-radius:12px;background:#a02020"></div>
	<div style="position:absolute;left:1090px;top:620px;width:130px;height:60px;border-radius:12px;background:#a02020"></div>
	<div style="position:absolute;left:500px;top:640px;width:600px;height:130px;background:#fff;border:6px solid #111;border-radius:14px;display:flex;overflow:hidden;box-sizing:border-box">
		<div style="width:70px;background:#0b3d91;color:#fff;font-weight:700;font-size:34px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;padding-bottom:12px">D</div>
		<div style="flex:1;display:flex;align-items:center;justify-content:center;color:#111;font-weight:800;font-size:92px;letter-spacing:4px;white-space:pre">K-AB 1234</div>
	</div>
</body>
</html>`;

// Das Kennzeichen sitzt in der Bildmitte, damit die Zoom-Buttons (Zoom um die Mitte) es treffen.
// Die Plaketten stehen wie in Köln zwischen „K“ und „XZ“; der Bindestrich entfällt dafür.
const nightHtml = `<!doctype html>
<html>
<body style="margin:0;width:1600px;height:1200px;background:#0d0f16;position:relative;overflow:hidden;font-family:'Helvetica Neue',Arial,sans-serif">
	<div style="position:absolute;inset:0;background:linear-gradient(#141a2b 0 40%, #1b1715 40%)"></div>
	<div style="position:absolute;left:560px;top:380px;width:480px;height:420px;border-radius:60px 60px 24px 24px;background:linear-gradient(#55565c, #3a3b40)"></div>
	<div style="position:absolute;left:600px;top:400px;width:400px;height:120px;border-radius:24px;background:#1d2128"></div>
	<div style="position:absolute;left:575px;top:545px;width:450px;height:14px;border-radius:7px;background:#ff2a2a;box-shadow:0 0 30px 12px rgba(255,30,30,0.55)"></div>
	<div style="position:absolute;left:470px;top:470px;width:660px;height:420px;border-radius:50%;background:radial-gradient(rgba(255,40,40,0.28), rgba(255,40,40,0) 70%)"></div>
	<div style="position:absolute;left:400px;top:800px;width:800px;height:400px;background:radial-gradient(ellipse at top, rgba(200,20,30,0.35), rgba(200,20,30,0) 70%)"></div>
	<div style="position:absolute;left:735px;top:586px;width:130px;height:28px;box-sizing:border-box;border:2px solid #1a1a1a;border-radius:3px;background:linear-gradient(90deg,#d6d2cf,#b9b4b0 55%,#8f8a87);display:flex;overflow:hidden;filter:blur(0.7px);transform:rotate(-1.5deg)">
		<div style="flex:none;width:10px;background:#1d3f8f"></div>
		<div style="flex:1;display:flex;align-items:center;justify-content:flex-start;padding-left:5px;gap:2px;color:#202020;font-weight:700;font-size:24px;line-height:1;transform:scaleX(0.8);transform-origin:left center">
			<span>K</span>
			<span style="display:flex;flex-direction:column;gap:1px;margin:0 2px">
				<span style="width:9px;height:9px;border-radius:50%;background:radial-gradient(#e8b0a0 45%,#8a4a40)"></span>
				<span style="width:9px;height:9px;border-radius:50%;background:radial-gradient(#d8d8d8 40%,#9a2020 45%,#d0d0d0 60%)"></span>
			</span>
			<span style="letter-spacing:1px;white-space:pre">XZ 4711</span>
		</div>
	</div>
	<svg style="position:absolute;inset:0;opacity:0.18;mix-blend-mode:screen" width="1600" height="1200">
		<filter id="noise"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/></filter>
		<rect width="1600" height="1200" filter="url(#noise)"/>
	</svg>
</body>
</html>`;

// Das Kennzeichen sitzt wie bei der Nachtaufnahme in der Bildmitte.
const duskHtml = `<!doctype html>
<html>
<body style="margin:0;width:1600px;height:1200px;background:#1c2a52;position:relative;overflow:hidden;font-family:'Helvetica Neue',Arial,sans-serif">
	<div style="position:absolute;inset:0;background:linear-gradient(#2c3f78 0 45%, #2a3040 45%)"></div>
	<div style="position:absolute;left:520px;top:380px;width:560px;height:440px;border-radius:60px 60px 24px 24px;background:linear-gradient(#8890a6, #6c7389)"></div>
	<div style="position:absolute;left:560px;top:400px;width:480px;height:130px;border-radius:24px;background:#3a4258"></div>
	<div style="position:absolute;left:700px;top:575px;width:200px;height:46px;box-sizing:border-box;border:2px solid #2b3142;border-radius:4px;background:linear-gradient(90deg,#a7b0c8,#98a1ba);display:flex;overflow:hidden;filter:blur(0.6px)">
		<div style="flex:none;width:14px;background:#1d3f8f"></div>
		<div style="flex:1;display:flex;align-items:center;justify-content:center;color:#3c4866;font-weight:700;font-size:34px;line-height:1;letter-spacing:1px;white-space:pre;transform:scaleX(0.85)">K-QX 3579</div>
	</div>
	<svg style="position:absolute;inset:0;opacity:0.12;mix-blend-mode:screen" width="1600" height="1200">
		<filter id="noise"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="11"/></filter>
		<rect width="1600" height="1200" filter="url(#noise)"/>
	</svg>
</body>
</html>`;

const fixtures = [
	{ fileName: 'plate-photo.jpg', html: dayHtml, quality: 90 },
	{ fileName: 'plate-photo-night.jpg', html: nightHtml, quality: 80 },
	{ fileName: 'plate-photo-dusk.jpg', html: duskHtml, quality: 80 }
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
for (const { fileName, html, quality } of fixtures) {
	const outputFile = path.join(FIXTURE_DIRECTORY, fileName);
	await page.setContent(html);
	await page.screenshot({ path: outputFile, type: 'jpeg', quality });
	console.log(`Geschrieben: ${outputFile}`);
}
await browser.close();
