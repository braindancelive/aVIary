import test from 'node:test'
import assert from 'node:assert/strict'
import {
  relativePath, displayName, classifyRole, parseLineSettings, parseJsonSettings, parseTsvSettings,
  buildModel, serializeSetting, findJsonSettingSpan, replaceSettingInSource, ownersFrom, reloadHint,
} from '../src/screens/configModel.ts'

const f=(path,source,id=path,on='')=>[path,on,id,true,source]

test('relative paths understand both game layouts and external AppData canonically',()=>{
  assert.equal(relativePath('C:/Game/mods/Pkg/a.ini','C:/Game/mods'),'mods/Pkg/a.ini')
  assert.equal(relativePath('C:/Game/bin/plugins/Pkg/a.ini','C:/Game/mods'),'exe/plugins/Pkg/a.ini')
  assert.equal(relativePath('C:/Game/mods.ini','C:/Game/mods'),'game/mods.ini')
  assert.equal(relativePath('C:/Game/data/homestead-settings.tsv','C:/Game/mods'),'game/data/homestead-settings.tsv')
  assert.equal(relativePath('C:/Game/bin/mods/Pkg/a.ini','C:/Game/mods'),'exe/mods/Pkg/a.ini')
  assert.equal(relativePath('D:/Game/bin/plugins/Pkg/a.ini','D:/Game/bin/mods'),'exe/plugins/Pkg/a.ini')
  assert.equal(relativePath('C:/Users/me/AppData/Local/larp/mods/Thing/a.ini','C:/Game/mods'),'external/local/larp/mods/Thing/a.ini')
  assert.equal(relativePath('C:/Users/me/AppData/Roaming/VISE/manager-settings.json','C:/Game/mods'),'external/roaming/VISE/manager-settings.json')
})

test('roles separate settings from saves, gameplay tables and launchers',()=>{
  assert.equal(classifyRole('game/mods.ini','mods.ini','ini'),'user-config')
  assert.equal(classifyRole('exe/plugins/load-where-saved.ini','load-where-saved.ini','ini'),'user-config')
  assert.equal(classifyRole('mods/SaveState/save-slot.json','save-slot.json','json'),'save-data')
  assert.equal(classifyRole('game/data/homestead-settings.tsv','homestead-settings.tsv','tsv'),'profile')
  assert.equal(classifyRole('game/data/homestead-offers.tsv','homestead-offers.tsv','tsv'),'user-config')
  assert.equal(classifyRole('game/data/homestead-owned.tsv','homestead-owned.tsv','tsv'),'gameplay')
  assert.equal(classifyRole('game/data/autodrives.csv','autodrives.csv','unknown'),'gameplay')
  assert.equal(classifyRole('game/lmb.toml','lmb.toml','toml'),'launcher')
  assert.equal(classifyRole('exe/scripts/lib/tool.luau','tool.luau','lua'),'source-code')
  assert.equal(classifyRole('exe/plugins/AdultEnterprise.Library/x.json','x.json','json'),'metadata')
  assert.equal(displayName('dynamic-weather-seasons'),'Dynamic Weather & Seasons')
})

test('INI settings preserve quotes, booleans, numbers, comments and skip key lines',()=>{
  const src='; Season name\r\nseason = "florida overhaul" ; keep\r\nenabled = yes\r\nspeed = 12.5\r\nkeyJump = F2\r\ncolon: ignored\r\npassword = hunter2\r\n'
  const list=parseLineSettings(src,'ini','exe/plugins/Test/settings.ini','settings.ini','m','Test','file',new Set([5]),'restart')
  assert.deepEqual(list.map(s=>s.field),['season','enabled','speed'])
  const [season,enabled,speed]=list
  assert.equal(season.type,'string'); assert.equal(season.value,'florida overhaul'); assert.equal(season.raw,'"florida overhaul"'); assert.equal(season.quote,'"')
  assert.equal(season.description,'Season name')
  assert.equal(enabled.type,'boolean'); assert.equal(enabled.value,true); assert.deepEqual(enabled.options,['yes','no'])
  const offSetting=parseLineSettings('active = No\n','ini','exe/plugins/Test/settings.ini','settings.ini','m','Test','file',new Set(),'unknown')[0]
  assert.equal(offSetting.value,false); assert.deepEqual(offSetting.options,['Yes','No'])
  assert.deepEqual(serializeSetting(offSetting,true),{raw:'Yes',value:'Yes'})
  assert.deepEqual(serializeSetting(offSetting,false),{raw:'No',value:'No'})
  assert.equal(speed.type,'number'); assert.equal(speed.value,12.5); assert.equal(speed.integer,false)
  const r=serializeSetting(season,'winter storm'); assert.deepEqual(r,{raw:'"winter storm"',value:'winter storm'})
  const next=replaceSettingInSource(src,season,r.raw)
  assert.ok(next.includes('season = "winter storm" ; keep\r\n'))
  assert.ok(next.includes('keyJump = F2'))
})

