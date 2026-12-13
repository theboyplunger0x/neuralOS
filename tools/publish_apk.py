#!/usr/bin/env python3
"""Stage a signed APK and atomically publish its local coordinator manifest."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--apk',type=Path,required=True)
p.add_argument('--directory',type=Path,required=True)
p.add_argument('--aapt',type=Path,required=True)
a=p.parse_args()
result=subprocess.run([str(a.aapt),'dump','badging',str(a.apk)],capture_output=True,text=True,check=True).stdout
m=re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",result)
if not m or m[1]!='org.neuralos.vision':raise SystemExit('Not a neural APK')
digest=hashlib.sha256(a.apk.read_bytes()).hexdigest()
a.directory.mkdir(parents=True,exist_ok=True)
file=digest+'.apk'
partial=a.directory/(file+'.tmp')
shutil.copyfile(a.apk,partial)
partial.replace(a.directory/file)
manifest={'version_code':int(m[2]),'version_name':m[3],'size':a.apk.stat().st_size,'sha256':digest,'file':file}
tmp=a.directory/'release.json.tmp'
tmp.write_text(json.dumps(manifest))
tmp.replace(a.directory/'release.json')
print('Published neural '+m[3]+' (code '+m[2]+') locally')
