using System;
using System.Windows.Forms;
using System.Drawing;
using System.Net;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Threading.Tasks;
using System.Collections.Generic;

class Scanner : Form {
 static string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PianoAdventures","Scanner");
 static string results = Path.Combine(home,"Results");
 static string uv = Path.Combine(home,"uv.exe");
 static string hash="c82b0e2e36b33e2146fba5f0ae6906b9679b3b5fe6a712e5d624e45e441e58e9";
 static string Q(string path){return "\""+path+"\"";}
 TextBox log=new TextBox();
 Button scan=new Button();
 ComboBox engines=new ComboBox();
 Label status=new Label();
 bool busy;

 TextBox pages=new TextBox{Text="All"};
 CheckBox align=new CheckBox{Text="Auto-rotate and straighten",Checked=true};
 ComboBox split=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList};
 ProgressBar progress=new ProgressBar();
 bool stopping;
 Button stop=new Button{Text="Stop",Enabled=false};
 string latest;
 readonly Dictionary<string,string> sources=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
 public class ReviewJob {
  public string Pdf {get;set;}
  public string Hash {get;set;}
  public string Folder {get;set;}
  public string[] Engines {get;set;}
  public string SplitName {get;set;}
  public string[] Scores(){
   if(SplitName!=null)return Engines.Select(e=>Path.Combine(Folder,e,"review.musicxml")).ToArray();
   return Engines.Select(e=>Path.Combine(Folder,"Combined-"+e+".musicxml")).ToArray();
  }
  public override string ToString(){
   return (SplitName??Path.GetFileName(Pdf))+"   /   "+string.Join(" + ",Engines).ToUpperInvariant()+"   /   "+Path.GetFileName(Folder);
  }
 }
 readonly ComboBox ready=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,DropDownWidth=625};
 readonly Button quick=new Button{Text="Export for AI Verification",BackColor=Color.FromArgb(0,103,102),ForeColor=Color.White,FlatStyle=FlatStyle.Flat};
 readonly Button older=new Button{Text="Other results..."};
 readonly Button reveal=new Button{Text="Show ZIP"};
 string lastZip;
 static string Remembered { get{return Path.Combine(home,"latest-export.json");} }
 void ControlsForExport(){
  quick.Enabled=!busy && ready.SelectedIndex>=0;
  ready.Enabled=!busy && ready.Items.Count>0;
  older.Enabled=!busy;
  reveal.Enabled=!busy && !string.IsNullOrEmpty(lastZip) && File.Exists(lastZip);
 }
 void Remember(){
  try{
   File.WriteAllText(Remembered,new JavaScriptSerializer().Serialize(ready.Items.Cast<ReviewJob>().ToArray()));
  }catch(Exception e){Note("Could not remember this batch: "+e.Message);}
 }
 void Restore(){
  if(!File.Exists(Remembered))return;
  try{
   foreach(var job in new JavaScriptSerializer().Deserialize<ReviewJob[]>(File.ReadAllText(Remembered))){
    if(!Path.GetFullPath(job.Folder).StartsWith(results+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||
       !(job.SplitName==null?job.Pdf.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase):job.Pdf==Path.Combine(job.Folder,"input.png"))||!File.Exists(job.Pdf)||
       job.Engines.Length==0||!job.Engines.All(e=>e=="homr"||e=="legato")||
       !job.Scores().All(Complete))continue;
    sources[job.Folder]=job.Pdf;
    ready.Items.Add(job);
    latest=Path.GetDirectoryName(job.Folder);
    if(job.SplitName!=null)latest=Path.GetDirectoryName(Path.GetDirectoryName(latest));
   }
   if(ready.Items.Count>0){ready.SelectedIndex=0;status.Text="Last completed scan available for export.";}
  }catch(Exception e){Note("Could not restore the previous batch: "+e.Message);}
 }
 static ReviewJob FindReview(string folder,string pdf,string hash){
  var engines=new[]{"homr","legato"}.Where(e=>{
   var file=Path.Combine(folder,"Combined-"+e+".musicxml");
   return File.Exists(file)&&File.Exists(Path.ChangeExtension(file,"json"));
  }).ToArray();
  return engines.Length==0?null:new ReviewJob{Folder=folder,Pdf=pdf,Hash=hash,Engines=engines};
 }
 static bool Complete(string score){
  string summary=Path.GetFileName(score)=="review.musicxml"?Path.Combine(Path.GetDirectoryName(score),"summary.json"):Path.ChangeExtension(score,"json");
  return File.Exists(score)&&File.Exists(summary);
 }
 static ReviewJob FindSplit(string section){
  var input=Path.Combine(section,"input.png");
  var page=Directory.GetParent(section);
  if(page==null||page.Parent==null||!File.Exists(input)||!File.Exists(Path.Combine(section,"input.json")))return null;
  var engines=new[]{"homr","legato"}.Where(e=>Complete(Path.Combine(section,e,"review.musicxml"))).ToArray();
  if(engines.Length==0)return null;
  string file=Path.Combine(page.Parent.FullName,"name.txt");
  var title=File.Exists(file)?Path.GetFileNameWithoutExtension(File.ReadAllText(file).Trim()):"Scan";
  string label=page.Name+" "+Path.GetFileName(section).Replace("exercise-","split-")+" - "+title;
  return new ReviewJob{Folder=section,Pdf=input,Hash=Digest(input),SplitName=label,Engines=engines};
 }
 void ClearReview(){
  ready.Items.Clear();lastZip=null;latest=null;Remember();ControlsForExport();
 }
 async void QuickExport(object sender,EventArgs args){
  var item=ready.SelectedItem as ReviewJob;
  if(busy||item==null)return;
  await SaveReview(item.Pdf,item.Scores(),item.Hash,item.SplitName);
 }
 async Task SaveReview(string pdf,string[] scores,string expectedHash,string splitName=null){
  using(var save=new SaveFileDialog{Title="Save AI verification ZIP",Filter="ZIP archive|*.zip",DefaultExt="zip",FileName=(splitName??Path.GetFileNameWithoutExtension(pdf))+"-Review.zip",RestoreDirectory=true}){
   if(save.ShowDialog(this)!=DialogResult.OK)return;
   await PackageReview(pdf,scores,expectedHash,save.FileName);
  }
 }
 async Task PackageReview(string pdf,string[] scores,string expectedHash,string output){
  busy=true;scan.Enabled=false;ControlsForExport();
  try{
   status.Text="Packaging PDF pages and "+scores.Length+" scan(s) ...";
   string command="-I -X utf8 scan.py "+(Path.GetFileName(pdf)=="input.png"?"export-split ":"export ")+Q(pdf)+" "+Q(output)+" "+string.Join(" ",scores.Select(Q));
   await Task.Run(()=>{
    if(!File.Exists(pdf))throw new IOException("Source moved. Use Other results to locate it.");
    if(expectedHash!=null&&Digest(pdf)!=expectedHash)throw new IOException("The scan source changed. Scan it again before exporting.");
    if(!scores.All(Complete))
     throw new IOException("Scan files moved. Use Other results to select a complete result.");
    Bootstrap();Run(Setup("homr"),command);
   });
   lastZip=output;
   status.Text="ZIP saved with verification and library instructions. Click Show ZIP.";
   Note("Saved: "+output);
   Note("Ask the reviewer to follow READ_ME_FIRST.txt, Parts 2 and 3, and return one checked ZIP with library metadata.");
  }catch(Exception ex){lastZip=null;status.Text="Export failed. See the log below.";Note(ex.Message);}
  finally{busy=false;scan.Enabled=true;ControlsForExport();}
 }

 async void ExportReview(object sender,EventArgs args){
  if(busy)return;
  var books=latest==null||!Directory.Exists(latest)?new string[0]:Directory.GetDirectories(latest,"book-*");
  using(var scanPicker=new OpenFileDialog{Title="Select input.png for one exercise or Combined MusicXML for a whole piece",Filter="Exercise or combined scan|input.png;Combined-homr.musicxml;Combined-legato.musicxml",InitialDirectory=books.Length==1?books[0]:latest??results}){
   if(scanPicker.ShowDialog()!=DialogResult.OK)return;
   string book=Path.GetDirectoryName(scanPicker.FileName);
   if(Path.GetFileName(scanPicker.FileName)=="input.png"){
    try{
     var item=FindSplit(book);
     if(item==null){Note("Choose an exercise folder with input.json and at least one complete scan.");return;}
     await SaveReview(item.Pdf,item.Scores(),item.Hash,item.SplitName);
    }catch(Exception ex){Note(ex.Message);}
    return;
   }
   string otherName=Path.GetFileName(scanPicker.FileName).ToLowerInvariant()=="combined-homr.musicxml"?"Combined-legato.musicxml":"Combined-homr.musicxml";
   string other=Path.Combine(book,otherName);
   if(!File.Exists(other)){
    var answer=MessageBox.Show("Add "+otherName+" from another batch? Choose No to export this scan alone.","Second scan",MessageBoxButtons.YesNoCancel);
    if(answer==DialogResult.Cancel)return;
    if(answer==DialogResult.Yes){
     using(var second=new OpenFileDialog{Title="Select the other engine's result",Filter="Second scan|"+otherName,InitialDirectory=results}){
      if(second.ShowDialog()!=DialogResult.OK)return;
      other=second.FileName;
     }
    }else other=null;
   }
   string pdf;
   if(!sources.TryGetValue(book,out pdf)||!File.Exists(pdf)){
    using(var original=new OpenFileDialog{Title="Choose the original PDF used for these scans",Filter="Original PDF|*.pdf"}){
     if(original.ShowDialog()!=DialogResult.OK)return;
     pdf=original.FileName;
    }
   }
   await SaveReview(pdf,other==null?new[]{scanPicker.FileName}:new[]{scanPicker.FileName,other},null);
  }
 }
 class PageLayout { public int[] cuts{get;set;} }
 class Preview : Form {
  public List<int> cuts;
  public int turn;
  Bitmap img;
  Panel panel=new Panel();
  Rectangle rect;
  public Preview(string folder,string title){
   Text=title+"   /   Check exercise boundaries";
   ClientSize=new Size(820,Math.Min(820,Screen.PrimaryScreen.WorkingArea.Height-110));
   MinimumSize=new Size(670,420); StartPosition=FormStartPosition.CenterParent;
   img=new Bitmap(Path.Combine(folder,"source.png"));
   cuts=new JavaScriptSerializer().Deserialize<PageLayout>(File.ReadAllText(Path.Combine(folder,"layout.json"))).cuts.ToList();
   var bar=new FlowLayoutPanel{Dock=DockStyle.Bottom,Height=46,Padding=new Padding(6)};
   var caption=new Label{Dock=DockStyle.Top,Height=36,TextAlign=ContentAlignment.MiddleCenter,Text="Click between exercises to add a cut. Click a red line to remove it. Keep both hands together."};
   panel.Dock=DockStyle.Fill;panel.BackColor=Color.FromArgb(43,54,65);
   Controls.Add(panel);Controls.Add(caption);Controls.Add(bar);
   var rotate=new Button{Text="Rotate 90 deg",Width=105,Height=30};
   var clear=new Button{Text="Clear cuts",Width=105,Height=30};
   var skip=new Button{Text="Skip page",Width=100,Height=30,DialogResult=DialogResult.Ignore};
   var cancel=new Button{Text="Stop batch",Width=105,Height=30,DialogResult=DialogResult.Cancel};
   var ok=new Button{Text="Scan page",Width=120,Height=30,DialogResult=DialogResult.OK};
   bar.Controls.AddRange(new Control[]{rotate,clear,skip,cancel,ok});
   AcceptButton=ok;CancelButton=cancel;
   rotate.Click+=delegate{turn=(turn+270)%360;img.RotateFlip(RotateFlipType.Rotate90FlipNone);cuts.Clear();panel.Invalidate();};
   clear.Click+=delegate{cuts.Clear();panel.Invalidate();};
   panel.Resize+=delegate{panel.Invalidate();};
   panel.Paint+=(o,e)=>{
    double k=Math.Min((double)panel.Width/img.Width,(double)panel.Height/img.Height);
    int w=(int)(img.Width*k),h=(int)(img.Height*k);
    rect=new Rectangle((panel.Width-w)/2,(panel.Height-h)/2,w,h);
    e.Graphics.DrawImage(img,rect);
    using(var pen=new Pen(Color.Crimson,3))foreach(int c in cuts){
     int y=rect.Top+c*h/img.Height;e.Graphics.DrawLine(pen,rect.Left,y,rect.Right,y);
    }
    ok.Text="Scan "+(cuts.Count+1)+" section(s)";
   };
   panel.MouseDown+=(o,e)=>{
    if(!rect.Contains(e.Location))return;
    int y=(e.Y-rect.Top)*img.Height/rect.Height;
    int ix=cuts.FindIndex(c=>Math.Abs(c-y)*rect.Height<=8*img.Height);
    if(ix>=0)cuts.RemoveAt(ix);else if(y>10&&y<img.Height-10)cuts.Add(y);
    panel.Invalidate();
   };
  }
  protected override void Dispose(bool disposing){if(disposing&&img!=null)img.Dispose();base.Dispose(disposing);}
 }
 async void Documents(string[] files){
  var mode=split.SelectedIndex;string spec=pages.Text.Trim();
  if(!files.Any(x=>x.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)))spec="All"; if(spec=="")spec="All";
  if(!System.Text.RegularExpressions.Regex.IsMatch(spec,@"^(?i:all|[0-9,\s-]+)$")){MessageBox.Show("Use All or a range such as 1,3-5.");return;}
  busy=true; ClearReview(); stopping=false;stop.Enabled=true;scan.Enabled=engines.Enabled=pages.Enabled=align.Enabled=split.Enabled=false;
  progress.Value=0;log.Clear();
  int done=0,total=0,bad=0,skipped=0,outputs=0;
  try{
   status.Text="Preparing tools ...";
   string py=await Task.Run(()=>{Bootstrap();return Setup("homr");});
   string root=Path.Combine(results,DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+"-batch");
   Directory.CreateDirectory(root);latest=root;Note(root);
   string[] chosen=engines.SelectedIndex==2?new[]{"homr","legato"}:new[]{engines.SelectedIndex==0?"homr":"legato"};
   var tools=new Dictionary<string,string>();
   var jobs=new List<Tuple<string,string,int>>();var originals=new Dictionary<string,string>();
   int fileNo=0;
   foreach(string file in files){
    if(stopping)break;
    var dir=Path.Combine(root,"book-"+(++fileNo).ToString("D3"));Directory.CreateDirectory(dir);
    File.WriteAllText(Path.Combine(dir,"name.txt"),Path.GetFileName(file));
    sources[dir]=file;
    var plan=Path.Combine(dir,"pages.json");Note("Opening "+Path.GetFileName(file));
    try{
     if(mode==0&&file.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase))originals[dir]=await Task.Run(()=>Digest(file));
     await Task.Run(()=>Run(py,"-I -X utf8 scan.py plan "+Q(file)+" "+Q(spec)+" "+Q(plan)));
     foreach(int n in new JavaScriptSerializer().Deserialize<int[]>(File.ReadAllText(plan)))jobs.Add(Tuple.Create(file,dir,n));
    }catch(Exception ex){Note(ex.Message);bad++;}
   }
   total=jobs.Count;progress.Maximum=Math.Max(1,total);
   foreach(string engine in chosen){
    if(stopping||total==0)break;
    try{tools[engine]=engine=="homr"?py:await Task.Run(()=>Setup(engine));}
    catch(Exception ex){bad++;Note(engine+" unavailable. "+ex.Message);}
   }
   foreach(var job in jobs){
    if(stopping||tools.Count==0)break;
    string file=job.Item1,dir=Path.Combine(job.Item2,"page-"+job.Item3.ToString("D4"));
    string label=Path.GetFileName(file)+"   /   p. "+job.Item3;
    string state=done+" of "+total+" processed   /   "+(total-done)+" remaining   /   ";
    status.Text=state+"Preparing "+label;Note(status.Text);
    try{
     Directory.CreateDirectory(dir);
     string prep="-I -X utf8 scan.py prepare "+Q(file)+" "+job.Item3+" "+Q(dir)+" "+(align.Checked?"1":"0");
     await Task.Run(()=>Run(py,prep));
     if(stopping)break;
     string cuts="";int angle=0;
     if(mode==1){
      using(var view=new Preview(dir,label)){
       var answer=view.ShowDialog(this);
       if(answer==DialogResult.Ignore){skipped++;progress.Value=++done;continue;}
       if(answer!=DialogResult.OK){stopping=true;break;}
       cuts=string.Join(",",view.cuts);angle=view.turn;
      }
     }else if(mode==2)cuts=string.Join(",",new JavaScriptSerializer().Deserialize<PageLayout>(File.ReadAllText(Path.Combine(dir,"layout.json"))).cuts);
     await Task.Run(()=>Run(py,"-I -X utf8 scan.py divide "+Q(dir)+" "+angle+" "+Q(cuts)));
     foreach(string section in Directory.GetDirectories(dir,"exercise-*").OrderBy(x=>x)){
      foreach(var tool in tools){
       if(stopping)break;
       status.Text=state+tool.Key+"   /   p. "+job.Item3+"   /   "+Path.GetFileName(section);Note(status.Text);
       try{await Task.Run(()=>Run(tool.Value,"-I -X utf8 scan.py "+tool.Key+" "+Q(Path.Combine(section,"input.png"))+" "+Q(section)));if(mode!=0||!file.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase))outputs++;}
       catch(Exception ex){Note(ex.Message);bad++;}
      }
      if(mode!=0||!file.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase)){
       var item=FindSplit(section);
       if(item!=null)ready.Items.Add(item);
      }
     }
    }catch(Exception ex){Note(ex.Message);bad++;}
    if(stopping)break;
    progress.Value=++done;
    if(mode==0 && file.EndsWith(".pdf",StringComparison.OrdinalIgnoreCase) &&
       (done==jobs.Count || jobs[done].Item2!=job.Item2)){
     foreach(var tool in tools){
      if(stopping)break;
      status.Text="Joining pages   /   "+tool.Key+"   /   "+Path.GetFileName(file);
      try{
       await Task.Run(()=>Run(py,"-I -X utf8 scan.py merge "+Q(job.Item2)+" "+tool.Key));
       outputs++;
      }catch(Exception ex){bad++;Note("No combined score for "+tool.Key+". Check individual pages. "+ex.Message);}
     }
    }
   }
   foreach(var pair in originals){
    var result=FindReview(pair.Key,sources[pair.Key],pair.Value);
    if(result!=null)ready.Items.Add(result);
   }
   if(ready.Items.Count>0){ready.SelectedIndex=0;Remember();}
   status.Text=(stopping?"Stopped   /   ":"")+done+"/"+total+" pages processed   /   "+outputs+(outputs==1?" score":" scores")+"   /   "+skipped+" skipped   /   "+bad+" errors";
  Note(status.Text);Note(ready.Items.Count>0?"Select a piece or split below, then export one review ZIP per selection.":"No complete scan available. Check the results and errors above.");
  }catch(Exception ex){status.Text="Batch interrupted. See log.";Note(ex.Message);}
  finally{busy=false;stop.Enabled=false;scan.Enabled=engines.Enabled=pages.Enabled=align.Enabled=split.Enabled=true;ControlsForExport();}
 }

 public Scanner(){
  Text="Piano Adventures Scanner | Library and AI review"; ClientSize=new Size(700,582);
  AutoScaleDimensions=new SizeF(96,96);AutoScaleMode=AutoScaleMode.Dpi;
  FormBorderStyle=FormBorderStyle.FixedSingle; MaximizeBox=false;StartPosition=FormStartPosition.CenterScreen;
  BackColor=Color.FromArgb(242,246,250);ForeColor=Color.FromArgb(25,43,67);Font=new Font("Segoe UI",10);
  Button demo=new Button{Text="Test with 8 notes"};
  demo.SetBounds(487,21,182,37);Controls.Add(demo);
  demo.Click+=delegate{if(!busy){string page=Path.Combine(home,"test-8.png");Exercise(page);StartBatch(new[]{page});}};
  Label title=new Label{Text="Piano Adventures",Font=new Font("Segoe UI",21,FontStyle.Bold)};
  title.SetBounds(24,16,450,48); Controls.Add(title);
  Label intro=new Label{Text="LOCAL SCANNER     /     PDF   /   JPG   /   PNG   /   WebP     /     Processed on this PC"};
  intro.SetBounds(27,68,650,27);Controls.Add(intro);
  engines.DropDownStyle=ComboBoxStyle.DropDownList; engines.Items.AddRange(new[]{"HOMR   /   CPU","LEGATO 2   /   NVIDIA GPU","Compare both   /   Run in sequence"});
  engines.SelectedIndex=0;engines.SetBounds(28,110,300,36); Controls.Add(engines);
  scan.Text="Choose files and scan";scan.BackColor=Color.FromArgb(0,103,102);scan.ForeColor=Color.White;scan.FlatStyle=FlatStyle.Flat;
  scan.SetBounds(340,103,210,40);Controls.Add(scan);scan.Click+=Choose;
  Button open=new Button{Text="Results"};open.SetBounds(560,103,110,40);Controls.Add(open);
  open.Click+=delegate{Process.Start("explorer.exe",Q(latest??results));};
  Controls.Add(new Label{Text="PDF pages",Left=28,Top=164,Width=84});
  pages.SetBounds(116,160,85,28);Controls.Add(pages);
  align.SetBounds(215,158,212,30);Controls.Add(align);
  split.Items.AddRange(new[]{"One PDF = one piece","Review exercise splits","Auto-split by spacing","One page = one exercise"});split.SelectedIndex=0;
  split.SetBounds(439,160,231,30);Controls.Add(split);
  progress.SetBounds(28,210,536,14);Controls.Add(progress);
  stop.SetBounds(575,198,95,35);Controls.Add(stop);
  stop.Click+=delegate{stopping=true;stop.Enabled=false;Note("Stopping after the current operation.");};
  status.SetBounds(28,246,646,26); status.Text="Ready   /   Models download on first use. Files stay on this PC.";Controls.Add(status);
  log.SetBounds(28,278,642,192);log.Multiline=true;log.ReadOnly=true;log.BackColor=Color.White;log.ScrollBars=ScrollBars.Vertical;
  log.Font=new Font("Consolas",9);log.MaxLength=1000000;Controls.Add(log);
  log.Text="One PDF = one piece joins the selected pages in order.\r\nExport for AI Verification includes checks and library details.\r\n\r\nPDF pages count from 1. Use All or a range such as 1-5.\r\nChoose Review exercise splits to mark separate exercises.\r\n\r\nUse Other results for older scans or separate batches.";
  Controls.Add(new Label{Text="Export",Left=28,Top=489,Width=62});
  ready.SetBounds(95,485,575,30);Controls.Add(ready);
  ready.SelectedIndexChanged+=delegate{ControlsForExport();};
  quick.SetBounds(28,525,267,40);Controls.Add(quick);quick.Click+=QuickExport;
  older.SetBounds(308,525,190,40);Controls.Add(older);older.Click+=ExportReview;
  reveal.SetBounds(510,525,160,40);Controls.Add(reveal);
  reveal.Click+=delegate{if(File.Exists(lastZip))Process.Start("explorer.exe","/select,"+Q(lastZip));else Note("ZIP moved: "+lastZip);};
  Restore();ControlsForExport();
  FormClosing+=delegate(object sender,FormClosingEventArgs e){if(busy && e.CloseReason==CloseReason.UserClosing){e.Cancel=true;MessageBox.Show("Wait for this batch to finish before closing.");}};
 }
 void Note(string s){
  if(string.IsNullOrWhiteSpace(s))return;
  if(InvokeRequired){BeginInvoke(new Action<string>(Note),s);return;}
  log.AppendText(s+Environment.NewLine);
 }
 static string Digest(string file){
  using(var h=SHA256.Create())using(var f=File.OpenRead(file))return BitConverter.ToString(h.ComputeHash(f)).Replace("-","").ToLowerInvariant();
 }
 void Bootstrap(){
  if(File.Exists(uv))return;
  Note("Downloading uv from PyPI...");
  ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
  using(var web=new WebClient()){
   var data=new JavaScriptSerializer().Deserialize<Package>(web.DownloadString("https://pypi.org/pypi/uv/0.9.18/json"));
   var url=new Uri(data.urls.Single(x=>x.filename=="uv-0.9.18-py3-none-win_amd64.whl").url);
   if(url.Scheme!="https"||url.Host!="files.pythonhosted.org")throw new Exception("Unexpected download source");
   var tmp=uv+".zip";web.DownloadFile(url,tmp);
   if(Digest(tmp)!=hash)throw new Exception("uv download failed checksum verification");
   using(var zip=ZipFile.OpenRead(tmp))zip.Entries.Single(x=>x.Name=="uv.exe").ExtractToFile(uv+".new",true);
   File.Move(uv+".new",uv);File.Delete(tmp);
  }
 }
 public class Package {public Remote[] urls {get;set;}}
 public class Remote {public string filename {get;set;} public string url {get;set;}}
 void Run(string file,string args){
  var si=new ProcessStartInfo(file,args){UseShellExecute=false,WorkingDirectory=home,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true};
  si.EnvironmentVariables["UV_PYTHON_INSTALL_DIR"]=Path.Combine(home,"python");
  si.EnvironmentVariables["UV_CACHE_DIR"]=Path.Combine(home,"cache");
  si.EnvironmentVariables["UV_MANAGED_PYTHON"]="1";
  si.EnvironmentVariables["PYTHONUTF8"]="1";si.EnvironmentVariables["PYTHONUNBUFFERED"]="1";
  si.EnvironmentVariables["HF_HOME"]=Path.Combine(home,"models");si.EnvironmentVariables["HF_HUB_DISABLE_TELEMETRY"]="1";
  si.EnvironmentVariables["YOLO_CONFIG_DIR"]=Path.Combine(home,"yolo");si.EnvironmentVariables["YOLO_OFFLINE"]="true";
  using(var p=new Process{StartInfo=si}){
   p.OutputDataReceived+=(o,e)=>Note(e.Data);p.ErrorDataReceived+=(o,e)=>Note(e.Data);
   p.Start();p.BeginOutputReadLine();p.BeginErrorReadLine();p.WaitForExit();
   if(p.ExitCode!=0)throw new Exception(Path.GetFileName(file)+" exited with code "+p.ExitCode+". See details above.");
  }
 }
 string Setup(string engine){
  string env=Path.Combine(home,engine+"-v1"),py=Path.Combine(env,@"Scripts\python.exe");
  if(File.Exists(py)&&File.Exists(env+@"\ready"))return py;
  if(!File.Exists(py))Run(uv,"venv --python 3.12 "+Q(env));
  string install="pip install --python "+Q(py)+" ";
  if(engine=="homr")Run(uv,install+"homr[cpu]==1.0.0 pillow");
  else{
   Run(uv,install+"torch==2.8.0 torchvision==0.23.0 --index-url https://download.pytorch.org/whl/cu128");
   Run(uv,install+"accelerate==1.8.0 transformers==4.54.0 pillow==11.1.0 numpy==1.26.4 ultralytics==8.4.14 opencv-python==4.11.0.86 pyparsing==3.3.3 regex");
  }
  File.WriteAllText(env+@"\ready","1");return py;
 }
 static void Exercise(string path){
  // Original bass-clef calibration exercise. Staff positions count half-spaces from G2.
  using(var bmp=new Bitmap(2000,660))
  using(var g=Graphics.FromImage(bmp))
  using(var line=new Pen(Color.Black,4))
  using(var digits=new Font("Times New Roman",119,FontStyle.Bold,GraphicsUnit.Pixel)){
   g.Clear(Color.White);g.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
   for(int i=0;i<5;i++)g.DrawLine(line,105,220+i*50,1895,220+i*50);
   foreach(int x in new[]{105,1120,1865,1895})g.DrawLine(line,x,220,x,420);
   g.FillRectangle(Brushes.Black,1884,219,13,203);
   using(var p=new System.Drawing.Drawing2D.GraphicsPath()){
    p.AddBezier(140,277,132,200,251,192,249,268);
    p.AddBezier(249,268,248,335,173,367,127,381);
    p.AddBezier(127,381,194,343,223,318,220,258);
    p.AddBezier(220,258,217,206,146,218,146,273);
    g.FillPath(Brushes.Black,p);
   }
   g.FillEllipse(Brushes.Black,140,250,44,43);
   foreach(int y in new[]{235,285})g.FillEllipse(Brushes.Black,263,y,17,17);
   foreach(int y in new[]{201,301})g.DrawString("4",digits,Brushes.Black,292,y);
   int[] steps={0,2,1,3,2,1,3,0};
   for(int i=0;i<8;i++){
    int x=469+184*i,y=420-25*steps[i];g.DrawLine(line,x+29,y-6,x+29,y-176);
    g.TranslateTransform(x,y);g.RotateTransform(-20);g.FillEllipse(Brushes.Black,-33,-22,66,44);g.ResetTransform();
   }
   bmp.Save(path,System.Drawing.Imaging.ImageFormat.Png);
  }
 }
 void Choose(object sender,EventArgs e){
  var picker=new OpenFileDialog{Multiselect=true,Filter="Scores and PDFs|*.pdf;*.jpg;*.jpeg;*.png;*.webp"};
  if(picker.ShowDialog()!=DialogResult.OK)return;
  Documents(picker.FileNames);
 }
 async void StartBatch(string[] photos){
  busy=true;ClearReview();scan.Enabled=engines.Enabled=false;log.Clear();int done=0,failed=0;
  string[] chosen=engines.SelectedIndex==2?new[]{"homr","legato"}:new[]{engines.SelectedIndex==0?"homr":"legato"};
  try{
   status.Text="Preparing local tools ...";await Task.Run(()=>Bootstrap());
   foreach(var engine in chosen){
    status.Text="Checking "+engine+" ...";string py;
    try{py=await Task.Run(()=>Setup(engine));}catch(Exception ex){Note(ex.Message);failed+=photos.Length;continue;}
    foreach(string photo in photos){
     status.Text="Scanning with "+engine+"   /   "+Path.GetFileName(photo);Note(status.Text);
     try{await Task.Run(()=>Run(py,"-I -X utf8 scan.py "+engine+" "+Q(photo)+" "+Q(results)));done++;}
     catch(Exception ex){failed++;Note(ex.Message);}
    }
   }
   status.Text=done+" ready for review   /   "+failed+" failed";
  }catch(Exception ex){status.Text="Setup incomplete. Check your connection and retry.";Note(ex.Message);}
  finally{busy=false;scan.Enabled=engines.Enabled=true;ControlsForExport();}
 }
 [STAThread] static int Main(string[] args){
  Application.EnableVisualStyles();
  if(args.Length>0 && args[0]=="--test"){
   if(args.Length==2)Exercise(args[1]);
   using(var t=new Scanner()){return t.engines.Items.Count==3 && t.scan.Enabled?0:1;}
  }
  Directory.CreateDirectory(results);
  using(var gate=new System.Threading.Mutex(false,@"Local\PianoAdventuresScanner")){
   try{if(!gate.WaitOne(0)){MessageBox.Show("Scanner is already open.");return 1;}}catch(System.Threading.AbandonedMutexException){}
   foreach(var resource in new[]{"scan.py","READ_ME_FIRST.txt"})
   using(var data=typeof(Scanner).Assembly.GetManifestResourceStream(resource))
   using(var dest=File.Create(Path.Combine(home,resource)))data.CopyTo(dest);
   Application.Run(new Scanner());
  }
  return 0;
 }
}





