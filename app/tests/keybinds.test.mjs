import test from 'node:test'
import assert from 'node:assert/strict'
import {parse, edit} from '../src/screens/bindings.ts'

test('TrueKeys moves a context, preserves actions and blocks duplicates',()=>{
 const source='[native]\r\nH = HEADLIGHT\r\n[foot]\r\nH = INTERACT_NEG # note\r\nE = PICKUP\r\n'
 const list=parse('truekeys.ini',source,'TrueKeys')
 assert.equal(list.length,3)
 assert.throws(()=>edit(source,list[0],'F10',list))
 assert.throws(()=>edit(source,list[1],'E',list))
 assert.equal(edit(source,list[1],'F10',list),source.replace('H = INTERACT','F10 = INTERACT'))
})
test('recognise script, JSON and virtual key config without rewriting the script',()=>{
 assert.equal(parse('Streetwise.luau','local down=input.is_key_down(84)','Streetwise')[0].key,'T')
 assert.equal(parse('test.json','{"bindings":{"open":"F3"}}','test')[0].key,'F3')
 const source='[Keys]\r\nMenuKey = 0x48 ; menu\r\n'
 const list=parse('camera.ini',source,'Camera')
 assert.equal(list[0].key,'H')
 assert.equal(edit(source,list[0],'F10',list),source.replace('0x48','0x79'))
})
test('target only the chosen JSON token and ignore non-input data',()=>{
 const src='\uFEFF{\r\n  "bindings": {"menu": "F3", "run": "F3"},\r\n  "market":{"Key Lento":[96]}\r\n}'
 const list=parse('config.json',src,'Test')
 assert.equal(list.length,2)
 assert.equal(list[1].line,2)
 assert.equal(edit(src,list[1],'F8',list),src.replace('"run": "F3"','"run": "F8"'))
 assert.equal(parse('modmee.ini','key_waits=1\nkey_delay=96','Test').length,0)
})