test('TOML settings keep quoted comments and infer booleans; unknown arrays are skipped',()=>{
  const src='name = "Cafe" # note\nactive = true\nitems = [1, 2]\n[table]\ncount = 3\n'
  const list=parseLineSettings(src,'toml','mods/Test/options.toml','options.toml','m','Test','file',new Set(),'unknown')
  assert.deepEqual(list.map(s=>[s.field,s.type,s.value]),[['name','string','Cafe'],['active','boolean',true],['table.count','number',3]])
  assert.equal(list[0].raw,'"Cafe"')
  assert.equal(serializeSetting(list[0],'Bar').raw,'"Bar"')
  assert.equal(serializeSetting(list[1],false).raw,'false')
  assert.equal(serializeSetting(list[2],4).raw,'4')
})

test('INI key-like values stay read-only while structured settings are editable',()=>{
  const src='menuKey = F2\nmaxCars = 12\n'
  const list=parseLineSettings(src,'ini','exe/plugins/Test/settings.ini','settings.ini','m','Test','file',new Set(),'unknown')
  const key=list.find(s=>s.field==='menuKey'),num=list.find(s=>s.field==='maxCars')
  assert.equal(key.editable,false); assert.match(key.readOnlyReason,/Key value/)
  assert.equal(num.editable,true)
  assert.throws(()=>serializeSetting(num,'1.5'),/whole number/i)
  assert.throws(()=>serializeSetting(num,'abc'),/number/i)
})

test('JSON settings skip binding subtrees and secrets; JSONC is recognisable but read-only in the model',()=>{
  const src='{"version":1,"settings":{"volume":0.7,"muted":false,"mode":"night"},"controls":{"jump":"Space"},"api_key":"hidden","nested":{"arr":[1,2]}}'
  const list=parseJsonSettings(src,'m','Test','mods/Test/settings.json','settings.json','file','unknown')
  assert.deepEqual(list.map(s=>[s.field,s.type,s.value]),[['settings.volume','number',0.7],['settings.muted','boolean',false],['settings.mode','string','night']])
  const vol=list[0]; const span=findJsonSettingSpan(src,vol.path)
  assert.equal(span.raw,'0.7')
  const next=replaceSettingInSource(src,{...vol,offset:span.offset,raw:span.raw,line:span.line,start:span.start},'0.5')
  assert.equal(JSON.parse(next).settings.volume,0.5)
  assert.equal(serializeSetting(list[2],'day').raw,'"day"')
  assert.equal(serializeSetting(list[2],'a"b').raw,'"a\\"b"')
  assert.throws(()=>serializeSetting(list[2],'line1\nline2'),/line breaks/i)
  const report=buildModel({files:[
    f('C:/Game/bin/plugins/Test/settings.json',src,'json'),
    f('C:/Game/bin/plugins/Test/theme.jsonc','{\n // comment\n "theme": "dark",\n}','jsonc'),
  ],skipped:0},[],{modsDir:'C:/Game/mods'})
  const testMod=report.mods.find(m=>m.name==='Test')
  assert.equal(testMod.settings.filter(s=>s.editable).length,3)
  const jsonc=testMod.files.find(x=>x.format==='jsonc')
  assert.ok(jsonc); assert.equal(jsonc.editable,false); assert.equal(testMod.capability,'partial')
  assert.deepEqual(parseJsonSettings('{"a":1,}', 'm','Test','x.json','x.json','f','unknown'),[])
})

