import 'dotenv/config';
import pg from 'pg';
import {randomBytes} from 'node:crypto';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
if(process.env.NODE_ENV==='production')throw new Error('Tests must not run against a production environment.');
const base=new URL(process.env.DATABASE_URL);const database=`dineflow_test_${randomBytes(6).toString('hex')}`;const admin=new pg.Client({connectionString:base.toString()});await admin.connect();
let output='';let code=1;
try{
 await admin.query(`CREATE DATABASE "${database}"`);base.pathname='/'+database;
 const client=new pg.Client({connectionString:base.toString()});await client.connect();
 for(const migration of (await readdir('server/prisma/migrations')).filter(x=>/^\d/.test(x)).sort())await client.query(await readFile(`server/prisma/migrations/${migration}/migration.sql`,'utf8'));
 await client.end();
 let files=(await readdir('tests')).filter(f=>f.endsWith('.test.ts')).sort().map(f=>'tests/'+f);
 if(process.argv[2]){files=files.filter(f=>f===process.argv[2]);if(!files.length)throw new Error('Select an existing tests/*.test.ts file.');}
 const child=spawn(process.execPath,['--import','tsx','--test','--test-concurrency=1',...files],{env:{...process.env,NODE_ENV:'test',DATABASE_URL:base.toString()},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',d=>{output+=d;process.stdout.write(d);});child.stderr.on('data',d=>{output+=d;process.stderr.write(d);});code=await new Promise(resolve=>child.on('close',resolve));
}finally{await admin.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);await admin.end();await mkdir('work',{recursive:true});await writeFile('work/test-results.txt',output);}
process.exitCode=code??1;
