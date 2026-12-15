// Erzeugt das Testfoto e2e/fixtures/plate-photo.jpg: ein synthetisches Fahrzeugheck mit dem frei
// erfundenen Kennzeichen „K-AB 1234“ (kein echtes Foto, keine echte Halterin). Einmaliges
// Setup-Skript für e2e/plate-ocr.e2e.ts, nicht Teil der App. Aufruf: `node scripts/generate-plate-fixture.mjs`
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_FILE = path.join(__dirname, '../e2e/fixtures/plate-photo.jpg');

const html = `<!doctype html>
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

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
await page.setContent(html);
await page.screenshot({ path: OUTPUT_FILE, type: 'jpeg', quality: 90 });
await browser.close();
console.log(`Geschrieben: ${OUTPUT_FILE}`);
