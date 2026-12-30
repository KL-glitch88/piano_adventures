"""One local page per process. No network listener or background worker."""
from pathlib import Path
import os, sys, subprocess, shutil, time, urllib.request, zipfile
import xml.etree.ElementTree as ET
from tempfile import TemporaryDirectory
from datetime import datetime
import json

REV = "052c3b9701188d7bc1f3f3295294372796b8a418"
ROOT = Path(__file__).resolve().parent
def legato(page):
    repo = ROOT / ("legato-" + REV)
    if not repo.exists():
        print("Downloading the pinned LEGATO source...", flush=True)
        with TemporaryDirectory(dir=ROOT) as stage:
            z = Path(stage) / "source.zip"
            urllib.request.urlretrieve("https://codeload.github.com/guang-yng/legato/zip/" + REV, z)
            with zipfile.ZipFile(z) as f:
                for item in f.namelist():
                    if item.startswith((repo.name+"/legato/", repo.name+"/utils/")):
                        f.extract(item, stage)
            (Path(stage)/repo.name).rename(repo)
    sys.path.insert(0, str(repo))
    import torch
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable. Check the NVIDIA driver or use HOMR.")
    print(torch.cuda.get_device_name(0), flush=True)
    from legato.pipeline import Legato2
    model = Legato2.from_pretrained("guang-yang/legato-2", device="cuda:0")
    with torch.inference_mode():
        abc = model(str(page))
    if not abc or not abc.strip():
        raise ValueError("No systems detected. Try a closer, upright photo.")
    Path("score.abc").write_text(abc, encoding="utf-8")
    print("Peak torch allocation (MiB)", round(torch.cuda.max_memory_allocated()/2**20))
    subprocess.run([sys.executable, str(repo/"utils/abc2xml.py"), "-o", ".", "score.abc"],check=True)
    if len(list(Path.cwd().glob("score*.xml"))) != 1:
        raise ValueError("Expected one score. Review score.abc or split the photo.")
    return next(Path.cwd().glob("score*.xml"))

def homr(page):
    from PIL import Image
    def run(src):
        cmd = [sys.executable, "-X", "utf8", "-m", "homr.main", src.name]
        missing = False
        with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              encoding="utf-8", errors="replace") as proc:
            with proc.stdout:
                for line in proc.stdout:
                    print(line, end="", flush=True)
                    missing |= "No staffs found" in line
            status = proc.wait()
        if status and not missing:
            raise subprocess.CalledProcessError(status, cmd)
        return not status

    if run(page):
        return page.with_suffix(".musicxml")
    with Image.open(page) as im:
        for width in ([800,1200] if im.width >= 2*im.height else [1600,2400]):
            if abs(im.width-width)<40 or width>im.width*2:
                continue
            retry = page.with_name(f"retry-{width}.png")
            print(f"No staff detected. Retrying at {width} px.", flush=True)
            im.resize((width, max(1,round(width * im.height / im.width))), Image.Resampling.LANCZOS).save(retry)
            if run(retry):
                return retry.with_suffix(".musicxml")
    raise ValueError("HOMR could not locate a staff. Include the full clef and all five lines.")

def inspect_score(path):
    root = ET.parse(path).getroot()
    if root.tag != "score-partwise":
        raise ValueError("Expected partwise MusicXML")
    notes = root.findall("./part/measure/note/pitch")
    if not notes:
        raise ValueError("No pitched notes detected. Check the page and try again.")
    return dict(pitched_notes=len(notes), measures_by_part=[len(p.findall("measure")) for p in root.findall("part")],
                meters=[t.findtext("beats","?")+"/"+t.findtext("beat-type","?") for t in root.iter("time")])

