// Excel на сервере: общий код из excel.mjs (исходник src/excel.mjs) со сжатием из Node
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { wording } from './content.mjs';
import { excel } from './excel.mjs';

// Распаковка останавливается на пределе: размер в заголовке файла может врать
const inflate = (raw, max) => { try { return inflateRawSync(raw, { maxOutputLength: max }); } catch (e) { if (e.code === 'ERR_BUFFER_TOO_LARGE') return null; throw e; } };
export const { zip, readBook, editBook, exportBook, importCards } = excel({ inflate, deflate: deflateRawSync, crc32, alloc: Buffer.alloc, wording });
export const { clean, slug } = wording;
