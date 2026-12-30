import {cp,readFile,writeFile} from 'node:fs/promises';

const output = 'dist/pages';
await cp('public',output,{recursive:true});
const index = output + '/index.html';
const html = await readFile(index,'utf8');
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: https://fidle-writing.shaanali8213.chatgpt.site; connect-src https://fidle-writing.shaanali8213.chatgpt.site; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'";
await writeFile(index,html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+policy+'">\n  <meta name="referrer" content="no-referrer">'));
