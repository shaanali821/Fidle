import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import worker from './dist/server/index.js';

const directory = resolve(process.env.FIDLE_DATA_DIR || 'data');
await mkdir(directory,{recursive:true});
const sqlite = new DatabaseSync(resolve(directory,'fidle.sqlite'));
sqlite.exec('PRAGMA journal_mode = WAL');
const initialized = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fidle_revision'").get();
if (!initialized) sqlite.exec(await readFile(new URL('./drizzle/0000_fidle.sql',import.meta.url),'utf8'));

for (const filename of ['0001_auth_limits.sql','0002_chat_messages.sql','0003_pages_signin.sql','0004_direct_messages.sql','0005_message_requests.sql','0006_message_reads.sql','0007_browser_push.sql','0008_conversation_settings.sql']) {
  sqlite.exec(await readFile(new URL('./drizzle/' + filename,import.meta.url),'utf8'));
}

class Statement {
  constructor(sql,parameters = []) {
    this.sql = sql;
    this.parameters = parameters;
  }

  bind(...parameters) {
    return new Statement(this.sql,parameters);
  }

  first() {
    return sqlite.prepare(this.sql).get(...this.parameters) ?? null;
  }

  all() {
    return {results:sqlite.prepare(this.sql).all(...this.parameters)};
  }

  run() {
    return this.execute();
  }

  execute() {
    const statement = sqlite.prepare(this.sql);
    if (this.sql.startsWith('SELECT')) return {results:statement.all(...this.parameters)};
    return {meta:{changes:statement.run(...this.parameters).changes}};
  }
}

const DB = {
  prepare:sql => new Statement(sql),
  batch(statements) {
    sqlite.exec('BEGIN');
    try {
      const results = statements.map(statement => statement.execute());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }
};

const port = Number(process.env.PORT || 3000);
const server = createServer(async (incoming,outgoing) => {
  try {
    const method = incoming.method;
    const localPort = incoming.socket.localPort;
    const host = 'localhost:' + localPort;
    if (![host,'127.0.0.1:' + localPort,'[::1]:' + localPort].includes(incoming.headers.host) || !incoming.url.startsWith('/') || incoming.url.startsWith('//')) {
      outgoing.writeHead(400);
      return outgoing.end();
    }
    const options = {method,headers:{...incoming.headers,'cf-connecting-ip':incoming.socket.remoteAddress}};
    if (method === 'POST') {
      options.body = Readable.toWeb(incoming);
      options.duplex = 'half';
    }
    const request = new Request(new URL(incoming.url,'http://' + incoming.headers.host),options);
    if (new URL(request.url).host !== incoming.headers.host) {
      outgoing.writeHead(400);
      return outgoing.end();
    }
    const response = await worker.fetch(request,{...process.env,DB});
    const headers = Object.fromEntries(response.headers);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) headers['set-cookie'] = cookies.map(cookie => cookie.replace('; Secure','').replace(/^__Host-/,''));

    outgoing.writeHead(response.status,headers);
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error.message);
    outgoing.writeHead(500,{'Content-Type':'text/plain'});
    outgoing.end('Something went wrong. Try again.');
  }
});
server.listen(port,'127.0.0.1',() => console.log('Fidle is ready on port ' + server.address().port));
