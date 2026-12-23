// Read the same approved curves used by the application and the film.
import {readFileSync} from 'node:fs';
export const master=file=>readFileSync(new URL('../../docs/brand/HourInk-E08/'+file,import.meta.url));
export const vector=file=>master(file+'.svg').toString().trim();
const paths=name=>[...vector(name).matchAll(/<path d="([^"]+)"/g)].map(m=>m[1]);
export const letters=paths('word-light'), cat=paths('mark-light');
if(letters.length!==5 || cat.length!==3) throw Error('Unexpected HourInk artwork');