def scan(src, output, engine, recognize, info=None):
    from PIL import Image, ImageOps
    start = time.monotonic()
    folder = output / (engine if info else datetime.now().strftime("%Y%m%d-%H%M%S-%f")+"-"+engine)
    folder.mkdir(parents=True)
    old = Path.cwd()
    try:
        os.chdir(folder)
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert("RGBA")
            im.thumbnail((3800,4800))
            paper = Image.new("RGB",im.size,"white")
            paper.paste(im,mask=im.getchannel("A"))
            page = folder/"page.png"
            paper.save(page)
        result = recognize(page)
        stats = inspect_score(result)
        stats["coordinate_image"] = result.stem+".png" if engine=="homr" else None
        if src == ROOT/"test-8.png":
            root = ET.parse(result).getroot()
            pitches = [p.findtext("step","?")+p.findtext("octave","?") for p in root.iter("pitch")]
            match = (pitches == "G2 B2 A2 C3 B2 A2 C3 G2".split()
                     and stats["measures_by_part"] == [2] and "4/4" in stats["meters"]
                     and all(n.findtext("type") == "quarter" and n.find("dot") is None
                             and n.findtext("pitch/alter","0") in ("0","0.0") for n in root.iter("note")))
            stats["test_match"] = match
            print("Detected", " ".join(pitches), flush=True)
            print("TEST MATCH" if match else "TEST MISMATCH - review the result", flush=True)
        result.rename(folder/"review.musicxml")
        stats.update(engine=engine, original=src.name, seconds=round(time.monotonic()-start,2), verified=False)
        if info:
            stats.update(info)
        Path("summary.json").write_text(json.dumps(stats,indent=2),encoding="utf-8")
        print("Review required:", stats, flush=True)
        return folder
    finally:
        os.chdir(old)

def selection(spec,n):
    import re
    if spec.strip().lower() in ("","all"):
        return list(range(1,n+1))
    pages=set()
    for token in spec.split(","):
        if not re.fullmatch(r"\s*\d+\s*(-\s*\d+\s*)?",token):
            raise ValueError("Enter pages like 1,3-5 or All")
        a,*end=map(int,token.split("-"))
        b=end[0] if end else a
        if not 1<=a<=b<=n:
            raise ValueError(f"Invalid range {token} for this {n}-page PDF")
        pages.update(range(a,b+1))
    return sorted(pages)

def plan(src,spec):
    if src.suffix.lower()!=".pdf":
        return [1]
    import pypdfium2 as pdf
    with pdf.PdfDocument(str(src)) as doc:
        return selection(spec,len(doc))

def load_page(src,num):
    from PIL import Image,ImageOps
    if src.suffix.lower()==".pdf":
        import pypdfium2 as pdf
        with pdf.PdfDocument(str(src)) as doc:
            p=doc[num-1]
            w,h=p.get_size()
            scale=min(300/72,4800/max(w,h), (16000000/(w*h))**0.5)
            bitmap=p.render(scale=scale)
            im=bitmap.to_pil().convert("RGB").copy()
            bitmap.close()
            p.close()
            return im,round(scale*72,2)
    with Image.open(src) as img:
        rgba=ImageOps.exif_transpose(img).convert("RGBA")
        rgba.thumbnail((4800,4800))
        im=Image.new("RGB",rgba.size,"white")
        im.paste(rgba,mask=rgba.getchannel("A"))
        return im,None

