export function friendly(s:string){
 return s.replace(/^key(?=[A-Z_])/,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase())
}
export function identity(name:string){
 const base=name.replace(/\.(asi|dll|luau?)$/i,'')
 return /^(afterhoursrelay|afterhours)$/i.test(base)?'Afterhours':/^real_garages_shop_menu$/i.test(base)?'Real Garages VI':base
}
export function safeRole(path:string){
 if(/(?:^|\/)homestead-settings\.tsv$/i.test(path))return true
 return !/(?:^|[\/_. -])(?:saves?|state|setup|catalog|cache|vehicles?|parking|garages|presets?|ownership|properties|offers|inventory|progress|history|database|manifest|tokens?|credentials|secrets?|accounts?|sessions?)(?:[\/_. -]|$)/i.test(path)
}
