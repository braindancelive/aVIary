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
    name=="homestead-settings.tsv" || [".ini",".toml",".cfg",".conf",".json",".luau",".lua"].iter().any(|e| name.ends_with(*e))
}

fn walk(dir:&Path,depth:u8, out:&mut BTreeMap<PathBuf,(String,bool)>,seen:&mut HashSet<PathBuf>, skipped:&mut usize) {
    if depth==0 || seen.len()>=8192 || out.len()>=16384 { *skipped+=1;return; }
    if !ordinary(dir) || !seen.insert(dir.to_path_buf()){return;}
    let Ok(entries)=fs::read_dir(dir) else { *skipped+=1;return; };
    for e in entries.flatten() {
        let p=e.path();
        if out.len()>=16384 {*skipped+=1;break;}
        if !ordinary(&p){continue;}
        if p.is_dir(){
            let name=e.file_name().to_string_lossy().to_ascii_lowercase();
            if !matches!(name.as_str(),".git"|"node_modules"|"backups"|".aviary"|"cache"|"textures"|"screenshots"|"logs"|"backup"|"assets"|"vendor"){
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
fn relevant(line:&str,tk:bool)->bool{
    let l=line.trim_start_matches('\u{feff}').trim();
    if l.starts_with('['){return true;}
    if l.starts_with(['#',';'])||l.starts_with("--")||l.len()>2048{return false;}
    let low=l.to_ascii_lowercase();
    if ["password","apikey","api_key","secret","token","license","private_key"].iter().any(|s|low.contains(*s)){return false;}
    tk || low.contains("key") || low.contains("input.") || low.contains("bind") || low.contains("shortcut") || low.contains("hotkey") ||
        (l.contains(['=',':','\t']) && l.len()<160)
}
fn change_line(p:&Path,source:&str,c:&Change,tk:bool)->Result<String,String>{
    let fail=||"Unsupported or changed binding. Rescan first.".to_owned();
    let ext=p.extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
    if !matches!(ext.as_str(),"ini"|"cfg"|"toml"|"conf") || c.line==0 || [&c.old,&c.new].iter().any(|s|s.is_empty() || s.len()>24 || !s.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_')){return Err(fail());}
    let mut lines:Vec<&str>=source.split('\n').collect();
    let line=*lines.get(c.line-1).ok_or_else(fail)?;
    let (left,right)=line.split_once('=').ok_or_else(fail)?;
    let field=left.trim_start_matches('\u{feff}').trim().to_ascii_lowercase();
    let scope=lines[..c.line-1].iter().rev().map(|l|l.trim_start_matches('\u{feff}').trim()).find(|l|l.starts_with('[')).unwrap_or("").to_ascii_lowercase();
    if !relevant(line,tk){return Err(fail());}
    let start=if tk {
        if field!=c.old.to_ascii_lowercase() || ["[native","[options","[mouse","[groups"].iter().any(|s|scope.starts_with(*s)){return Err(fail());}
        left.find(&c.old).ok_or_else(fail)?
    } else {
        if !(field.contains("key")||field.contains("bind")||field.contains("shortcut")||matches!(scope.as_str(),"[keys]"|"[bindings]"|"[hotkeys]"|"[keybinds]")){return Err(fail());}
        let raw=right.split([';','#']).next().unwrap_or("").trim().trim_matches(['"','\'']);
        if raw!=c.old{return Err(fail());}
        left.len()+1+right.find(raw).ok_or_else(fail)?
    };
    let mut result=line.to_owned();
    result.replace_range(start..start+c.old.len(),&c.new);
    lines[c.line-1]=&result;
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

fn key_json(v:&mut serde_json::Value, binding:bool) {
    match v {
        serde_json::Value::Object(map) => map.retain(|key, child|{
            let k=key.to_ascii_lowercase();
            if ["secret","password","api_key","apikey","token","license"].iter().any(|s|k.contains(*s)){return false;}
            key_json(child,binding||["key","bind","shortcut","controls"].iter().any(|s|k.contains(*s)));
            !child.is_null()
        }),
        serde_json::Value::Array(items)=>for child in items {key_json(child,binding);},
        serde_json::Value::String(s) if binding && s.len()<=24=>{},
        serde_json::Value::Number(n) if binding && n.as_u64().is_some_and(|x|x<=255)=>{},
        _=>*v=serde_json::Value::Null,
    }
}

pub(crate) fn run(exe:&Path,mods:&Path,owned:Vec<(PathBuf,String,bool)>,change:Option<Change>,progress:impl Fn(usize))->Result<ResultSet,String>{
    let mut report=ResultSet::default();
    let mut paths=BTreeMap::new();
    let mut seen=HashSet::new();
    for (p,name,on) in owned {
        if config(&p)&&p.is_file(){paths.insert(p,(name,on));}
    }
    let mut roots=vec![mods.to_owned(),exe.to_owned()];
    if exe.file_name().is_some_and(|s|s.to_string_lossy().eq_ignore_ascii_case("bin")) && let Some(base)=exe.parent(){
        for sub in ["data","saves","config","mods"]{ roots.push(base.join(sub)); }
    }
    if let Some(local)=std::env::var_os("LOCALAPPDATA"){
        let base=PathBuf::from(local).join("larp");
        if exe.to_string_lossy().to_ascii_lowercase().contains("larp") || exe.join("larp.exe").exists(){
            roots.insert(0,base.join("mods"));
            roots.insert(0,base.join("data"));
            roots.insert(0,base.join("profiles"));
            roots.insert(0,base.join("saves"));
            if let Some(local)=std::env::var_os("LOCALAPPDATA"){
                roots.insert(0,PathBuf::from(local).join("ViceSuite").join("ViceCam"));
            }
        }
    }
    for dir in &roots {
        for file in ["truekeys.ini","homestead-settings.tsv"] {
            let path=dir.join(file);
            if ordinary(dir) && ordinary(&path) {paths.entry(path).or_insert((String::new(),true));}
        }
    }
    for dir in roots {walk(&dir,9,&mut paths,&mut seen,&mut report.skipped);}
    let mut remaining=24_000_000usize;
    let mut ordered:Vec<_>=paths.into_iter().collect();
    ordered.sort_by_key(|(p,_)|{
        let n=p.file_name().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
        if n=="truekeys.ini" || n=="homestead-settings.tsv" {0}
        else if n.contains("bind") || n.contains("key") || n.contains("control"){1}
        else if n.ends_with(".json") && !n.contains("settings") && !n.contains("config"){4}
        else if n.ends_with(".lua") || n.ends_with(".luau"){3}
        else {2}
    });
    let total=ordered.len().max(1);
    for (i,(p,(owner,on))) in ordered.into_iter().enumerate() {
        if i%64==0 {progress(i*100/total);}
        let name=p.file_name().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
        if !name.ends_with(".lua") && !name.ends_with(".luau") && name!="homestead-settings.tsv" &&
          (name.split(['.','-','_',' ']).any(|v|matches!(v,"save"|"saves"|"state"|"catalog"|"cache"|"ownership"|"offers"|"progress"|"history"|"database"|"manifest"|"tokens"|"credentials"|"secrets"|"accounts"|"sessions"))
           || matches!(name.as_str(),"vehicles.json"|"properties.json"|"inventory.json"|"garages.json"|"parking.json")
           || p.parent().is_some_and(|parent|parent.components().any(|c|matches!(c.as_os_str().to_string_lossy().to_ascii_lowercase().as_str(),"saves"|"save"|"cache"|"presets")))){
            report.skipped+=1;continue;
        }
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
                if ext=="tsv" {
                    let old:Vec<_>=src.split('\n').collect();
                    let new:Vec<_>=doc.split('\n').collect();
                    let mut changes=0;
                    for (a,b) in old.iter().zip(new.iter()){
                        if a==b {continue;}
                        let (Some((field,_)),Some((next,key)))=(a.split_once('\t'),b.split_once('\t')) else{return Err("Unsupported profile row".into());};
                        if field!=next || !matches!(field.trim().to_ascii_lowercase().replace('_',"").as_str(),"menukey"|"homesteadkey"|"openkey"|"togglekey") ||
                            key.trim().is_empty() || !key.trim().bytes().all(|v|v.is_ascii_alphanumeric()||v==b'_'){
                            return Err("Unsupported profile key".into());
                        }
                        changes+=1;
                    }
                    if changes!=1 || old.len()!=new.len(){return Err("Only one named profile key can change".into());}
                }
                if ext=="json" {serde_json::from_str::<serde_json::Value>(doc.trim_start_matches('\u{feff}')).map_err(|e|e.to_string())?;}
                doc.clone()
            } else {change_line(&p,&src,c,tk)?};
            report.backup=Some(commit(&p,&src,&next)?);
            src=next;
        }

        let filtered=if path.to_ascii_lowercase().ends_with(".json") {
            if let Ok(mut json)=serde_json::from_str::<serde_json::Value>(src.trim_start_matches('\u{feff}')){
                key_json(&mut json,false);
                json.to_string()
            }else{ report.skipped+=1; continue; }
        }else{src.split('\n').map(|l|if relevant(l,tk){l}else{""}).collect::<Vec<_>>().join("\n")};
        if filtered.len()>remaining {report.skipped+=1;continue;}
        remaining-=filtered.len();
        let id=fingerprint(&src);
        report.files.push((path,owner,id,on,filtered));
    }
    if change.is_some()&&report.backup.is_none(){return Err("File changed or missing. Rescan.".into());}
    Ok(report)
}
