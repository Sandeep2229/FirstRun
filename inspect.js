import {readFileSync, existsSync} from 'node:fs'
import {join} from 'node:path'

export function inspect(root) {
  const readme = readFileSync(join(root, 'README.md'), 'utf8')
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const scripts = Object.keys(pkg.scripts ?? {})
  if (!scripts.includes('start') && existsSync(join(root, 'server.js'))) scripts.push('start')
  const lines = readme.split(/\r?\n/)
  const steps = [], problems = []
  let section = 0, fence = '', shell = false, port = 3000, path = '/'
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    const indent = raw.match(/^ */)[0].length
    if (fence && indent <= 3 && line.length >= fence.length &&
        [...line].every(character => character === fence[0])) {
      fence = ''
      continue
    }
    if (!fence) {
      const block = indent <= 3 && line.match(/^([~]{3,}|[\x60]{3,})(.*)$/)
      if (block) {
        fence = block[1]
        shell = /^(sh|bash|shell|console)?$/i.test(block[2].trim())
        continue
      }
      const heading = line.match(/^(#{1,6})\s+(.+)/)
      const underline = line && !heading && !/^[-=]+$/.test(line)
        ? lines[i + 1]?.match(/^ {0,3}(=+|-+)[ \t]*$/) : null
      const level = heading ? heading[1].length : underline ? (underline[1][0] === '=' ? 1 : 2) : 0
      if (level) {
        if (section && level <= section) break
        if (!section && /^(quick[ -]?start|getting started|local setup|installation)\b/i.test(heading?.[2] ?? line))
          section = level
      }
      const url = line.match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)([/?][^\s<>"\x60\]\)#]*)?/)
      if (section && url) {
        port = Number(url[1])
        const target = (url[2] || '/').replace(/[.,;!]+$/, '')
        path = target.startsWith('?') ? '/' + target : target
      }
      continue
    }
    if (!section || !shell || !line || line.startsWith('#')) continue
    const command = line.replace(/^\$[ \t]+/, '').replace(/[ \t]+/g, ' ')
    const match = command.match(/^npm (install|i|ci|start|run ([a-zA-Z0-9_:.~-]+))$/)
    const number = i + 1
    if (!match) {
      problems.push({line:number, reason:'Unsupported setup command'})
      continue
    }
    steps.push({line:number, command})
    const script = match[2] || (match[1] === 'start' ? 'start' : null)
    if (script && !scripts.includes(script)) {
      const choices = scripts.filter(s => ['start','dev','serve'].includes(s))
      const fix = choices.length === 1 && ['start','dev','serve'].includes(script)
        ? 'npm run ' + choices[0] : undefined
      problems.push({line:number,reason:'Missing npm script: '+script,fix})
    }
    if (command === 'npm ci' && !['package-lock.json','npm-shrinkwrap.json'].some(p=>existsSync(join(root,p))))
      problems.push({line:number,reason:'npm ci needs a lockfile'})
  }
  if (fence) problems.push({reason:'Unclosed Markdown fence'})
  if (!steps.length) problems.push({reason:'No supported npm steps in a setup section'})
  else if (!/^npm (start|run )/.test(steps.at(-1).command))
    problems.push({reason:'Expected a server command as the last step'})
  if (port < 1 || port > 65535) problems.push({reason:'Invalid HTTP port'})
  return {steps,problems,port,path}
}

