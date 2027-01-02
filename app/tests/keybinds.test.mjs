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
import {identity,settings,flip,safeRole} from '../src/screens/preferences.ts'
test('profile-specific named TSV fields preserve other rows, unknown rows stay out',()=>{
 const text='menuKey\tH\r\n101\t0\t50\r\n'
 const rows=parse('save/p1/homestead-settings.tsv',text,'Homestead')
 assert.equal(rows.length,1)
 assert.equal(edit(text,rows[0],'F9',rows),text.replace('H','F9'))
 assert.equal(parse('homestead-settings.tsv','1\tH\t50','Homestead').length,0)
})
test('configuration switches preserve formatting and exclude unrelated records',()=>{
 const ini='[Camera]\r\nShowHud = True ; comment\r\nMode = 1\r\n'
 const flags=settings('ViceSuite/ViceCam/settings.ini',ini,'ViceCam')
 assert.equal(flags.length,1)
 assert.equal(flip(ini,flags[0]),ini.replace('True','False'))
 const json='{"camera":{"show":true},"untouched":0}'
 assert.equal(flip(json,settings('settings.json',json,'x')[0]),json.replace('true','false'))
 assert.equal(settings('config.ini','hud=true\nhud=false','x').length,0)
 assert.equal(safeRole('mods/car/vehicles.json'),false)
 assert.equal(safeRole('save/p1/homestead-settings.tsv'),true)
 assert.equal(identity('AfterHoursRelay.asi'),'Afterhours')
 assert.equal(identity('AfterHoursPlus.asi'),'AfterHoursPlus')
})
test('existing mod and source bindings',()=>{
 const names=['keyEndScene','keySearchMenu','keyAutoMode','keyPullout']
 const list=parse('AdultEnterprise.ini',names.map((n,i)=>n+'=F'+(i+1)).join('\n'),'AdultEnterprise')
 assert.equal(list.filter(b=>b.format==='named').length,4)
 assert.equal(parse('real_garages_shop_menu.lua','if is_key_pressed(37) then','Real Garages VI')[0].format,'reference')
})
