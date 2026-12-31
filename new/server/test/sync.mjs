// Вставляет общий код content.mjs и groups.mjs в ../../src/shop-demo.js: демо и сервер живут по одним правилам. Запуск: npm run demo
import { readFileSync, writeFileSync } from 'node:fs';

const A = '/* >>> общий код из server/content.mjs и server/groups.mjs, вставляет `npm run demo`. Здесь не править */', B = '/* <<< общий код */';
const at = p => new URL(p, import.meta.url), read = p => readFileSync(at(p), 'utf8'), DEMO = '../../src/shop-demo.js';
export const pasted = () => { const s = read(DEMO), i = s.indexOf(A), j = s.indexOf(B); if (i < 0 || j < i) throw new Error('В shop-demo.js нет места для общего кода'); return `${s.slice(0, i)}${A}\n${['../content.mjs', '../groups.mjs'].map(p => read(p).replace(/^export /gm, '').trim()).join('\n\n')}\n${s.slice(j)}`; };
if (process.argv[1] === import.meta.filename) { writeFileSync(at(DEMO), pasted()); console.log('src/shop-demo.js обновлён. Теперь node tools/build.mjs'); }
