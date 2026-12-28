import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync,readFileSync,cpSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {inspect} from './inspect.js'

function fixture(t, commands, scripts={start:'node server.js'}, server=false, heading='## Getting Started') {
  const root=mkdtempSync(join(tmpdir(),'first-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  writeFileSync(join(root,'README.md'),heading+'\r\n~~~bash\r\n'+commands+'\r\n~~~\r\n## Deploy\n~~~sh\nnpm run other\n~~~')
  writeFileSync(join(root,'package.json'),JSON.stringify({scripts}))
  if(server) writeFileSync(join(root,'server.js'),'')
  return inspect(root)
}
function run(dir,...args){
  return spawnSync(process.execPath,['cli.js','check',dir,'--json',...args],{encoding:'utf8'})
}
test('limits parsing to setup and accepts shell prompts',t=>{
  const result=fixture(t,'$ npm i\nnpm start')
  assert.deepEqual(result.problems,[])
  assert.equal(result.steps.length,2)
})
test('reports missing lockfile',t=>{
  assert.match(fixture(t,'npm ci\nnpm start').problems[0].reason,/lockfile/)
})
test('does not guess between startup scripts',t=>{
  assert.equal(fixture(t,'npm run dev',{start:'a',serve:'b'}).problems[0].fix,undefined)
})
test('unsupported shell syntax blocks execution',t=>{
  assert.match(fixture(t,'npm start && echo done').problems[0].reason,/Unsupported/)
})
test('rejects incomplete setup',t=>{
  assert.match(fixture(t,'npm install').problems[0].reason,/server/)
})
test('static mode identifies a precise repair without executing anything',()=>{
  const result=run('demo')
  const data=JSON.parse(result.stdout)
  assert.equal(result.status,1)
  assert.equal(data.original,undefined)
  assert.equal(data.problems[0].line,6)
  assert.equal(data.problems[0].fix,'npm run start')
  assert.equal(data.path,'/health')
})
test('network requires explicit verification',()=>{
  assert.equal(run('demo','--network').status,2)
})
test('offline repair and corrected README',{skip:!process.env.FIRSTRUN_DOCKER},t=>{
  const original=readFileSync('demo/README.md','utf8')
  const result=run('demo','--verify')
  const data=JSON.parse(result.stdout)
  assert.equal(result.status,1)
  assert.equal(data.original.passed,false)
  assert.equal(data.repair.passed,true,JSON.stringify(data))
  assert.equal(readFileSync('demo/README.md','utf8'),original)
  const root=mkdtempSync(join(tmpdir(),'first-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  cpSync('demo',root,{recursive:true})
  writeFileSync(join(root,'README.md'),original.replace('npm run dev','npm   run\tstart'))
  const fixed=run(root,'--verify')
  assert.equal(fixed.status,0,fixed.stdout)
  assert.equal(JSON.parse(fixed.stdout).original.passed,true)
})

test('preserves dotted health paths and query parameters in Markdown links', t => {
  const result = fixture(t, 'npm start\n~~~\n[Check](http://localhost:8080/api/ready.json?mode=full&v=2#status)\n~~~text')
  assert.equal(result.port, 8080)
  assert.equal(result.path, '/api/ready.json?mode=full&v=2')
})

test('keeps query-only probes and excludes trailing prose punctuation', t => {
  const result = fixture(t, 'npm start\n~~~\nTry http://127.0.0.1:3000?ready=true.\n~~~text')
  assert.equal(result.path, '/?ready=true')
})

test('accepts a closing fence longer than its opener',t=>{
  const result=fixture(t,'npm start\n~~~~\nOpen http://localhost:4200/ready\n~~~text')
  assert.deepEqual(result.problems,[])
  assert.equal(result.port,4200)
  assert.equal(result.path,'/ready')
})

test('rejects a false closing fence with trailing text',t=>{
  const result=fixture(t,'npm start\n~~~~ trailing text\nOpen http://localhost:4200/ready')
  assert.equal(result.port,3000)
  assert.equal(result.problems.length,2)
})

test('recognizes npm’s implicit start script in both command forms',t=>{
  assert.deepEqual(fixture(t,'npm start',{},true).problems,[])
  assert.deepEqual(fixture(t,'npm run start',{},true).problems,[])
})

test('considers implicit start when suggesting a missing server command repair',t=>{
  assert.equal(fixture(t,'npm run dev',{},true).problems[0].fix,'npm run start')
  assert.equal(fixture(t,'npm run dev',{serve:'node other.js'},true).problems[0].fix,undefined)
})

test('accepts shell whitespace and normalizes the execution plan',t=>{
  const result=fixture(t,'$ npm\t install\nnpm   run\tstart')
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.steps.map(step=>step.command),['npm install','npm run start'])
})

test('reports a missing lockfile with tab-separated npm ci',t=>{
  const result=fixture(t,'npm\tci\nnpm start')
  assert.deepEqual(result.problems,[{line:3,reason:'npm ci needs a lockfile'}])
})

test('does not accept shell operators separated by tabs',t=>{
  assert.match(fixture(t,'npm\tstart\t&&\techo done').problems[0].reason,/Unsupported/)
})

test('recognizes a Setext getting-started heading and stops at the next peer heading',t=>{
  const result=fixture(t,'npm start\n~~~\nDeployment\n----------\n~~~sh\nnpm run other',undefined,false,'Getting Started\n---------------')
  assert.deepEqual(result.problems,[])
  assert.deepEqual(result.steps.map(step=>step.command),['npm start'])
})

test('does not execute a four-space-indented literal fence',t=>{
  const root=mkdtempSync(join(tmpdir(),'first-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  writeFileSync(join(root,'README.md'),'## Getting Started\n\n    ~~~sh\n    npm start\n    ~~~\n')
  writeFileSync(join(root,'package.json'),JSON.stringify({scripts:{start:'node server.js'}}))
  const result=inspect(root)
  assert.deepEqual(result.steps,[])
  assert.deepEqual(result.problems,[{reason:'No supported npm steps in a setup section'}])
})

