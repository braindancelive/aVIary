// Look only at tagged public source. No checkout, execution or extraction.
use std::{io::Read,fs,path::Path};
use aviary_core::net::Http;

pub(crate) fn inspect(http:&dyn Http,dir:&Path,owner:&str,repo:&str,version:&str)->Result<(String,Vec<(String,String)>),String>{
    for s in [owner,repo,version] {
        if s.is_empty() || s.len()>120 || s.starts_with('.') || s.contains("..") || !s.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-+".contains(&c)){
            return Err("No matching public release".into());
        }
    }
    fs::create_dir_all(dir).map_err(|e|e.to_string())?;
    let alt=version.strip_prefix('v').map(str::to_owned).unwrap_or_else(||format!("v{version}"));
    for tag in [version,&alt] {
        let url=format!("https://codeload.github.com/{owner}/{repo}/zip/refs/tags/{tag}");
        let cache=dir.join(format!("{}.zip",aviary_core::crypto::sha256_bytes(url.as_bytes())));
        if !cache.is_file(){
            let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos();
            let tmp=cache.with_extension(format!("{stamp}.tmp"));
            if http.download(&url,&[],&tmp,12*1024*1024,&|_,_|{}).is_err(){
                let _=fs::remove_file(tmp);continue;
            }
            if fs::rename(&tmp,&cache).is_err(){let _=fs::remove_file(tmp);}
        }
        let Ok(file)=fs::File::open(&cache) else {continue};
        let Ok(mut zip)=zip::ZipArchive::new(file) else {let _=fs::remove_file(cache);continue};
        let mut files=Vec::new();
        let mut left=3_000_000usize;
        for i in 0..zip.len().min(5000){
            let Ok(entry)=zip.by_index(i) else{continue};
            let Ok(name)=entry.name() else {continue};
            let path=name.split_once('/').map(|x|x.1).unwrap_or("").to_owned();
            let low=path.to_ascii_lowercase();
            if low.split('/').any(|p|matches!(p,"vendor"|"third_party"|"node_modules"|"target"|"tests"|"deps"|"build")){continue;}
            if ![".ini",".toml",".cfg",".conf",".json",".md",".lua",".luau",".cpp",".cs",".rs",".h",".hpp",".tsv"].iter().any(|e|low.ends_with(e)){continue;}
            if entry.size()>left.min(524288) as u64 || files.len()>=256{continue;}
            let mut s=String::new();
            if entry.take(524289).read_to_string(&mut s).is_ok() && s.len()<=left && !s.contains('\0'){
                left-=s.len();
                files.push((path,s));
            }
        }
        return Ok((tag.to_string(),files));
    }
    Err("No matching source available".into())
}
