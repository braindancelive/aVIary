// The renderer supplies a file fingerprint and a proposed change, never a path to write.
use std::{collections::{BTreeMap, HashSet}, fs, io::{Read, Write}, path::{Path, PathBuf}};
use aviary_core::crypto::sha256_bytes;
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub(crate) struct Change {
    id: String,
    line: usize,
    old: String,
    new: String,
    pub(crate) open: Option<bool>,
    document: Option<String>,
    /// "setting" selects the generic, exact-value edit path. Omitted for key rebinding.
    #[serde(default)]
    kind: Option<String>,
    /// TSV column, zero based. Required for TSV setting edits.
    #[serde(default)]
    column: Option<usize>,
}
#[derive(Serialize, Default)]
pub(crate) struct ResultSet {
    files: Vec<(String, String, String, bool, String)>,
    skipped: usize,
    backup: Option<String>,
}

fn ordinary(p: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(p) else { return false };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {return false;}
    }
    !meta.is_symlink() && (meta.is_file() || meta.is_dir())
}

fn config(p: &Path) -> bool {
    let name = p.file_name().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
    name=="homestead-settings.tsv" || name=="homestead-offers.tsv" ||
        [".ini",".toml",".cfg",".conf",".json",".luau",".lua"].iter().any(|e| name.ends_with(*e))
}

