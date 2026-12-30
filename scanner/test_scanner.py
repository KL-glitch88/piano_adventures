"""Offline export regression checks using two synthetic one-beat pages."""
import json, tempfile, unittest, zipfile
from pathlib import Path
import pypdfium2 as pdfium
import scan

def fixture(folder, engine, slurs=True):
    (folder/'name.txt').write_text('Check.pdf')
    (folder/'pages.json').write_text('[1,2]')
    for page,direction in enumerate(('start','stop'),1):
        d=folder/f'page-{page:04d}'/'exercise-01'/engine
        d.mkdir(parents=True)
        slur=f'<slur type="{direction}" number="1"/>' if slurs else ''
        (d/'review.musicxml').write_text(f"""<score-partwise><part id="P1"><measure number="1">
        <attributes><divisions>1</divisions><time><beats>1</beats><beat-type>4</beat-type></time></attributes>
        <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration>
        <tie type="{direction}"/><voice>1</voice><staff>1</staff>
        <notations><tied type="{direction}"/>{slur}</notations></note>
        </measure></part></score-partwise>""")
    return scan.merge(folder,engine)

class TestExport(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        self.pdf=self.root/'Check.pdf'
        with pdfium.PdfDocument.new() as doc:
            for _ in range(2): doc.new_page(200,200).close()
            doc.save(str(self.pdf))
        self.xml=fixture(self.root,'homr')
        self.out=self.root/'Check-Review.zip'

    def test_split(self):
        from PIL import Image
        fixture(self.root,'legato')
        section=self.root/'page-0001'/'exercise-01'
        image=section/'input.png'
        Image.new('RGB',(400,120),'white').save(image)
        info=dict(original='Check.pdf',page_number=1,exercise=1,crop=[0,0,400,120],dpi=300)
        (section/'input.json').write_text(json.dumps(info))
        paths=[]
        for engine in ('homr','legato'):
            path=section/engine/'review.musicxml'
            paths.append(path)
            meta=dict(info,engine=engine,**scan.inspect_score(path))
            (path.parent/'summary.json').write_text(json.dumps(meta))
            result=scan.export_split(image,self.out,paths)
            self.assertEqual(result['comparison_available'],len(paths)==2)
            self.assertEqual(result['measure_counts'],{p.parent.name:1 for p in paths})
            with zipfile.ZipFile(self.out) as z:
                with pdfium.PdfDocument(z.read('Original.pdf')) as doc:
                    self.assertEqual(len(doc),1)
        with self.assertRaises(ValueError):
            scan.export_split(image,self.out,[self.root/'page-0002'/'exercise-01'/'homr'/'review.musicxml'])
        meta['exercise']=2
        (path.parent/'summary.json').write_text(json.dumps(meta))
        with self.assertRaises(ValueError):
            scan.export_split(image,self.out,paths)

    def test_single(self):
        data=scan.export_review(self.pdf,self.out,[self.xml])
        audit=data['curve_audit']['homr']
        self.assertEqual((audit['tie_links'],audit['slur_spans'],audit['warnings']),(1,1,[]))
        self.assertTrue(all(s['cross_page'] for s in audit['spans']))
        with zipfile.ZipFile(self.out) as z:
            self.assertEqual(z.read('READ_ME_FIRST.txt').decode(),scan.REVIEW_GUIDE)
            self.assertEqual(z.read('Combined-homr.musicxml'),self.xml.read_bytes())
            self.assertEqual(json.loads(z.read('Differences.json')),data)

    def test_library(self):
        data=scan.library_context(Path("Morning (List C No. 13).pdf"),[self.xml])
        self.assertEqual(data["library_hints"]["list"],"C")
        self.assertEqual(data["library_hints"]["pieceNumber"],"13")
        self.assertEqual(data["library_template"]["sources"],[])
        self.assertEqual(data["library_template"]["grade"],"")
        for key in ("exercise","targetFingers","startTempo","targetTempo","dailyRepetitions","difficulty"):
            self.assertEqual(data["library_template"][key],"")
        self.assertIn('pa:source="ai"',scan.REVIEW_GUIDE)
        self.assertIn("piano-adventures/catalogue-1",scan.REVIEW_GUIDE)

    def test_compare(self):
        other=fixture(self.root,'legato',False)
        data=scan.export_review(self.pdf,self.out,[self.xml,other])
        self.assertEqual(data['curve_difference_bars'],[1,2])
        self.assertEqual([d['kind'] for d in data['differences']],['slur','slur'])

    def test_broken(self):
        self.xml.write_text(self.xml.read_text().replace('<slur type="stop" number="1" />','').replace('<tie type="stop" />',''))
        data=scan.export_review(self.pdf,self.out,[self.xml])
        messages=[w['message'] for w in data['curve_audit']['homr']['warnings']]
        self.assertTrue(any('Missing slur' in m for m in messages))
        self.assertTrue(any('Sound tie' in m for m in messages))

    def test_articulations(self):
        other=fixture(self.root,'legato')
        tags='<articulations><staccato/><accent/></articulations><fermata type="inverted"/>'
        self.xml.write_text(self.xml.read_text().replace('</notations>',tags+'</notations>',1))
        data=scan.export_review(self.pdf,self.out,[self.xml,other])
        audit=data['articulation_audit']['homr']
        self.assertEqual(data['articulation_difference_bars'],[1])
        self.assertEqual([audit['counts'][k] for k in ('staccato','accent','fermata')],[1,1,1])
        self.assertEqual(len(audit['warnings']),1)
        self.assertEqual(audit['events'][0]['marks'][-1]['direction'],'inverted')
        self.assertEqual(data['curve_difference_bars'],[])