test('TSV adapter: documented offers, generic header/keys and Homestead positional profile',()=>{
  const offers='# offers\r\n0000\t0\tbase\r\n0001\t1\tother\r\n'
  const r=parseTsvSettings(offers,'game/data/homestead-offers.tsv','homestead-offers.tsv',{id:'homestead',name:'Homestead'},'f',true,'restart')
  assert.equal(r.settings.length,2)
  assert.equal(r.settings[0].type,'boolean'); assert.equal(r.settings[0].value,false); assert.equal(r.settings[0].column,1)
  assert.equal(r.settings[1].value,true)
  assert.equal(serializeSetting(r.settings[0],true).raw,'1')
  const tsvNext='# offers\r\n0000\t1\tbase\r\n0001\t1\tother\r\n'
  assert.equal(replaceSettingInSource(offers,r.settings[0],'1'),tsvNext)
  assert.throws(()=>replaceSettingInSource(offers,r.settings[0],'1\tx'),/TSV|Source/i)
  const generic='name\tjumpKey\tvolume\nCafe\tF3\t7\n'
  const g=parseTsvSettings(generic,'mods/Test/settings.tsv','settings.tsv',{id:'test',name:'Test'},'f',true,'unknown')
  assert.deepEqual(g.bindings.map(b=>[b.action,b.key,b.line,b.column]),[['Jump Key','F3',2,1]])
  assert.deepEqual(g.settings.map(s=>[s.field,s.value]),[['name','Cafe'],['volume',7]])
  const profile='# homestead settings 2\n100\t100\t6\t4096\t78\n# end\n'
  const p=parseTsvSettings(profile,'game/data/homestead-settings.tsv','homestead-settings.tsv',{id:'homestead',name:'Homestead'},'f',true,'restart')
  assert.equal(p.settings.length,0); assert.equal(p.bindings.length,0); assert.equal(p.editable,false)
  assert.deepEqual(p.profile.cells,['100','100','6','4096','78']); assert.equal(p.profile.version,'2')
})

test('model is mod-centric: prefix ownership, integration profiles, token fallback and unmanaged separation',()=>{
  const owners=[
    {key:'alpha',name:'Alpha Mod',enabled:true,installed:true,files:[{path:'{mods}/AlphaMod/config.ini'},{path:'{exe}/plugins/AlphaMod/plugin.dll'}]},
    {key:'vi-interiors',name:'VI Interiors',enabled:true,installed:true,files:[]},
    {key:'dynamic-weather-seasons',name:'Dynamic Weather & Seasons',enabled:true,installed:true,files:[]},
    {key:'homestead',name:'Homestead',enabled:true,installed:true,files:[],howToUse:'Open the menu.'},
  ]
  const files=[
    f('C:/Game/mods/AlphaMod/extra/settings.ini','sound = 1\n','p1'),
    f('C:/Game/bin/plugins/AlphaMod/other.ini','volume = 3\n','p2'),
    f('C:/Game/bin/plugins/OtherThing/hotkeys.ini','[Keys]\nmenu = F2\n','p3'),
    f('C:/Game/bin/plugins/addon-packs/settings.ini','map_markers = 1\nlog = normal\n','p4'),
    f('C:/Game/bin/DynamicWeatherSeasons.ini','fog = 1\n','p5'),
    f('C:/Game/data/homestead-settings.tsv','# homestead settings 2\n100\t100\t6\t4096\t78\n# end\n','p6'),
    f('C:/Game/bin/plugins/SomePack/unrelated.ini','speed = 5\n','p7'),
  ]
  const model=buildModel({files,skipped:0},owners,{modsDir:'C:/Game/mods'})
  const by=id=>model.mods.find(m=>m.id===id)
  const alpha=by('alpha')
  assert.equal(alpha.files.length,2)
  assert.ok(alpha.files.every(x=>x.evidence==='install-directory'))
  assert.equal(alpha.files.find(x=>x.rel==='mods/AlphaMod/extra/settings.ini').role,'user-config')
  const other=model.mods.find(m=>m.files.some(x=>x.rel==='exe/plugins/OtherThing/hotkeys.ini'))
  assert.equal(other.id,'unmanaged:otherthing'); assert.equal(other.installed,false)
  const interiors=by('vi-interiors'); assert.equal(interiors.files[0].evidence,'integration-profile'); assert.equal(interiors.editableSettings,2)
  assert.equal(by('dynamic-weather-seasons').files[0].evidence,'module-name')
  const home=by('homestead'); assert.equal(home.capability,'profile'); assert.equal(home.editableSettings,0); assert.deepEqual(home.profile.cells,['100','100','6','4096','78']); assert.equal(home.bindings[0].key,'H'); assert.equal(home.bindings[0].line,0)
  const unrelated=model.mods.find(m=>m.files.some(x=>x.rel==='exe/plugins/SomePack/unrelated.ini'))
  assert.equal(unrelated.id,'unmanaged:somepack'); assert.notEqual(unrelated.id,'alpha')
  assert.equal(model.ignored,0)
})