fn walk(dir:&Path,depth:u8, out:&mut BTreeMap<PathBuf,(String,bool)>,seen:&mut HashSet<PathBuf>, skipped:&mut usize) {
    if depth==0 || seen.len()>=4096 || out.len()>=4096 { *skipped+=1;return; }
    if !ordinary(dir) || !seen.insert(dir.to_path_buf()){return;}
    let Ok(entries)=fs::read_dir(dir) else { *skipped+=1;return; };
    for e in entries.flatten() {
        let p=e.path();
        if out.len()>=4096 {*skipped+=1;break;}
        if !ordinary(&p){continue;}
        if p.is_dir(){
            let name=e.file_name().to_string_lossy().to_ascii_lowercase();
            if !matches!(name.as_str(),".git"|"node_modules"|"backups"|".aviary"|"cache"|"textures"|"screenshots"|"logs"|"backup"|"assets"|"vendor"|"webview2"|"adultenterprise.library"|"cache-v07"|"manager-updates"|"sources"|"interiors"|"recipes"|"scenes"|"actions"|"facial expressions"|"presets"|"locales"|".data"|"tools"|"site-packages"|"_installer"|"__pycache__"|".update-rollback"|"adultenterprise.backup"){
                walk(&p,depth-1,out,seen,skipped);
            }
        }else if config(&p){out.entry(p).or_insert((String::new(),true));}
    }
}
fn load(p:&Path)->Option<String>{
    if !ordinary(p)||!p.is_file(){return None;}
    let mut s=String::new();
    fs::File::open(p).ok()?.take(1_048_577).read_to_string(&mut s).ok()?;
    (s.len()<=1_048_576&&!s.contains('\0')).then_some(s)
}
fn secret_line(low:&str)->bool{
    ["password","apikey","api_key","secret","token","license","private_key"].iter().any(|s|low.contains(*s))
}
fn relevant(line:&str,tk:bool)->bool{
    let l=line.trim_start_matches('\u{feff}').trim();
    if l.starts_with('['){return true;}
    let low=l.to_ascii_lowercase();
    if secret_line(&low){return false;}
    if l.starts_with('#')||l.starts_with(';')||l.starts_with("--")||l.starts_with("//") {
        // Descriptions are useful. Keep short comments; drop long prose or license blocks.
        return l.len()<=320;
    }
    if l.len()>2048 {return false;}
    tk || low.contains("key") || low.contains("bind") || low.contains("shortcut") || low.contains("hotkey") ||
        l.contains('=') || l.contains(':') || l.contains('\t')
}
fn change_line(p:&Path,source:&str,c:&Change,tk:bool)->Result<String,String>{
    let fail=||"Unsupported or changed value. Rescan first.".to_owned();
    let ext=p.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
    let setting=c.kind.as_deref()==Some("setting");
    if !matches!(ext.as_str(),"ini"|"cfg"|"toml"|"conf"|"tsv") || c.line==0 ||
        c.old.is_empty() || c.new.is_empty() || c.old.len()>512 || c.new.len()>512 ||
        [&c.old,&c.new].iter().any(|s|s.contains(['\r','\n','\0','\t'])){return Err(fail());}
    let mut lines:Vec<String>=source.split('\n').map(str::to_owned).collect();
    let line=lines.get(c.line-1).cloned().ok_or_else(fail)?;
    if setting && ext=="tsv" {
        let column=c.column.ok_or_else(fail)?;
        let (body,cr)=line.strip_suffix('\r').map_or((line.as_str(),""),|s|(s,"\r"));
        if body.trim_start().starts_with('#'){return Err(fail());}
        let cells:Vec<&str>=body.split('\t').collect();
        if cells.get(column).copied()!=Some(c.old.as_str()){return Err(fail());}
        let rebuilt:Vec<&str>=cells.iter().enumerate().map(|(i,v)|if i==column {c.new.as_str()} else {*v}).collect();
        lines[c.line-1]=format!("{}{}",rebuilt.join("\t"),cr);
        return Ok(lines.join("\n"));
    }
    if setting {
        if ext=="tsv" || !matches!(ext.as_str(),"ini"|"cfg"|"toml"|"conf"){return Err(fail());}
        let (body,cr)=line.strip_suffix('\r').map_or((line.as_str(),""),|s|(s,"\r"));
        let trimmed_start=body.trim_start_matches('\u{feff}').trim_start();
        if trimmed_start.starts_with(['#',';']) || trimmed_start.starts_with("//") || trimmed_start.starts_with('['){return Err(fail());}
        let (left,right)=body.split_once('=').ok_or_else(fail)?;
        let field=left.trim();
        let mut chars=field.chars();
        let valid=chars.next().is_some_and(|ch|ch.is_ascii_alphanumeric()||ch=='_'||ch=='"') &&
            chars.all(|ch|ch.is_ascii_alphanumeric()||matches!(ch,'_'|'.'|'-'|'"'|' '));
        if !valid {return Err(fail());}
        // Strip an inline comment outside quotes, exactly like the display parser.
        let mut quote:Option<char>=None;
        let mut cut=right.len();
        let mut previous='\0';
        for (i,ch) in right.char_indices(){
            if let Some(q)=quote {
                if ch==q && previous!='\\' {quote=None;}
            }else if ch=='"' || ch=='\'' {quote=Some(ch);}
            else if ch=='#' || (ext!="toml" && ch==';' && (i==0 || previous.is_whitespace())) {cut=i;break;}
            previous=ch;
        }
        let (value,_tail)=right.split_at(cut);
        let lead=value.len()-value.trim_start().len();
        if value.trim()!=c.old {return Err(fail());}
        let start=left.len()+1+lead;
        let mut result=String::with_capacity(body.len()+c.new.len());
        result.push_str(&body[..start]);
        result.push_str(&c.new);
        result.push_str(&body[start+c.old.len()..]);
        result.push_str(cr);
        lines[c.line-1]=result;
        return Ok(lines.join("\n"));
    }
    if ext=="tsv" || c.old.len()>24 || c.new.len()>24 ||
        [&c.old,&c.new].iter().any(|s|!s.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_')){return Err(fail());}
    let (left,right)=line.as_str().split_once('=').ok_or_else(fail)?;
    let field=left.trim_start_matches('\u{feff}').trim().to_ascii_lowercase();
    let scope=lines[..c.line-1].iter().rev().map(|l|l.trim_start_matches('\u{feff}').trim()).find(|l|l.starts_with('[')).unwrap_or("").to_ascii_lowercase();
    if !relevant(line.as_str(),tk){return Err(fail());}
    let start=if tk {
        if field!=c.old.to_ascii_lowercase() || ["[native","[options","[mouse","[groups"].iter().any(|s|scope.starts_with(*s)){return Err(fail());}
        left.find(&c.old).ok_or_else(fail)?
    } else {
        if !(field.contains("key")||field.contains("bind")||field.contains("shortcut")||matches!(scope.as_str(),"[keys]"|"[bindings]"|"[hotkeys]"|"[keybinds]")){return Err(fail());}
        let raw=right.split([';','#']).next().unwrap_or("").trim().trim_matches(['"','\'']);
        if raw!=c.old{return Err(fail());}
        left.len()+1+right.find(raw).ok_or_else(fail)?
    };
    let mut result=line;
    result.replace_range(start..start+c.old.len(),&c.new);
    lines[c.line-1]=result;
    Ok(lines.join("\n"))
}
fn commit(p:&Path,original:&str,next:&str)->Result<String,String>{
    let now=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
    let name=p.file_name().unwrap_or_default().to_string_lossy();
    let backup=p.with_file_name(format!("{name}.{now}.bak"));
    let tmp=p.with_file_name(format!("{name}.{now}.tmp"));
    let write=|path:&Path,s:&str|->std::io::Result<()>{
        let mut f=fs::OpenOptions::new().create_new(true).write(true).open(path)?;
        f.write_all(s.as_bytes())?;
        f.sync_all()
    };
    write(&backup,original).map_err(|e|e.to_string())?;
    write(&tmp,next).map_err(|e|e.to_string())?;
    if load(&backup).as_deref()!=Some(original)||load(p).as_deref()!=Some(original)||load(&tmp).as_deref()!=Some(next){
        let _=fs::remove_file(tmp);
        return Err("File changed before save. Rescan.".into());
    }
    fs::rename(&tmp,p).map_err(|e|e.to_string())?;
    if load(p).as_deref()!=Some(next){return Err(format!("Verify failed. Backup {}",backup.display()));}
    Ok(backup.display().to_string())
}

fn key_json(v:&mut serde_json::Value) {
    match v {
        serde_json::Value::Object(map) => map.retain(|key, child|{
            let k=key.to_ascii_lowercase();
            if secret_line(&k){return false;}
            key_json(child);
            true
        }),
        serde_json::Value::Array(items)=>{
            if items.len()>64{items.truncate(64);}
            for child in items{key_json(child);}
        },
        serde_json::Value::String(s) if s.len()>2048=>{*v=serde_json::Value::Null;},
        _=>{},
    }
}

pub(crate) fn run(exe:&Path,mods:&Path,owned:Vec<(PathBuf,String,bool)>,change:Option<Change>)->Result<ResultSet,String>{
    let mut report=ResultSet::default();
    let mut paths=BTreeMap::new();
    let mut seen=HashSet::new();
    for (p,name,on) in owned {
        if config(&p)&&p.is_file(){paths.insert(p,(name,on));}
    }
    let mut roots=vec![mods.to_owned(),exe.to_owned()];
    let larp=exe.to_string_lossy().to_ascii_lowercase().contains("larp") || exe.join("larp.exe").exists();
    if exe.file_name().is_some_and(|s|s.to_string_lossy().eq_ignore_ascii_case("bin")) && let Some(base)=exe.parent(){
        for sub in ["data","saves","config","mods"]{ roots.push(base.join(sub)); }
        // Framework and shared settings that live beside bin rather than inside it.
        for name in ["mods.ini","character-swap.ini","intimacy-keys.ini","salon-plus.ini","lmb.toml"]{
            let p=base.join(name);
            if p.is_file(){paths.entry(p).or_insert((String::new(),true));}
        }
    }
    if let Some(local)=std::env::var_os("LOCALAPPDATA"){
        let base=PathBuf::from(local);
        if larp {
            for sub in ["larp/mods","larp/data"]{roots.push(base.join(sub));}
            for name in ["larp/settings.ini","larp/larp.ini","larp/config.ini"]{
                let p=base.join(name);
                if p.is_file(){paths.entry(p).or_insert((String::new(),true));}
            }
        }
        // Targeted application-data locations only. Never walk the whole LocalAppData tree.
        for sub in ["darner/data","VIctorySuspect/mods","Coroq/mods","ViceCam","ViceSuite/ViceCam"]{
            let p=base.join(sub);
            if p.is_dir(){roots.push(p);}
        }
        for name in ["VISE/manager-settings.json","VISE/custom_menu.json"]{
            let p=base.join(name);
            if p.is_file()&&config(&p){paths.entry(p).or_insert((String::new(),true));}
        }
    }
    if let Some(roaming)=std::env::var_os("APPDATA"){
        let base=PathBuf::from(roaming);
        for sub in ["ViceCam","larp"]{
            let p=base.join(sub);
            if p.is_dir(){roots.push(p);}
        }
    }
    for dir in roots {walk(&dir,9,&mut paths,&mut seen,&mut report.skipped);}
    let mut remaining=24_000_000usize;
    let mut ordered:Vec<_>=paths.into_iter().collect();
    ordered.sort_by_key(|(p,_)|{
        let n=p.file_name().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
        if n=="truekeys.ini" || n=="homestead-settings.tsv" {0}
        else if n.contains("bind") || n.contains("key") || n.contains("control"){1}
        else if n.ends_with(".json"){4}
        else if n.ends_with(".lua") || n.ends_with(".luau"){3}
        else {2}
    });
    for (p,(owner,on)) in ordered {
        let Some(mut src)=load(&p) else{report.skipped+=1;continue;};
        let path=p.to_string_lossy().replace('\\',"/");
        let tk=path.to_ascii_lowercase().ends_with("/truekeys.ini");
        let fingerprint=|s:&str|sha256_bytes(format!("{path}\0{s}").as_bytes());
        if let Some(c)=&change && c.id==fingerprint(&src) && report.backup.is_none(){
            if !seen.contains(p.parent().unwrap_or(Path::new(""))) || !config(&p) {return Err("Outside scan folders".into());}
            if c.open==Some(true) {
                return Ok(ResultSet{files:vec![(path.clone(),owner,c.id.clone(),on,src)],..Default::default()});
            }
            if !on {return Err("Disabled mod".into());}
            let next=if let Some(doc)=&c.document {
                let ext=p.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
                if !matches!(ext.as_str(),"ini"|"cfg"|"toml"|"conf"|"json"|"tsv") || doc.len()>1_048_576 || doc.trim().is_empty() || doc.contains('\0'){
                    return Err("Invalid or unsupported configuration".into());
                }
                if ext=="json" {serde_json::from_str::<serde_json::Value>(doc.trim_start_matches('\u{feff}')).map_err(|e|e.to_string())?;}
                doc.clone()
            } else {change_line(&p,&src,c,tk)?};
            report.backup=Some(commit(&p,&src,&next)?);
            src=next;
        }
        if src.len()>remaining {report.skipped+=1;continue;}
        remaining-=src.len();
        let filtered=if path.to_ascii_lowercase().ends_with(".json") {
            if let Ok(mut json)=serde_json::from_str::<serde_json::Value>(src.trim_start_matches('\u{feff}')){
                key_json(&mut json);
                json.to_string()
            }else{
                // Keep braces and comments so the renderer can identify JSONC and show it read-only.
                src.split('\n').map(|l|if l.len()>2048||secret_line(&l.to_ascii_lowercase()){""}else{l}).collect::<Vec<_>>().join("\n")
            }
        }else{src.split('\n').map(|l|if relevant(l,tk){l}else{""}).collect::<Vec<_>>().join("\n")};
        let id=fingerprint(&src);
        report.files.push((path,owner,id,on,filtered));
    }
    if change.is_some()&&report.backup.is_none(){return Err("File changed or missing. Rescan.".into());}
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn change(line:usize,old:&str,new:&str)->Change{
        Change{id:String::new(),line,old:old.into(),new:new.into(),open:None,document:None,kind:Some("setting".into()),column:None}
    }
    #[test]
    fn setting_preserves_comments_quotes_and_crlf(){
        let p=Path::new("settings.ini");
        let src="; Season\r\nseason = \"florida overhaul\" ; keep me\r\nother = 1\r\n";
        let next=change_line(p,src,&change(2,"\"florida overhaul\"","\"winter\""),false).unwrap();
        assert_eq!(next,"; Season\r\nseason = \"winter\" ; keep me\r\nother = 1\r\n");
        assert!(change_line(p,src,&change(2,"florida overhaul","winter"),false).is_err());
        assert!(change_line(p,src,&change(3,"1\nother","2"),false).is_err());
    }
    #[test]
    fn toml_setting_and_secret_comments(){
        let p=Path::new("options.toml");
        let src="name = \"Cafe\" # note\n";
        assert_eq!(change_line(p,src,&change(1,"\"Cafe\"","\"Bar\""),false).unwrap(),"name = \"Bar\" # note\n");
        assert!(!relevant("# api_key = abc",false));
        assert!(relevant("; a useful description",false));
    }
    #[test]
    fn tsv_edit_is_column_exact(){
        let p=Path::new("homestead-offers.tsv");
        let src="# offers\r\n0000\t0\tbase\r\n0001\t1\tother\r\n";
        let mut c=change(2,"0","1"); c.column=Some(1);
        assert_eq!(change_line(p,src,&c,false).unwrap(),"# offers\r\n0000\t1\tbase\r\n0001\t1\tother\r\n");
        let mut wrong=change(2,"0","1"); wrong.column=Some(0);
        assert!(change_line(p,src,&wrong,false).is_err());
        let mut no_col=change(2,"0","1");
        assert!(change_line(p,src,&no_col,false).is_err());
        no_col.column=Some(3);
        assert!(change_line(p,src,&no_col,false).is_err());
    }
    #[test]
    fn tsv_crlf_and_hash_guard(){
        let p=Path::new("homestead-offers.tsv");
        let src="0000\t0\r\n";
        let mut c=change(1,"0","1"); c.column=Some(1);
        assert_eq!(change_line(p,src,&c,false).unwrap(),"0000\t1\r\n");
        let src="#0000\t0\r\n";
        assert!(change_line(p,src,&c,false).is_err());
    }
    #[test]
    fn keybinding_path_still_rejects_non_key_fields() {
        let p=Path::new("settings.ini");
        let src="[Keys]\nmenu = F2\n[General]\nname = Bob\n";
        let c=Change{id:String::new(),line:2,old:"F2".into(),new:"F3".into(),open:None,document:None,kind:None,column:None};
        assert_eq!(change_line(p,src,&c,false).unwrap(),"[Keys]\nmenu = F3\n[General]\nname = Bob\n");
        let bad=Change{id:String::new(),line:4,old:"Bob".into(),new:"Sue".into(),open:None,document:None,kind:None,column:None};
        assert!(change_line(p,src,&bad,false).is_err());
    }
    #[test]
    fn truekeys_keeps_its_rule(){
        let p=Path::new("truekeys.ini");
        let src="[foot]\nH = INTERACT # note\n";
        let tk=Change{id:String::new(),line:2,old:"H".into(),new:"F10".into(),open:None,document:None,kind:None,column:None};
        assert_eq!(change_line(p,src,&tk,true).unwrap(),"[foot]\nF10 = INTERACT # note\n");
        let native="[native]\nH = HEADLIGHT\n";
        assert!(change_line(p,native,&tk,true).is_err());
        let wrong=Change{id:String::new(),line:2,old:"E".into(),new:"F10".into(),open:None,document:None,kind:None,column:None};
        assert!(change_line(p,src,&wrong,true).is_err());
    }
    #[test]
    fn json_filter_keeps_settings_and_drops_secrets(){
        let mut v=serde_json::json!({"settings":{"volume":0.7,"muted":false},"api_key":"x","nested":{"name":"Cafe"}});
        key_json(&mut v);
        assert_eq!(v["settings"]["volume"],serde_json::json!(0.7));
        assert!(v.get("api_key").is_none());
        assert_eq!(v["nested"]["name"],serde_json::json!("Cafe"));
    }
    #[test]
    fn candidates_include_offers_but_not_gameplay_tables(){
        assert!(config(Path::new("homestead-settings.tsv")));
        assert!(config(Path::new("homestead-offers.tsv")));
        assert!(!config(Path::new("homestead-owned.tsv")));
        assert!(!config(Path::new("homestead-farm.tsv")));
        assert!(config(Path::new("settings.ini")));
        assert!(config(Path::new("main.luau")));
    }
    #[test]
    fn discovery_walks_configs_scripts_and_roadmaps_but_skips_content_packs() {
        let now=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let root=std::env::temp_dir().join(format!("aviary-keyscan-{now}"));
        let put=|rel:&str,body:&str|{
            let p=root.join(rel);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(&p,body).unwrap();
        };
        put("bin/plugins/ModA/config.ini","volume = 2\n");
        put("bin/plugins/addon-packs/settings.ini","people = 1\n");
        put("bin/scripts/lib/real_garages_shop_menu.luau","if is_key_down(0x72) then end\n");
        put("bin/scripts/game.luau","local x = 1\n");
        put("data/homestead-settings.tsv","# homestead settings 2\n1\t2\n");
        put("data/homestead-offers.tsv","0000\t1\tbase\n");
        put("data/homestead-owned.tsv","0000\t1\n");
        put("mods/Pack/README.md","not config\n");
        put("bin/plugins/addon-packs/recipes/house.people.json","{}");
        put("bin/plugins/AdultEnterprise.Library/a.json","{}");
        put("bin/site-packages/lib/setup.ini","[x]\n");
        put("bin/scripts/.data/cache.json","{}");
        let mut out=BTreeMap::new();
        let mut seen=HashSet::new();
        let mut skipped=0;
        walk(&root,9,&mut out,&mut seen,&mut skipped);
        let names:Vec<String>=out.keys().map(|p|p.file_name().unwrap().to_string_lossy().to_ascii_lowercase()).collect();
        for want in ["config.ini","settings.ini","real_garages_shop_menu.luau","game.luau","homestead-settings.tsv","homestead-offers.tsv"] {
            assert!(names.iter().any(|n|n==want),"missing {want} in {names:?}");
        }
        for unwanted in ["homestead-owned.tsv","house.people.json","a.json","setup.ini","cache.json","readme.md"] {
            assert!(!names.iter().any(|n|n==unwanted),"unexpected {unwanted}");
        }
        let _=fs::remove_dir_all(&root);
    }

}
