#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {randomUUID} from 'node:crypto'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {inspect} from './inspect.js'

function snapshot(root) {
  const files=[]
  let total=0
  function walk(dir) {
    for(const item of readdirSync(join(root,dir),{withFileTypes:true})){
      if(item.name.startsWith('.') || ['node_modules','dist','build','coverage'].includes(item.name)) continue
      const name=join(dir,item.name).replaceAll('\\','/')
      if(item.isDirectory()){ walk(name); continue }
      if(!item.isFile() || !/\.(?:[cm]?js|jsx|tsx?|json|html|css|md|svg)$/i.test(name)) continue
      const file=join(root,name)
      total+=lstatSync(file).size
      if(total>10_000_000 || files.length>=2000) throw Error('Source snapshot exceeds 10 MB or 2000 files')
      files.push([name,readFileSync(file,'base64')])
    }
  }
  walk('')
  return files
}

function verify(root,report,network) {
  const files=snapshot(root)
  const runner=readFileSync(new URL('./runner.cjs',import.meta.url),'utf8')
  const name='firstrun-'+randomUUID()
  const args=['run','--rm','-i','--name',name,'--network',network?'bridge':'none',
    '--read-only','--tmpfs','/tmp:rw,exec,size=256m,mode=1777','--user','node',
    '--cap-drop=ALL','--security-opt=no-new-privileges','--pids-limit=128',
    '--memory=512m','--cpus=1','-e','HOME=/tmp','-e','NPM_CONFIG_AUDIT=false',
    '-w','/tmp','node:22-alpine','node','-e',runner]
  const result=spawnSync('docker',args,{encoding:'utf8',timeout:90000,
    input:JSON.stringify({...report,files})})
  if(result.error) {
    spawnSync('docker',['rm','-f',name],{timeout:5000})
    throw result.error
  }
  return {passed:result.status===0,detail:result.status===0?'HTTP 2xx':result.stderr.trim().slice(-500)}
}

function main(){
  const {values,positionals}=parseArgs({allowPositionals:true,options:Object.fromEntries(
    ['json','verify','network','help'].map(key=>[key,{type:'boolean'}]))})
  if(values.help){
    console.log('firstrun check [directory] [--json] [--verify [--network]]\nOnly verify trusted code. Docker runs npm scripts. Network access is optional.')
    return 0
  }
  if(positionals[0]!=='check'||positionals.length>2||values.network&&!values.verify)
    throw Error('Invalid command. See --help')
  const root=resolve(positionals[1]||'.')
  const report=inspect(root)
  const {steps,problems}=report
  const fixable=problems.length===1 && problems[0].fix
  if(values.verify && (!problems.length||fixable)){
    report.original=verify(root,report,values.network)
    if(fixable && !report.original.passed){
      const proposed=steps.map(s=>s.line===problems[0].line?{...s,command:problems[0].fix}:s)
      report.repair=verify(root,{...report,steps:proposed},values.network)
    }
  }
  if(values.json) console.log(JSON.stringify(report,null,2))
  else {
    console.log('FirstRun  /  README.md')
    for(const step of steps) console.log('  L'+step.line+'  '+step.command)
    for(const issue of problems){
      console.log('FAIL  '+(issue.line?'L'+issue.line+'  ':'')+issue.reason)
      if(issue.fix) console.log('TRY   '+issue.fix)
    }
    if(!problems.length) console.log('PASS  Static checks')
    for(const key of ['original','repair']) if(report[key])
      console.log((report[key].passed?'PASS':'FAIL')+'  '+key+'  '+report[key].detail)
    if(!report.original) console.log('No commands executed.')
  }
  return problems.length || report.original?.passed===false ? 1 : 0
}
try {process.exitCode=main()} catch(error){console.error('FirstRun: '+error.message);process.exitCode=2}