test('ambiguous module tokens are kept separate from installed mods',()=>{
  const owners=[
    {key:'grp/ambig',name:'Ambiguous One',enabled:true,installed:true,files:[]},
    {key:'other/ambig',name:'Ambiguous Two',enabled:true,installed:true,files:[]},
  ]
  const model=buildModel({files:[f('C:/Game/bin/plugins/Ambig/settings.ini','volume = 2\n','x')],skipped:0},owners,{modsDir:'C:/Game/mods'})
  const m=model.mods.find(x=>x.id==='unmanaged:ambig')
  assert.ok(m); assert.equal(m.installed,false); assert.equal(m.evidence[0],'ambiguous'); assert.equal(m.files.length,1)
  assert.equal(model.mods.find(x=>x.id==='grp/ambig').files.length,0)
  assert.equal(model.mods.find(x=>x.id==='other/ambig').files.length,0)
})

test('scripts are read-only discovery; empty scripts are dropped and real_garages script is attached',()=>{
  const script='-- controls\nif is_key_down(0x72) then end\nlocal x = "key"\n'
  const model=buildModel({files:[
    f('C:/Game/bin/scripts/lib/real_garages_shop_menu.luau',script,'r1'),
    f('C:/Game/bin/scripts/lib/real_garages_other.luau','local a = 1\n','r2'),
    f('C:/Game/bin/plugins/.vise-hot/real-garages-vi.ini','volume = 4\n','r3'),
  ],skipped:0},[],{modsDir:'C:/Game/mods'})
  const rg=model.mods.find(m=>m.id==='unmanaged:real-garages-vi')
  assert.ok(rg); assert.equal(rg.files.length,2)
  assert.equal(rg.files.find(x=>x.role==='source-code').bindings[0].format,'reference')
  assert.equal(rg.editableBindings,0); assert.equal(rg.readOnlyBindings,1); assert.equal(rg.editableSettings,1); assert.equal(rg.capability,'partial')
  assert.equal(model.mods.some(m=>m.files.some(x=>x.rel.includes('real_garages_other'))),false)
})

test('disabled mods keep capability but block settings and show no editable counts',()=>{
  const owners=[{key:'p',name:'Persistent Cars',enabled:false,installed:true,files:[{path:'{exe}/plugins/PersistentCars/PersistentCars.ini'}],howToUse:'In game.'}]
  const ini='menu = F2\nup = UP\nchoose = ENTER\nback = BKSP\nmaxCars = 12\n'
  const model=buildModel({files:[f('C:/Game/bin/plugins/PersistentCars/PersistentCars.ini',ini,'p')],skipped:0},owners,{modsDir:'C:/Game/mods'})
  const mod=model.mods[0]
  assert.equal(mod.capability,'configurable'); assert.equal(mod.editableBindings,0); assert.equal(mod.bindings.length,4)
  assert.ok(mod.bindings.every(b=>b.off)); assert.match(mod.explanation,/disabled/i)
  const setting=mod.settings.find(s=>s.field==='maxCars'); assert.equal(setting.editable,false); assert.match(setting.readOnlyReason,/disabled/i)
})

test('catalog claims, descriptions and ownersFrom map installed shape',()=>{
  const installed={state:{mods:{demo:{key:'demo',id:'demo',name:'Demo Mod',enabled:true,source:'official',version:'1.2',files:[{path:'{mods}/Demo/a.ini'}],how_to_use:'Press F9.'}}},foreign:[{path:'C:/Game/bin/plugins/Hand/th.ini',name:'Hand Mod',enabled:false}],mods_dir:'C:/Game/mods'}
  const catalog={mods:[{key:'demo',entry:{description:{en:'A demo.'},how_to_use:{en:'Use it.'},claims:{hotkeys:['F9']}}}]}
  const owners=ownersFrom(installed,catalog)
  assert.equal(owners.length,2)
  const demo=owners.find(o=>o.key==='demo'); assert.equal(demo.description,'A demo.'); assert.deepEqual(demo.declared,['F9'])
  assert.equal(owners.find(o=>o.foreign).key.startsWith('foreign:'),true)
  const model=buildModel({files:[f('C:/Game/mods/Demo/a.ini','volume = 2\n','x')],skipped:0},owners,{modsDir:installed.mods_dir})
  const m=model.mods.find(x=>x.id==='demo'); assert.equal(m.description,'A demo.'); assert.equal(m.howToUse,'Use it.'); assert.equal(m.bindings[0].action,'Declared shortcut'); assert.equal(m.editableSettings,1)
})

test('reload hints are evidence based',()=>{
  assert.equal(reloadHint('; Changes are read while the game runs, no restart needed'),'live')
  assert.equal(reloadHint('; Close the game before editing. Restart required.'),'restart')
  assert.equal(reloadHint('; volume slider'),'unknown')
})
