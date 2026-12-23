// Runs only inside the disposable container.
const fs = require('node:fs')
const {spawn,spawnSync} = require('node:child_process')
const {dirname} = require('node:path')
const {files,steps,port,path} = JSON.parse(fs.readFileSync(0,'utf8'))
for (const [file,bytes] of files) {
  fs.mkdirSync(dirname(file),{recursive:true})
  fs.writeFileSync(file,Buffer.from(bytes,'base64'))
}
for (const step of steps.slice(0,-1)) {
  const job=spawnSync('npm',step.command.split(' ').slice(1),{stdio:'ignore',timeout:30000})
  if (job.status !== 0) {
    console.error('Setup failed at README line '+step.line)
    process.exit(1)
  }
}
const app=spawn('npm',steps.at(-1).command.split(' ').slice(1),{stdio:'ignore'})
async function probe() {
  for(let i=0;i<50 && app.exitCode===null;i++){
    try {
      const response=await fetch('http://127.0.0.1:'+port+path,{redirect:'manual',signal:AbortSignal.timeout(500)})
      if(response.ok) process.exit(0)
    } catch {}
    await new Promise(resolve=>setTimeout(resolve,200))
  }
  console.error('No successful HTTP response at '+port+path)
  process.exit(1)
}
probe()
