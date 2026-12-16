import {cp,mkdir,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {extname,join} from 'node:path';
import {build} from 'esbuild';

const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'};

async function publicAssets(directory,subdirectory = '') {
  const assets = {};
  for (const item of await readdir(join(directory,subdirectory),{withFileTypes:true})) {
    const name = join(subdirectory,item.name);
    if (item.isDirectory()) Object.assign(assets,await publicAssets(directory,name));
    else if (Object.hasOwn(types,extname(name))) assets['/' + name] = [types[extname(name)],(await readFile(join(directory,name))).toString('base64')];
  }
  return assets;
}

const assets = await publicAssets('public');
await mkdir('dist/server',{recursive:true});
await Promise.all([
  mkdir('dist/.openai',{recursive:true}).then(() => cp('.openai/hosting.json','dist/.openai/hosting.json')),
  rm('dist/drizzle',{recursive:true,force:true}).then(() => cp('drizzle','dist/drizzle',{recursive:true}))
]);
await build({
  entryPoints:['worker.mjs'], outfile:'dist/server/index.js', bundle:true, format:'esm', platform:'browser',
  plugins:[{
    name:'fidle-assets',
    setup(builder) {
      builder.onResolve({filter:/site-assets\.mjs$/},() => ({path:'site-assets',namespace:'fidle'}));
      builder.onLoad({filter:/.*/,namespace:'fidle'},() => ({contents:'export default ' + JSON.stringify(assets),loader:'js'}));
    }
  }]
});
