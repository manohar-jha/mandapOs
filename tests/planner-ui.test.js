import test from 'node:test'
import assert from 'node:assert/strict'
import {preview,template,header,estimate,defaults} from '../app/planner.js'
test('CSV with twenty guests, quotes and BOM',()=>{
 const rows=Array.from({length:20},(_,i)=>'G'+String(i+1).padStart(3,'0')+',"A, ""B""",One,sun,false,')
 const r=preview('\uFEFF'+header+'\r\n'+rows.join('\r\n'))
 assert.deepEqual(r.errors,[]);assert.equal(r.list.length,20);assert.equal(r.list[0].name,'A, "B"')
})
test('invalid CSV never passes preview',()=>{
 for(const s of ['G001','G003','G001|G002'])assert.ok(preview(template.replace('G002\r',s+'\r')).errors.length)
 for(const s of [template.replaceAll('G002','G001'),template.replace('true','yes'),template.replace('sun','cloud'),template.replace('"','')])assert.ok(preview(s).errors.length)
})
test('city and date vary the light estimates',()=>assert.notDeepEqual(estimate(660,defaults),estimate(660,{...defaults,city:'Jaipur',date:'2026-06-21'})))
