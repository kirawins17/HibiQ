import { readFileSync } from 'node:fs'
const r = JSON.parse(readFileSync('reference/3.9-rounds/round-2/styles/results.json','utf8'))
const skip = new Set((process.argv[2]||'').split(','))
for (const l of r.layout) {
  const iss = (l.issues||[]).filter(i => !/^(text-overlaps-text)$/.test(i.kind||i.type||''))
  const by = {}
  for (const i of l.issues||[]) { const k = i.kind||i.type; (by[k] ||= []).push(i) }
  const line = Object.entries(by).map(([k,v])=>k+':'+v.length).join(' ')
  console.log(l.id, l.tag, line||'-')
}
console.log('errors', JSON.stringify(r.errors.map(e=>e.ctx+' '+e.text.slice(0,90))))
console.log(r.notes)