def analyse(im,auto):
    import cv2, numpy as np
    def mask():
        small=im.convert("L")
        small.thumbnail((1600,1600))
        return cv2.threshold(np.array(small),0,255,cv2.THRESH_BINARY_INV|cv2.THRESH_OTSU)[1]
    rot=0
    if auto:
        m=mask()
        d=max(40,min(m.shape)//4)
        lines=cv2.HoughLinesP(m,1,np.pi/720,threshold=max(30,d//2),minLineLength=d,maxLineGap=10)
        if lines is not None and len(lines)>=5:
            a=lines.reshape(-1,4)
            angles=np.degrees(np.arctan2(a[:,3]-a[:,1],a[:,2]-a[:,0]))
            angles=(angles+90)%180-90
            vert=np.abs(angles)>78
            if vert.sum()>len(a)*0.65:
                rot=90
                angles=(angles+180)%180-90
            near=angles[abs(angles)<12]
            if len(near)>=5:
                skew=float(np.median(near))
                if abs(skew)>.15:
                    rot+=round(skew,2)
            if rot:
                from PIL import Image
                im=im.rotate(rot,Image.Resampling.BICUBIC,expand=True,fillcolor="white")
                if rot>75:
                    upright=mask()
                    cols=np.flatnonzero(upright.sum(axis=0)>0)
                    if len(cols):
                        edge=max(1,len(cols)//6)
                        if upright[:,cols[-edge:]].sum()>1.15*upright[:,cols[:edge]].sum():
                            im=im.transpose(Image.Transpose.ROTATE_180)
                            rot-=180
    m=mask()
    h,w=m.shape
    # Group five evenly spaced long rules. Keep close pairs together.
    rules=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((1,max(10,w//9)),np.uint8))
    rows=np.flatnonzero(np.count_nonzero(rules,axis=1)>w*.28)
    centers=[int(np.mean(g)) for g in np.split(rows,np.where(np.diff(rows)>1)[0]+1) if len(g)]
    groups=[]
    i=0
    while i+4<len(centers):
        gaps=np.diff(centers[i:i+5])
        if min(gaps)>=2 and max(gaps)<=min(gaps)*1.6:
            groups.append((centers[i],centers[i+4],np.median(gaps)))
            i+=5
        else:
            i+=1
    cuts=[]
    for (_,last,s),(first,_,t) in zip(groups,groups[1:]):
        if first-last < max(11*max(s,t),h*.065):
            continue
        gap=first-last
        region=np.arange(last+gap//4,first-gap//4)
        ink=np.count_nonzero(m,axis=1)
        scores=np.convolve(ink,np.ones(max(3,int(s))),mode="same")
        best=region[np.argmin(scores[region]+abs(region-(first+last)/2)*.2)]
        if ink[best]<w*.015:
            cuts.append(round(best*im.height/h))
    return im,rot,cuts

def prepare(src,num,out,auto):
    im,dpi=load_page(src,num)
    im,rot,cuts=analyse(im,auto)
    im.save(out/"source.png",compress_level=2)
    data=dict(original=src.name,page_number=num,dpi=dpi,rotation_ccw=rot,cuts=cuts,height=im.height)
    (out/"layout.json").write_text(json.dumps(data,indent=2),encoding="utf8")
    print("Page",num,"/ DPI",dpi,"/ rotation",rot,"/ suggested splits",len(cuts))

def divide(out,turn,cuts):
    from PIL import Image
    data=json.loads((out/"layout.json").read_text())
    with Image.open(out/"source.png") as original:
        im=original.rotate(turn,expand=True)
        edges=[0]+sorted(set(int(c) for c in cuts.split(",") if c))+[im.height]
        for i,(a,b) in enumerate(zip(edges,edges[1:]),1):
            if not 0<=a<b<=im.height:
                raise ValueError("Invalid split")
            dest=out/f"exercise-{i:02d}"
            dest.mkdir()
            im.crop((0,a,im.width,b)).save(dest/"input.png",compress_level=2)
            meta=dict(data,exercise=i,manual_rotation_ccw=turn,crop=[0,a,im.width,b])
            (dest/"input.json").write_text(json.dumps(meta,indent=2),encoding="utf8")

def merge(book,engine):
    pages=json.loads((book/"pages.json").read_text())
    title=Path((book/"name.txt").read_text(encoding="utf-8-sig").strip()).stem
    if not pages or sorted(set(pages))!=pages:
        raise ValueError("No ordered page selection")
    boundaries=[]
    offset=0
    total=0
    for number in pages:
        src=book/f"page-{number:04d}"/"exercise-01"/engine/"review.musicxml"
        if not src.is_file():
            raise ValueError(f"Missing page {number}. No combined file written.")
        stats=inspect_score(src)
        counts=stats["measures_by_part"]
        if len(set(counts))!=1 or not counts[0]:
            raise ValueError(f"Unequal part lengths on page {number}")
        parser=ET.XMLParser(target=ET.TreeBuilder(insert_comments=True))
        root=ET.parse(src,parser=parser).getroot()
        parts=root.findall("part")
        shape=[(part.get("id"),part.findtext("measure/attributes/staves","1")) for part in parts]
        if not boundaries:
            score=root
            targets=parts
            expected=shape
            work=root.find("work")
            if work is None:
                work=ET.Element("work")
                root.insert(0,work)
            label=work.find("work-title")
            if label is None:
                label=ET.SubElement(work,"work-title")
            label.text=title
        elif shape!=expected:
            raise ValueError(f"Part or staff layout differs on page {number}. Check both pages.")
        for part,target in zip(parts,targets):
            measures=part.findall("measure")
            if offset:
                last=target.findall("measure")[-1]
                for bar in last.findall("barline"):
                    if (bar.get("location","right")=="right" and len(bar)==1
                        and bar.findtext("bar-style") in ("light-heavy","heavy-heavy")):
                        last.remove(bar)
                first=measures[0]
                marker=first.find("print")
                if marker is None:
                    marker=ET.Element("print")
                    first.insert(0,marker)
                marker.set("new-page","yes")
                marker.attrib.pop("new-system",None)
                # Suppress only identical repeated key, meter and clef declarations.
                attrs=first.find("attributes")
                if attrs is not None:
                    for node in list(attrs):
                        if node.tag not in ("key","time","clef"):
                            continue
                        prev=next((x for x in reversed(target.findall("measure/attributes/"+node.tag))
                                   if x.get("number","1")==node.get("number","1")),None)
                        if prev is not None and ET.tostring(prev).strip()==ET.tostring(node).strip():
                            attrs.remove(node)
                    if not len(attrs):
                        first.remove(attrs)
                target.extend(measures)
            for index,m in enumerate(measures,offset+1):
                m.set("number",str(index))
        boundaries.append(dict(pdf_page=number,first_measure=offset+1,last_measure=offset+counts[0],
                               pitched_notes=stats["pitched_notes"],source=src.relative_to(book).as_posix()))
        offset+=counts[0]
        total+=stats["pitched_notes"]
    name=book/("Combined-"+engine+".musicxml")
    tmp=name.with_suffix(".tmp")
    ET.ElementTree(score).write(tmp,encoding="utf-8",xml_declaration=True)
    result=inspect_score(tmp)
    if result["pitched_notes"]!=total or result["measures_by_part"]!=[offset]*len(targets):
        raise ValueError("Combined score failed count validation")
    result.update(title=title,engine=engine,pages=boundaries,verified=False)
    if len(targets)==1:
        rows=fingerprint_bars(tmp)
        result["curve_audit"]=curve_audit(rows, meter_changes(tmp), boundaries)
        result["articulation_audit"]=articulation_audit(rows,boundaries)
    name.with_suffix(".json").write_text(json.dumps(result,indent=2),encoding="utf8")
    tmp.replace(name)
    print(f"{name}: {len(pages)} pages, {offset} measures, {total} pitched notes")
    return name

ARTICULATIONS=("staccato","staccatissimo","tenuto","accent","strong-accent","fermata")

def read_articulations(n):
    result=[]
    for k in ARTICULATIONS:
        path="notations/fermata" if k=="fermata" else "notations/articulations/"+k
        for tag in n.findall(path):
            result.append(dict(kind=k,placement=tag.get("placement"),direction=tag.get("type"),
                               shape=(tag.text or "").strip()))
    return result

def articulation_audit(rows,pages):
    counts=dict.fromkeys(ARTICULATIONS,0)
    events,warnings=[],[]
    for bar,row in enumerate(rows,1):
        page=next((p["pdf_page"] for p in pages if p["first_measure"]<=bar<=p["last_measure"]),None)
        for staff,notes in row.items():
            for n in notes:
                tags=n["articulations"]
                if not tags: continue
                point=dict(bar=bar,pdf_page=page,staff=2 if staff=="left" else 1,voice=n["voice"],
                           at=n["at"],pitch=n["pitch"])
                events.append(dict(point,marks=tags))
                names=[t["kind"] for t in tags]
                for k in names: counts[k]+=1
                keys=set(names)
                if len(keys)!=len(names) or {"staccato","staccatissimo"}<=keys or {"strong-accent","accent"}<=keys:
                    warnings.append(dict(point,message="Check repeated or competing articulations."))
                if n["pitch"]=="rest" and keys-{"fermata"}:
                    warnings.append(dict(point,message="Check articulation on rest."))
                if n["ties"] and keys & {"staccato","staccatissimo"}:
                    warnings.append(dict(point,message="Check detached marking on tied note."))
    return dict(counts=counts,events=events,warnings=warnings)


def fingerprint_bars(path):
    from fractions import Fraction
    root=ET.parse(path).getroot()
    parts=root.findall("part")
    if len(parts)!=1:
        raise ValueError("This export requires one piano part.")
    div=1
    rows=[]
    for i,m in enumerate(parts[0].findall("measure"),1):
        pos=last=Fraction(0)
        row={"right":[],"left":[]}
        for n in m:
            if n.tag=="attributes":
                div=int(n.findtext("divisions",str(div)))
                continue
            dur=Fraction(int(n.findtext("duration","0")),div)
            if n.tag=="backup": pos-=dur
            if n.tag=="forward": pos+=dur
            if n.tag!="note" or n.find("grace") is not None: continue
            if n.find("chord") is None:
                last=pos
                pos+=dur
            p=n.find("pitch")
            pitch="rest"
            if p is not None:
                alt=int(float(p.findtext("alter","0")))
                pitch=p.findtext("step")+"#"*alt+"b"*(-alt)+p.findtext("octave")
            ties=sorted(set(t.get("type","") for t in n.findall("tie")+n.findall("notations/tied")))
            hand="left" if n.findtext("staff")=="2" else "right"
            sound=sorted({t.get("type","") for t in n.findall("tie")})
            written=sorted({t.get("type","") for t in n.findall("notations/tied") if t.get("type") in ("start","stop")})
            slurs=[dict(type=t.get("type",""),number=t.get("number","1"),placement=t.get("placement"))
                   for t in n.findall("notations/slur")]
            row[hand].append(dict(at=str(last),length=str(dur),pitch=pitch,ties=ties,
                                  voice=n.findtext("voice","1").strip(),sound=sound,written=written,slurs=slurs,articulations=read_articulations(n)))
        for events in row.values():
            events.sort(key=lambda e:(Fraction(e["at"]),e["pitch"]))
        rows.append(row)
    return rows

def curve_audit(rows, meters, pages):
    """Match written endpoints in score order. Never alter the source scan."""
    from fractions import Fraction
    spans, warnings, ties, slurs = [], [], {}, {}
    size, clock = Fraction(4), Fraction(0)
    changes = {m["bar"]:m["meter"] for m in meters}
    events = []
    def warn(point, message):
        warnings.append(dict(point, message=message))
    for bar, row in enumerate(rows,1):
        if bar in changes:
            try:
                size = 4*Fraction(changes[bar])
            except (ValueError,ZeroDivisionError):
                size = None
        page = next((p["pdf_page"] for p in pages if p["first_measure"]<=bar<=p["last_measure"]),None)
        for staff, notes in row.items():
            for n in notes:
                point = dict(bar=bar, pdf_page=page, staff=2 if staff=="left" else 1,
                             voice=n["voice"], at=n["at"], pitch=n["pitch"])
                events.append((clock+Fraction(n["at"]),point,n))
        clock += size if size else max([Fraction(n["at"])+Fraction(n["length"]) for ns in row.values() for n in ns]+[0])
    def key_for(active, key):
        if key in active:
            return key
        candidates = [k for k in active if k[1:]==key[1:]]
        return candidates[0] if len(candidates)==1 else key
    def link(kind, a, b):
        spans.append(dict(kind=kind,start=a,end=b,cross_page=a["pdf_page"]!=b["pdf_page"]))
    for at, point, n in sorted(events,key=lambda x:x[0]):
        if not n["ties"] and not n["slurs"]:
            continue
        if n["pitch"]=="rest":
            warn(point,"Curve on a rest. Check printed endpoints.")
            continue
        key = (point["staff"],n["voice"],n["pitch"])
        if n["sound"]!=n["written"]:
            warn(point,"Sound tie and printed tie differ. Check both layers.")
        if "stop" in n["ties"]:
            prev = ties.pop(key_for(ties,key),None)
            if not prev:
                warn(point,"Tie stop without matching start. Check pitch and voice.")
            elif prev[1]!=at:
                warn(prev[0],"Tie does not meet its next note. Check meter and duration.")
                warn(point,"Non-adjacent tie stop.")
            else:
                link("tie",prev[0],point)
        if "start" in n["ties"]:
            if key in ties:
                warn(ties[key][0],"Tie start replaced before a matching stop.")
            ties[key] = (point,at+Fraction(n["length"]))
        for mark in sorted(n["slurs"],key=lambda m:m["type"]=="start"):
            k = (point["staff"],n["voice"],mark["number"])
            direction = mark["type"]
            if direction=="start":
                if k in slurs:
                    warn(slurs[k][0],"Repeated slur start. Check numbering.")
                slurs[k]=(point,at)
                continue
            match = key_for(slurs,k)
            if match not in slurs:
                candidates=[s for s in slurs if s[-1]==k[-1]]
                if len(candidates)==1:
                    match=candidates[0]
                    warn(point,"Slur changes voice. Confirm against PDF.")
            if match not in slurs or direction not in ("stop","continue"):
                warn(point,"Unmatched slur "+direction+".")
            elif direction=="stop":
                start,when=slurs.pop(match)
                if when>=at:
                    warn(point,"Slur endpoints share an onset.")
                else:
                    link("slur",start,point)
    for kind,active in [("tie",ties),("slur",slurs)]:
        for start,_ in active.values():
            warn(start,"Missing "+kind+" stop. Check following system or page.")
    return dict(tie_links=sum(s["kind"]=="tie" for s in spans),
                slur_spans=sum(s["kind"]=="slur" for s in spans),spans=spans,warnings=warnings)


def differences(scores):
    if len(scores)<2: return []
    left,right=scores["homr"],scores["legato"]
    result=[]
    for i in range(max(len(left),len(right))):
        for hand in ("right","left"):
            a=left[i][hand] if i<len(left) else []
            b=right[i][hand] if i<len(right) else []
            if a==b: continue
            pitches=lambda notes:[x["pitch"] for x in notes if x["pitch"]!="rest"]
            def fields(notes,*keys):
                return [tuple(n[k] for k in keys) for n in notes]
            kinds=[]
            if pitches(a)!=pitches(b): kinds.append("pitch")
            if fields(a,"at","length")!=fields(b,"at","length"): kinds.append("rhythm")
            for mark,keys in [("tie",("sound","written")),("slur",("slurs",)),("articulation",("articulations",))]:
                def tagged(notes):
                    return [tuple(n[k] for k in ("at","pitch","voice")+keys) for n in notes if any(n[k] for k in keys)]
                if tagged(a)!=tagged(b): kinds.append(mark)
            if not kinds: kinds.append("voice or notation")
            result.append(dict(bar=i+1,hand=hand,kind=kinds[0],kinds=kinds,homr=a,legato=b))
    return result

def meter_changes(path):
    """Report written changes by score position, independent of printed bar labels."""
    part=ET.parse(path).getroot().find("part")
    changes=[]
    previous=None
    for number,bar in enumerate(part.findall("measure"),1):
        times=bar.findall("attributes/time")
        if not times:
            continue
        signatures=[]
        for time in times:
            beats=time.findall("beats")
            units=time.findall("beat-type")
            if len(beats)==len(units)==1:
                value=(beats[0].text or "?").strip()+"/"+(units[0].text or "?").strip()
            else:
                value="unclear"
            if value not in signatures:
                signatures.append(value)
        current=" | ".join(signatures)
        if current!=previous:
            changes.append(dict(bar=number,meter=current))
            previous=current
    return changes

REVIEW_GUIDE=(ROOT/"READ_ME_FIRST.txt").read_bytes().decode("utf-8")

def library_context(pdf, paths):
    """Unverified catalogue clues. No online calls or local paths."""
    import re
    hints = {"filename_title": pdf.stem}
    match = re.search(r"\blist\s+([a-z])\s*(?:no\.?|#)?\s*(\d+)\s*\)?$", pdf.stem, re.I)
    if match:
        hints.update(list=match[1].upper(), pieceNumber=match[2])
    candidates = set()
    for path in paths:
        root = ET.parse(path).getroot()
        for creator in root.findall("./identification/creator[@type='composer']"):
            if creator.text and creator.text.strip():
                candidates.add(creator.text.strip())
    if candidates:
        hints["scan_composers"] = sorted(candidates)
    fields = ("title composer arranger publisher year examBoard syllabus grade "
              "book series list pieceNumber category period style technique practiceNotes exercise targetFingers startTempo targetTempo dailyRepetitions difficulty")
    template = dict.fromkeys(fields.split(), "")
    template.update(tags=[], sources=[])
    return dict(library_hints=hints, library_template=template)

def export_split(image, out, paths, title=None):
    """Package a single saved crop. Leave the batch and original PDF untouched."""
    from PIL import Image
    section=image.parent
    info=json.loads((section/"input.json").read_text(encoding="utf8"))
    page,slot=info["page_number"],info["exercise"]
    if image.name!="input.png" or page<1 or slot<1 or section.name!=f"exercise-{slot:02d}" or section.parent.name!=f"page-{page:04d}":
        raise ValueError("Select input.png in its original exercise folder.")
    stem=Path(info["original"]).stem
    title=title or f"{stem} - p{page} split {slot}"
    if Path(title).name!=title or not title.strip():
        raise ValueError("Invalid exercise title.")
    with TemporaryDirectory() as temp:
        book=Path(temp)
        pdf=book/(title+".pdf")
        with Image.open(image) as im:
            x,y,right,bottom=info["crop"]
            if im.size!=(right-x,bottom-y):
                raise ValueError("The exercise image size does not match its crop.")
            im.convert("RGB").save(pdf,resolution=info.get("dpi") or 300,quality=98,subsampling=0)
        (book/"pages.json").write_text("[1]")
        (book/"name.txt").write_text(pdf.name,encoding="utf8")
        combined=[]
        for path in paths:
            engine=path.parent.name
            if engine not in ("homr","legato") or path!=section/engine/"review.musicxml":
                raise ValueError("Both scans must belong to the same exercise.")
            meta=json.loads((path.parent/"summary.json").read_text(encoding="utf8"))
            expected=dict(info,engine=engine,**inspect_score(path))
            if any(meta.get(k)!=v for k,v in expected.items()):
                raise ValueError(f"{engine} summary does not match this exercise.")
            dest=book/"page-0001"/"exercise-01"/engine
            dest.mkdir(parents=True)
            shutil.copyfile(path,dest/path.name)
            combined.append(merge(book,engine))
        return export_review(pdf,out,combined,dict(original_page=page,split_position=slot))

def export_review(pdf,out,paths,split=None):
    import pypdfium2 as pdfium
    from io import BytesIO
    maps,scores,entries,changes_by_engine={},{},{},{}
    selected=None
    for path in paths:
        engine=path.stem.lower().removeprefix("combined-")
        if engine not in ("homr","legato") or engine in maps: raise ValueError("Select one combined file per engine.")
        meta=json.loads(path.with_suffix(".json").read_text(encoding="utf-8-sig"))
        if meta.get("engine")!=engine or meta["title"]!=pdf.stem:
            raise ValueError("Use the original PDF with its original name and matching scanner files.")
        rows=fingerprint_bars(path)
        if not rows or meta["measures_by_part"]!=[len(rows)] or inspect_score(path)["pitched_notes"]!=meta["pitched_notes"]:
            raise ValueError("Scan summary and score disagree. Use matching originals.")
        pages=[p["pdf_page"] for p in meta["pages"]]
        if not pages or (selected is not None and pages!=selected):raise ValueError("Page selections differ between engines.")
        selected=pages
        maps[engine]=meta
        scores[engine]=rows
        changes_by_engine[engine]=meter_changes(path)
        for ext in (".json",".musicxml"):entries["Combined-"+engine+ext]=path.with_suffix(ext)
    if not selected: raise ValueError("No scans selected")
    with pdfium.PdfDocument(str(pdf)) as doc:
        if selected!=sorted(set(selected)) or min(selected)<1 or max(selected)>len(doc):raise ValueError("Invalid PDF selection")
        if selected==list(range(1,len(doc)+1)):
            entries["Original.pdf"]=pdf
        else:
            with pdfium.PdfDocument.new() as subset:
                subset.import_pages(doc,pages=[n-1 for n in selected])
                data=BytesIO()
                subset.save(data)
                entries["Original.pdf"]=data.getvalue()
    changes=differences(scores)
    audits={e:curve_audit(rows,changes_by_engine[e],maps[e]["pages"]) for e,rows in scores.items()}
    arts={e:articulation_audit(rows,maps[e]["pages"]) for e,rows in scores.items()}
    for engine,audit in audits.items():
        print(engine,"| markings:",arts[engine]["counts"],"| articulation warnings:",len(arts[engine]["warnings"]))
        print(engine, "| tie links:",audit["tie_links"],"| slurs:",audit["slur_spans"],"| curve warnings:",len(audit["warnings"]))
    summary=dict(title=pdf.stem,source_pdf_pages=selected,meters={e:m["meters"] for e,m in maps.items()},
                 meter_changes=changes_by_engine,curve_audit=audits,articulation_audit=arts,
                 articulation_difference_bars=sorted({c["bar"] for c in changes if "articulation" in c["kinds"]}),
                 curve_difference_bars=sorted({c["bar"] for c in changes if set(c["kinds"]) & {"tie","slur"}}),
                 measure_counts={e:len(s) for e,s in scores.items()},comparison_available=len(scores)==2,
                 pitch_bars=sorted({c["bar"] for c in changes if c["kind"]=="pitch"}),differences=changes)
    summary.update(library_context(pdf,paths))
    if split:
        summary["exercise_split"]=split
    entries["Differences.json"]=json.dumps(summary,indent=2)
    entries["READ_ME_FIRST.txt"]=REVIEW_GUIDE
    if out.suffix.lower()!=".zip":raise ValueError("Choose a ZIP destination.")
    with TemporaryDirectory(dir=out.parent) as temp:
        tmp=Path(temp)/"review.zip"
        with zipfile.ZipFile(tmp,"w",compression=zipfile.ZIP_DEFLATED) as archive:
            for name,value in entries.items():
                if isinstance(value,Path):archive.write(value,name)
                else:archive.writestr(name,value)
        tmp.replace(out)
    print("Saved",out,"|",len(selected),"pages |",len(scores),"engines | pitch disagreements:",summary["pitch_bars"] if len(scores)==2 else "comparison unavailable")
    return summary


if __name__ == "__main__":
    cmd,*args=sys.argv[1:]
    if cmd=="export-split":
        export_split(Path(args[0]),Path(args[1]),[Path(p) for p in args[2:]])
    elif cmd=="export":
        export_review(Path(args[0]),Path(args[1]),[Path(p) for p in args[2:]])
    elif cmd=="merge":
        merge(Path(args[0]),args[1])
    elif cmd=="plan":
        src,spec,dest=args
        Path(dest).write_text(json.dumps(plan(Path(src),spec)))
    elif cmd=="prepare":
        src,num,out,auto=args
        prepare(Path(src),int(num),Path(out),auto=="1")
    elif cmd=="divide":
        out,turn,cuts=args
        divide(Path(out),int(turn),cuts)
    else:
        src,output=args
        meta=Path(output)/"input.json"
        info=json.loads(meta.read_text()) if meta.exists() else None
        scan(Path(src).resolve(),Path(output).resolve(),cmd,{"homr":homr,"legato":legato}[cmd],info)



